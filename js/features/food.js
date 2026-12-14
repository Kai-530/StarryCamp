// Food menu rendering, drag-and-drop feeding, and meal history.
import { BIRTHDAY_CAKES, FOOD_ITEMS } from '../data.js';
import {
  ACCOUNT_ROLE,
  FULLNESS_RULES,
  addHearts,
  calculateAndApplyFeedFullness,
  getRoleFullnessData,
  isBirthdayActive,
  showToast,
  syncFullnessByElapsedTime,
} from '../app.js?v=21';

// Render the standard menu or birthday menu using the shared food layout.
export function renderFoodMenu() {
  const grid = document.getElementById('food-menu-grid');
  if (!grid) return;
  grid.innerHTML = '';
  const items = isBirthdayActive() ? BIRTHDAY_CAKES : FOOD_ITEMS;

  items.forEach((item, idx) => {
    const slot = FOOD_ITEMS[idx] || FOOD_ITEMS[0];
    const btnPos = item.btn || slot.btn;
    const iconPos = item.icon || slot.icon;

    const btnBg = document.createElement('img');
    btnBg.src = './assets/web/04_meal/Food button.webp';
    btnBg.alt = '';
    btnBg.className = 'svg-el svg-img svg-food-btn-bg';
    btnBg.style.left = btnPos.left;
    btnBg.style.top = btnPos.top;
    btnBg.style.width = '14.48%';
    btnBg.style.height = '5.56%';
    btnBg.style.transform = 'matrix(0.99779505,-0.06637045,0.0828248,0.99656412,0,0)';
    btnBg.style.transformOrigin = '0 0';
    grid.appendChild(btnBg);

    const btn = document.createElement('button');
    btn.className = 'svg-el svg-food-drag-item';
    btn.type = 'button';
    btn.title = item.name;
    btn.style.left = iconPos.left;
    btn.style.top = iconPos.top;
    btn.style.width = iconPos.width;
    btn.style.height = iconPos.height;
    btn.innerHTML = `<img src="${item.img}" alt="${item.name}" />`;
    btn.addEventListener('pointerdown', (e) => startFoodDrag(e, item));
    grid.appendChild(btn);

    const label = document.createElement('div');
    label.className = 'svg-el food-name-label';
    label.textContent = item.name;
    label.style.left = btnPos.left;
    label.style.top = `calc(${btnPos.top} + 5.7%)`;
    label.style.width = '14.48%';
    label.style.transform = 'rotate(-3.8deg)';
    label.style.transformOrigin = '0 0';
    grid.appendChild(label);
  });
}

const CLOSED_MOUTH_IMG = './assets/web/06_general/Action/04_meal/Normal.webp';
const OPEN_MOUTH_IMG = './assets/web/06_general/Action/04_meal/Normal-eat.webp';

const DRAG_FOOD_IMAGES = {
  '卡布奇諾': './assets/web/04_meal/Cappuccino.webp',
  '焦糖布丁': './assets/web/04_meal/Caramel pudding.webp',
  '蜂蜜牛奶': './assets/web/04_meal/Honey milk.webp',
  '草莓蛋糕': './assets/web/04_meal/Strawberry cake.webp',
  '提拉米蘇': './assets/web/04_meal/Tiramisu.webp',
  '燒心之水': './assets/web/04_meal/Water.webp',
};

function getDragFoodImage(item) {
  return item?.dragImg || DRAG_FOOD_IMAGES[item?.name] || item?.img;
}

function setEatCharacterVisual(src) {
  const charImg = document.getElementById('eat-chars-img');
  if (!charImg || !src) return;
  charImg.style.opacity = '1';
  charImg.src = src;
}

function backToClosedMouth() {
  setEatCharacterVisual(CLOSED_MOUTH_IMG);
}

function isHitMouth(clientX, clientY, mouth, padding) {
  const rect = mouth.getBoundingClientRect();
  return (
    clientX >= rect.left - padding &&
    clientX <= rect.right + padding &&
    clientY >= rect.top - padding &&
    clientY <= rect.bottom + padding
  );
}

function startFoodDrag(e, item) {
  if (isFeedingLock) return;
  e.preventDefault();
  const ghost = document.getElementById('drag-ghost');
  const mouth = document.getElementById('puppy-mouth-target');
  if (!ghost || !mouth) return;

  if (eatGifResetTimer) {
    clearTimeout(eatGifResetTimer);
    eatGifResetTimer = null;
  }
  setEatCharacterVisual(OPEN_MOUTH_IMG, { isFeedingGif: false, restartGif: false });

  const dragImgSrc = getDragFoodImage(item);
  ghost.innerHTML = `<img src="${dragImgSrc}" alt="${item.name}" />`;
  ghost.classList.remove('hidden');
  moveGhost(e.clientX, e.clientY);

  const onMove = (ev) => {
    moveGhost(ev.clientX, ev.clientY);
    const hit = isHitMouth(ev.clientX, ev.clientY, mouth, 24);
    mouth.classList.toggle('highlight', hit);
  };

  const onUp = (ev) => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    ghost.classList.add('hidden');
    mouth.classList.remove('highlight');

    const hit = isHitMouth(ev.clientX, ev.clientY, mouth, 30);
    if (hit) {
      if (feedPuppy(item)) {
        playFeedingImageAndUnlock(item);
      } else {
        backToClosedMouth();
      }
    } else {
      backToClosedMouth();
    }
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}

function moveGhost(x, y) {
  const ghost = document.getElementById('drag-ghost');
  if (!ghost) return;
  ghost.style.left = `${x}px`;
  ghost.style.top = `${y}px`;
}

let isFeedingLock = false;
let feedingUnlockTimer = null;

function playFeedingImageAndUnlock(item) {
  const charImg = document.getElementById('eat-chars-img');
  const actionSrc = item?.actionImg || item?.img || CLOSED_MOUTH_IMG;
  if (!charImg) {
    isFeedingLock = false;
    return;
  }

  clearTimeout(feedingUnlockTimer);
  isFeedingLock = true;
  charImg.onload = () => {
    charImg.onload = null;
    clearTimeout(feedingUnlockTimer);
    // 留一小段時間讓切換後的餵食圖片完整呈現，再恢復待機圖。
    feedingUnlockTimer = setTimeout(() => {
      backToClosedMouth();
      isFeedingLock = false;
    }, 900);
  };
  charImg.onerror = () => {
    charImg.onload = null;
    charImg.onerror = null;
    clearTimeout(feedingUnlockTimer);
    backToClosedMouth();
    isFeedingLock = false;
  };
  charImg.src = actionSrc;

  // 若瀏覽器快取圖片而沒有觸發 load，仍可避免永久鎖住。
  feedingUnlockTimer = setTimeout(() => {
    if (isFeedingLock) {
      charImg.onload = null;
      charImg.onerror = null;
      backToClosedMouth();
      isFeedingLock = false;
    }
  }, 3500);
}

function feedPuppy(item) {
  if (isFeedingLock) return false;
  isFeedingLock = true;

  syncFullnessByElapsedTime();
  const currentFullness = getRoleFullnessData().fullness;

  if (currentFullness >= FULLNESS_RULES.maxValue) {
    const quoteEl = document.getElementById('puppy-eat-quote');
    if (quoteEl) {
      quoteEl.innerHTML = '我已經吃飽啦！<br>不可以再餵我拉';
    }
    showToast('好飽呀！等肚子餓一點再餵食哦 ♡');
    isFeedingLock = false;
    return false;
  }

  // 1. 飽食度獨立計算
  calculateAndApplyFeedFullness(item.fullness);

  // 2. 餵食紀錄只寫入與渲染一次
  const logText = ` ${item.name} + ${item.hearts} 愛心 ♡ `;
  const nextLogs = [logText, ...getFeedLogs()].slice(0, 3);
  saveRoleFeedLogs(nextLogs);
  renderFeedLogs();

  // 3. 愛心獨立計算
  addHearts(item.hearts);

  const chew = document.getElementById('chew-effect');
  if (chew) {
    chew.classList.remove('hidden');
    setTimeout(() => chew.classList.add('hidden'), 1000);
  }
  return true;
}

// Read and render the current account's recent feeding history.
const FEED_LOG_SLOTS = ['feed-log-1', 'feed-log-2', 'feed-log-3'];
const FEED_LOGS_STORAGE_PREFIX = 'starry_camp_feed_logs_v1';

function getRoleFeedLogsStorageKey() {
  const role = typeof ACCOUNT_ROLE === 'string' && ACCOUNT_ROLE ? ACCOUNT_ROLE : 'user';
  return `${FEED_LOGS_STORAGE_PREFIX}_${role}`;
}

function getFeedLogs() {
  try {
    const raw = JSON.parse(localStorage.getItem(getRoleFeedLogsStorageKey()) || '[]');
    if (Array.isArray(raw)) {
      return raw.slice(0, 3);
    }
  } catch (_) {}
  return [];
}

function saveRoleFeedLogs(logs) {
  try {
    localStorage.setItem(getRoleFeedLogsStorageKey(), JSON.stringify(logs.slice(0, 3)));
  } catch (_) {}
}

export function renderFeedLogs() {
  const logs = getFeedLogs();
  FEED_LOG_SLOTS.forEach((id, idx) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = logs[idx] || '';
  });
}
