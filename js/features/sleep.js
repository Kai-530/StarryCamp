// Sleep-page audio controls, storybook navigation, and narration playback.
import { STORYBOOK_PAGES } from '../data.js';
import { soundEngine } from '../audio.js';
import { showToast } from '../app.js?v=21';

let storyPlaying = false;
let storyTimer = null;
let storyProgressSec = 0;
let storyPageIdx = 0;

const STORYBOOK_READ_PAGES = STORYBOOK_PAGES.flatMap((paragraph) => {
  const sentences = String(paragraph).match(/[^。！？!?]+[。！？!?]?/g) || [String(paragraph)];
  const pages = [];
  let current = '';
  sentences.forEach((sentence) => {
    const part = sentence.trim();
    if (!part) return;
    if (current && (current.length + part.length > 48)) {
      pages.push(current);
      current = '';
    }
    current += part;
  });
  if (current) pages.push(current);
  return pages;
});

// Render the current two-page spread and keep its navigation buttons in sync.
function renderStoryPage() {
  const leftPage = document.getElementById('storybook-left-page');
  const rightPage = document.getElementById('storybook-right-page');
  const spreadCount = Math.ceil(STORYBOOK_READ_PAGES.length / 2);
  const leftIndex = storyPageIdx * 2;
  const rightIndex = leftIndex + 1;

  if (leftPage) leftPage.textContent = STORYBOOK_READ_PAGES[leftIndex] || '';
  if (rightPage) rightPage.textContent = STORYBOOK_READ_PAGES[rightIndex] || '';

  const pageNumber = document.getElementById('story-page-num');
  if (pageNumber) pageNumber.textContent = `${storyPageIdx + 1} / ${spreadCount}`;

  const prevButton = document.getElementById('btn-story-prev');
  const nextButton = document.getElementById('btn-story-next');
  if (prevButton) prevButton.disabled = storyPageIdx <= 0;
  if (nextButton) nextButton.disabled = storyPageIdx >= spreadCount - 1;
}

// Format narration time and synchronize the playback progress track elements.
function formatStoryTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function renderStoryProgress(ratio, seconds) {
  const safeRatio = Math.max(0, Math.min(1, Number(ratio) || 0));
  const clipEl = document.getElementById('story-progress-clip');
  const dotEl = document.getElementById('story-drag-dot');
  const timeEl = document.getElementById('story-time-label');

  // Progress and thumb share one track, whose endpoints match the existing artwork.
  const progressStart = 43;
  const trackRight = 29.80 + 54.28;
  const dotWidth = 5.05;
  const travelWidth = trackRight - progressStart - dotWidth;
  const dotLeft = progressStart + safeRatio * travelWidth;
  const visibleWidth = Math.max(0.6, safeRatio * travelWidth + dotWidth / 2);

  if (clipEl) {
    clipEl.style.left = `${progressStart}%`;
    clipEl.style.width = `${visibleWidth}%`;
  }
  if (dotEl) dotEl.style.left = `${dotLeft}%`;
  if (timeEl) timeEl.textContent = formatStoryTime(seconds);
}

// Stop narration and optionally reset the playback progress display.
function stopStoryPlayback(reset = true) {
  storyPlaying = false;
  if (storyTimer) {
    cancelAnimationFrame(storyTimer);
    storyTimer = null;
  }

  window.speechSynthesis?.cancel();
  document.getElementById('btn-play-story')?.classList.remove('playing');
  if (reset) {
    storyProgressSec = 0;
    renderStoryProgress(0, 0);
  }
}

// Start or pause story narration while updating its visual progress indicator.
function togglePlayStory() {
  if (storyPlaying) {
    stopStoryPlayback(true);
    return;
  }

  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    showToast('目前裝置暫時不支援故事語音播放唷！');
    return;
  }

  window.speechSynthesis.cancel();
  storyPlaying = true;
  storyProgressSec = 0;

  const storyText = STORYBOOK_PAGES.join(' ');
  const estimatedDuration = Math.max(1, Math.ceil(storyText.length / 4.2));
  const utterance = new SpeechSynthesisUtterance(storyText);
  utterance.lang = 'zh-TW';
  utterance.rate = 0.98;
  utterance.pitch = 1.15;
  document.getElementById('btn-play-story')?.classList.add('playing');

  // Start the progress animation immediately instead of waiting for speech onstart.
  const startedAt = performance.now();
  renderStoryProgress(0, 0);
  const updateProgress = (now) => {
    if (!storyPlaying) return;

    const elapsedSeconds = Math.max(0, (now - startedAt) / 1000);
    const ratio = Math.min(1, elapsedSeconds / estimatedDuration);
    storyProgressSec = Math.min(estimatedDuration, Math.floor(elapsedSeconds));
    renderStoryProgress(ratio, storyProgressSec);

    if (ratio < 1 && storyPlaying) {
      storyTimer = requestAnimationFrame(updateProgress);
    }
  };
  storyTimer = requestAnimationFrame(updateProgress);

  utterance.onend = () => {
    if (!storyPlaying) return;
    stopStoryPlayback(true);
  };
  utterance.onerror = () => stopStoryPlayback(true);
  window.speechSynthesis.speak(utterance);
}

// Bind white-noise, story-favorite, narration, and manual page controls.
export function bindSleepPage() {
  const stopSleepAudioWhenLeaving = () => {
    soundEngine.stopWhiteNoise();
    document.querySelectorAll('.wn-btn').forEach((button) => button.classList.remove('active'));
    document.querySelectorAll('.wn-label').forEach((label) => label.classList.remove('active'));
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') stopSleepAudioWhenLeaving();
  });
  window.addEventListener('pagehide', stopSleepAudioWhenLeaving);

  document.querySelectorAll('.wn-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const active = soundEngine.toggleWhiteNoise(btn.dataset.noise);
      document.querySelectorAll('.wn-btn').forEach((button) => {
        button.classList.toggle('active', button.dataset.noise === active);
      });
      document.querySelectorAll('.wn-label').forEach((label) => {
        label.classList.toggle('active', label.dataset.noise === active);
      });
    });
  });

  const favBtn = document.getElementById('btn-fav-story');
  const favImg = document.getElementById('fav-heart-img');
  favBtn?.addEventListener('click', () => {
    const filled = favImg?.getAttribute('src')?.includes('Heart filling.webp');
    if (favImg) {
      favImg.src = filled
        ? './assets/web/06_general/Decoration/Heart blank.webp'
        : './assets/web/06_general/Decoration/Heart filling.webp';
    }
    favBtn.classList.toggle('is-favorite', !filled);
  });

  document.getElementById('btn-play-story')?.addEventListener('click', togglePlayStory);
  document.getElementById('btn-auto-story')?.addEventListener('click', togglePlayStory);

  const storyBackdrop = document.getElementById('storybook-modal');
  storyBackdrop?.addEventListener('click', (event) => {
    if (event.target === storyBackdrop) storyBackdrop.classList.add('hidden');
  });

  document.getElementById('btn-manual-story')?.addEventListener('click', () => {
    stopStoryPlayback(true);
    storyPageIdx = 0;
    renderStoryPage();
    document.getElementById('storybook-modal')?.classList.remove('hidden');
  });

  document.getElementById('btn-story-prev')?.addEventListener('click', () => {
    if (storyPageIdx > 0) {
      storyPageIdx--;
      renderStoryPage();
    }
  });
  document.getElementById('btn-story-next')?.addEventListener('click', () => {
    if (storyPageIdx < Math.ceil(STORYBOOK_READ_PAGES.length / 2) - 1) {
      storyPageIdx++;
      renderStoryPage();
    }
  });
}
