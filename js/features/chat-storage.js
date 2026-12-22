// Role-based chat history and mood log storage.

/* ============================================================
   匯入：角色、狀態存取
   ============================================================ */
import { ACCOUNT_ROLE } from './role.js';
import { loadState, saveState } from '../storage.js';

const state = loadState();

/* ============================================================
   聊天紀錄：保留期與上下文長度常數
   ============================================================ */
export const CHAT_RETENTION_MS = 10 * 24 * 60 * 60 * 1000;
export const CHAT_HISTORY_CONTEXT_LIMIT = 40;

function getRoleChatStorageKey(role = ACCOUNT_ROLE) {
  return `starry_camp_chat_history_v1_${role}`;
}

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
function getRoleMoodLogsStorageKey(role = ACCOUNT_ROLE) {
  return `starry_camp_mood_logs_v1_${role}`;
}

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

export function prependRoleMoodLog(entry, role = ACCOUNT_ROLE) {
  const nextLogs = [entry, ...getRoleMoodLogs(role)];
  return saveRoleMoodLogs(nextLogs, role);
}