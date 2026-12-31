// sleep.js：
// 睡覺頁白噪音控制、故事書翻頁與收藏、故事錄音播放／進度拖曳／SRT 自動翻頁與背景停播

/* ============================================================
   匯入：故事頁文字、音效引擎、Toast 與帳號角色工具
   ============================================================ */
import { STORYBOOK_PAGES } from '../data.js';
import { soundEngine } from '../audio.js';
import {
  getCurrentAccountRole,
  getStoryFavoriteStorageKey,
} from './role.js';
import { showToast } from '../app.js?v=39';

/* ============================================================
   常數：故事錄音路徑、字幕路徑、音量與圖片
   ============================================================ */
const STORY_AUDIO_SRC = './assets/audio/story.mp3?v=2';
const STORY_SUBTITLE_SRC = './assets/audio/story.srt?v=1';
const STORY_AUDIO_VOLUME = 0.3;
const STORY_HEART_FILLED_SRC = './assets/web/06_general/Decoration/Heart filling.webp';
const STORY_HEART_BLANK_SRC = './assets/web/06_general/Decoration/Heart blank.webp';
const STORY_PLAY_ICON_SRC = './assets/web/05_sleep/Play button.webp';
const STORY_PAUSE_ICON_SRC = './assets/web/05_sleep/Pause button.webp';

/* ============================================================
   模組狀態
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
let storySubtitleCues = null;
let storySubtitleLoadPromise = null;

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
   建立／取得故事 Audio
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

  // 音訊時間更新時同步進度條，避免切換分頁後畫面停留在舊進度
  audio.addEventListener('timeupdate', () => {
    if (!storyAudio || storySeeking) return;

    const duration = Number.isFinite(audio.duration) && audio.duration > 0
      ? audio.duration
      : storyDurationSec;

    const current = Math.max(0, audio.currentTime || 0);

    storyDurationSec = duration;
    storyProgressSec = current;

    const ratio = duration > 0
      ? Math.min(1, current / duration)
      : 0;

    renderStoryProgress(ratio, current);
    syncAutoStoryPage(current, duration);
  });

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
    if (storyAutoMode) {
      storyPageIdx = 0;
      renderStoryPage();
    }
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
   讀取並解析 SRT 字幕
   每一段字幕對應 STORYBOOK_PAGES 的同一索引
   ============================================================ */
function parseSrtTime(time) {
  const match = String(time || '').trim().match(
    /^(\d{2}):(\d{2}):(\d{2})[,.](\d{3})$/
  );
  if (!match) return NaN;

  const [, hours, minutes, seconds, milliseconds] = match;
  return (
    Number(hours) * 3600 +
    Number(minutes) * 60 +
    Number(seconds) +
    Number(milliseconds) / 1000
  );
}

async function loadStorySubtitleCues() {
  if (storySubtitleCues) return storySubtitleCues;
  if (storySubtitleLoadPromise) return storySubtitleLoadPromise;

  storySubtitleLoadPromise = (async () => {
    try {
      const response = await fetch(STORY_SUBTITLE_SRC, { cache: 'no-cache' });
      if (!response.ok) {
        throw new Error(`SRT 載入失敗：HTTP ${response.status}`);
      }

      const content = (await response.text())
        .replace(/^\uFEFF/, '')
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n');

      const blocks = content.trim().split(/\n\s*\n/);
      const cues = blocks.map((block) => {
        const lines = block.trim().split('\n');
        const timeIndex = lines.findIndex((line) => line.includes('-->'));
        if (timeIndex < 0) return null;

        const [startText, endText] = lines[timeIndex].split('-->').map((value) => value.trim());
        const start = parseSrtTime(startText);
        const end = parseSrtTime(endText);
        if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;

        return {
          start,
          end,
          text: lines.slice(timeIndex + 1).join('\n').trim()
        };
      }).filter(Boolean).sort((a, b) => a.start - b.start);

      const pages = getCompactStoryPages();
      if (cues.length !== pages.length) {
        console.warn(
          `[StarryCamp] SRT 有 ${cues.length} 段，但 STORYBOOK_PAGES 有 ${pages.length} 頁；暫時改用原本的估算翻頁方式。`
        );
        storySubtitleCues = null;
        return null;
      }

      storySubtitleCues = cues;
      console.info(`[StarryCamp] 已載入 ${cues.length} 段故事字幕。`);
      return cues;
    } catch (error) {
      console.error('[StarryCamp] 故事 SRT 載入失敗：', error);
      storySubtitleCues = null;
      return null;
    } finally {
      storySubtitleLoadPromise = null;
    }
  })();

  return storySubtitleLoadPromise;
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
   更新進度條裁切、圓點位置、時間文字、range value
   ============================================================ */
function renderStoryProgress(ratio, seconds) {
  const safeRatio = Math.max(0, Math.min(1, Number(ratio) || 0));
  const page = document.getElementById('page-sleep');
  const pageStyle = page ? window.getComputedStyle(page) : null;
  const readPercent = (name, fallback) => {
    const value = Number.parseFloat(pageStyle?.getPropertyValue(name));
    return Number.isFinite(value) ? value : fallback;
  };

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
   原本的文字權重估算（SRT 無法載入或段數不符時備援）
   ============================================================ */
function getStorySpreadWeights() {
  const pages = getCompactStoryPages();
  const weights = [];
  const getPageWeight = (text) => {
    const content = String(text || '');
    const punctuationCount = (content.match(/[，。！？；：、…—]/g) || []).length;
    const sentenceEndCount = (content.match(/[。！？…]/g) || []).length;
    return content.length + punctuationCount * 1.8 + sentenceEndCount * 2.4;
  };

  for (let i = 0; i < pages.length; i += 2) {
    weights.push(Math.max(1, getPageWeight(pages[i]) + getPageWeight(pages[i + 1])));
  }
  return weights.length ? weights : [1];
}

/* ============================================================
   依 SRT 開始時間同步故事書跨頁
   每兩段字幕對應目前故事書的一個跨頁（左右頁）
   ============================================================ */
function syncAutoStoryPage(currentTime, duration) {
  if (!storyAutoMode || !duration) return;

  const pages = getCompactStoryPages();
  const spreadCount = Math.max(1, Math.ceil(pages.length / 2));
  let target = 0;

  if (storySubtitleCues && storySubtitleCues.length === pages.length) {
    // 取目前時間之前最後一段已開始的字幕；拖曳也會立即定位到相應跨頁
    let cueIndex = 0;
    for (let i = 0; i < storySubtitleCues.length; i += 1) {
      if (currentTime >= storySubtitleCues[i].start) {
        cueIndex = i;
      } else {
        break;
      }
    }
    target = Math.floor(cueIndex / 2);
  } else {
    const weights = getStorySpreadWeights();
    const total = weights.reduce((sum, value) => sum + value, 0);
    const position = Math.min(1, Math.max(0, currentTime / duration)) * total;
    let sum = 0;
    target = weights.length - 1;
    for (let i = 0; i < weights.length; i += 1) {
      sum += weights[i];
      if (position < sum) {
        target = i;
        break;
      }
    }
  }

  target = Math.max(0, Math.min(spreadCount - 1, target));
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
    audio.currentTime = time;
  } catch (_) {}

  renderStoryProgress(safeRatio, time);
  syncAutoStoryPage(time, duration);
}

/* ============================================================
   等待拖曳定位完成，避免 play() 搶在瀏覽器 seek 前執行
   ============================================================ */
function waitForStorySeek(audio) {
  if (!audio.seeking) return Promise.resolve();
  return new Promise((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timeoutId);
      audio.removeEventListener('seeked', finish);
      resolve();
    };
    const timeoutId = setTimeout(finish, 1500);
    audio.addEventListener('seeked', finish, { once: true });
  });
}

/* ============================================================
   播放／暫停故事錄音
   ============================================================ */
async function togglePlayStory() {
  const audio = ensureStoryAudio();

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

  if (
    Number.isFinite(audio.duration) &&
    audio.duration > 0 &&
    audio.currentTime >= audio.duration
  ) {
    pendingSeekRatio = null;
    audio.currentTime = 0;
    storyProgressSec = 0;
    if (storyAutoMode) {
      storyPageIdx = 0;
      renderStoryPage();
    }
  } else if (pendingSeekRatio !== null) {
    seekStoryToRatio(pendingSeekRatio);
  }

  window.speechSynthesis?.cancel();
  await waitForStorySeek(audio);
  if (isRequestCancelled()) return;

  try {
    await audio.play();
  } catch (_) {
    if (isRequestCancelled()) {
      audio.pause();
      return;
    }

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
    if (document.hidden) handleLeaveApp();
  });

  window.addEventListener('sleep-page-hidden', stopWhiteNoiseAndSyncUI);
  window.addEventListener('pagehide', handleLeaveApp);
}

/* ============================================================
   綁定睡覺頁所有互動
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
  window.addEventListener('sleep-page-shown', () => {
  // 以音訊真實播放位置為準，不使用舊的 storyProgressSec
  if (storyAudio) {
    const current = Math.max(0, storyAudio.currentTime || 0);
    const duration = Number.isFinite(storyAudio.duration) && storyAudio.duration > 0
      ? storyAudio.duration
      : storyDurationSec;

    storyProgressSec = current;
    storyDurationSec = duration;

    const ratio = duration > 0 ? current / duration : 0;

    renderStoryProgress(ratio, current);
    syncAutoStoryPage(current, duration);
  } else {
    initStoryProgressUI();
  }

  // 如果錄音仍在播放，確保進度更新迴圈有啟動
  if (storyPlaying && storyAudio && !storyAudio.paused) {
    startStoryProgressLoop();
  }
});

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
      if (!storySeeking) return;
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
    await loadStorySubtitleCues();

    storyAutoMode = true;
    storyPageIdx = 0;
    renderStoryPage();
    storybookModal?.classList.add('is-auto-mode');
    storybookModal?.classList.remove('hidden');

    if (!storyPlaying) {
      // 若錄音已停在中途，依目前播放位置顯示對應故事跨頁
      const current = storyAudio?.currentTime || 0;
      syncAutoStoryPage(current, storyAudio?.duration || storyDurationSec || 0);
      await togglePlayStory();
    } else {
      syncAutoStoryPage(storyAudio?.currentTime || 0, storyAudio?.duration || storyDurationSec);
    }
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
      storyPageIdx -= 1;
      renderStoryPage();
    }
  });

  document.getElementById('btn-story-next')?.addEventListener('click', () => {
    if (storyAutoMode) return;
    const spreadCount = Math.max(1, Math.ceil(getCompactStoryPages().length / 2));
    if (storyPageIdx < spreadCount - 1) {
      storyPageIdx += 1;
      renderStoryPage();
    }
  });
}
