// Sleep-page audio controls, storybook navigation, and narration playback.
import { STORYBOOK_PAGES } from '../data.js';
import { soundEngine } from '../audio.js';
import { showToast,
  getCurrentAccountRole,
  getStoryFavoriteStorageKey, } from '../app.js?v=22';

let storyPlaying = false;
let storyTimer = null;
let storyProgressSec = 0;
let storyPageIdx = 0;

const STORY_HEART_FILLED_SRC = './assets/web/06_general/Decoration/Heart filling.webp';
const STORY_HEART_BLANK_SRC = './assets/web/06_general/Decoration/Heart blank.webp';

function loadStoryFavorite(role = getCurrentAccountRole()) {
  try {
    return localStorage.getItem(getStoryFavoriteStorageKey(role)) === '1';
  } catch (_) {
    return false;
  }
}

function saveStoryFavorite(isFavorite, role = getCurrentAccountRole()) {
  try {
    localStorage.setItem(getStoryFavoriteStorageKey(role), isFavorite ? '1' : '0');
  } catch (_) {}
}

function syncStoryFavoriteUI(isFavorite = loadStoryFavorite()) {
  const favBtn = document.getElementById('btn-fav-story');
  const favImg = document.getElementById('fav-heart-img');
  if (favImg) {
    favImg.src = isFavorite ? STORY_HEART_FILLED_SRC : STORY_HEART_BLANK_SRC;
  }
  favBtn?.classList.toggle('is-favorite', Boolean(isFavorite));
}


function clearWhiteNoiseUI() {
  document.querySelectorAll('.wn-btn').forEach((button) => {
    button.classList.remove('active');
  });
  document.querySelectorAll('.wn-label').forEach((label) => {
    label.classList.remove('active');
  });
}

function stopWhiteNoiseAndSyncUI() {
  soundEngine.stopWhiteNoise();
  clearWhiteNoiseUI();
}

function getCompactStoryPages() {
  const rawPages = Array.isArray(STORYBOOK_PAGES) ? STORYBOOK_PAGES : [];
  return rawPages
    .map((line) => String(line || '').trim())
    .filter(Boolean);
}



// Render the current two-page spread and keep its navigation buttons in sync.
function renderStoryPage() {
  const pages = getCompactStoryPages();
  const leftPage = document.getElementById('storybook-left-page');
  const rightPage = document.getElementById('storybook-right-page');
  const spreadCount = Math.max(1, Math.ceil(pages.length / 2));

  if (storyPageIdx >= spreadCount) {
    storyPageIdx = spreadCount - 1;
  }

  const leftIndex = storyPageIdx * 2;
  const rightIndex = leftIndex + 1;

  if (leftPage) leftPage.textContent = pages[leftIndex] || '';
  if (rightPage) rightPage.textContent = pages[rightIndex] || '';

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

function bindBackgroundAutoStop() {
  if (window.__starryCampSleepBgStopBound) return;
  window.__starryCampSleepBgStopBound = true;

  const handleLeaveApp = () => {
    stopWhiteNoiseAndSyncUI();
    stopStoryPlayback(false);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      handleLeaveApp();
    }
  });

  window.addEventListener('pagehide', handleLeaveApp);
}

// Bind white-noise, story-favorite, narration, and manual page controls.
export function bindSleepPage() {
  bindBackgroundAutoStop();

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

    syncStoryFavoriteUI();

  const favBtn = document.getElementById('btn-fav-story');
  favBtn?.addEventListener('click', () => {
    const nextFavorite = !loadStoryFavorite();
    saveStoryFavorite(nextFavorite);
    syncStoryFavoriteUI(nextFavorite);
  });

  if (!window.__starryCampStoryFavSyncBound) {
    window.__starryCampStoryFavSyncBound = true;
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) syncStoryFavoriteUI();
    });
    window.addEventListener('storage', (e) => {
      if (!e.key || e.key.startsWith('starry_camp_fav_story_v1_') || e.key === 'starry_camp_account_role_v1') {
        syncStoryFavoriteUI();
      }
    });
  }


  document.getElementById('btn-play-story')?.addEventListener('click', togglePlayStory);
  document.getElementById('btn-auto-story')?.addEventListener('click', togglePlayStory);

  const storybookModal = document.getElementById('storybook-modal');
  storybookModal?.addEventListener('click', (e) => {
    const bookEl = storybookModal.querySelector('.storybook-readbook');
    if (!bookEl || !bookEl.contains(e.target)) {
      storybookModal.classList.add('hidden');
    }
  });

  document.getElementById('btn-manual-story')?.addEventListener('click', () => {
    stopStoryPlayback(true);
    storyPageIdx = 0;
    renderStoryPage();
    storybookModal?.classList.remove('hidden');
  });

  document.getElementById('btn-story-prev')?.addEventListener('click', () => {
    if (storyPageIdx > 0) {
      storyPageIdx--;
      renderStoryPage();
    }
  });
  document.getElementById('btn-story-next')?.addEventListener('click', () => {
    const spreadCount = Math.max(1, Math.ceil(getCompactStoryPages().length / 2));
    if (storyPageIdx < spreadCount - 1) {
      storyPageIdx++;
      renderStoryPage();
    }
  });
}