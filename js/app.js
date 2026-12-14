import {
  CONFIG,
  MEMORIES_DATA,
  FOOD_ITEMS,
  BIRTHDAY_CAKES,
  BIRTHDAY_LETTER
} from './data.js';
import { soundEngine } from './audio.js';
import { loadState, saveState, syncMoodToCloud } from './firebase-sync.js';
import { bindChat, renderChat } from './features/chat.js';
import { bindNavigation, switchTab, lastNonChatTab } from './features/navigation.js';
import { bindCampMoodKeyboardShift, bindCampPage } from './features/camp.js';
import { renderMemories } from './features/memories.js';
import { initWeather } from './features/weather.js';
import { renderFeedLogs, renderFoodMenu } from './features/food.js';
import { bindSleepPage } from './features/sleep.js';
import {
  hasRepliedMoodInSettings,
  markMoodAsRepliedInSettings,
  submitCloudMail,
} from './features/mail.js';
import { bindSettingsModal } from './features/settings.js';

const state = loadState();

let timeOverride = 'auto';
let birthdayOverride = 'auto';

export let tabHistoryStack = ['camp'];
let isHandlingTabPopstate = false;

// 三種權限：admin（管理者）、user（使用者 / 美莓）、tester（測試帳號）
// 通知點擊會開啟不帶 ?role= 的專案首頁，因此必須記住這台裝置原本使用的角色。
// 若網址明確帶有合法 role，則以網址為準並更新本機記錄，方便同一裝置切換測試帳號。
const ROLE_STORAGE_KEY = 'starry_camp_account_role_v1';
const VALID_ACCOUNT_ROLES = ['admin', 'user', 'tester'];
const ROLE_FROM_URL = (new URLSearchParams(window.location.search).get('role') || '').toLowerCase();
let savedAccountRole = 'user';
try {
  const storedRole = (localStorage.getItem(ROLE_STORAGE_KEY) || '').toLowerCase();
  if (VALID_ACCOUNT_ROLES.includes(storedRole)) savedAccountRole = storedRole;
} catch (_) {}

let resolvedAccountRole = savedAccountRole;
if (VALID_ACCOUNT_ROLES.includes(ROLE_FROM_URL)) {
  resolvedAccountRole = ROLE_FROM_URL;
  try {
    localStorage.setItem(ROLE_STORAGE_KEY, resolvedAccountRole);
  } catch (_) {}
}
export const ACCOUNT_ROLE = resolvedAccountRole;

// 保留相容舊變數名稱（USER_ME = 管理者, USER_MEIMEI = 使用者/測試者）
export const USER_ROLE = ACCOUNT_ROLE === 'admin' ? 'USER_ME' : 'USER_MEIMEI';
export const HAS_SETTINGS_BUTTON = ACCOUNT_ROLE === 'admin';
const IS_TESTER_ACCOUNT = ACCOUNT_ROLE === 'tester';

const SEEN_ADMIN_MOOD_IDS_KEY = 'starry_camp_seen_admin_mood_ids_v1';
const SEEN_INBOX_MAIL_IDS_KEY = `starry_camp_seen_inbox_mail_ids_${ACCOUNT_ROLE}_v2`;
const UNREAD_HEART_ICON_SRC = './assets/web/06_general/Decoration/Heart filling.webp';

const UNREAD_HEART_CONFIG = {
  width: '20px',
  height: '20px',
  top: '-2px',
  left: '-5px',
  marginRight: '-5px',
};

function getUnreadHeartStyle() {
  return [
    `width:${UNREAD_HEART_CONFIG.width}`,
    `height:${UNREAD_HEART_CONFIG.height}`,
    'object-fit:contain',
    'position:relative',
    `top:${UNREAD_HEART_CONFIG.top}`,
    `left:${UNREAD_HEART_CONFIG.left}`,
    `margin-right:${UNREAD_HEART_CONFIG.marginRight}`,
    'vertical-align:middle',
    'display:inline-block',
  ].join('; ') + ';';
}

export function getRoleDisplayName(roleKeyOrSenderRole) {
  if (roleKeyOrSenderRole === 'admin' || roleKeyOrSenderRole === 'USER_ME') {
    return 'SerendiPityuu';
  }
  if (roleKeyOrSenderRole === 'tester') {
    return '測試賬號';
  }
  return '櫻花風美莓拿鐵';
}

function getRecordChannel(record) {
  const ch = record?.accountChannel || record?.targetRole || 'user';
  const lower = String(ch).toLowerCase();
  if (lower === 'admin') return 'admin';
  if (lower === 'tester') return 'tester';
  return 'user';
}

function getRoleReplyCount(record, viewerRole = ACCOUNT_ROLE) {
  if (!record) return 0;
  if (record.replyCounts && typeof record.replyCounts === 'object') {
    return Number(record.replyCounts[viewerRole]) || 0;
  }
  return Number(record.replyCount) || 0;
}

function getDisplayTitleForRole(record, viewerRole = ACCOUNT_ROLE) {
  const baseTitle = String(record?.baseTitle || record?.mood || record?.title || '')
    .replace(/\s*\(test\)\s*$/gi, '')
    .replace(/\s*\(\d+\)\s*$/g, '')
    .trim();
  const count = getRoleReplyCount(record, viewerRole);
  const counted = formatTitleWithReplyCount(baseTitle, count);
  if (viewerRole === 'admin' && getRecordChannel(record) === 'tester') {
    return `${counted} (test)`;
  }
  return counted;
}

function loadSeenInboxMailIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_INBOX_MAIL_IDS_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch (_) {
    return new Set();
  }
}

// ================= 1. 愛心獨立計算（依 ACCOUNT_ROLE 分開存取） =================
export const HEART_RULES = {
  initialResetValue: 0,
  campTapReward: 5,
  moodSubmitReward: 15,
  chatReplyReward: 5,
  midnightStartHour: 0,
  midnightEndHour: 5, // [0, 5) 代表 00:00 ~ 04:59
  midnightSendCost: 50,
  midnightErrorBonus: 10,
};

function getRoleHeartsStorageKey(role = ACCOUNT_ROLE) {
  return `starry_camp_hearts_v1_${role}`;
}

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

// 單獨計算愛心加減（只動愛心，不動飽食度、聊天或心情紀錄）
function calculateAndApplyHearts(delta, role = ACCOUNT_ROLE) {
  const current = getRoleHearts(role);
  const next = setRoleHearts(current + Number(delta || 0), role);
  renderHeartsUI(next);
  renderMemories();
  return next;
}

function renderHeartsUI(heartsValue = getRoleHearts()) {
  const formatted = Number(heartsValue || 0).toLocaleString();
  const heartsEl = document.getElementById('stat-hearts');
  const eatHeartsEl = document.getElementById('eat-hearts');
  if (heartsEl) heartsEl.textContent = formatted;
  if (eatHeartsEl) eatHeartsEl.textContent = formatted;
}

const ROLE_INITIAL_STATS = {
  admin: { hearts: 0, fullness: 70 },
  user: { hearts: 0, fullness: 70 },
  tester: { hearts: 0, fullness: 70 },
};

function getRoleInitialStats(role = ACCOUNT_ROLE) {
  return ROLE_INITIAL_STATS[role] || { hearts: 0, fullness: 70 };
}

// 一次性歸零（若不再需要每次重整檢查，可刪掉這段）
if (!localStorage.getItem('starry_camp_hearts_reset_v1')) {
  setRoleHearts(HEART_RULES.initialResetValue, ACCOUNT_ROLE);
  localStorage.setItem('starry_camp_hearts_reset_v1', '1');
}

// ================= 2. 飽食度獨立計算（依 ACCOUNT_ROLE 分開存取） =================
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

function getRoleFullnessStorageKey(role = ACCOUNT_ROLE) {
  return `starry_camp_fullness_v1_${role}`;
}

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

// 單獨計算經過時間後的飽食度扣減（只動飽食度，不動愛心）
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

// 單獨計算餵食後的飽食度變化（只動飽食度，不動愛心）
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

  const puppyQuote = document.getElementById('puppy-eat-quote');
  if (puppyQuote) {
    let quote = '';
    if (clampedFullness >= 80) quote = '肚肚好飽呀！\\n現在好幸福～';
    else if (clampedFullness >= 60) quote = '吃得剛剛好！\\n謝謝你餵我 ♡';
    else if (clampedFullness >= 40) quote = '還有一點點餓餓！\\n可以陪我吃東西嗎？';
    else if (clampedFullness >= 20) quote = '肚子咕嚕咕嚕…\\n我有點餓了嗚嗚';
    else quote = '好餓好餓呀！\\n快來餵我吃東西～';
    puppyQuote.innerHTML = quote.replace(/\\n/g, '<br>');
  }

  const fullnessClip = document.getElementById('fullness-bar-clip');
  if (fullnessClip) {
    fullnessClip.style.width = `${(clampedFullness / 100) * 25.60}%`;
  }
}

function startFullnessDecayLoop() {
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

// ================= 3. 聊天紀錄獨立存取（依 ACCOUNT_ROLE 分開） =================
export const CHAT_RETENTION_MS = 10 * 24 * 60 * 60 * 1000;
export const CHAT_HISTORY_CONTEXT_LIMIT = 8;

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

// ================= 4. 心情紀錄本機數值獨立存取（依 ACCOUNT_ROLE 分開） =================
function getRoleMoodLogsStorageKey(role = ACCOUNT_ROLE) {
  return `starry_camp_mood_logs_v1_${role}`;
}

function getRoleMoodLogs(role = ACCOUNT_ROLE) {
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

function saveRoleMoodLogs(logs, role = ACCOUNT_ROLE) {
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

function saveSeenInboxMailIds(idSet) {
  try {
    localStorage.setItem(SEEN_INBOX_MAIL_IDS_KEY, JSON.stringify([...idSet]));
  } catch (_) {}
}

function getMailBadgeKey(mail) {
  const lastMsg =
    Array.isArray(mail?.messages) && mail.messages.length > 0
      ? mail.messages[mail.messages.length - 1]
      : null;
  const versionTag =
    mail?.updatedAt ||
    lastMsg?.id ||
    `${mail?.formattedTime || ''}_${Array.isArray(mail?.messages) ? mail.messages.length : 0}`;
  return `${mail?.id || 'mail'}::${versionTag}`;
}

function markCurrentMailsSeenInInbox() {
  const seen = loadSeenInboxMailIds();
  cloudMails.forEach((m) => {
    seen.add(getMailBadgeKey(m));
  });
  saveSeenInboxMailIds(seen);
  renderInboxBadgeOnly();
}

function renderInboxBadgeOnly() {
  const badgeEl = document.getElementById('inbox-unread-badge');
  const countEl = document.getElementById('inbox-count-badge');

  styleEnvelopeUnreadBadge();

  if (countEl) {
    countEl.textContent = `郵件 ${cloudMails.length} / 50`;
  }

  const seen = loadSeenInboxMailIds();
  const newUnreadCount = cloudMails.filter(
    (m) => !m.isRead && !seen.has(getMailBadgeKey(m))
  ).length;

  if (badgeEl) {
    if (newUnreadCount > 0) {
      badgeEl.textContent = newUnreadCount;
      badgeEl.classList.remove('hidden');
    } else {
      badgeEl.classList.add('hidden');
    }
  }
}

function loadSeenAdminMoodIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_ADMIN_MOOD_IDS_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch (_) {
    return new Set();
  }
}

function saveSeenAdminMoodIds(idSet) {
  try {
    localStorage.setItem(SEEN_ADMIN_MOOD_IDS_KEY, JSON.stringify([...idSet]));
  } catch (_) {}
}

function getIncomingMoodKey(m) {
  return String(m?.id || `${m?.formattedTime || ''}_${m?.baseTitle || m?.mood || ''}`);
}

function isInitialRecyclingMoodRecord(m) {
  if (!m || typeof m !== 'object') return false;
  if (m.isDirectMail === true || m.isAdminComposedOnly === true) return false;
  if (m.origin && m.origin !== 'mood_station') return false;
  return true;
}

function getInitialMoodsList() {
  return cloudMoods.filter((m) => isInitialMoodEntry(m));
}

function isInitialMoodEntry(m) {
  if (!m || typeof m !== 'object') return false;
  if (m.isDirectMail === true || m.isAdminComposedOnly === true) return false;
  if (m.origin && m.origin !== 'mood_station') return false;
  return true;
}

export function markAllIncomingMoodsAsSeen() {
  if (!HAS_SETTINGS_BUTTON) return;
  const seen = loadSeenAdminMoodIds();
  getInitialMoodsList().forEach((m) => {
    if (isInitialRecyclingMoodRecord(m)) {
      seen.add(getIncomingMoodKey(m));
    }
  });
  saveSeenAdminMoodIds(seen);
  updateSettingsUnreadDot();
}

function ensureSettingsDotElement() {
  const settingsBtn = document.getElementById('btn-open-settings');
  if (!settingsBtn) return null;

  settingsBtn.style.position = settingsBtn.style.position || 'relative';
  let dot = document.getElementById('settings-unread-dot');
  if (!dot) {
    dot = document.createElement('span');
    dot.id = 'settings-unread-dot';
    dot.setAttribute('aria-hidden', 'true');
    dot.style.position = 'absolute';
    dot.style.top = '2px';
    dot.style.right = '-3px';
    dot.style.width = '12px';
    dot.style.height = '12px';
    dot.style.borderRadius = '999px';
    dot.style.background = 'linear-gradient(135deg, #ff7b7b, #ff3b5c)';
    dot.style.border = '2px solid #fff8f0';
    dot.style.boxShadow = '0 2px 6px rgba(255, 59, 92, 0.55)';
    dot.style.pointerEvents = 'none';
    dot.style.zIndex = '25';
    settingsBtn.appendChild(dot);
  }
  return dot;
}

export function updateSettingsUnreadDot() {
  const dot = ensureSettingsDotElement();
  if (!dot) return;

  if (!HAS_SETTINGS_BUTTON) {
    dot.classList.add('hidden');
    return;
  }

  const seen = loadSeenAdminMoodIds();
  const hasUnseenMood = getInitialMoodsList().some(
    (m) => isInitialRecyclingMoodRecord(m) && !seen.has(getIncomingMoodKey(m))
  );

  dot.classList.toggle('hidden', !hasUnseenMood);
}

function applyRoleLayout() {
  const shell = document.getElementById('app-shell');
  const settingsBtn = document.getElementById('btn-open-settings');
  const settingsModal = document.getElementById('settings-modal');
  const heartPill = document.querySelector('#page-camp .heart-pill');
  const inboxBtn = document.getElementById('btn-open-inbox');

  if (shell) {
    shell.dataset.accountRole = ACCOUNT_ROLE;
    shell.classList.toggle('role-has-settings', HAS_SETTINGS_BUTTON);
    shell.classList.toggle('role-no-settings', !HAS_SETTINGS_BUTTON);
  }

  if (settingsBtn) {
    settingsBtn.classList.toggle('hidden', !HAS_SETTINGS_BUTTON);
  }

  if (!HAS_SETTINGS_BUTTON && settingsModal) {
    settingsModal.classList.add('hidden');
  }

  if (heartPill) {
    heartPill.style.left = HAS_SETTINGS_BUTTON ? '48.5%' : '66%';
  }

  if (inboxBtn) {
    inboxBtn.style.left = '0.8%';
    inboxBtn.style.top = '12%';
    inboxBtn.style.width = '24%';
    inboxBtn.style.height = '15%';
    inboxBtn.style.transform = 'none';
  }

  updateSettingsUnreadDot();
}

export let cloudMoods = [];
let cloudMails = [];
let openedFromSettings = false;

export const CHAT_API_URL = 'https://starry-camp-chat.a44911059.workers.dev';

function formatBubbleText(rawText) {
  const text = String(rawText || '').trim();
  return text.length > 60 ? text.slice(0, 60) + '…' : text;
}

function setSkyBubbleText(rawText) {
  setBubbleContent('bubble-static', 'bubble-static-text', rawText);
}

export function setAnimBubbleText(rawText) {
  setBubbleContent('bubble-anim', 'bubble-anim-text', rawText);
}

function setBubbleContent(containerId, textId, rawText) {
  const container = document.getElementById(containerId);
  const textEl = document.getElementById(textId);
  if (!container || !textEl) return;

  const text = String(rawText || '').trim();
  textEl.textContent = text;
}

function initMoodBubble() {
  const skyDefault = '可以輸入心情來和我聊聊哦！機緣巧合收到訊息後會儘快回覆的！';
  setSkyBubbleText(skyDefault);

  const bubbleEl = document.getElementById('bunny-mood-bubble-text');
  if (bubbleEl && state.customDevReply) {
    bubbleEl.classList.remove('weather-display');
    bubbleEl.innerHTML = state.customDevReply;
  }
}

export function formatCampTimestamp(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = dateObj.getMonth() + 1;
  const d = dateObj.getDate();
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const mm = String(dateObj.getMinutes()).padStart(2, '0');
  return `${y}年${m}月${d}日 ${hh}:${mm}`;
}

function formatTitleWithReplyCount(rawTitle, count) {
  const cleanTitle = String(rawTitle || '')
    .replace(/\s*\(test\)\s*$/gi, '')
    .replace(/\s*\(\d+\)\s*$/g, '')
    .trim();
  if (!count || count < 1) return cleanTitle;
  return `${cleanTitle}(${count})`;
}

function renderThreadHistoryHTML(messages = [], fallbackBody = '', fallbackTime = '') {
  if (!Array.isArray(messages) || messages.length === 0) {
    const safeFallback = String(fallbackBody || '').trim();
    return `
      <div style="
        padding: 10px 12px;
        border-radius: 12px;
        background: rgba(255, 250, 240, 0.92);
        border: 1px dashed rgba(180, 140, 120, 0.45);
        text-align: left;
        color: #4f382e;
        font-size: 14px;
        line-height: 1.55;
        white-space: pre-wrap;
        word-break: break-word;
      ">${escapeText(safeFallback || '（無文字內容）')}</div>
    `;
  }

  return messages
    .map((msg) => {
      const msgAccountRole =
        msg.accountRole ||
        (msg.senderRole === 'USER_ME' ? 'admin' : 'user');
      const isMe = msgAccountRole === ACCOUNT_ROLE;
      const who =
        msg.senderName ||
        (msgAccountRole === 'admin'
          ? 'SerendiPityuu'
          : msgAccountRole === 'tester'
            ? '測試賬號'
            : '櫻花風美莓拿鐵');
      const bodyText = msg.content ?? msg.text ?? msg.message ?? '';
      return `
        <div style="
          margin-bottom: 10px;
          padding: 10px 12px;
          border-radius: 12px;
          background: ${isMe ? 'rgba(255, 224, 230, 0.78)' : 'rgba(255, 250, 240, 0.95)'};
          border: 1px dashed rgba(180, 140, 120, 0.45);
          text-align: left;
        ">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:12px; color:#8c6a5d; margin-bottom:6px;">
            <strong>${escapeText(who)}</strong>
            <span>${escapeText(msg.formattedTime || fallbackTime || '')}</span>
          </div>
          <div style="font-size:14px; color:#4f382e; white-space:pre-wrap; word-break:break-word; line-height:1.55;">${escapeText(String(bodyText))}</div>
        </div>
      `;
    })
    .join('');
}

function scrollMailBodyToBottom() {
  const bodyEl = document.getElementById('reader-mail-body');
  if (!bodyEl) return;

  const jumpToBottom = () => {
    bodyEl.scrollTop = bodyEl.scrollHeight;
  };

  requestAnimationFrame(() => {
    jumpToBottom();
    setTimeout(jumpToBottom, 60);
    setTimeout(jumpToBottom, 180);
  });
}

function openMoodThreadReader(moodItem) {
  const channel = getRecordChannel(moodItem);
  const initRole = moodItem.initialAccountRole || channel;
  const isAdminSelfMood = ACCOUNT_ROLE === 'admin' && initRole === 'admin';
  const linkedMail = cloudMails.find((mail) => mail.moodId === moodItem.id);
  const displayTitle = getDisplayTitleForRole(moodItem, ACCOUNT_ROLE);
  const baseCleanTitle = String(moodItem.baseTitle || moodItem.mood || '心情紀錄')
    .replace(/\s*\(test\)\s*$/gi, '')
    .replace(/\s*\(\d+\)\s*$/g, '')
    .trim();

  const initialMsg = {
    id: `init_${moodItem.id}`,
    senderRole: initRole === 'admin' ? 'USER_ME' : 'USER_MEIMEI',
    accountRole: initRole,
    senderName: getRoleDisplayName(initRole),
    content: moodItem.mood || '',
    formattedTime: moodItem.formattedTime || '',
  };

  const threadRecord = {
    id: linkedMail ? linkedMail.id : moodItem.id,
    moodId: moodItem.id,
    accountChannel: isAdminSelfMood ? 'admin' : channel,
    targetRole: isAdminSelfMood ? 'admin' : channel,
    isAdminSelfThread: isAdminSelfMood || Boolean(linkedMail?.isAdminSelfThread),
    isVirtualMoodThread: !linkedMail,
    title: displayTitle || '心情紀錄',
    baseTitle: baseCleanTitle || '心情紀錄',
    formattedTime: moodItem.formattedTime || '',
    content: moodItem.mood || '',
    lastSenderRole: initRole === 'admin' ? 'USER_ME' : 'USER_MEIMEI',
    lastAccountRole: initRole,
    replyCounts: moodItem.replyCounts || { admin: 0, user: 0, tester: 0 },
    replyCount: 0,
    messages: [initialMsg],
    isRead: true,
  };

  openMailReader(threadRecord, { fromSettings: true });
}

export function renderDevLogs() {
  const el = document.getElementById('dev-mood-logs');
  if (!el) return;

  const list = getInitialMoodsList().slice(0, 40);

  if (list.length === 0) {
    el.innerHTML = `<div class="empty-inbox-placeholder" style="color:#85685b; font-size:14px; font-weight:700;">目前還沒有心情紀錄</div>`;
    return;
  }

  el.innerHTML = '';
  list.forEach((m) => {
    const timeLabel = m.formattedTime || '';
    const moodText = getDisplayTitleForRole(m, ACCOUNT_ROLE) || '心情小記';
    const recordCh = getRecordChannel(m);
    const initialRole = m.initialAccountRole || recordCh;
    const isAdminSelfMood = ACCOUNT_ROLE === 'admin' && initialRole === 'admin';
    const isAlreadyRepliedInSettings = !isAdminSelfMood && hasRepliedMoodInSettings(m.id);
    const canReplyNow = isAdminSelfMood || (!isAlreadyRepliedInSettings && initialRole !== ACCOUNT_ROLE);

    const btnLabel = isAdminSelfMood
      ? '回信'
      : isAlreadyRepliedInSettings
        ? '已回信'
        : (initialRole !== ACCOUNT_ROLE ? '回信' : '待回覆');

    const btnStyle = isAlreadyRepliedInSettings
      ? 'filter: brightness(0.9); opacity: 0.9; pointer-events: none; cursor: default;'
      : '';

    const row = document.createElement('div');
    row.className = 'admin-mood-row';
    row.style.cursor = 'pointer';
    row.innerHTML = `
      <div class="admin-mood-info">
        <div><strong>${escapeText(moodText)}</strong></div>
        <div class="admin-mood-sub">${escapeText(timeLabel)}</div>
      </div>
      <div class="admin-row-actions">
        <button type="button" class="mini-pill-btn reply-btn" style="${btnStyle}" ${canReplyNow ? '' : 'disabled'}>
          ${btnLabel}
        </button>
        <button type="button" class="admin-delete-btn" title="刪除紀錄">
          <img src="./assets/web/01_campsite/Close-btn.webp" alt="刪除" />
        </button>
      </div>
    `;

    row.addEventListener('click', (e) => {
      if (e.target.closest('.admin-delete-btn')) return;
      triggerGlobalClickSound();
      openMoodThreadReader(m);
    });

    row.querySelector('.reply-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!canReplyNow) {
        showToast('對方還沒回覆這則話題，要先等對方回信哦！');
        return;
      }
      openMoodThreadReader(m);
    });

    row.querySelector('.admin-delete-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      showConfirmDelete(async () => {
        try {
          if (!String(m.id).startsWith('local_')) {
            const res = await fetch(`${CHAT_API_URL}/api/mood/delete`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                moodId: m.id,
                id: m.id,
                deleteBothSides: true,
                role: ACCOUNT_ROLE,
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data.success === false) {
              throw new Error(data.message || 'Delete mood failed');
            }
          }

          cloudMoods = cloudMoods.filter((item) => item.id !== m.id && item.moodId !== m.id);
          cloudMails = cloudMails.filter((mail) => mail.moodId !== m.id);
          const filteredLocalMoods = getRoleMoodLogs().filter(
            (item) => item.id !== m.id && item.moodId !== m.id
          );
          saveRoleMoodLogs(filteredLocalMoods);
          renderWatercolorInbox();
          renderDevLogs();
          updateSettingsUnreadDot();
        } catch (_) {
          showToast('紀錄刪除失敗，請稍後再試哦！');
        }
      });
    });

    el.appendChild(row);
  });
}

export function setMoodBubbleText(rawText) {
  const el = document.getElementById('bunny-mood-bubble-text');
  if (!el) return;
  el.textContent = String(rawText || '').trim();
}

function styleEnvelopeUnreadBadge() {
  const badgeEl = document.getElementById('inbox-unread-badge');
  const inboxBtn = document.getElementById('btn-open-inbox');
  if (!badgeEl) return;

  if (inboxBtn && badgeEl.parentElement !== inboxBtn) {
    inboxBtn.style.position = 'relative';
    inboxBtn.appendChild(badgeEl);
  }

  badgeEl.style.position = 'absolute';
  badgeEl.style.left = 'auto';
  badgeEl.style.bottom = 'auto';
  badgeEl.style.transform = 'none';
  badgeEl.style.background = 'linear-gradient(135deg, #ff7b7b, #ff3b5c)';
  badgeEl.style.color = '#fff';
  badgeEl.style.border = '2px solid #fff8f0';
  badgeEl.style.borderRadius = '999px';
  badgeEl.style.minWidth = '20px';
  badgeEl.style.height = '20px';
  badgeEl.style.padding = '0 5px';
  badgeEl.style.display = 'inline-flex';
  badgeEl.style.alignItems = 'center';
  badgeEl.style.justifyContent = 'center';
  badgeEl.style.fontSize = '12px';
  badgeEl.style.fontWeight = '700';
  badgeEl.style.zIndex = '20';
  badgeEl.style.pointerEvents = 'none';
}

function applySimplePressStyle(el, isPressed) {
  if (!el) return;
  el.style.transition = 'transform 0.12s ease, filter 0.12s ease';
  if (isPressed) {
    el.style.transform = 'translateY(3px) scale(0.97)';
    el.style.filter = 'brightness(0.94)';
  } else {
    el.style.transform = 'translateY(0) scale(1)';
    el.style.filter = '';
  }
}

export function fitMoodReplyWithin45Chars(rawText, maxLen = 45) {
  const cleaned = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLen) return cleaned;

  const slice = cleaned.slice(0, maxLen);
  const punctuations = ['！', '？', '。', '～', '♡', '!', '?', '.'];
  let cutIndex = -1;
  for (const p of punctuations) {
    const idx = slice.lastIndexOf(p);
    if (idx > cutIndex) cutIndex = idx;
  }
  if (cutIndex >= 4) {
    return slice.slice(0, cutIndex + 1).trim();
  }

  const commaIdx = Math.max(slice.lastIndexOf('，'), slice.lastIndexOf(','));
  if (commaIdx >= 4) {
    return slice.slice(0, commaIdx).trim() + '。';
  }

  return slice.trim() + '。';
}

function bindSimplePressButtons() {
  const selectors = [
    '#btn-inbox-read-all',
    '#btn-global-cancel',
    '#btn-cancel-clear',
    '[data-cancel-btn]',
  ];
  document.querySelectorAll(selectors.join(',')).forEach((btn) => {
    btn.addEventListener('pointerdown', () => applySimplePressStyle(btn, true));
    btn.addEventListener('pointerup', () => applySimplePressStyle(btn, false));
    btn.addEventListener('pointerleave', () => applySimplePressStyle(btn, false));
    btn.addEventListener('pointercancel', () => applySimplePressStyle(btn, false));
  });
}

function bindButtonLabelPressAnimations() {
  const pressedLabels = new Set();

  const releaseLabels = () => {
    pressedLabels.forEach((label) => {
      label.classList.remove('is-pressing-with-button');
    });
    pressedLabels.clear();
  };

  // 精準找出某顆按鈕對應的文字標籤（只找對應的那一個，不會誤抓隔壁按鈕的字）
  const findMatchingLabelForButton = (button) => {
    if (!button || !button.closest('#page-sleep')) return null;

    if (button.id === 'btn-manual-story') {
      return document.querySelector('#page-sleep .sleep-mode-label[style*="left:29%"]') ||
        Array.from(document.querySelectorAll('#page-sleep .sleep-mode-label')).find(
          (el) => el.textContent.trim() === '手動翻頁'
        ) || null;
    }

    if (button.id === 'btn-auto-story') {
      return document.querySelector('#page-sleep .sleep-mode-label[style*="left:66%"]') ||
        Array.from(document.querySelectorAll('#page-sleep .sleep-mode-label')).find(
          (el) => el.textContent.trim() === '自動播放'
        ) || null;
    }

    if (button.classList.contains('wn-btn') && button.dataset.noise) {
      return document.querySelector(`#page-sleep .wn-label[data-noise="${button.dataset.noise}"]`) || null;
    }

    return null;
  };

  document.addEventListener('pointerdown', (event) => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;

    releaseLabels();
    const targetLabel = findMatchingLabelForButton(button);
    if (targetLabel) {
      targetLabel.classList.add('is-pressing-with-button');
      pressedLabels.add(targetLabel);
    }
  }, { passive: true });

  ['pointerup', 'pointercancel'].forEach((eventName) => {
    document.addEventListener(eventName, releaseLabels, { passive: true });
  });
  document.addEventListener('pointerleave', releaseLabels, { passive: true });
}


// ================= 寫信彈窗：右上方返回 / 關閉按鈕 =================
function setupComposeModalNavigation() {
  const composeModal = document.getElementById('compose-mail-modal');
  const closeComposeBtn = document.getElementById('btn-close-compose');
  if (!composeModal || !closeComposeBtn) return;

  // 避免重複綁定：先 clone 替換掉舊監聽器
  const freshBtn = closeComposeBtn.cloneNode(true);
  closeComposeBtn.replaceWith(freshBtn);

  freshBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();

    // 關閉寫信彈窗
    composeModal.classList.add('hidden');

    // 如果有記錄前一個開啟的彈窗（例如從信件閱讀/管理介面點進來），就恢復顯示它
    if (composeModal.dataset.prevModalId) {
      const prevModal = document.getElementById(composeModal.dataset.prevModalId);
      if (prevModal) {
        prevModal.classList.remove('hidden');
      }
      delete composeModal.dataset.prevModalId;
    }
  });
}

// 在開啟寫信彈窗的地方呼叫，順便記住從哪個彈窗打開的
function openComposeModal(fromModalId = '') {
  const composeModal = document.getElementById('compose-mail-modal');
  if (!composeModal) return;

  if (fromModalId) {
    composeModal.dataset.prevModalId = fromModalId;
  }

  composeModal.classList.remove('hidden');
  setupComposeModalNavigation();
}

// 頁面載入時先綁定一次
document.addEventListener('DOMContentLoaded', setupComposeModalNavigation);

function showConfirmDelete(onConfirm) {
  const modal = document.getElementById('global-confirm-delete');
  const btnCancel = document.getElementById('btn-global-cancel');
  const btnConfirm = document.getElementById('btn-global-confirm');

  if (!modal) {
    if (confirm('確定要刪除這筆紀錄嗎？') && typeof onConfirm === 'function') {
      onConfirm();
    }
    return;
  }

  modal.classList.remove('hidden');

  if (btnCancel) {
    applySimplePressStyle(btnCancel, false);
    btnCancel.onclick = () => {
      applySimplePressStyle(btnCancel, false);
      modal.classList.add('hidden');
    };
  }

  if (btnConfirm) {
    btnConfirm.onclick = () => {
      modal.classList.add('hidden');
      if (typeof onConfirm === 'function') onConfirm();
    };
  }
}

document.addEventListener('DOMContentLoaded', () => {
  registerSW();
  initMoodBubble();
  initWeather();
  applyRoleLayout();
  styleEnvelopeUnreadBadge();
  startFullnessDecayLoop();
  renderFeedLogs();
  updateDatesAndStats();
  applyBirthdayMode();
  bindNavigation();
  bindCampPage();
  bindCampMoodKeyboardShift();
  bindInboxAndPush();
  renderMemories();
  renderChat();
  bindChat();
  renderFoodMenu();
  bindSleepPage();
  bindSettingsModal();
  bindModals();
  bindSimplePressButtons();
  bindButtonLabelPressAnimations();
  maybeShowFirstLaunchPushPrompt();
  initModalBackAndBackdropNavigation();
  bindGlobalClickSound();
  bindDelayedButtonActions();

  initSplash();
  syncCloudCampData(true);
  setInterval(() => syncCloudCampData(false), 15000);
});

function triggerGlobalClickSound() {
  if (!soundEngine) return;
  try {
    if (typeof soundEngine.resume === 'function') {
      soundEngine.resume();
    }
    if (soundEngine.ctx && typeof soundEngine.ctx.resume === 'function' && soundEngine.ctx.state === 'suspended') {
      soundEngine.ctx.resume();
    }

    if (typeof soundEngine.playChime === 'function') {
      soundEngine.playChime(720, 0.12);
    } else if (typeof soundEngine.playClick === 'function') {
      soundEngine.playClick();
    } else if (typeof soundEngine.playTap === 'function') {
      soundEngine.playTap();
    } else if (typeof soundEngine.playTone === 'function') {
      soundEngine.playTone(720, 0.12);
    }
  } catch (_) {}
}

function bindGlobalClickSound() {
  document.addEventListener('pointerdown', (e) => {
    const clickable = e.target.closest(
      'button, .nav-tab, .mood-btn, .polaroid-card, .puzzle-tile, .hunt-star-btn, [role="button"]'
    );
    if (!clickable || clickable.disabled) return;
    triggerGlobalClickSound();
  }, { passive: true });
}

document.addEventListener('contextmenu', (event) => {
  if (event.target.tagName === 'IMG') {
    event.preventDefault();
  }
});

document.addEventListener('touchstart', (event) => {
  if (event.target.tagName === 'IMG') {
    event.target.style.webkitTouchCallout = 'none';
  }
}, { passive: true });

function setSplashProgress(percent) {
  const clamped = Math.max(0, Math.min(100, percent));
  const barClip = document.getElementById('splash-bar-clip');
  const starDeco = document.getElementById('splash-star-deco');
  const percentEl = document.getElementById('splash-percent-text');

  if (barClip) {
    barClip.style.transition = 'none';
    barClip.style.width = `${(clamped / 100) * 77.52}%`;
  }

  if (starDeco) {
    starDeco.style.transition = 'none';
    const trackStart = 6;
    const trackWidth = 86;
    const starWidth = 17.93;
    const availableTravel = trackWidth - starWidth;
    const starLeft = trackStart + (clamped / 100) * availableTravel;
    starDeco.style.left = `${starLeft}%`;
  }

  if (percentEl) {
    percentEl.textContent = `${Math.round(clamped)}%`;
  }
}

function bindDelayedButtonActions() {
  let allowBypass = false;

  document.addEventListener('click', (e) => {
    if (allowBypass) return;

    const btn = e.target.closest(
      'button, .mood-btn, .polaroid-card, .watercolor-view-btn, .watercolor-read-all-btn, .watercolor-close-btn, .close-modal-btn'
    );
    if (!btn || btn.disabled) return;

    if (btn.id === 'btn-chat-send') return;

    if (btn.id === 'btn-inbox-read-all' || btn.id === 'btn-global-cancel' || btn.id === 'btn-cancel-clear') {
      return;
    }

    e.preventDefault();
    e.stopImmediatePropagation();

    btn.classList.add('is-pressing');
    setTimeout(() => {
      btn.classList.remove('is-pressing');
      allowBypass = true;
      btn.click();
      allowBypass = false;
    }, 170);
  }, true);
}

async function initSplash() {
  const splash = document.getElementById('splash-screen');
  if (!splash) return;

  const startedAt = performance.now();
  setSplashProgress(0);

  let displayedProgress = 0;
  let actualProgress = 0;
  let allAssetsSettled = false;
  let previousFrameAt = startedAt;
  let progressFrameId = 0;
  let finishProgress;
  const progressFinished = new Promise((resolve) => { finishProgress = resolve; });

  const animateProgress = (now) => {
    const deltaSeconds = Math.min(0.05, Math.max(0, (now - previousFrameAt) / 1000));
    previousFrameAt = now;

    const goal = allAssetsSettled ? 100 : actualProgress;
    const gap = goal - displayedProgress;
    const speed = allAssetsSettled ? 65 : Math.max(18, gap * 8);
    const step = Math.sign(gap) * Math.min(Math.abs(gap), speed * deltaSeconds);

    displayedProgress += step;
    if (allAssetsSettled && displayedProgress >= 99.95) {
      displayedProgress = 100;
      setSplashProgress(100);
      finishProgress();
      return;
    }

    setSplashProgress(displayedProgress);
    progressFrameId = requestAnimationFrame(animateProgress);
  };
  progressFrameId = requestAnimationFrame(animateProgress);

  const imageUrls = new Set();

  const addAssetUrl = (rawPath) => {
    if (!rawPath || typeof rawPath !== 'string') return;
    const trimmed = rawPath.trim();
    if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return;
    try {
      const resolved = new URL(trimmed, document.baseURI).href;
      imageUrls.add(resolved);
    } catch (_) {}
  };

  document.querySelectorAll('img').forEach((img) => {
    addAssetUrl(img.currentSrc || img.getAttribute('src') || img.src);
  });

  const collectCssUrls = (value) => {
    if (!value || value === 'none') return;
    const matches = value.matchAll(/url\(["']?(.*?)["']?\)/g);
    for (const match of matches) {
      addAssetUrl(match[1]);
    }
  };

  document.querySelectorAll('*').forEach((el) => {
    collectCssUrls(getComputedStyle(el).backgroundImage);
    collectCssUrls(getComputedStyle(el, '::before').backgroundImage);
    collectCssUrls(getComputedStyle(el, '::after').backgroundImage);
  });

  const dataCollections = [
    ...(Array.isArray(MEMORIES_DATA) ? MEMORIES_DATA.map((m) => m.img) : []),
    ...(Array.isArray(FOOD_ITEMS) ? FOOD_ITEMS.flatMap((f) => [f.img, f.actionImg]) : []),
    ...(Array.isArray(BIRTHDAY_CAKES) ? BIRTHDAY_CAKES.flatMap((c) => [c.img, c.actionImg]) : []),
  ];
  dataCollections.forEach(addAssetUrl);

  const webAssets = [
    //background
    './assets/web/background/00_loading.webp',
    './assets/web/background/01_campsite.webp',
    './assets/web/background/02_memoir.webp',
    './assets/web/background/03_chat.webp',
    './assets/web/background/04_meal.webp',
    './assets/web/background/05_sleep.webp',
    //00_loading
    './assets/web/00_loading/Icon.webp',
    './assets/web/00_loading/Load decoration.webp',
    './assets/web/00_loading/Load point.webp',
    './assets/web/00_loading/Loading progress.webp',
    './assets/web/00_loading/Loading progress bar.webp',
    './assets/web/00_loading/Loading.webp',
    './assets/web/00_loading/Sleep.webp',
    //01_campsite
    './assets/web/01_campsite/Angry frame.webp',
    './assets/web/01_campsite/Bell.webp',
    './assets/web/01_campsite/Btn-read-all.webp',
    './assets/web/01_campsite/Btn-view.webp',
    './assets/web/01_campsite/Close-btn.webp',
    './assets/web/01_campsite/Date frame.webp',
    './assets/web/01_campsite/Diary.webp',
    './assets/web/01_campsite/Emotional recycling station.webp',
    './assets/web/01_campsite/Envelope-icon.webp',
    './assets/web/01_campsite/Gps.webp',
    './assets/web/01_campsite/Happy frame.webp',
    './assets/web/01_campsite/Inbox-bg.webp',
    './assets/web/01_campsite/Inbox-bg-no.webp',
    './assets/web/01_campsite/Mail-read.webp',
    './assets/web/01_campsite/Mail-unread.webp',
    './assets/web/01_campsite/Mood-input frame.webp',
    './assets/web/01_campsite/Pop.webp',
    './assets/web/01_campsite/Rainy.webp',
    './assets/web/01_campsite/Sad frame.webp',
    './assets/web/01_campsite/Sunny.webp',
    './assets/web/01_campsite/Time frame.webp',
    './assets/web/01_campsite/Tired frame.webp',
    //02_memoir
    './assets/web/02_memoir/Photo1.webp',
    './assets/web/02_memoir/Photo2.webp',
    './assets/web/02_memoir/Photo3.webp',
    './assets/web/02_memoir/Photo4.webp',
    './assets/web/02_memoir/Polaroid photos.webp',
    './assets/web/02_memoir/Stationery.webp',
    //03_chat
    "./assets/web/03_chat/Dog's photo_ happy.webp",
    './assets/web/03_chat/Garbage can.webp',
    "./assets/web/03_chat/Girl's _ head.webp",
    "./assets/web/03_chat/Girl's photo_ angry.webp",
    "./assets/web/03_chat/Girl's photo_ cry.webp",
    "./assets/web/03_chat/Girl's photo_ happy.webp",
    "./assets/web/03_chat/Girl's photo_ panic.webp",
    "./assets/web/03_chat/Girl's photo_ playful.webp",
    "./assets/web/03_chat/Girl's photo_ shy.webp",
    "./assets/web/03_chat/Girl's photo_ sleep.webp",
    "./assets/web/03_chat/Girl's photo_ so heartbreaking.webp",
    "./assets/web/03_chat/Girl's photo_ talk.webp",
    './assets/web/03_chat/Message send button.webp',
    './assets/web/03_chat/Message sending box.webp',
    //04_meal
    './assets/web/04_meal/Cappuccino.webp',
    './assets/web/04_meal/Caramel pudding.webp',
    './assets/web/04_meal/Food button.webp',
    './assets/web/04_meal/Full frame.webp',
    './assets/web/04_meal/Honey milk.webp',
    './assets/web/04_meal/Hunger bar.webp',
    './assets/web/04_meal/Hungry frame.webp',
    './assets/web/04_meal/Meal frame.webp',
    './assets/web/04_meal/Menu.webp',
    './assets/web/04_meal/Satiety value_fullness.webp',
    './assets/web/04_meal/Satiety value_hunger.webp',
    './assets/web/04_meal/Strawberry cake.webp',
    './assets/web/04_meal/Tiramisu.webp',
    './assets/web/04_meal/Water.webp',
    //05_sleep
    './assets/web/05_sleep/Campfire sound.webp',
    './assets/web/05_sleep/Play button.webp',
    './assets/web/05_sleep/Play drag button.webp',
    './assets/web/05_sleep/Playback progress bar.webp',
    './assets/web/05_sleep/Playback progress.webp?v=2',
    './assets/web/05_sleep/Rain sound.webp',
    './assets/web/05_sleep/Read book.webp',
    './assets/web/05_sleep/Repeat playback button.webp',
    './assets/web/05_sleep/Sleep frame.webp',
    './assets/web/05_sleep/Story book.webp',
    './assets/web/05_sleep/Story box.webp',
    './assets/web/05_sleep/Story cover.webp',
    './assets/web/05_sleep/Story frame.webp',
    './assets/web/05_sleep/Waves sound.webp',
    './assets/web/05_sleep/White noise.webp',
    //06_general/Action/00_loading
    './assets/web/06_general/Action/00_loading/Action-gif.gif',
    //06_general/Action/01_campsite
    './assets/web/06_general/Action/01_campsite/Action-gif.gif',
    './assets/web/06_general/Action/01_campsite/Action-gif2.gif',
    //06_general/Action/02_memoir
    './assets/web/06_general/Action/02_memoir/Action-gif.gif',
    //06_general/Action/04_meal
    './assets/web/06_general/Action/04_meal/Cappuccino.webp',
    './assets/web/06_general/Action/04_meal/Caramel pudding.webp',
    './assets/web/06_general/Action/04_meal/Honey milk.webp',
    './assets/web/06_general/Action/04_meal/Normal.webp',
    './assets/web/06_general/Action/04_meal/Normal-eat.webp',
    './assets/web/06_general/Action/04_meal/Strawberry cake.webp',
    './assets/web/06_general/Action/04_meal/Tiramisu.webp',
    './assets/web/06_general/Action/04_meal/Water.webp',
    //06_general/Decoration
    './assets/web/06_general/Decoration/Claw decoration.webp',
    './assets/web/06_general/Decoration/Floral decorations.webp',
    './assets/web/06_general/Decoration/Heart blank.webp',
    './assets/web/06_general/Decoration/Heart filling.webp',
    './assets/web/06_general/Decoration/Moon decoration.webp',
    './assets/web/06_general/Decoration/Mouse.webp',
    './assets/web/06_general/Decoration/Puppy review.webp',
    './assets/web/06_general/Decoration/Settings.webp',
    './assets/web/06_general/Decoration/Star decorations.webp',
    //06_general/Frame
    './assets/web/06_general/Frame/Bubble-box3.webp',
    './assets/web/06_general/Frame/Button.webp',
    './assets/web/06_general/Frame/Delete.webp',
    './assets/web/06_general/Frame/Delete2.webp',
    './assets/web/06_general/Frame/Frame1.webp',
    './assets/web/06_general/Frame/Frame2.webp',
    './assets/web/06_general/Frame/Frame3.webp',
    './assets/web/06_general/Frame/Frame4.webp',
    './assets/web/06_general/Frame/Frame5.webp',
    './assets/web/06_general/Frame/Heart frame.webp',
    './assets/web/06_general/Frame/No.webp',
    './assets/web/06_general/Frame/Yes.webp',
    //06_general/Guided
    './assets/web/06_general/Guided/Campsite.webp',
    './assets/web/06_general/Guided/Chat.webp',
    './assets/web/06_general/Guided/Click status.webp',
    './assets/web/06_general/Guided/Guided tour.webp',
    './assets/web/06_general/Guided/Meal.webp',
    './assets/web/06_general/Guided/Memoir.webp',
    './assets/web/06_general/Guided/Sleep.webp',
    //06_general/Texture
    './assets/web/06_general/Texture/Texture1.webp',
    './assets/web/06_general/Texture/Texture3.webp',
  ];

  webAssets.forEach(addAssetUrl);

  const urls = [...imageUrls].filter((url) => /^https?:|^file:/.test(url) || url.startsWith(location.origin));
  const totalAssets = urls.length + (document.fonts?.ready ? 1 : 0);
  let completedAssets = 0;

  const markOneDone = () => {
    completedAssets += 1;
    actualProgress = totalAssets > 0
      ? Math.min(99, (completedAssets / totalAssets) * 100)
      : 99;
  };

  const preloadImage = (url) => new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      markOneDone();
      resolve();
    };
    const timer = setTimeout(finish, 60000);

    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(finish).catch(finish);
      } else {
        finish();
      }
    };
    img.onerror = () => {
      console.warn('[StarryCamp] 素材載入失敗：', url);
      finish();
    };
    img.src = url;
  });

  const tasks = urls.map(preloadImage);
  if (document.fonts?.ready) {
    tasks.push(
      document.fonts.ready
        .catch(() => {})
        .finally(() => {
          markOneDone();
        })
    );
  }

  await Promise.all(tasks);

  actualProgress = 100;
  allAssetsSettled = true;
  await progressFinished;
  cancelAnimationFrame(progressFrameId);

  splash.classList.add('fade-out');
  setTimeout(() => {
    splash.classList.add('hidden');
  }, 550);
}

function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

export function showToast(msg) {
  const el = document.getElementById('toast-banner');
  if (!el) return;

  if (el.parentElement !== document.body) {
    document.body.appendChild(el);
  }

  el.style.position = 'fixed';
  el.style.bottom = 'calc(env(safe-area-inset-bottom, 0px) + 92px)';
  el.style.zIndex = '100000';
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 2600);
}

const PUSH_ENABLED_KEY = 'starry_camp_push_enabled_v2';

// 用 inline !important 控制鈴鐺，避免頁面定位樣式覆蓋 .hidden。
// 顯示時移除 inline display，讓原本 CSS 繼續負責鈴鐺的位置與排版。
function setPushBellVisibility(shouldHide) {
  const bellBtn = document.getElementById('btn-push-bell');
  if (!bellBtn) return;

  if (shouldHide) {
    bellBtn.classList.add('hidden');
    bellBtn.style.setProperty('display', 'none', 'important');
  } else {
    bellBtn.style.removeProperty('display');
    bellBtn.classList.remove('hidden');
  }
}

function maybeShowFirstLaunchPushPrompt() {
  const isBrowserGranted =
    typeof Notification !== 'undefined' && Notification.permission === 'granted';
  const isPushEnabled = localStorage.getItem(PUSH_ENABLED_KEY) === '1' && isBrowserGranted;

  setPushBellVisibility(isPushEnabled);

  if (isPushEnabled) {
    loginOneSignalRole();
  }
}

function loginOneSignalRole() {
  const externalId =
    ACCOUNT_ROLE === 'admin'
      ? 'USER_ME'
      : ACCOUNT_ROLE === 'tester'
        ? 'USER_TESTER'
        : 'USER_MEIMEI';
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  OneSignalDeferred.push(async function(OneSignal) {
    try {
      await OneSignal.login(externalId);

      // 通知點擊後依照目前裝置登入的角色同步信箱，再開啟指定信件。
      // 不從通知內容切換角色，信件也必須存在於該角色可讀取的同步結果中。
      if (!window.__starryCampMailClickBound) {
        OneSignal.Notifications.addEventListener('click', async (event) => {
          const notification = event?.notification;
          const additionalData = notification?.additionalData || notification?.data || {};
          const mailId = String(additionalData.mailId || '').trim();
          if (!mailId || additionalData.type && additionalData.type !== 'mail') return;

          try {
            showToast('正在為您整理新信件…');
            document.getElementById('settings-modal')?.classList.add('hidden');
            document.getElementById('inbox-modal')?.classList.remove('hidden');

            const synced = await syncCloudCampData(false);
            if (!synced) {
              showToast('信箱同步失敗，請稍後再點一次哦！');
              return;
            }

            const targetMail = cloudMails.find((mail) => String(mail?.id || '') === mailId);
            if (!targetMail) {
              showToast('這封信目前不在此帳號的信箱中哦！');
              return;
            }

            await openMailReader(targetMail);
          } catch (error) {
            console.error('[StarryCamp] 通知開啟信件失敗：', error);
            showToast('信件開啟失敗，請從信箱查看哦！');
          }
        });
        window.__starryCampMailClickBound = true;
      }

      const playerId = await OneSignal.User.PushSubscription.id;
      console.log("此裝置的 OneSignal ID:", playerId);
    } catch (_) {}
  });
}

function bindInboxAndPush() {
  document.getElementById('btn-push-bell')?.addEventListener('click', () => {
    document.getElementById('push-prompt-modal')?.classList.remove('hidden');
  });

  document.getElementById('btn-dismiss-push-prompt')?.addEventListener('click', () => {
    document.getElementById('push-prompt-modal')?.classList.add('hidden');
    showToast('之後想開啓通知，隨時都可以點擊鈴鐺開啓哦！');
  });

  document.getElementById('btn-confirm-push-prompt')?.addEventListener('click', () => {
    const confirmBtn = document.getElementById('btn-confirm-push-prompt');
    if (confirmBtn) confirmBtn.disabled = true;

    window.OneSignalDeferred = window.OneSignalDeferred || [];
    OneSignalDeferred.push(async function(OneSignal) {
      try {
        await OneSignal.Notifications.requestPermission();
        const permissionGranted =
          typeof Notification !== 'undefined' && Notification.permission === 'granted';

        const externalId =
          ACCOUNT_ROLE === 'admin'
            ? 'USER_ME'
            : ACCOUNT_ROLE === 'tester'
              ? 'USER_TESTER'
              : 'USER_MEIMEI';

        if (permissionGranted) {
          localStorage.setItem(PUSH_ENABLED_KEY, '1');
          await OneSignal.login(externalId);

          document.getElementById('push-prompt-modal')?.classList.add('hidden');
          setPushBellVisibility(true);
          showToast('歡迎呀～之後收到信件會即時發送通知給你唷！');
        } else {
          localStorage.removeItem(PUSH_ENABLED_KEY);
          showToast('尚未允許通知權限，下次開啓時會再嘗試一次哦！');
        }
      } catch (error) {
        const permissionGranted =
          typeof Notification !== 'undefined' && Notification.permission === 'granted';
        if (permissionGranted) {
          localStorage.setItem(PUSH_ENABLED_KEY, '1');
          document.getElementById('push-prompt-modal')?.classList.add('hidden');
          setPushBellVisibility(true);
        } else {
          localStorage.removeItem(PUSH_ENABLED_KEY);
        }
      } finally {
        if (confirmBtn) confirmBtn.disabled = false;
      }
    });
  });

  document.getElementById('btn-open-inbox')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();

    const modal = document.getElementById('inbox-modal');
    if (modal) modal.classList.remove('hidden');

    markCurrentMailsSeenInInbox();
    renderWatercolorInbox();
    syncCloudCampData(false);
  });

  document.getElementById('btn-close-inbox')?.addEventListener('click', () => {
    document.getElementById('inbox-modal')?.classList.add('hidden');
  });

  document.getElementById('btn-inbox-read-all')?.addEventListener('click', async () => {
    cloudMails = cloudMails.map((m) => ({ ...m, isRead: true }));
    markCurrentMailsSeenInInbox();
    renderWatercolorInbox();
    try {
      await fetch(`${CHAT_API_URL}/api/mail/read`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ readAll: true, role: ACCOUNT_ROLE }),
      });
    } catch (_) {}
  });

  document.getElementById('btn-close-mail-reader')?.addEventListener('click', () => {
    document.getElementById('mail-reader-modal')?.classList.add('hidden');
    if (openedFromSettings) {
      openedFromSettings = false;
      markAllIncomingMoodsAsSeen();
      document.getElementById('settings-modal')?.classList.remove('hidden');
    } else {
      document.getElementById('inbox-modal')?.classList.remove('hidden');
    }
  });

document.getElementById('btn-send-compose-mail')?.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  submitCloudMail();
});}

export async function syncCloudCampData(isInitial = false) {
  try {
    const query = `?role=${encodeURIComponent(ACCOUNT_ROLE)}`;
    const res = await fetch(`${CHAT_API_URL}/api/sync${query}`);
    if (!res.ok) return false;
    const data = await res.json();

    cloudMoods = Array.isArray(data.moods) ? data.moods : [];
    cloudMails = Array.isArray(data.mails) ? data.mails : [];

    const inboxModal = document.getElementById('inbox-modal');
    if (inboxModal && !inboxModal.classList.contains('hidden')) {
      markCurrentMailsSeenInInbox();
    }

    renderWatercolorInbox();
    renderDevLogs();
    updateSettingsUnreadDot();
    return true;
  } catch (err) {
    console.error("同步失敗:", err);
    return false;
  }
}

function renderWatercolorInbox() {
  const listEl = document.getElementById('inbox-mail-list');
  const countEl = document.getElementById('inbox-count-badge');

  if (countEl) countEl.textContent = `郵件 ${cloudMails.length} / 50`;
  renderInboxBadgeOnly();

  if (!listEl) return;
  listEl.innerHTML = '';
  if (cloudMails.length === 0) {
    listEl.innerHTML = `<div class="empty-inbox-placeholder">信箱目前空空的，<br>正在等待信件...</div>`;
    return;
  }

  cloudMails.forEach((mail) => {
    const frameSrc = mail.isRead
      ? './assets/web/01_campsite/Mail-read.webp'
      : './assets/web/01_campsite/Mail-unread.webp';

    const imgStyle = mail.isRead ? 'filter: brightness(0.9);' : '';
    const displayTitle = getDisplayTitleForRole(mail, ACCOUNT_ROLE) || mail.title;
    const unreadHeartHtml = mail.isRead
      ? ''
      : `<img src="${UNREAD_HEART_ICON_SRC}" alt="未讀" class="unread-heart-icon" style="${getUnreadHeartStyle()}" />`;

    const row = document.createElement('div');
    row.className = 'watercolor-mail-row';

    row.innerHTML = `
      <img src="${frameSrc}" alt="信件框" class="watercolor-mail-frame" style="${imgStyle}" />
      <div class="watercolor-mail-meta">
        <div class="watercolor-mail-title">${unreadHeartHtml}${escapeText(displayTitle)}</div>
        <div class="watercolor-mail-time">${escapeText(mail.formattedTime || '')}</div>
      </div>
      <div class="mail-actions-wrap">
        <button type="button" class="watercolor-view-btn bounce-tap" aria-label="查看信件">
          <img src="./assets/web/01_campsite/Btn-view.webp" alt="查看" />
        </button>
        <button type="button" class="mail-delete-btn bounce-tap" aria-label="刪除信件">
          <img src="./assets/web/01_campsite/Close-btn.webp" alt="刪除" />
        </button>
      </div>
    `;

    row.querySelector('.watercolor-view-btn')?.addEventListener('click', () => openMailReader(mail));

    row.querySelector('.mail-delete-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      showConfirmDelete(async () => {
        try {
          if (!String(mail.id).startsWith('local_')) {
            const res = await fetch(`${CHAT_API_URL}/api/mail/delete`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                mailId: mail.id,
                id: mail.id,
                moodId: mail.moodId || null,
                deleteBothSides: true,
                role: ACCOUNT_ROLE,
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data.success === false) {
              throw new Error(data.message || 'Delete mail failed');
            }
          }

          const linkedMoodId = mail.moodId;
          cloudMails = cloudMails.filter((item) => item.id !== mail.id);
          if (linkedMoodId) {
            cloudMoods = cloudMoods.filter((m) => m.id !== linkedMoodId);
            const filteredLocalMoods = getRoleMoodLogs().filter(
              (m) => m.id !== linkedMoodId && m.moodId !== linkedMoodId
            );
            saveRoleMoodLogs(filteredLocalMoods);
          }
          renderWatercolorInbox();
          renderDevLogs();
          updateSettingsUnreadDot();
        } catch (err) {
          showToast('信件刪除失敗，請稍後再試哦！');
        }
      });
    });

    listEl.appendChild(row);
  });
}

async function openMailReader(mail, options = {}) {
  openedFromSettings = options.fromSettings || false;
  const readerModal = document.getElementById('mail-reader-modal');
  if (readerModal) readerModal.classList.add('hidden');

  if (readerModal) {
    readerModal.dataset.readerSource = openedFromSettings ? 'settings' : 'inbox';
  }
  const modalTitle = document.getElementById('reader-mail-title');
  const displayTitle = getDisplayTitleForRole(mail, ACCOUNT_ROLE) || mail.title;
  if (modalTitle) {
    modalTitle.textContent = displayTitle || '信件內容';
  }

  const timeEl = document.getElementById('reader-mail-time');
  const bodyEl = document.getElementById('reader-mail-body');
  if (timeEl) timeEl.textContent = mail.formattedTime || '';
  if (bodyEl) {
    const visibleMessages = options.fromSettings && Array.isArray(mail.messages)
      ? mail.messages.slice(0, 1)
      : mail.messages;

    bodyEl.innerHTML = renderThreadHistoryHTML(visibleMessages, mail.content, mail.formattedTime);
  }

  const boundChannel = getRecordChannel(mail);
  const lastMsg =
    Array.isArray(mail.messages) && mail.messages.length > 0
      ? mail.messages[mail.messages.length - 1]
      : null;

  const lastAccountRole =
    mail.lastAccountRole ||
    lastMsg?.accountRole ||
    (lastMsg?.senderRole === 'USER_ME' ? 'admin' : boundChannel);

  const isAdminSelfThread =
    mail?.isAdminSelfThread === true ||
    boundChannel === 'admin' ||
    (ACCOUNT_ROLE === 'admin' && mail?.initialAccountRole === 'admin');

  const canReplyNow =
    (ACCOUNT_ROLE === 'admin' && isAdminSelfThread)
      ? true
      : (lastAccountRole !== ACCOUNT_ROLE);

  const replyInput = document.getElementById('reader-reply-input');
  const replyBtn = document.getElementById('btn-submit-reply');

  if (replyInput) {
    replyInput.value = '';
    replyInput.disabled = !canReplyNow;
    replyInput.placeholder = canReplyNow
      ? '輸入你想回覆的話...'
      : '你已經回覆過拉！\n要先等待對方回信哦～';
  }

  document.getElementById('mail-reader-modal')?.classList.remove('hidden');
  scrollMailBodyToBottom();

  if (!mail.isRead && !mail.isVirtualMoodThread) {
    mail.isRead = true;
    renderWatercolorInbox();
    try {
      await fetch(`${CHAT_API_URL}/api/mail/read`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mailId: mail.id, role: ACCOUNT_ROLE }),
      });
    } catch (_) {}
  }

  if (!replyBtn) return;
  const newReplyBtn = replyBtn.cloneNode(true);
  replyBtn.parentNode.replaceChild(newReplyBtn, replyBtn);

  newReplyBtn.disabled = !canReplyNow;
  newReplyBtn.style.opacity = canReplyNow ? '1' : '0.5';
  newReplyBtn.textContent = canReplyNow ? '送出回覆' : '等待回覆';

  if (!canReplyNow) return;

  newReplyBtn.addEventListener('click', async () => {
    const inputEl = document.getElementById('reader-reply-input');
    const replyContent = (inputEl?.value || '').trim();
    if (!replyContent) {
      showToast('請先輸入回覆內容哦！');
      return;
    }

    newReplyBtn.disabled = true;
    const origText = newReplyBtn.textContent;
    newReplyBtn.textContent = '傳送中...';

    const cleanBaseTitle = String(mail.baseTitle || mail.title || '')
      .replace(/\s*\(test\)\s*$/gi, '')
      .replace(/\s*\(\d+\)\s*$/g, '')
      .trim();

    try {
      const endpoint = mail.isVirtualMoodThread
        ? `${CHAT_API_URL}/api/mail`
        : `${CHAT_API_URL}/api/mail/reply`;
      const payload = mail.isVirtualMoodThread
        ? {
            title: cleanBaseTitle,
            content: replyContent,
            moodId: mail.moodId,
            targetRole: isAdminSelfThread ? 'admin' : boundChannel,
            channel: isAdminSelfThread ? 'admin' : boundChannel,
            accountRole: ACCOUNT_ROLE,
            senderRole: USER_ROLE,
            senderName: getRoleDisplayName(ACCOUNT_ROLE),
            replyOnlyToInbox: true,
          }
        : {
            mailId: mail.id,
            content: replyContent,
            accountRole: ACCOUNT_ROLE,
            senderRole: USER_ROLE,
            senderName: getRoleDisplayName(ACCOUNT_ROLE),
            replyOnlyToInbox: true,
          };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success !== false) {
        if (options.fromSettings && mail.moodId && !isAdminSelfThread) {
          markMoodAsRepliedInSettings(mail.moodId);
        }
        if (Array.isArray(data.mails)) {
          cloudMails = data.mails;
        }
        if (Array.isArray(data.moods)) {
          cloudMoods = data.moods;
        }
        renderWatercolorInbox();
        renderDevLogs();
        updateSettingsUnreadDot();
        showToast('回覆送出拉！！');
        document.getElementById('mail-reader-modal')?.classList.add('hidden');
        if (options.fromSettings) {
          markAllIncomingMoodsAsSeen();
          document.getElementById('settings-modal')?.classList.remove('hidden');
        }
      } else {
        showToast(data.error || '送出失敗，需要稍後再試哦！');
      }
    } catch (_) {
      showToast('網路卡卡嘟，送不出去呀，稍後再試哦！');
    } finally {
      newReplyBtn.disabled = false;
      newReplyBtn.textContent = origText || '送出回覆';
    }
  });
}

function escapeText(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getDaysTogether() {
  const start = new Date(CONFIG.anniversaryDate);
  const now = new Date();
  return Math.max(1, Math.floor((now - start) / 86400000));
}

function getBirthdayDaysLeft() {
  const now = new Date();
  let target = new Date(now.getFullYear(), CONFIG.birthdayMonth - 1, CONFIG.birthdayDay);
  if (now.getMonth() === CONFIG.birthdayMonth - 1 && now.getDate() === CONFIG.birthdayDay) {
    return 0;
  }
  if (now > target) {
    target = new Date(now.getFullYear() + 1, CONFIG.birthdayMonth - 1, CONFIG.birthdayDay);
  }
  return Math.ceil((target - now) / 86400000);
}

function updateDatesAndStats() {
  const daysEl = document.getElementById('stat-days');
  if (daysEl) daysEl.textContent = getDaysTogether();

  const daysLeft = getBirthdayDaysLeft();
  const countdownEl = document.getElementById('stat-countdown-text');
  if (countdownEl) {
    if (birthdayOverride === 'birthday' || (birthdayOverride === 'auto' && daysLeft === 0)) {
      countdownEl.innerHTML = '🎂 今天是 <strong>8/9 生日！</strong>';
    } else if (birthdayOverride === 'countdown') {
      countdownEl.innerHTML = '倒數 <strong>3</strong> 天拉拉拉！';
    } else if (daysLeft <= 7) {
      countdownEl.innerHTML = `倒數 <strong>${daysLeft}</strong> 天拉拉拉！`;
    } else {
      countdownEl.innerHTML = `生日倒數 <strong>${daysLeft}</strong> 天`;
    }
  }

  renderHeartsUI();
  renderFullnessUI();
}

export function addHearts(amount) {
  return calculateAndApplyHearts(amount);
}

export function resolveTimePhase() {
  if (timeOverride !== 'auto') return timeOverride;
  const h = new Date().getHours();
  if (h >= 6 && h <= 11) return 'morning';
  if (h >= 12 && h <= 17) return 'day';
  if (h >= 18 && h <= 20) return 'dusk';
  if (h >= 21 && h <= 23) return 'night';
  return 'midnight';
}

function initModalBackAndBackdropNavigation() {
  const modalOrder = [
    'global-confirm-delete',
    'clear-chat-confirm-modal',
    'compose-mail-modal',
    'mail-reader-modal',
    'inbox-modal',
    'settings-modal',
    'memory-modal',
    'storybook-modal',
    'puzzle-modal',
    'letter-modal',
    'push-prompt-modal',
    'gps-prompt-modal',
  ];

  const getOpenModals = () =>
    modalOrder
      .map((id) => document.getElementById(id))
      .filter((el) => el && !el.classList.contains('hidden'));

  const stepBackModal = (modalEl) => {
    if (!modalEl || modalEl.classList.contains('hidden')) return;

    if (modalEl.id === 'compose-mail-modal') {
      modalEl.classList.add('hidden');
      markAllIncomingMoodsAsSeen();
      document.getElementById('settings-modal')?.classList.remove('hidden');
      return;
    }

    modalEl.classList.add('hidden');
  };

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    if (backdrop.id === 'birthday-welcome-modal') return;

    backdrop.addEventListener('click', (e) => {
      if (e.target !== backdrop) return;

      const activeEl = document.activeElement;
      const isTypingInsideModal =
        activeEl &&
        backdrop.contains(activeEl) &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');

      if (isTypingInsideModal) {
        activeEl.blur();
        return;
      }

      stepBackModal(backdrop);
    });
  });

  let ignoringPopState = false;
  const observer = new MutationObserver((mutations) => {
    if (ignoringPopState) return;
    for (const m of mutations) {
      if (m.type === 'attributes' && m.attributeName === 'class') {
        const target = m.target;
        if (!target.classList?.contains('modal-backdrop')) continue;
        if (!target.classList.contains('hidden')) {
          history.pushState({ starryCampModal: target.id }, '');
        }
      }
    }
  });

  modalOrder.forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      observer.observe(el, { attributes: true, attributeFilter: ['class'] });
    }
  });

    window.addEventListener('popstate', () => {
    // 1. 優先關閉彈窗
    const openList = getOpenModals();
    if (openList.length > 0) {
      ignoringPopState = true;
      stepBackModal(openList[0]);
      setTimeout(() => {
        ignoringPopState = false;
      }, 0);
      return;
    }

    // 2. 處理分頁返回：只有聊天室會切回上一個非聊天室分頁，其他分頁留在原地
    const currentActiveTab = document.querySelector('.page.active')?.dataset.page || 'camp';

    if (currentActiveTab === 'chat') {
      const targetTab = lastNonChatTab && lastNonChatTab !== 'chat' ? lastNonChatTab : 'camp';
      switchTab(targetTab, { fromPopstate: true });
      try {
        history.replaceState({ starryCampTab: targetTab }, '');
      } catch (_) {}
    } else {
      try {
        history.pushState({ starryCampTab: currentActiveTab }, '');
      } catch (_) {}
    }
  });
}

export function isBirthdayActive() {
  if (birthdayOverride === 'birthday') return true;
  if (birthdayOverride === 'auto' && getBirthdayDaysLeft() === 0) return true;
  return false;
}

function isCountdownActive() {
  if (birthdayOverride === 'countdown') return true;
  const d = getBirthdayDaysLeft();
  return birthdayOverride === 'auto' && d > 0 && d <= 7;
}

function applyBirthdayMode() {
  const bday = isBirthdayActive();
  const cd = isCountdownActive();

  document.getElementById('mystery-box-btn')?.classList.toggle('hidden', !cd);
  document.getElementById('party-hats')?.classList.toggle('hidden', !bday);
  document.getElementById('birthday-cake-prop')?.classList.toggle('hidden', !bday);
  document.getElementById('shooting-stars-hunt')?.classList.toggle('hidden', !bday);
  document.getElementById('fireworks-canvas')?.classList.toggle('hidden', !bday);

  if (bday) {
    renderShootingStarsHunt();
    startFireworks();
  }
  renderFoodMenu();
  renderMemories();
  updateDatesAndStats();
}

function renderShootingStarsHunt() {
  const container = document.getElementById('shooting-stars-hunt');
  if (!container) return;
  container.innerHTML = '';
  const positions = [
    { left: '14%', top: '18%' },
    { left: '72%', top: '14%' },
    { left: '46%', top: '10%' },
    { left: '22%', top: '42%' },
    { left: '80%', top: '48%' }
  ];
  positions.forEach((pos, idx) => {
    if (state.foundStars.includes(idx)) return;
    const btn = document.createElement('button');
    btn.className = 'hunt-star-btn';
    btn.textContent = '🌠';
    btn.style.left = pos.left;
    btn.style.top = pos.top;
    btn.addEventListener('click', () => {
      state.foundStars.push(idx);
      saveState(state);
      btn.remove();
      if (state.foundStars.length >= 5) {
        openLetterModal('💌 神秘箱子的超長告白信', BIRTHDAY_LETTER);
      }
    });
    container.appendChild(btn);
  });
}

function openLetterModal(title, body) {
  document.getElementById('letter-title').textContent = title;
  document.getElementById('letter-body').innerHTML = body.replace(/\n/g, '<br>');
  document.getElementById('letter-modal').classList.remove('hidden');
}

function startFireworks() {
  const canvas = document.getElementById('fireworks-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  canvas.width = canvas.offsetWidth || 400;
  canvas.height = canvas.offsetHeight || 700;
  if (canvas._running) return;
  canvas._running = true;

  const particles = [];
  const spawn = () => {
    const cx = Math.random() * canvas.width;
    const cy = 60 + Math.random() * (canvas.height * 0.35);
    const colors = ['#ffb3c6', '#ffe082', '#b5ead7', '#c7ceea'];
    const color = colors[Math.floor(Math.random() * colors.length)];
    for (let i = 0; i < 22; i++) {
      const a = (Math.PI * 2 * i) / 22;
      const spd = 1.5 + Math.random() * 2.5;
      particles.push({ x: cx, y: cy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, life: 45, color });
    }
  };
  spawn();
  const loop = () => {
    if (!isBirthdayActive()) {
      canvas._running = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (Math.random() < 0.04) spawn();
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.03;
      p.life--;
      ctx.globalAlpha = Math.max(0, p.life / 45);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      if (p.life <= 0) particles.splice(i, 1);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

function bindModals() {
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.close;

      if (targetId === 'compose-mail-modal') {
        document.getElementById('compose-mail-modal')?.classList.add('hidden');
        markAllIncomingMoodsAsSeen();
        document.getElementById('settings-modal')?.classList.remove('hidden');
        return;
      }

      if (targetId === 'mail-reader-modal') {
        document.getElementById('mail-reader-modal')?.classList.add('hidden');

        if (openedFromSettings) {
          openedFromSettings = false;
          const settingsModal = document.getElementById('settings-modal');
          if (settingsModal) settingsModal.classList.remove('hidden');
        } else {
          document.getElementById('inbox-modal')?.classList.remove('hidden');
        }
        return;
      }

      document.getElementById(targetId)?.classList.add('hidden');
    });
  });

  document.getElementById('mystery-box-btn')?.addEventListener('click', () => {
    const msg = '這是秘密！不告訴你嘻嘻嘻！';
    setMoodBubbleText(msg);
  });

  document.getElementById('btn-open-birthday')?.addEventListener('click', () => {
    document.getElementById('birthday-welcome-modal')?.classList.add('hidden');
    soundEngine.speakFallback('美莓！生日快樂呀！快點來點蠟燭許願哦！');
  });

  document.getElementById('btn-blow-candle')?.addEventListener('click', async () => {
    document.getElementById('candle-8')?.classList.add('blown');
    document.getElementById('candle-9')?.classList.add('blown');
    openLetterModal('🎂 專屬生日賀卡', '許願成功！蠟燭熄滅囉～\n祝最可愛的美莓 8/9 生日快樂，願你的每個願望都在星空下實現 ♡');
  });

  document.getElementById('btn-open-puzzle')?.addEventListener('click', () => {
    initPuzzle();
    document.getElementById('puzzle-modal')?.classList.remove('hidden');
  });
}

function initPuzzle() {
  const grid = document.getElementById('puzzle-grid');
  const winMsg = document.getElementById('puzzle-win-msg');
  if (!grid || !winMsg) return;
  winMsg.classList.add('hidden');
  let order = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort(() => Math.random() - 0.5);
  let selectedIdx = null;

  const render = () => {
    grid.innerHTML = '';
    order.forEach((tileVal, idx) => {
      const div = document.createElement('div');
      div.className = `puzzle-tile ${selectedIdx === idx ? 'selected' : ''}`;
      div.style.backgroundImage = "url('./assets/web/06_general/Action/01_campsite/Action1.webp')";
      const x = (tileVal % 3) * 50;
      const y = Math.floor(tileVal / 3) * 50;
      div.style.backgroundPosition = `${x}% ${y}%`;
      div.addEventListener('click', () => {
        if (selectedIdx === null) {
          selectedIdx = idx;
          render();
        } else {
          [order[selectedIdx], order[idx]] = [order[idx], order[selectedIdx]];
          selectedIdx = null;
          render();
          if (order.every((v, i) => v === i)) {
            winMsg.classList.remove('hidden');
            soundEngine.speakFallback('以後的每一年，我都會在唷！生日快樂呀小寶！');
          }
        }
      });
      grid.appendChild(div);
    });
  };
  render();
}