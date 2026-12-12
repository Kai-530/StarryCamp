// 本地儲存 + Firebase Firestore 即時同步預留介面
const STORAGE_KEY = 'starry_camp_state_v1';

const DEFAULT_STATE = {
  hearts: 0,
  fullness: 70,
  lastFullnessTickAt: Date.now(),
  unlockedMemories: ['m1', 'm2', 'm3', 'm4'],
  moodLogs: [
    { mood: 'happy', text: '今天打開了星空露營地 ✨', time: '21:15' }
  ],
  customDevReply: '',
  chatHistory: [
    { sender: 'bunny', text: '美莓～\n今天過得還好嗎？ ♡', time: '21:23' },
    { sender: 'puppy', text: '有點累～\n專題好難 QQ', time: '21:25' },
    { sender: 'bunny', text: '辛苦了啦！\n有我在呢～\n不管什麼都可以跟我說 ♡', time: '21:26' }
  ],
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

/**
 * 未來接上 Firebase Firestore 時，只要在這裡填入 firebaseConfig 並呼叫
 * db.collection('mood_logs').add(...) 即可與開發者後台即時雙向同步。
 */
export async function syncMoodToCloud(entry) {
  // 預留 Firebase Firestore 寫入點
  return { ok: true, entry };
}
