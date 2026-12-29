// food.js：
// 吃飯頁菜單渲染、拖曳餵食與嘴巴熱點判定、餵食動畫鎖定、飽足度台詞與紀錄儲存

/* ============================================================
   匯入：食物資料、帳號角色、飽足度規則、愛心、Toast、時間同步
   ============================================================ */
import { FOOD_ITEMS } from '../data.js';
import { ACCOUNT_ROLE } from './role.js';
import {
  FULLNESS_RULES,
  addHearts,
  calculateAndApplyFeedFullness,
  getRoleFullnessData,
  syncFullnessByElapsedTime,
} from './economy.js';
import { showToast } from '../app.js?v=37';

/* ============================================================
   常數：閉嘴／張嘴圖、餵食動畫時長、拖曳食物圖 fallback
   ============================================================ */
const CLOSED_MOUTH_IMG = './assets/web/06_general/Action/04_meal/Normal.webp';
const OPEN_MOUTH_IMG = './assets/web/06_general/Action/04_meal/Normal-eat.webp';
const FEED_IMAGE_DURATION_MS = 2200; // 餵食後鎖定按鈕並顯示餵食圖的毫秒數

// 拖曳替身（ghost）備援圖表，依食物名稱對應
const DRAG_FOOD_IMAGES = {
  '卡布奇諾': './assets/web/04_meal/Cappuccino.webp',
  '焦糖布丁': './assets/web/04_meal/Caramel pudding.webp',
  '蜂蜜牛奶': './assets/web/04_meal/Honey milk.webp',
  '草莓蛋糕': './assets/web/04_meal/Strawberry cake.webp',
  '提拉米蘇': './assets/web/04_meal/Tiramisu.webp',
  '燒心之水': './assets/web/04_meal/Water.webp',
};

/* ============================================================
   模組狀態：餵食圖重置 timer、食物按鈕鎖定旗標
   ============================================================ */
let eatImageResetTimer = null;
let isFoodActionLocked = false;

/* ============================================================
   鎖定／解鎖所有食物按鈕（餵食動畫期間）
   ============================================================ */
function setFoodButtonsLocked(locked) {
  isFoodActionLocked = Boolean(locked);
  const buttons = document.querySelectorAll('#food-menu-grid .svg-food-drag-item');
  buttons.forEach((btn) => {
    btn.disabled = isFoodActionLocked;
    btn.classList.toggle('is-food-locked', isFoodActionLocked);
  });
}

/* ============================================================
   渲染菜單：依 FOOD_ITEMS 產生按鈕底圖、可拖曳食物、名稱標籤
   ============================================================ */
export function renderFoodMenu() {
  const grid = document.getElementById('food-menu-grid');
  if (!grid) return;
  grid.innerHTML = '';

  FOOD_ITEMS.forEach((item) => {
    const btnPos = item.btn;
    const iconPos = item.icon;

    // 食物按鈕底圖（依設計稿矩陣做透視／傾斜對齊）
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

    // 可拖曳食物按鈕
    const btn = document.createElement('button');
    btn.className = 'svg-el svg-food-drag-item';
    btn.type = 'button';
    btn.disabled = isFoodActionLocked;
    btn.classList.toggle('is-food-locked', isFoodActionLocked);
    btn.style.left = iconPos.left;
    btn.style.top = iconPos.top;
    btn.style.width = iconPos.width;
    btn.style.height = iconPos.height;
    btn.innerHTML = `<img src="${item.img}" alt="${item.name}" />`;
    btn.addEventListener('pointerdown', (e) => startFoodDrag(e, item));
    grid.appendChild(btn);

    // 食物名稱標籤（對齊按鈕下方並微傾）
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

/* ============================================================
   取得拖曳時要顯示的食物圖：
   優先 item.dragImg → DRAG_FOOD_IMAGES[name] → item.img
   ============================================================ */
function getDragFoodImage(item) {
  return item?.dragImg || DRAG_FOOD_IMAGES[item?.name] || item?.img;
}

/* ============================================================
   切換吃飯頁角色圖（閉嘴／張嘴／餵食動畫）
   ============================================================ */
function setEatCharacterVisual(src) {
  const charImg = document.getElementById('eat-chars-img');
  if (!charImg || !src) return;

  // 停用過渡與舊動畫 class，避免切圖時殘留透明或影格
  charImg.style.transition = 'none';
  charImg.style.opacity = '1';
  charImg.classList.remove('is-feeding-gif');
  charImg.src = src;
}

/* ============================================================
   回到閉嘴狀態、解鎖食物按鈕
   ============================================================ */
function backToClosedMouth() {
  if (eatImageResetTimer) {
    clearTimeout(eatImageResetTimer);
    eatImageResetTimer = null;
  }
  setEatCharacterVisual(CLOSED_MOUTH_IMG);
  setFoodButtonsLocked(false);
}

/* ============================================================
   切到餵食圖並鎖定按鈕，計時後自動回到閉嘴
   ============================================================ */
function switchToFeedingImageAndLock(item) {
  const feedImgSrc = item?.actionImg || OPEN_MOUTH_IMG;

  if (eatImageResetTimer) {
    clearTimeout(eatImageResetTimer);
    eatImageResetTimer = null;
  }

  setFoodButtonsLocked(true);
  setEatCharacterVisual(feedImgSrc);

  eatImageResetTimer = setTimeout(() => {
    backToClosedMouth();
  }, FEED_IMAGE_DURATION_MS);
}

/* ============================================================
   判斷拖曳位置是否命中狗狗嘴巴熱點（含 padding）
   ============================================================ */
function isHitMouth(clientX, clientY, mouth, padding) {
  const rect = mouth.getBoundingClientRect();
  return (
    clientX >= rect.left - padding &&
    clientX <= rect.right + padding &&
    clientY >= rect.top - padding &&
    clientY <= rect.bottom + padding
  );
}

/* ============================================================
   開始拖曳食物：建立 ghost、監聽 pointermove / pointerup
   ============================================================ */
function startFoodDrag(e, item) {
  const isIOSStandalone = window.navigator.standalone === true;
  const isIOSWebKit = Boolean(window.CSS?.supports?.('(-webkit-touch-callout: none)'));
  const isIOSMode = isIOSWebKit || isIOSStandalone;
  if (isFoodActionLocked) {
    e.preventDefault();
    return;
  }

  e.preventDefault();
  if (isIOSMode) e.stopPropagation();
  const ghost = document.getElementById('drag-ghost');
  const mouth = document.getElementById('puppy-mouth-target');
  if (!ghost || !mouth) return;

  if (eatImageResetTimer) {
    clearTimeout(eatImageResetTimer);
    eatImageResetTimer = null;
  }
  setEatCharacterVisual(OPEN_MOUTH_IMG);

  const dragImgSrc = getDragFoodImage(item);
  ghost.innerHTML = `<img src="${dragImgSrc}" alt="${item.name}" />`;
  ghost.classList.remove('hidden');
  if (isIOSMode) document.body.classList.add('is-dragging');
  moveGhost(e.clientX, e.clientY);

  const onMove = (ev) => {
    if (isIOSMode) ev.preventDefault();
    moveGhost(ev.clientX, ev.clientY);
    // 拖曳中放寬 24px 容錯，讓使用者更容易看到嘴巴高亮回饋
    const hit = isHitMouth(ev.clientX, ev.clientY, mouth, 24);
    mouth.classList.toggle('highlight', hit);
  };

  const onUp = (ev) => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    if (isIOSMode) document.body.classList.remove('is-dragging');
    ghost.classList.add('hidden');
    mouth.classList.remove('highlight');

    // 放開時給予 30px 容錯判定是否成功餵食
    const hit = isHitMouth(ev.clientX, ev.clientY, mouth, 30);
    if (hit) {
      const fed = feedPuppy(item);
      if (fed) {
        switchToFeedingImageAndLock(item);
      } else {
        backToClosedMouth();
      }
    } else {
      backToClosedMouth();
    }
  };

  const onCancel = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    if (isIOSMode) document.body.classList.remove('is-dragging');
    ghost.classList.add('hidden');
    mouth.classList.remove('highlight');
    backToClosedMouth();
  };

  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
}

/* ============================================================
   移動拖曳 ghost 到指標位置
   ============================================================ */
function moveGhost(x, y) {
  const ghost = document.getElementById('drag-ghost');
  if (!ghost) return;
  ghost.style.left = `${x}px`;
  ghost.style.top = `${y}px`;
}

/* ============================================================
   依飽足度回傳狗狗台詞
   ============================================================ */
function getPuppyQuoteByFullness(fullness) {
  const val = Number(fullness) || 0;
  if (val < 30) {
    return '肚子好餓呀！\n餵我嘛餵我嘛～';
  }
  if (val < 70) {
    return '還是好餓呀！\n我還要吃嘛～';
  }
  if (val < 100) {
    return '耶耶耶！\n好吃好吃～';
  }
  return '肚子好撐呀！\n吃不下拉！';
}

/* ============================================================
   渲染狗狗台詞氣泡（依飽足度）
   ============================================================ */
export function renderPuppyEatQuoteByFullness(fullness = getRoleFullnessData().fullness) {
  const quoteEl = document.getElementById('puppy-eat-quote');
  if (!quoteEl) return;

  const raw = getPuppyQuoteByFullness(fullness);
  if (raw.includes('\n')) {
    const [line1, line2] = raw.split('\n');
    quoteEl.innerHTML = `${line1.slice(0, 6)}<br>${(line2 || '').slice(0, 6)}`;
  } else {
    quoteEl.textContent = raw.slice(0, 12);
  }
}

/* ============================================================
   餵食鎖：防止 250ms 內重複觸發
   ============================================================ */
let isFeedingLock = false;

/* ============================================================
   餵食邏輯：檢查飽足度、寫入紀錄、加愛心、更新台詞
   ============================================================ */
function feedPuppy(item) {
  if (isFeedingLock || isFoodActionLocked) return false;
  isFeedingLock = true;
  setTimeout(() => {
    isFeedingLock = false;
  }, 250);

  // 先依經過時間補扣飽足度，避免離線／背景久放後誤判已滿
  syncFullnessByElapsedTime();
  const currentFullness = getRoleFullnessData().fullness;

  if (currentFullness >= FULLNESS_RULES.maxValue) {
    const quoteEl = document.getElementById('puppy-eat-quote');
    if (quoteEl) {
      quoteEl.innerHTML = '我已經吃飽啦！<br>不可以再餵我拉';
    }
    showToast('好飽呀！等肚子餓一點再餵食哦 ♡');
    return false;
  }

  // 1. 飽食度獨立計算
  const nextFullness = calculateAndApplyFeedFullness(item.fullness);

  // 2. 餵食紀錄只寫入與渲染一次（保留最新 3 筆）
  const logText = `${item.name} + ${item.hearts} 愛心 ♡`;
  const nextLogs = [logText, ...getFeedLogs()].slice(0, 3);
  saveRoleFeedLogs(nextLogs);
  renderFeedLogs();

  // 3. 愛心獨立計算
  addHearts(item.hearts);
  showToast(`好吃好吃！+ ${item.hearts} 愛心 ♡`);

  // 4. 依目前飽足感數值更新氣泡字
  renderPuppyEatQuoteByFullness(nextFullness);

  const chew = document.getElementById('chew-effect');
  if (chew) {
    chew.classList.remove('hidden');
    setTimeout(() => chew.classList.add('hidden'), 1000);
  }

  return true;
}

/* ============================================================
   餵食紀錄：三格 slot 與 localStorage key（依角色分開）
   ============================================================ */
const FEED_LOG_SLOTS = ['feed-log-1', 'feed-log-2', 'feed-log-3'];
const FEED_LOGS_STORAGE_PREFIX = 'starry_camp_feed_logs_v1';

// 組合角色專屬的餵食紀錄 storage key
function getRoleFeedLogsStorageKey() {
  const role = typeof ACCOUNT_ROLE === 'string' && ACCOUNT_ROLE ? ACCOUNT_ROLE : 'user';
  return `${FEED_LOGS_STORAGE_PREFIX}_${role}`;
}

// 讀取目前角色最多 3 筆餵食紀錄
function getFeedLogs() {
  try {
    const raw = JSON.parse(localStorage.getItem(getRoleFeedLogsStorageKey()) || '[]');
    if (Array.isArray(raw)) {
      return raw.slice(0, 3);
    }
  } catch (_) {}
  return [];
}

// 儲存目前角色最多 3 筆餵食紀錄
function saveRoleFeedLogs(logs) {
  try {
    localStorage.setItem(getRoleFeedLogsStorageKey(), JSON.stringify(logs.slice(0, 3)));
  } catch (_) {}
}

/* ============================================================
   渲染三格餵食紀錄
   ============================================================ */
export function renderFeedLogs() {
  const logs = getFeedLogs();
  FEED_LOG_SLOTS.forEach((id, idx) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = logs[idx] || '';
  });
}
