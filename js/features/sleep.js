// sleep.js：
// 睡覺頁白噪音控制、故事書翻頁與收藏、故事錄音播放／進度拖曳／自動翻頁與背景停播

/* ============================================================
   匯入：故事頁文字、音效引擎、Toast 與帳號角色工具
   ============================================================ */
import { STORYBOOK_PAGES } from '../data.js';
import { soundEngine } from '../audio.js';
import {
  getCurrentAccountRole,
  getStoryFavoriteStorageKey,
} from './role.js';
import { showToast } from '../app.js?v=37';

/* ============================================================
   常數：故事錄音路徑、音量、收藏愛心圖、播放／暫停圖
   ============================================================ */
const STORY_AUDIO_SRC = './assets/audio/story.mp3';
const STORY_AUDIO_VOLUME = 0.4;
const STORY_HEART_FILLED_SRC = './assets/web/06_general/Decoration/Heart filling.webp';
const STORY_HEART_BLANK_SRC = './assets/web/06_general/Decoration/Heart blank.webp';
const STORY_PLAY_ICON_SRC = './assets/web/05_sleep/Play button.webp';
const STORY_PAUSE_ICON_SRC = './assets/web/05_sleep/Pause button.webp';

/* ============================================================
   模組狀態：播放中、計時器、進度秒數、總長、頁碼、音訊物件、自動模式、拖曳中
   ============================================================ */
let storyPlaying = false;
let storyTimer = null;
let storyProgressSec = 0;
let storyDurationSec = 0;
let storyPageIdx = 0;
let storyAudio = null;
let storyAutoMode = false;
let storySeeking = false;
let pendingSeekRatio = null;
let storyPlayRequestToken = 0;
let cancelPendingStoryRetry = null;

// 遞增 token 並取消任何等待中的 play() 重試，避免過期非同步請求誤開播
function cancelPendingStoryPlay() {
  storyPlayRequestToken += 1;
  if (typeof cancelPendingStoryRetry === 'function') {
    cancelPendingStoryRetry();
    cancelPendingStoryRetry = null;
  }
}

function isStorybookModalOpen() {
  const modal = document.getElementById('storybook-modal');
  return Boolean(modal && !modal.classList.contains('hidden'));
}

/* ============================================================
   同步故事播放／暫停按鈕圖示與狀態
   ============================================================ */
function syncStoryPlayButtonUI(isPlaying) {
  const playBtn = document.getElementById('btn-play-story');
  if (!playBtn) return;

  playBtn.classList.toggle('playing', Boolean(isPlaying));

  const playImg = playBtn.querySelector('img');
  if (playImg) {
    playImg.src = isPlaying ? STORY_PAUSE_ICON_SRC : STORY_PLAY_ICON_SRC;
    playImg.alt = isPlaying ? '暫停' : '播放';
  } else {
    playBtn.style.setProperty(
      '--story-play-icon',
      `url("${isPlaying ? STORY_PAUSE_ICON_SRC : STORY_PLAY_ICON_SRC}")`
    );
  }
}

/* ============================================================
   建立／取得故事 Audio，綁 loadedmetadata / durationchange / ended / error
   ============================================================ */
function ensureStoryAudio() {
  if (storyAudio) {
    storyAudio.volume = STORY_AUDIO_VOLUME;
    return storyAudio;
  }

  const audio = new Audio(STORY_AUDIO_SRC);
  audio.preload = 'auto';
  audio.load();
  audio.volume = STORY_AUDIO_VOLUME;

  // metadata 或總長就緒後，補套用先前暫存的 pendingSeekRatio
  const syncDuration = () => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      storyDurationSec = audio.duration;
      if (pendingSeekRatio !== null) {
        const ratio = pendingSeekRatio;
        pendingSeekRatio = null;
        seekStoryToRatio(ratio);
      } else if (!storyPlaying && storyProgressSec === 0) {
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
    showToast('故事載入失敗拉！');
  });

  storyAudio = audio;
  return audio;
}

/* ============================================================
   停止播放（可選擇是否歸零進度）
   ============================================================ */
function stopStoryPlayback(reset = true) {
  cancelPendingStoryPlay();
  storyPlaying = false;
  if (storyTimer) {
    cancelAnimationFrame(storyTimer);
    storyTimer = null;
  }

  window.speechSynthesis?.cancel();
  syncStoryPlayButtonUI(false);

  if (storyAudio) {
    storyAudio.pause();
    if (reset) {
      pendingSeekRatio = null;
      storyAudio.currentTime = 0;
    }
  }

  if (reset) {
    storyProgressSec = 0;
    renderStoryProgress(0, storyDurationSec || 0);
  }
}

/* ============================================================
   外部／返回鍵關閉故事書時立刻停音訊與待載入重試
   ============================================================ */
export function closeStorybookModal() {
  const wasAutoMode = storyAutoMode;
  storyAutoMode = false;
  cancelPendingStoryPlay();
  if (wasAutoMode || storyPlaying) {
    stopStoryPlayback(false);
  }
  const storybookModal = document.getElementById('storybook-modal');
  storybookModal?.classList.remove('is-auto-mode');
  storybookModal?.classList.add('hidden');
}

/* ============================================================
   用 requestAnimationFrame 每幀更新進度條、時間、自動翻頁
   ============================================================ */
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

/* ============================================================
   清掉白噪音按鈕／文字的 active 樣式
   ============================================================ */
function clearWhiteNoiseUI() {
  document.querySelectorAll('.wn-btn').forEach((button) => {
    button.classList.remove('active');
  });
  document.querySelectorAll('.wn-label').forEach((label) => {
    label.classList.remove('active');
  });
}

/* ============================================================
   停止白噪音並同步 UI
   ============================================================ */
function stopWhiteNoiseAndSyncUI() {
  soundEngine.stopWhiteNoise();
  clearWhiteNoiseUI();
}

/* ============================================================
   讀／寫故事收藏狀態（localStorage，依角色分 key）
   ============================================================ */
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

/* ============================================================
   同步收藏愛心圖與按鈕樣式
   ============================================================ */
function syncStoryFavoriteUI(isFavorite = loadStoryFavorite()) {
  const favBtn = document.getElementById('btn-fav-story');
  const favImg = document.getElementById('fav-heart-img');
  if (favImg) {
    favImg.src = isFavorite ? STORY_HEART_FILLED_SRC : STORY_HEART_BLANK_SRC;
  }
  favBtn?.classList.toggle('is-favorite', Boolean(isFavorite));
}

/* ============================================================
   把 STORYBOOK_PAGES 清成非空字串陣列
   ============================================================ */
function getCompactStoryPages() {
  const rawPages = Array.isArray(STORYBOOK_PAGES) ? STORYBOOK_PAGES : [];
  return rawPages
    .map((line) => String(line || '').trim())
    .filter(Boolean);
}

/* ============================================================
   渲染故事書左右頁、頁碼、上下頁 disabled
   ============================================================ */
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

/* ============================================================
   秒數轉 mm:ss
   ============================================================ */
function formatStoryTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

/* ============================================================
   核心：依 ratio 更新進度條裁切、圓點位置、時間文字、range value
   ============================================================ */
function renderStoryProgress(ratio, seconds) {
  const safeRatio = Math.max(0, Math.min(1, Number(ratio) || 0));
  const page = document.getElementById('page-sleep');
  const pageStyle = page ? window.getComputedStyle(page) : null;
  const readPercent = (name, fallback) => {
    const value = Number.parseFloat(pageStyle?.getPropertyValue(name));
    return Number.isFinite(value) ? value : fallback;
  };

  // 優先讀取 CSS 變數，避免樣式調整時 JS/CSS 軌跡座標脫鉤
  const trackLeft = readPercent('--story-track-left', 45.45);
  const trackTop = readPercent('--story-track-top', 59.40);
  const trackWidth = readPercent('--story-track-width', 25.55);
  const trackHeight = readPercent('--story-track-height', 0.70);
  const dotSize = readPercent('--story-dot-size', 3.8);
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

/* ============================================================
   依每頁字數算權重，供自動翻頁用
   ============================================================ */
function getStorySpreadWeights() {
  const pages = getCompactStoryPages();
  const weights = [];
  for (let i = 0; i < pages.length; i += 2) {
    weights.push(Math.max(1, (pages[i] || '').length + (pages[i + 1] || '').length));
  }
  return weights.length ? weights : [1];
}

/* ============================================================
   自動播放時依目前時間決定要翻到哪一跨頁
   ============================================================ */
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

/* ============================================================
   拖曳進度條後 seek 音訊並同步 UI
   ============================================================ */
function seekStoryToRatio(ratio) {
  const safeRatio = Math.max(0, Math.min(1, Number(ratio) || 0));
  const audio = ensureStoryAudio();
  const duration = Number.isFinite(audio.duration) && audio.duration > 0
    ? audio.duration
    : storyDurationSec;

  // 音檔總長尚未載入時先暫存比例，待 syncDuration 補套用
  if (!Number.isFinite(duration) || duration <= 0) {
    pendingSeekRatio = safeRatio;
    storyProgressSec = 0;
    renderStoryProgress(safeRatio, 0);
    return;
  }

  pendingSeekRatio = null;
  const time = safeRatio * duration;
  storyDurationSec = duration;
  storyProgressSec = time;

  try {
    if (typeof audio.fastSeek === 'function' && audio.readyState >= 1) {
      audio.fastSeek(time);
    } else {
      audio.currentTime = time;
    }
  } catch (_) {
    audio.currentTime = time;
  }

  renderStoryProgress(safeRatio, time);
  syncAutoStoryPage(time, duration);
}

/* ============================================================
   播放／暫停故事錄音（取消過期重試，避免返回鍵後仍開播）
   ============================================================ */
async function togglePlayStory() {
  const audio = ensureStoryAudio();

  // 已經在播放 → 按暫停
  if (storyPlaying) {
    stopStoryPlayback(false);
    return;
  }

  cancelPendingStoryPlay();
  const requestToken = storyPlayRequestToken;
  const startedInAutoMode = storyAutoMode;

  const isRequestCancelled = () => {
    if (requestToken !== storyPlayRequestToken) return true;
    if (startedInAutoMode && (!storyAutoMode || !isStorybookModalOpen())) return true;
    return false;
  };

  // 播完重播
  if (
    Number.isFinite(audio.duration) &&
    audio.duration > 0 &&
    audio.currentTime >= audio.duration
  ) {
    pendingSeekRatio = null;
    audio.currentTime = 0;
    storyProgressSec = 0;
  } else if (pendingSeekRatio !== null) {
    seekStoryToRatio(pendingSeekRatio);
  }

  window.speechSynthesis?.cancel();

  // 先嘗試播放；不要把 storyPlaying 太早設 true
  try {
    await audio.play();
  } catch (_) {
    if (isRequestCancelled()) {
      audio.pause();
      return;
    }

    // 第一次可能還沒 ready：等 canplay/loadeddata 再試一次，且可被關窗/返回鍵取消
    const readyToRetry = await new Promise((resolve) => {
      let done = false;
      let timerId = null;
      const finish = (ok) => {
        if (done) return;
        done = true;
        clearTimeout(timerId);
        audio.removeEventListener('canplay', onReady);
        audio.removeEventListener('loadeddata', onReady);
        cancelPendingStoryRetry = null;
        resolve(ok);
      };
      const onReady = () => finish(true);

      cancelPendingStoryRetry = () => finish(false);
      audio.addEventListener('canplay', onReady, { once: true });
      audio.addEventListener('loadeddata', onReady, { once: true });
      timerId = setTimeout(() => finish(true), 800);
    });

    if (!readyToRetry || isRequestCancelled()) {
      audio.pause();
      storyPlaying = false;
      syncStoryPlayButtonUI(false);
      return;
    }

    try {
      await audio.play();
    } catch (_) {
      if (isRequestCancelled()) {
        audio.pause();
        return;
      }
      storyPlaying = false;
      syncStoryPlayButtonUI(false);
      stopStoryPlayback(false);
      showToast('無法播放故事錄音，請再試一次呀！');
      return;
    }
  }

  if (isRequestCancelled()) {
    audio.pause();
    storyPlaying = false;
    syncStoryPlayButtonUI(false);
    return;
  }

  // play() 成功後才設成播放中
  storyPlaying = true;
  syncStoryPlayButtonUI(true);
  startStoryProgressLoop();
}

/* ============================================================
   切到背景或離開頁面時自動停白噪音與故事
   ============================================================ */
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

/* ============================================================
   綁定睡覺頁所有互動：
   白噪音、收藏、播放、進度拖曳、故事書彈窗、手動翻頁
   ============================================================ */
export function bindSleepPage() {
  bindBackgroundAutoStop();
  syncStoryPlayButtonUI(storyPlaying);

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

  // 跨分頁或切換前景時同步故事收藏狀態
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
      closeStorybookModal();
    }
  });

  document.getElementById('btn-manual-story')?.addEventListener('click', () => {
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

