// storage.js：
// 全站 localStorage 狀態讀寫、預設欄位補齊與例外安全保護

// 本地儲存狀態管理

/* ============================================================
   localStorage key 與預設狀態
   ============================================================ */
const STORAGE_KEY = 'starry_camp_state_v1';

const DEFAULT_STATE = {
  hearts: 0,
  fullness: 70,
  lastFullnessTickAt: Date.now(),
  unlockedMemories: ['m1', 'm2', 'm3', 'm4'],
  moodLogs: [],
  customDevReply: '',
  chatHistory: [],
  foundStars: [],
};

/* ============================================================
   讀取狀態：
   - 沒有存檔 → 回傳預設狀態（deep clone）
   - 有存檔 → 與預設合併（補上缺的欄位）
   - hearts 不是數字 → 補回預設值
   - 解析失敗 → 回傳預設狀態
   ============================================================ */
export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    const merged = { ...structuredClone(DEFAULT_STATE), ...parsed };
    // 避免舊存檔或手動編輯導致 hearts 變成 NaN / 非數值
    if (typeof merged.hearts !== 'number' || Number.isNaN(merged.hearts)) {
      merged.hearts = DEFAULT_STATE.hearts;
    }
    return merged;
  } catch (_) {
    return structuredClone(DEFAULT_STATE);
  }
}

/* ============================================================
   寫入狀態（失敗時靜默忽略）
   ============================================================ */
export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (_) {}
}
