// Sleep-page audio controls, storybook navigation, and narration playback.
import { STORYBOOK_PAGES } from '../data.js';
import { soundEngine } from '../audio.js';
import { showToast,
  getCurrentAccountRole,
  getStoryFavoriteStorageKey, } from '../app.js?v=22';

const STORY_AUDIO_SRC = './assets/audio/story.mp3';
const STORY_AUDIO_VOLUME = 0.4; 
const STORY_HEART_FILLED_SRC = './assets/web/06_general/Decoration/Heart filling.webp';
const STORY_HEART_BLANK_SRC = './assets/web/06_general/Decoration/Heart blank.webp';


let storyPlaying = false;
let storyTimer = null;
let storyProgressSec = 0;
let storyDurationSec = 0;
let storyPageIdx = 0;
let storyAudio = null;
let storyAutoMode = false;
let storySeeking = false;

function ensureStoryAudio() {
  if (storyAudio) {
    storyAudio.volume = STORY_AUDIO_VOLUME;
    return storyAudio;
  }

  const audio = new Audio(STORY_AUDIO_SRC);
  audio.preload = 'metadata';
  audio.volume = STORY_AUDIO_VOLUME;

  const syncDuration = () => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      storyDurationSec = audio.duration;
      if (!storyPlaying && storyProgressSec === 0) {
        renderStoryProgress(0, 0);
      }
    }
  };

  audio.addEventListener('loadedmetadata', syncDuration);
  audio.addEventListener('durationchange', syncDuration);
  audio.addEventListener('ended', () => {
    const wasAutoMode = storyAutoMode;
    stopStoryPlayback(true);
    storyAutoMode = false;
    if (wasAutoMode) {
      document.getElementById('storybook-modal')?.classList.add('hidden');
      document.getElementById('storybook-modal')?.classList.remove('is-auto-mode');
    }
    showToast('故事說完拉！晚安呀～');
  });
  audio.addEventListener('error', () => {
    stopStoryPlayback(true);
    showToast('故事錄音載入失敗，請確認 story.mp3 路徑！');
  });

  storyAudio = audio;
  return audio;
}

function stopStoryPlayback(reset = true) {
  storyPlaying = false;
  if (storyTimer) {
    cancelAnimationFrame(storyTimer);
    storyTimer = null;
  }

  window.speechSynthesis?.cancel();
  document.getElementById('btn-play-story')?.classList.remove('playing');

  if (storyAudio) {
    storyAudio.pause();
    if (reset) {
      storyAudio.currentTime = 0;
    }
  }

  if (reset) {
    storyProgressSec = 0;
    renderStoryProgress(0, storyDurationSec || 0);
  }
}

function startStoryProgressLoop() {
  if (storyTimer) cancelAnimationFrame(storyTimer);

  const tick = () => {
    if (!storyPlaying || !storyAudio) return;

    const duration = Number.isFinite(storyAudio.duration) && storyAudio.duration > 0
      ? storyAudio.duration
      : storyDurationSec;
    const current = Math.max(0, storyAudio.currentTime || 0);

    storyDurationSec = duration;
    storyProgressSec = current;

    const ratio = duration > 0 ? Math.min(1, current / duration) : 0;
    renderStoryProgress(ratio, current);
    syncAutoStoryPage(current, duration);

    if (storyPlaying && !storyAudio.ended) {
      storyTimer = requestAnimationFrame(tick);
    }
  };

  storyTimer = requestAnimationFrame(tick);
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

function getCompactStoryPages() {
  const rawPages = Array.isArray(STORYBOOK_PAGES) ? STORYBOOK_PAGES : [];
  return rawPages
    .map((line) => String(line || '').trim())
    .filter(Boolean);
}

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

function formatStoryTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function renderStoryProgress(ratio, seconds) {
  const safeRatio = Math.max(0, Math.min(1, Number(ratio) || 0));
  const page = document.getElementById('page-sleep');
  const pageStyle = page ? window.getComputedStyle(page) : null;
  const readPercent = (name, fallback) => {
    const value = Number.parseFloat(pageStyle?.getPropertyValue(name));
    return Number.isFinite(value) ? value : fallback;
  };

  // All progress elements share one CSS geometry, so the overlay never
  // stretches independently from the grey groove.
  const trackLeft = readPercent('--story-track-left', 45.45);
  const trackTop = readPercent('--story-track-top', 59.40);
  const trackWidth = readPercent('--story-track-width', 25.55);
  const trackHeight = readPercent('--story-track-height', 0.70);
  const dotSize = readPercent('--story-dot-size', 2.70);
  const progressEnd = trackLeft + safeRatio * trackWidth;

  const clipEl = document.getElementById('story-progress-clip');
  const dotEl = document.getElementById('story-drag-dot');
  const timeEl = document.getElementById('story-time-label');
  const rangeEl = document.getElementById('story-progress-range');

  if (clipEl) {
    clipEl.style.left = `${trackLeft}%`;
    clipEl.style.top = `${trackTop}%`;
    clipEl.style.width = `${trackWidth}%`;
    clipEl.style.height = `${trackHeight}%`;
    clipEl.style.clipPath = `inset(0 ${(1 - safeRatio) * 100}% 0 0)`;
    clipEl.style.webkitClipPath = `inset(0 ${(1 - safeRatio) * 100}% 0 0)`;
    const progressImg = clipEl.querySelector('.story-progress-img');
    if (progressImg) {
      progressImg.style.width = '100%';
      progressImg.style.height = '100%';
    }
  }

  if (dotEl) {
  const dotSize = readPercent('--story-dot-size', 3.8);
  dotEl.style.width = `${dotSize}%`;
  dotEl.style.height = `${dotSize}%`;
  dotEl.style.aspectRatio = '1 / 1';
  dotEl.style.objectFit = 'contain';
  dotEl.style.left = `${progressEnd - dotSize / 2}%`;
  dotEl.style.top = `${trackTop + trackHeight / 2}%`;
  dotEl.style.transform = 'translateY(-50%)';
}
  if (timeEl) timeEl.textContent = formatStoryTime(seconds);
  if (rangeEl && !storySeeking) {
    rangeEl.value = String(Math.round(safeRatio * 1000));
  }
}

function getStorySpreadWeights() {
  const pages = getCompactStoryPages();
  const weights = [];
  for (let i = 0; i < pages.length; i += 2) {
    weights.push(Math.max(1, (pages[i] || '').length + (pages[i + 1] || '').length));
  }
  return weights.length ? weights : [1];
}

function syncAutoStoryPage(currentTime, duration) {
  if (!storyAutoMode || !duration) return;
  const weights = getStorySpreadWeights();
  const total = weights.reduce((sum, value) => sum + value, 0);
  const position = Math.min(1, Math.max(0, currentTime / duration)) * total;
  let sum = 0;
  let target = weights.length - 1;
  for (let i = 0; i < weights.length; i++) {
    sum += weights[i];
    if (position < sum) { target = i; break; }
  }
  if (target !== storyPageIdx) {
    storyPageIdx = target;
    renderStoryPage();
  }
}

function seekStoryToRatio(ratio) {
  const audio = ensureStoryAudio();
  if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
  const time = Math.min(1, Math.max(0, ratio)) * audio.duration;
  audio.currentTime = time;
  storyProgressSec = time;
  renderStoryProgress(time / audio.duration, time);
  syncAutoStoryPage(time, audio.duration);
}

async function togglePlayStory() {
  const audio = ensureStoryAudio();

  if (storyPlaying) {
    stopStoryPlayback(false);
    return;
  }

  if (Number.isFinite(audio.duration) && audio.duration > 0 && audio.currentTime >= audio.duration) {
    audio.currentTime = 0;
  }
  window.speechSynthesis?.cancel();
  storyPlaying = true;
  // 進入睡覺頁時，立即初始化進度條與圓點位置
  requestAnimationFrame(() => {
    renderStoryProgress(0, 0);
  });
  document.getElementById('btn-play-story')?.classList.add('playing');
  startStoryProgressLoop();

  try {
    await audio.play();
  } catch (_) {
    stopStoryPlayback(false);
    showToast('無法播放故事錄音，請再點一次試試！');
  }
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
// Bind white-noise, story-favorite, narration, and manual page controls.
export function bindSleepPage() {
  bindBackgroundAutoStop();

  // 進入睡覺頁時就先初始化進度條與圓點，避免初始位置歪掉
  const initStoryProgressUI = () => {
    const duration = storyAudio?.duration || storyDurationSec || 0;
    const ratio = duration > 0 ? (storyProgressSec || 0) / duration : 0;
    renderStoryProgress(ratio, storyProgressSec || 0);
  };

  initStoryProgressUI();
  requestAnimationFrame(initStoryProgressUI);
  window.addEventListener('resize', initStoryProgressUI);
  window.addEventListener('sleep-page-shown', initStoryProgressUI);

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

  const progressRange = document.getElementById('story-progress-range');
  if (progressRange) {
    const seekPreview = () => {
      storySeeking = true;
      const ratio = Number(progressRange.value) / 1000;
      const duration = storyAudio?.duration || storyDurationSec || 0;
      renderStoryProgress(ratio, ratio * duration);
    };
    const seekCommit = () => {
      storySeeking = false;
      seekStoryToRatio(Number(progressRange.value) / 1000);
    };
    progressRange.addEventListener('input', seekPreview);
    progressRange.addEventListener('change', seekCommit);
    progressRange.addEventListener('pointerup', seekCommit);
    progressRange.addEventListener('touchend', seekCommit);
  }

  const storybookModal = document.getElementById('storybook-modal');

  const closeStorybook = () => {
    // Closing during automatic narration must stop the audio immediately.
    if (storyAutoMode) stopStoryPlayback(false);
    storyAutoMode = false;
    storybookModal?.classList.remove('is-auto-mode');
    storybookModal?.classList.add('hidden');
  };

  document.getElementById('btn-auto-story')?.addEventListener('click', async () => {
    storyAutoMode = true;
    storyPageIdx = 0;
    renderStoryPage();
    storybookModal?.classList.add('is-auto-mode');
    storybookModal?.classList.remove('hidden');
    if (!storyPlaying) await togglePlayStory();
    else syncAutoStoryPage(storyAudio?.currentTime || 0, storyAudio?.duration || storyDurationSec);
  });

  storybookModal?.addEventListener('click', (e) => {
    const bookEl = storybookModal.querySelector('.storybook-readbook');
    const closeButton = e.target.closest('.storybook-close-btn');
    if (closeButton || !bookEl || !bookEl.contains(e.target)) {
      closeStorybook();
    }
  });

  document.getElementById('btn-manual-story')?.addEventListener('click', () => {
    // Switching to manual reading interrupts any currently playing narration.
    if (storyPlaying) stopStoryPlayback(false);
    storyAutoMode = false;
    storybookModal?.classList.remove('is-auto-mode');
    storyPageIdx = 0;
    renderStoryPage();
    storybookModal?.classList.remove('hidden');
  });

  document.getElementById('btn-story-prev')?.addEventListener('click', () => {
    if (storyAutoMode) return;
    if (storyPageIdx > 0) {
      storyPageIdx--;
      renderStoryPage();
    }
  });
  document.getElementById('btn-story-next')?.addEventListener('click', () => {
    if (storyAutoMode) return;
    const spreadCount = Math.max(1, Math.ceil(getCompactStoryPages().length / 2));
    if (storyPageIdx < spreadCount - 1) {
      storyPageIdx++;
      renderStoryPage();
    }
  });
}