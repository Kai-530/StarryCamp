// 本地儲存狀態管理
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
  candlesBlown: false,
  puzzleSolved: false
};

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    const merged = { ...structuredClone(DEFAULT_STATE), ...parsed };
    if (typeof merged.hearts !== 'number' || Number.isNaN(merged.hearts)) {
      merged.hearts = DEFAULT_STATE.hearts;
    }
    return merged;
  } catch (_) {
    return structuredClone(DEFAULT_STATE);
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (_) {}
}