// chat-storage.js：
// 依帳號角色隔離的聊天紀錄與心情紀錄儲存模組（含 localStorage 與 state 遷移備援）

/* ============================================================
   匯入：角色、狀態存取
   ============================================================ */
import { ACCOUNT_ROLE } from './role.js';
import { loadState, saveState } from '../storage.js';

// 模組初始化時載入共用狀態，供首次遷移或目前角色同步使用
const state = loadState();

/* ============================================================
   聊天紀錄：保留期與上下文長度常數
   ============================================================ */
export const CHAT_RETENTION_MS = 10 * 24 * 60 * 60 * 1000; // 聊天紀錄最長保留 10 天（毫秒）
export const CHAT_HISTORY_CONTEXT_LIMIT = 40; // 送往 AI API 的最近對話則數上限

// 組合角色專屬的聊天紀錄 storage key
function getRoleChatStorageKey(role = ACCOUNT_ROLE) {
  return `starry_camp_chat_history_v1_${role}`;
}

// 讀取指定角色的聊天紀錄；若尚無獨立 key 則回退至 state.chatHistory 並遷移寫入
export function getRoleChatHistory(role = ACCOUNT_ROLE) {
  const key = getRoleChatStorageKey(role);
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch (_) {}

  const fallback = Array.isArray(state.chatHistory) ? [...state.chatHistory] : [];
  saveRoleChatHistory(fallback, role);
  return fallback;
}

// 儲存指定角色的聊天紀錄；若為目前登入角色則同步更新 state
export function saveRoleChatHistory(messages, role = ACCOUNT_ROLE) {
  const safeList = Array.isArray(messages) ? messages : [];
  try {
    localStorage.setItem(getRoleChatStorageKey(role), JSON.stringify(safeList));
  } catch (_) {}
  if (role === ACCOUNT_ROLE) {
    state.chatHistory = safeList;
    saveState(state);
  }
  return safeList;
}

/* ============================================================
   心情紀錄存取（依角色分開）
   ============================================================ */
// 組合角色專屬的心情紀錄 storage key
function getRoleMoodLogsStorageKey(role = ACCOUNT_ROLE) {
  return `starry_camp_mood_logs_v1_${role}`;
}

// 讀取指定角色的心情紀錄；若尚無獨立 key 則回退至 state.moodLogs 並遷移寫入
export function getRoleMoodLogs(role = ACCOUNT_ROLE) {
  const key = getRoleMoodLogsStorageKey(role);
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch (_) {}

  const fallback = Array.isArray(state.moodLogs) ? [...state.moodLogs] : [];
  saveRoleMoodLogs(fallback, role);
  return fallback;
}

// 儲存指定角色的心情紀錄；若為目前登入角色則同步更新 state
export function saveRoleMoodLogs(logs, role = ACCOUNT_ROLE) {
  const safeLogs = Array.isArray(logs) ? logs : [];
  try {
    localStorage.setItem(getRoleMoodLogsStorageKey(role), JSON.stringify(safeLogs));
  } catch (_) {}
  if (role === ACCOUNT_ROLE) {
    state.moodLogs = safeLogs;
    saveState(state);
  }
  return safeLogs;
}

// 將最新一筆心情紀錄插入最前方並保存
export function prependRoleMoodLog(entry, role = ACCOUNT_ROLE) {
  const nextLogs = [entry, ...getRoleMoodLogs(role)];
  return saveRoleMoodLogs(nextLogs, role);
}

