// economy.js：
// 依帳號角色隔離的愛心與飽足度存取、UI 渲染與時間衰減輪詢

/* ============================================================
   匯入：角色、狀態存取、回憶重繪、飽足度台詞
   ============================================================ */
import { ACCOUNT_ROLE } from './role.js';
import { loadState, saveState } from '../storage.js';
import { renderMemories } from './memories.js';
import { renderPuppyEatQuoteByFullness } from './food.js';

// 模組初始化時載入共用狀態，供首次遷移或目前角色同步使用
const state = loadState();

/* ============================================================
   1. 愛心規則與存取（依 ACCOUNT_ROLE 分開）
   ============================================================ */
export const HEART_RULES = {
  initialResetValue: 0,
  campTapReward: 5,
  moodSubmitReward: 15,
  chatReplyReward: 5,
  midnightStartHour: 0,
  midnightEndHour: 5,
  midnightSendCost: 50,
  midnightErrorBonus: 10,
};

// 組合角色專屬的愛心 storage key
function getRoleHeartsStorageKey(role = ACCOUNT_ROLE) {
  return `starry_camp_hearts_v1_${role}`;
}

// 讀取目前角色愛心；尚無獨立 key 時以 state.hearts 做首次遷移
export function getRoleHearts(role = ACCOUNT_ROLE) {
  const key = getRoleHeartsStorageKey(role);
  const raw = localStorage.getItem(key);

  if (raw === null) {
    const fallback = Number(state.hearts);
    const initialHearts = Number.isFinite(fallback) ? fallback : HEART_RULES.initialResetValue;
    setRoleHearts(initialHearts, role);
    return initialHearts;
  }

  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : HEART_RULES.initialResetValue;
}

// 寫入愛心（下限 0、取整數），並於操作目前角色時同步回寫 state
function setRoleHearts(nextHearts, role = ACCOUNT_ROLE) {
  const safeHearts = Math.max(0, Math.floor(Number(nextHearts) || 0));
  try {
    localStorage.setItem(getRoleHeartsStorageKey(role), String(safeHearts));
  } catch (_) {}
  if (role === ACCOUNT_ROLE) {
    state.hearts = safeHearts;
    saveState(state);
  }
  return safeHearts;
}

// 套用愛心增減並刷新愛心 HUD 與回憶簿解鎖／顯示狀態
function calculateAndApplyHearts(delta, role = ACCOUNT_ROLE) {
  const current = getRoleHearts(role);
  const next = setRoleHearts(current + Number(delta || 0), role);
  renderHeartsUI(next);
  renderMemories();
  return next;
}

// 更新露營地與吃飯頁的愛心數字顯示
export function renderHeartsUI(heartsValue = getRoleHearts()) {
  const formatted = Number(heartsValue || 0).toLocaleString();
  const heartsEl = document.getElementById('stat-hearts');
  const eatHeartsEl = document.getElementById('eat-hearts');
  if (heartsEl) heartsEl.textContent = formatted;
  if (eatHeartsEl) eatHeartsEl.textContent = formatted;
}

// 對外增減愛心入口
export function addHearts(amount) {
  return calculateAndApplyHearts(amount);
}

// 一次性歷史重置旗標：避免舊版愛心殘留
if (!localStorage.getItem('starry_camp_hearts_reset_v1')) {
  setRoleHearts(HEART_RULES.initialResetValue, ACCOUNT_ROLE);
  localStorage.setItem('starry_camp_hearts_reset_v1', '1');
}

/* ============================================================
   2. 飽足度規則與存取（依 ACCOUNT_ROLE 分開）
   ============================================================ */
export const FULLNESS_RULES = {
  defaultValue: 70,
  minValue: 0,
  maxValue: 100,
  hungerThresholdPercent: 30,
  decayIntervalMs: 12 * 60 * 1000,
  decayAmount: 1,
  decayCheckIntervalMs: 30 * 1000,
};

let fullnessDecayTimer = null;

// 組合角色專屬的飽足度 storage key
function getRoleFullnessStorageKey(role = ACCOUNT_ROLE) {
  return `starry_camp_fullness_v1_${role}`;
}

// 讀取飽足度與上次扣減時間戳；無紀錄時以 state 或預設值初始化
export function getRoleFullnessData(role = ACCOUNT_ROLE, now = Date.now()) {
  const key = getRoleFullnessStorageKey(role);
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || 'null');
    if (parsed && typeof parsed === 'object') {
      const fullnessVal = Number(parsed.fullness);
      const tickVal = Number(parsed.lastFullnessTickAt);
      return {
        fullness: Number.isFinite(fullnessVal)
          ? Math.min(FULLNESS_RULES.maxValue, Math.max(FULLNESS_RULES.minValue, fullnessVal))
          : FULLNESS_RULES.defaultValue,
        lastFullnessTickAt: Number.isFinite(tickVal) && tickVal > 0 ? tickVal : now,
      };
    }
  } catch (_) {}

  const fallbackFullness = Number(state.fullness);
  const fallbackTick = Number(state.lastFullnessTickAt);
  const initialData = {
    fullness: Number.isFinite(fallbackFullness)
      ? Math.min(FULLNESS_RULES.maxValue, Math.max(FULLNESS_RULES.minValue, fallbackFullness))
      : FULLNESS_RULES.defaultValue,
    lastFullnessTickAt: Number.isFinite(fallbackTick) && fallbackTick > 0 ? fallbackTick : now,
  };
  saveRoleFullnessData(initialData, role);
  return initialData;
}

// 儲存飽足度與時間戳，並同步目前角色至 state
function saveRoleFullnessData(data, role = ACCOUNT_ROLE) {
  const cleanData = {
    fullness: Math.min(
      FULLNESS_RULES.maxValue,
      Math.max(FULLNESS_RULES.minValue, Number(data?.fullness) || 0)
    ),
    lastFullnessTickAt: Number(data?.lastFullnessTickAt) || Date.now(),
  };
  try {
    localStorage.setItem(getRoleFullnessStorageKey(role), JSON.stringify(cleanData));
  } catch (_) {}
  if (role === ACCOUNT_ROLE) {
    state.fullness = cleanData.fullness;
    state.lastFullnessTickAt = cleanData.lastFullnessTickAt;
    saveState(state);
  }
  return cleanData;
}

// 依經過時間步進計算飽足度衰減（支援離線／背景回來後一次補扣多步）
export function syncFullnessByElapsedTime(now = Date.now(), role = ACCOUNT_ROLE) {
  const currentData = getRoleFullnessData(role, now);
  const elapsed = now - currentData.lastFullnessTickAt;
  if (elapsed < FULLNESS_RULES.decayIntervalMs) {
    return false;
  }

  const steps = Math.floor(elapsed / FULLNESS_RULES.decayIntervalMs);
  const nextTickAt = currentData.lastFullnessTickAt + steps * FULLNESS_RULES.decayIntervalMs;
  const nextFullness = Math.max(
    FULLNESS_RULES.minValue,
    currentData.fullness - steps * FULLNESS_RULES.decayAmount
  );

  const changed = nextFullness !== currentData.fullness;
  saveRoleFullnessData(
    { fullness: nextFullness, lastFullnessTickAt: nextTickAt },
    role
  );
  return changed;
}

// 餵食後更新飽足度、重設衰減計時起點並刷新 UI
export function calculateAndApplyFeedFullness(addAmount, now = Date.now(), role = ACCOUNT_ROLE) {
  const currentData = getRoleFullnessData(role, now);
  const nextFullness = Math.min(
    FULLNESS_RULES.maxValue,
    Math.max(FULLNESS_RULES.minValue, currentData.fullness + Number(addAmount || 0))
  );
  const saved = saveRoleFullnessData(
    { fullness: nextFullness, lastFullnessTickAt: now },
    role
  );
  renderFullnessUI(saved.fullness);
  return saved.fullness;
}

// 同步飽足度數值、飢餓狀態 class、外框／長條圖與裁切寬度、狗狗台詞
export function renderFullnessUI(fullnessValue = getRoleFullnessData().fullness) {
  const clampedFullness = Math.min(
    FULLNESS_RULES.maxValue,
    Math.max(FULLNESS_RULES.minValue, Number(fullnessValue) || 0)
  );
  const isHungry = clampedFullness < FULLNESS_RULES.hungerThresholdPercent;

  const fullnessEl = document.getElementById('stat-fullness');
  if (fullnessEl) fullnessEl.textContent = clampedFullness;

  const eatPage = document.getElementById('page-eat');
  eatPage?.classList.toggle('is-hungry', isHungry);

  const frameImg = document.getElementById('eat-fullness-frame-img');
  if (frameImg) {
    const targetFrameSrc = isHungry
      ? './assets/web/04_meal/Hungry frame.webp'
      : './assets/web/04_meal/Full frame.webp';
    if (!frameImg.getAttribute('src')?.endsWith(targetFrameSrc.replace('./', ''))) {
      frameImg.src = targetFrameSrc;
    }
  }

  const barImg = document.getElementById('eat-fullness-bar-img');
  if (barImg) {
    const targetBarSrc = isHungry
      ? './assets/web/04_meal/Satiety value_hunger.webp'
      : './assets/web/04_meal/Satiety value_fullness.webp';
    if (!barImg.getAttribute('src')?.endsWith(targetBarSrc.replace('./', ''))) {
      barImg.src = targetBarSrc;
    }
  }

  const fullnessClip = document.getElementById('fullness-bar-clip');
  if (fullnessClip) {
    // 依飽足度百分比映射到裁切條滿格寬度（25.60%）
    fullnessClip.style.width = `${(clampedFullness / 100) * 25.60}%`;
  }

  renderPuppyEatQuoteByFullness(clampedFullness);
}

// 啟動飽足度衰減輪詢，並在切回前景或聚焦時立即補同步
export function startFullnessDecayLoop() {
  if (fullnessDecayTimer) clearInterval(fullnessDecayTimer);

  if (syncFullnessByElapsedTime()) {
    renderFullnessUI();
  }

  fullnessDecayTimer = setInterval(() => {
    if (syncFullnessByElapsedTime()) {
      renderFullnessUI();
    }
  }, FULLNESS_RULES.decayCheckIntervalMs);

  const onVisibleOrFocus = () => {
    if (document.visibilityState === 'visible' && syncFullnessByElapsedTime()) {
      renderFullnessUI();
    }
  };
  document.addEventListener('visibilitychange', onVisibleOrFocus);
  window.addEventListener('focus', onVisibleOrFocus);
}

