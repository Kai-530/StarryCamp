// app.js：
// 主入口與總協調層（模組匯入、角色版面、雲端同步、信箱與心情串、推播、彈窗 history 與 Splash 預載）

/* ============================================================
   匯入：資料、音效、狀態存取、各功能模組
   ============================================================ */
import {
  CONFIG,
  MEMORIES_DATA,
  FOOD_ITEMS,
} from './data.js';

import { soundEngine } from './audio.js';
import { loadState } from './storage.js';

import { bindChat, renderChat } from './features/chat.js?v=40';
import { bindNavigation, switchTab, lastNonChatTab } from './features/navigation.js';
import { bindCampMoodKeyboardShift, bindCampPage } from './features/camp.js?v=40';
import { renderMemories } from './features/memories.js';
import { initWeather } from './features/weather.js?v=40';
import { renderFeedLogs, renderFoodMenu } from './features/food.js';

import {
  bindSleepPage,
  closeStorybookModal,
} from './features/sleep.js';

import {
  hasRepliedMoodInSettings,
  markMoodAsRepliedInSettings,
  submitCloudMail,
} from './features/mail.js';

import { bindSettingsModal, closeAdminAuthModalFromPopstate, requestMailboxAccess } from './features/settings.js';
import { getAdminAuthHeaders, getAdminMailAuthHeaders, clearAdminToken, consumeAdminAuthExpiredNotice } from './features/admin-auth.js';
import { getUserMailAuthHeaders, hasUserMailToken, clearUserMailToken } from './features/user-mail-auth.js';

/* 從新拆出的模組匯入 */
import {
  ACCOUNT_ROLE,
  USER_ROLE,
  HAS_SETTINGS_BUTTON,
  getRoleDisplayName,
} from './features/role.js';

import {
  renderHeartsUI,
  renderFullnessUI,
  startFullnessDecayLoop,
} from './features/economy.js';

import {
  getRoleMoodLogs,
  saveRoleMoodLogs,
} from './features/chat-storage.js';

/* ============================================================
   信箱專屬 Token：依照目前帳號角色取得驗證標頭
   ============================================================ */
function getMailAuthHeaders() {
  if (ACCOUNT_ROLE === 'admin') {
    return getAdminMailAuthHeaders();
  }

  if (ACCOUNT_ROLE === 'user') {
    return getUserMailAuthHeaders();
  }

  // tester 不需要信箱密碼
  return {};
}

/* ============================================================
   全域狀態與時間覆寫
   ============================================================ */
const state = loadState();
let timeOverride = 'auto';
export let tabHistoryStack = ['camp'];
let isHandlingTabPopstate = false;

/* ============================================================
   localStorage key 與未讀愛心樣式常數
   ============================================================ */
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

/* ============================================================
   未讀愛心 inline style 字串
   ============================================================ */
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

/* ============================================================
   紀錄頻道與回覆數、標題組合
   ============================================================ */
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

/* ============================================================
   已讀信件 id 集合存取
   ============================================================ */
function loadSeenInboxMailIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_INBOX_MAIL_IDS_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch (_) {
    return new Set();
  }
}

/* ============================================================
   已讀信件與未讀徽章
   ============================================================ */
function saveSeenInboxMailIds(idSet) {
  try {
    localStorage.setItem(SEEN_INBOX_MAIL_IDS_KEY, JSON.stringify([...idSet]));
  } catch (_) {}
}

// 結合信件 id 與最新版本標記，避免有新回信時仍被視為已看過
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

/* ============================================================
   管理者：已讀心情 id、未讀小紅點
   ============================================================ */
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
  return cloudMoods.filter((m) => isInitialRecyclingMoodRecord(m));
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

/* ============================================================
   依角色調整版面：settings 按鈕、heart 位置、信箱位置
   ============================================================ */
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

/* ============================================================
   雲端資料：moods / mails、API URL
   ============================================================ */
export let cloudMoods = [];
let cloudMails = [];
let openedFromSettings = false;
let openedMailId = null;

export const CHAT_API_URL = 'https://starry-camp-chat.a44911059.workers.dev';

/* ============================================================
   氣泡文字工具
   ============================================================ */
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
  const skyDefault = '可以輸入心情來和我聊聊哦！機緣巧合收到訊息後會儘快回覆噠！';
  setSkyBubbleText(skyDefault);

  const bubbleEl = document.getElementById('bunny-mood-bubble-text');
  if (bubbleEl && state.customDevReply) {
    bubbleEl.classList.remove('weather-display');
    bubbleEl.innerHTML = state.customDevReply;
  }
}

/* ============================================================
   時間格式：露營地時間戳、標題回覆數、信件排序解析
   ============================================================ */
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

function parseMailTimestamp(rawValue) {
  if (typeof rawValue === 'number') {
    return Number.isFinite(rawValue) ? rawValue : 0;
  }
  if (typeof rawValue !== 'string') return 0;
  const trimmed = rawValue.trim();
  if (!trimmed) return 0;

  const parsedIso = Date.parse(trimmed);
  if (Number.isFinite(parsedIso)) return parsedIso;

  const zhMatch = trimmed.match(
    /^(\d{4})年(\d{1,2})月(\d{1,2})日(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/
  );
  if (zhMatch) {
    const dt = new Date(
      Number(zhMatch[1]),
      Number(zhMatch[2]) - 1,
      Number(zhMatch[3]),
      Number(zhMatch[4] || 0),
      Number(zhMatch[5] || 0),
      Number(zhMatch[6] || 0)
    );
    return Number.isFinite(dt.getTime()) ? dt.getTime() : 0;
  }

  return 0;
}

function getMailActivityTimestamp(mail) {
  if (!mail || typeof mail !== 'object') return 0;
  const candidates = [mail.updatedAt, mail.createdAt, mail.formattedTime];
  for (const raw of candidates) {
    const ts = parseMailTimestamp(raw);
    if (ts > 0) return ts;
  }
  return 0;
}

/* ============================================================
   信件串內容 HTML 產生
   ============================================================ */
function renderThreadHistoryHTML(messages = [], fallbackBody = '', fallbackTime = '') {
  if (!Array.isArray(messages) || messages.length === 0) {
    const safeFallback = String(fallbackBody || '').trim();
    return `
      <div style="
        padding: 10px 12px;
        border-radius: 12px;
        background: rgba(255, 250, 240, 0.92);
        border: 1.5px dashed rgba(180, 140, 120, 0.65);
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
          border: 1.5px dashed rgba(180, 140, 120, 0.65);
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

/* ============================================================
   信件內文捲到底
   ============================================================ */
function scrollMailBodyToBottom() {
  const bodyEl = document.getElementById('reader-mail-body');
  if (!bodyEl) return;

  const lastCard = bodyEl.lastElementChild;
  const jumpToLatestTop = () => {
    if (!lastCard) return;
    const isFallbackSingleBox =
      bodyEl.children.length === 1 &&
      !lastCard.querySelector('strong');

    if (isFallbackSingleBox) {
      bodyEl.scrollTop = bodyEl.scrollHeight;
      return;
    }

    // 留一點頂部緩衝（8px），避免最新一則的寄件人/時間列緊貼邊緣
    const targetTop = Math.max(0, lastCard.offsetTop - bodyEl.offsetTop - 8);
    bodyEl.scrollTop = targetTop;
  };

  requestAnimationFrame(() => {
    jumpToLatestTop();
    setTimeout(jumpToLatestTop, 60);
    setTimeout(jumpToLatestTop, 180);
  });
}

/* ============================================================
   從設定頁點一則心情 → 打開信件閱讀（虛擬 thread）
   ============================================================ */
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

/* ============================================================
   設定頁：心情紀錄列表
   ============================================================ */
export function renderDevLogs() {
  const el = document.getElementById('dev-mood-logs');
  if (!el) return;

  const list = getInitialMoodsList().slice(0, 40);

  if (list.length === 0) {
    el.style.display = 'flex';
    el.style.flexDirection = 'column';
    el.style.alignItems = 'center';
    el.style.justifyContent = 'center';
    el.style.minHeight = '320px';
    el.style.paddingBottom = '48px';
    el.innerHTML = `<div class="empty-inbox-placeholder" style="color:#85685b; font-size:14px; font-weight:700; margin:0; padding:0; transform:none; text-align:center;">目前還沒有心情紀錄</div>`;
    return;
  }

  el.style.display = '';
  el.style.flexDirection = '';
  el.style.alignItems = '';
  el.style.justifyContent = '';
  el.style.minHeight = '';
  el.style.paddingBottom = '';
  el.innerHTML = '';
  list.forEach((m) => {
    const timeLabel = m.formattedTime || '';
    const moodText = getDisplayTitleForRole(m, ACCOUNT_ROLE) || '心情小記';
    const recordCh = getRecordChannel(m);
    const initialRole = m.initialAccountRole || recordCh;
    const isAdminSelfMood = ACCOUNT_ROLE === 'admin' && initialRole === 'admin';
    const isAlreadyRepliedInSettings = hasRepliedMoodInSettings(m.id);
    const canReplyNow = !isAlreadyRepliedInSettings && (isAdminSelfMood || initialRole !== ACCOUNT_ROLE);

    const btnLabel = isAlreadyRepliedInSettings
      ? '已回信'
      : isAdminSelfMood || initialRole !== ACCOUNT_ROLE
        ? '回信'
        : '待回覆';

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
        <button type="button" class="admin-delete-btn">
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
        showToast(
          isAlreadyRepliedInSettings && isAdminSelfMood
            ? '這則已經回信過囉，可到專屬信箱繼續回覆！'
            : '對方還沒回覆這則話題，要先等對方回信哦！'
        );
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
              headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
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
          showToast('心情記錄成功刪除拉！');
        } catch (_) {
          showToast('紀錄刪除失敗，請稍後再試哦！');
        }
      });
    });

    el.appendChild(row);
  });
}


/* ============================================================
   信封未讀徽章樣式
   ============================================================ */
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
  badgeEl.style.zIndex = '9999';
  badgeEl.style.pointerEvents = 'none';
}

/* ============================================================
   簡易按壓樣式（給確認彈窗取消／全部已讀用）
   ============================================================ */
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

/* ============================================================
   裁切 AI 心情回覆到 45 字內（優先切在標點）
   ============================================================ */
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

/* ============================================================
   綁定簡易按壓按鈕
   ============================================================ */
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

/* ============================================================
   睡覺頁：按鈕按下時同步縮放旁邊文字
   ============================================================ */
function bindButtonLabelPressAnimations() {
  const pressedLabels = new Set();

  const releaseLabels = () => {
    pressedLabels.forEach((label) => {
      label.classList.remove('is-pressing-with-button');
    });
    pressedLabels.clear();
  };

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

/* ============================================================
   寫信彈窗：右上返回／關閉按鈕
   ============================================================ */
function setupComposeModalNavigation() {
  const composeModal = document.getElementById('compose-mail-modal');
  const closeComposeBtn = document.getElementById('btn-close-compose');
  if (!composeModal || !closeComposeBtn) return;

  // 複製替換按鈕以清除先前綁定的監聽器，避免重複觸發
  const freshBtn = closeComposeBtn.cloneNode(true);
  closeComposeBtn.replaceWith(freshBtn);

  freshBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();

    composeModal.classList.add('hidden');

    if (composeModal.dataset.prevModalId) {
      const prevModal = document.getElementById(composeModal.dataset.prevModalId);
      if (prevModal) {
        prevModal.classList.remove('hidden');
      }
      delete composeModal.dataset.prevModalId;
    }
  });
}

function openComposeModal(fromModalId = '') {
  const composeModal = document.getElementById('compose-mail-modal');
  if (!composeModal) return;

  if (fromModalId) {
    composeModal.dataset.prevModalId = fromModalId;
  }

  composeModal.classList.remove('hidden');
  setupComposeModalNavigation();
}

document.addEventListener('DOMContentLoaded', setupComposeModalNavigation);

/* ============================================================
   全域刪除確認彈窗
   ============================================================ */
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

/* ============================================================
   啟動：DOMContentLoaded 後初始化所有模組
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  registerSW();
  initMoodBubble();
  initWeather();
  applyRoleLayout();
  styleEnvelopeUnreadBadge();
  startFullnessDecayLoop();
  renderFeedLogs();
  updateDatesAndStats();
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

  const splashPromise = initSplash();
  const initialSyncPromise = syncCloudCampData(true);
  setInterval(() => syncCloudCampData(false), 15000);

  Promise.all([splashPromise, initialSyncPromise]).then(() => {
    if (
      ACCOUNT_ROLE === 'admin' &&
      consumeAdminAuthExpiredNotice()
    ) {
      showToast('管理員驗證已過期或失效，請重新輸入密碼哦！');
    }
  });
});

/* ============================================================
   全域點擊音效
   ============================================================ */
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
      'button, .nav-tab, .mood-btn, .polaroid-card, [role="button"]'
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

/* ============================================================
   載入畫面：進度條、星星、百分比
   ============================================================ */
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

/* ============================================================
   延遲按鈕動作：先播放 is-pressing 再觸發 click
   ============================================================ */
function bindDelayedButtonActions() {
  let allowBypass = false;

  document.addEventListener('click', (e) => {
    if (allowBypass) return;

    const btn = e.target.closest(
      'button, .mood-btn, .polaroid-card, .watercolor-view-btn, .watercolor-read-all-btn, .watercolor-close-btn, .close-modal-btn'
    );
    if (!btn || btn.disabled) return;

    if (btn.id === 'btn-chat-send') return;

    if (
      btn.id === 'btn-inbox-read-all' ||
      btn.id === 'btn-global-cancel' ||
      btn.id === 'btn-global-confirm' ||
      btn.id === 'btn-cancel-clear'
    ) {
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

/* ============================================================
   載入畫面：預載所有圖片、字型，完成後淡出
   ============================================================ */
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

  // 平滑追趕實際載入進度，全部完成後拉滿至 100%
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
  ];
  dataCollections.forEach(addAssetUrl);

  const webAssets = [
    './assets/web/background/00_loading.webp',
    './assets/web/background/01_campsite.webp',
    './assets/web/background/02_memoir.webp',
    './assets/web/background/03_chat.webp',
    './assets/web/background/04_meal.webp',
    './assets/web/background/05_sleep.webp',

    './assets/web/00_loading/Icon.webp',
    './assets/web/00_loading/Load decoration.webp',
    './assets/web/00_loading/Load point.webp',
    './assets/web/00_loading/Loading progress.webp',
    './assets/web/00_loading/Loading progress bar.webp',
    './assets/web/00_loading/Loading.webp',
    './assets/web/00_loading/Sleep.webp',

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

    './assets/web/02_memoir/Notebook.webp',
    './assets/web/02_memoir/Photo1.webp',
    './assets/web/02_memoir/Photo2.webp',
    './assets/web/02_memoir/Photo3.webp',
    './assets/web/02_memoir/Photo4.webp',
    './assets/web/02_memoir/Polaroid photos.webp',
    './assets/web/02_memoir/Stationery.webp',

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

    './assets/web/05_sleep/Campfire sound.webp',
    './assets/web/05_sleep/Pause button.webp',
    './assets/web/05_sleep/Play button.webp',
    './assets/web/05_sleep/Play drag button.webp',
    './assets/web/05_sleep/Playback progress bar.webp',
    './assets/web/05_sleep/Playback progress.webp?v=2',
    './assets/web/05_sleep/Rain sound.webp',
    './assets/web/05_sleep/Read-book.webp',
    './assets/web/05_sleep/Repeat playback button.webp',
    './assets/web/05_sleep/Sleep frame.webp',
    './assets/web/05_sleep/Story book.webp',
    './assets/web/05_sleep/Story box.webp',
    './assets/web/05_sleep/Story cover.webp',
    './assets/web/05_sleep/Story frame.webp',
    './assets/web/05_sleep/Waves sound.webp',
    './assets/web/05_sleep/White noise.webp',

    './assets/web/06_general/Action/00_loading/Action-gif.gif',
    './assets/web/06_general/Action/01_campsite/Action-gif.gif',
    './assets/web/06_general/Action/01_campsite/Action-gif2.gif',
    './assets/web/06_general/Action/02_memoir/Action-gif.gif',
    './assets/web/06_general/Action/04_meal/Cappuccino.webp',
    './assets/web/06_general/Action/04_meal/Caramel pudding.webp',
    './assets/web/06_general/Action/04_meal/Honey milk.webp',
    './assets/web/06_general/Action/04_meal/Normal.webp',
    './assets/web/06_general/Action/04_meal/Normal-eat.webp',
    './assets/web/06_general/Action/04_meal/Strawberry cake.webp',
    './assets/web/06_general/Action/04_meal/Tiramisu.webp',
    './assets/web/06_general/Action/04_meal/Water.webp',

    './assets/web/06_general/Decoration/Claw decoration.webp',
    './assets/web/06_general/Decoration/Heart blank.webp',
    './assets/web/06_general/Decoration/Heart filling.webp',
    './assets/web/06_general/Decoration/Moon decoration.webp',
    './assets/web/06_general/Decoration/Mouse.webp',
    './assets/web/06_general/Decoration/Puppy review.webp',
    './assets/web/06_general/Decoration/Settings.webp',
    './assets/web/06_general/Decoration/Star decorations.webp',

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

    './assets/web/06_general/Guided/Campsite.webp',
    './assets/web/06_general/Guided/Chat.webp',
    './assets/web/06_general/Guided/Click status.webp',
    './assets/web/06_general/Guided/Guided tour.webp',
    './assets/web/06_general/Guided/Meal.webp',
    './assets/web/06_general/Guided/Memoir.webp',
    './assets/web/06_general/Guided/Sleep.webp',
    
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
  await new Promise((resolve) => {
    setTimeout(() => {
      splash.classList.add('hidden');
      resolve();
    }, 550);
  });
}

/* ============================================================
   註冊 Service Worker
   ============================================================ */
function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

/* ============================================================
   Toast 提示
   ============================================================ */
export function showToast(msg) {
  const el = document.getElementById('toast-banner');
  if (!el) return;

  if (el.parentElement !== document.body) {
    document.body.appendChild(el);
  }

  el.style.position = 'absolute';
  el.style.zIndex = '700';
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 2600);
}

globalThis.showToast = showToast;

/* ============================================================
   OneSignal 推播：首次開關提示、鈴鐺顯示、登入角色
   ============================================================ */
const PUSH_ENABLED_KEY = 'starry_camp_push_enabled_v2';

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

      // 單次綁定推播點擊監聽，點信件通知時同步信箱並直接開啟對應信件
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
      console.log('此裝置的 OneSignal ID:', playerId);
    } catch (_) {}
  });
}

/* ============================================================
   信箱與推播提示彈窗事件
   ============================================================ */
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
          showToast('通知開啓成功！有新信件會第一時間通知您哦！');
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

    requestMailboxAccess(async () => {
      const modal = document.getElementById('inbox-modal');
      if (modal) modal.classList.remove('hidden');
      await syncCloudCampData(false);
      markCurrentMailsSeenInInbox();
      renderWatercolorInbox();
    });
  });

  document.getElementById('btn-close-inbox')?.addEventListener('click', () => {
    document.getElementById('inbox-modal')?.classList.add('hidden');
  });

  document.getElementById('btn-inbox-read-all')?.addEventListener('click', async () => {
    cloudMails = cloudMails.map((m) => ({ ...m, isRead: true }));
    markCurrentMailsSeenInInbox();
    renderWatercolorInbox();
    showToast('全部信件都已標記為已讀拉！');
    try {
      await fetch(`${CHAT_API_URL}/api/mail/read`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getMailAuthHeaders() },
        body: JSON.stringify({ readAll: true, role: ACCOUNT_ROLE }),
      });
    } catch (_) {}
  });

  document.getElementById('btn-close-mail-reader')?.addEventListener('click', () => {
    openedMailId = null;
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
  });
}

/* ============================================================
   雲端同步：moods / mails
   ============================================================ */
export async function syncCloudCampData(isInitial = false) {
  try {
    const query = `?role=${encodeURIComponent(ACCOUNT_ROLE)}`;
    const mailHeaders = getMailAuthHeaders();
    const adminHeaders = getAdminAuthHeaders();
    const headers = ACCOUNT_ROLE === 'admin'
      ? (mailHeaders.Authorization ? mailHeaders : adminHeaders)
      : ACCOUNT_ROLE === 'user' ? mailHeaders : {};
    const hadAdminToken = Boolean(headers.Authorization);
    let res = await fetch(`${CHAT_API_URL}/api/sync${query}`, { headers });
    if (ACCOUNT_ROLE === 'admin' && res.status === 401 && mailHeaders.Authorization && adminHeaders.Authorization) {
      res = await fetch(`${CHAT_API_URL}/api/sync${query}`, { headers: adminHeaders });
    }
    if (!res.ok) {
      if (res.status === 401 && ACCOUNT_ROLE === 'admin' && hadAdminToken) {
        // Scoped token may have been revoked; keep settings and mailbox tokens independent.
      }
      if (res.status === 401 && ACCOUNT_ROLE === 'user') clearUserMailToken();
      return false;
    }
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
    console.error('同步失敗:', err);
    return false;
  }
}

/* ============================================================
   信箱列表渲染
   ============================================================ */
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

  const sortedMails = [...cloudMails].sort(
    (a, b) => getMailActivityTimestamp(b) - getMailActivityTimestamp(a)
  );

  sortedMails.forEach((mail) => {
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
              headers: { 'Content-Type': 'application/json', ...getMailAuthHeaders() },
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
          if (openedMailId === mail.id) {
            openedMailId = null;
          }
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
          showToast('信件刪除成功拉！');
        } catch (err) {
          showToast('信件刪除失敗，請稍後再試哦！');
        }
      });
    });

    listEl.appendChild(row);
  });
}

/* ============================================================
   信件閱讀回覆草稿存取（localStorage）
   ============================================================ */
function getReaderReplyDraftKey(mail, fromSettings = false) {
  const scope = fromSettings ? 'settings_reply' : 'inbox_reply';
  const targetId = mail?.isVirtualMoodThread
    ? (mail?.moodId || mail?.id || 'unknown')
    : (mail?.id || mail?.moodId || 'unknown');
  return `starry_camp_reader_draft_${ACCOUNT_ROLE}_${scope}_${targetId}_v1`;
}

function readReaderReplyDraft(key) {
  try {
    return String(localStorage.getItem(key) || '');
  } catch (_) {
    return '';
  }
}

function saveReaderReplyDraft(key, value) {
  try {
    if (!String(value || '').trim()) {
      localStorage.removeItem(key);
      return;
    }
    localStorage.setItem(key, String(value));
  } catch (_) {}
}

function clearReaderReplyDraft(key) {
  try {
    localStorage.removeItem(key);
  } catch (_) {}
}

/* ============================================================
   信件閱讀彈窗：渲染 thread、判斷能否回覆、綁定送出
   ============================================================ */
async function openMailReader(mail, options = {}) {
  const boundMailId = mail?.id ?? null;
  openedMailId = boundMailId;
  openedFromSettings = options.fromSettings || false;

  const readerModal = document.getElementById('mail-reader-modal');
  if (readerModal) {
    readerModal.classList.add('hidden');
    readerModal.dataset.readerSource = openedFromSettings ? 'settings' : 'inbox';
    readerModal.dataset.openedMailId = boundMailId == null ? '' : String(boundMailId);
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

  const alreadyRepliedInSettings = Boolean(
    options.fromSettings && mail.moodId && hasRepliedMoodInSettings(mail.moodId)
  );

  const canReplyNow = alreadyRepliedInSettings
    ? false
    : (ACCOUNT_ROLE === 'admin' && isAdminSelfThread)
      ? true
      : (lastAccountRole !== ACCOUNT_ROLE);

  const readerDraftKey = getReaderReplyDraftKey(mail, Boolean(options.fromSettings));
  const replyInput = document.getElementById('reader-reply-input');
  const replyBtn = document.getElementById('btn-submit-reply');

  if (replyInput) {
    replyInput.value = '';
    replyInput.value = canReplyNow ? readReaderReplyDraft(readerDraftKey) : '';
    replyInput.disabled = !canReplyNow;
    replyInput.readOnly = !canReplyNow;
    replyInput.placeholder = canReplyNow
      ? '輸入你想回覆的話...'
      : alreadyRepliedInSettings
        ? '這則已經回信過囉～'
        : '你已經回覆過拉！\n要先等待對方回信哦～';

    replyInput.oninput = canReplyNow
      ? () => saveReaderReplyDraft(readerDraftKey, replyInput.value)
      : null;
  }

  document.getElementById('mail-reader-modal')?.classList.remove('hidden');
  scrollMailBodyToBottom();

  if (!mail.isRead && !mail.isVirtualMoodThread) {
    mail.isRead = true;
    renderWatercolorInbox();
    try {
      await fetch(`${CHAT_API_URL}/api/mail/read`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getMailAuthHeaders() },
        body: JSON.stringify({ mailId: boundMailId, role: ACCOUNT_ROLE }),
      });
    } catch (_) {}
  }

  if (!replyBtn) return;
  const newReplyBtn = replyBtn.cloneNode(true);
  replyBtn.parentNode.replaceChild(newReplyBtn, replyBtn);

  newReplyBtn.disabled = !canReplyNow;
  newReplyBtn.style.opacity = canReplyNow ? '1' : '0.5';
  newReplyBtn.style.pointerEvents = canReplyNow ? '' : 'none';
  newReplyBtn.textContent = canReplyNow
    ? '送出回覆'
    : alreadyRepliedInSettings
      ? '已回信'
      : '等待回覆';

  if (!canReplyNow) return;

  newReplyBtn.addEventListener('click', async () => {
    const activeModal = document.getElementById('mail-reader-modal');
    const modalMailId = activeModal?.dataset?.openedMailId ?? '';
    if (
      boundMailId == null ||
      openedMailId !== boundMailId ||
      (activeModal && modalMailId !== String(boundMailId))
    ) {
      showToast('信件已切換，請重新確認要回覆的信件哦！');
      return;
    }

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
            mailId: boundMailId,
            content: replyContent,
            accountRole: ACCOUNT_ROLE,
            senderRole: USER_ROLE,
            senderName: getRoleDisplayName(ACCOUNT_ROLE),
            replyOnlyToInbox: true,
          };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getMailAuthHeaders() },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success !== false) {
        clearReaderReplyDraft(readerDraftKey);
        if (inputEl && openedMailId === boundMailId) inputEl.value = '';
        if (options.fromSettings && mail.moodId) {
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
        if (openedMailId === boundMailId) {
          openedMailId = null;
          document.getElementById('mail-reader-modal')?.classList.add('hidden');
          if (options.fromSettings) {
            markAllIncomingMoodsAsSeen();
            document.getElementById('settings-modal')?.classList.remove('hidden');
          }
        }
      } else {
        showToast(data.error || '送出失敗，需要稍後再試哦！');
      }
    } catch (_) {
      showToast('網路卡卡嘟，送不出去呀，稍後再試哦！');
    } finally {
      if (openedMailId === boundMailId) {
        newReplyBtn.disabled = false;
        newReplyBtn.textContent = origText || '送出回覆';
      }
    }
  });
}

/* ============================================================
   HTML escape
   ============================================================ */
function escapeText(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/* ============================================================
   日期與統計：認識天數、生日倒數、愛心、飽足度
   ============================================================ */
function getDaysTogether() {
  const raw = String(CONFIG.anniversaryDate || '').trim();
  const match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const startBase = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(CONFIG.anniversaryDate);

  const now = new Date();
  const startMidnight = new Date(
    startBase.getFullYear(),
    startBase.getMonth(),
    startBase.getDate()
  );
  const nowMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );

  const diffDays = Math.round((nowMidnight - startMidnight) / 86400000);
  return Math.max(1, diffDays + 1);
}

function resolveBirthdayDate(year, month, day) {
  const safeMonth = Number(month);
  const safeDay = Number(day);
  const candidate = new Date(year, safeMonth - 1, safeDay);

  // 處理閏日（如 2/29）在非閏年時退回該月最後一天
  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== safeMonth - 1 ||
    candidate.getDate() !== safeDay
  ) {
    return new Date(year, safeMonth, 0);
  }
  return candidate;
}

function getBirthdayDaysLeft() {
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let targetMidnight = resolveBirthdayDate(
    now.getFullYear(),
    CONFIG.birthdayMonth,
    CONFIG.birthdayDay
  );

  if (targetMidnight < todayMidnight) {
    targetMidnight = resolveBirthdayDate(
      now.getFullYear() + 1,
      CONFIG.birthdayMonth,
      CONFIG.birthdayDay
    );
  }

  return Math.round((targetMidnight - todayMidnight) / 86400000);
}

let midnightTimerId = null;

function scheduleMidnightDatesRefresh() {
  if (midnightTimerId) {
    clearTimeout(midnightTimerId);
    midnightTimerId = null;
  }

  const now = new Date();
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0, 0, 1, 0
  );
  const delayMs = Math.max(1000, nextMidnight.getTime() - now.getTime());

  midnightTimerId = setTimeout(() => {
    updateDatesAndStats();
    scheduleMidnightDatesRefresh();
  }, delayMs);
}

function bindDatesAutoRefresh() {
  if (window.__starryCampDatesRefreshBound) return;
  window.__starryCampDatesRefreshBound = true;

  scheduleMidnightDatesRefresh();

  const refresh = () => {
    updateDatesAndStats();
    scheduleMidnightDatesRefresh();
  };

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
  window.addEventListener('pageshow', refresh);
  window.addEventListener('focus', refresh);
}

function updateDatesAndStats() {
  const daysEl = document.getElementById('stat-days');
  if (daysEl) daysEl.textContent = getDaysTogether();

  const daysLeft = getBirthdayDaysLeft();
  const countdownEl = document.getElementById('stat-countdown-text');
  if (countdownEl) {
    countdownEl.innerHTML =
      daysLeft === 0
        ? '生日拉拉拉！'
        : `生日倒數 <strong>${daysLeft}</strong> 天`;
  }

  renderHeartsUI();
  renderFullnessUI();
  bindDatesAutoRefresh();
}

/* ============================================================
   時間相位：morning / day / dusk / night / midnight
   ============================================================ */
export function resolveTimePhase() {
  if (timeOverride !== 'auto') return timeOverride;
  const h = new Date().getHours();
  if (h >= 6 && h <= 11) return 'morning';
  if (h >= 12 && h <= 17) return 'day';
  if (h >= 18 && h <= 20) return 'dusk';
  if (h >= 21 && h <= 23) return 'night';
  return 'midnight';
}

/* ============================================================
   彈窗返回鍵與 backdrop 點擊關閉
   ============================================================ */
function initModalBackAndBackdropNavigation() {
  const modalOrder = [
    'admin-auth-modal',
    'global-confirm-delete',
    'clear-chat-confirm-modal',
    'compose-mail-modal',
    'mail-reader-modal',
    'inbox-modal',
    'settings-modal',
    'memory-modal',
    'storybook-modal',
    'push-prompt-modal',
    'gps-prompt-modal',
  ];

  const getOpenModals = () =>
    modalOrder
      .map((id) => document.getElementById(id))
      .filter((el) => el && !el.classList.contains('hidden'));

  const stepBackModal = (modalEl) => {
    if (!modalEl || modalEl.classList.contains('hidden')) return;

    if (modalEl.id === 'admin-auth-modal') {
      closeAdminAuthModalFromPopstate();
      return;
    }

    if (modalEl.id === 'compose-mail-modal') {
      modalEl.classList.add('hidden');
      markAllIncomingMoodsAsSeen();
      document.getElementById('settings-modal')?.classList.remove('hidden');
      return;
    }

    if (modalEl.id === 'storybook-modal') {
      closeStorybookModal();
      return;
    }

    if (modalEl.id === 'mail-reader-modal') {
      openedMailId = null;
    }

    modalEl.classList.add('hidden');
  };

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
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

  // 監聽彈窗顯示變化並補推 history，讓手機返回鍵可逐層關閉彈窗
  let ignoringPopState = false;
  const observer = new MutationObserver((mutations) => {
    if (ignoringPopState) return;
    for (const m of mutations) {
      if (m.type === 'attributes' && m.attributeName === 'class') {
        const target = m.target;
        if (!target.classList?.contains('modal-backdrop')) continue;
        if (target.id === 'admin-auth-modal') continue;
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
    const adminAuthModal = document.getElementById('admin-auth-modal');
    if (adminAuthModal && !adminAuthModal.classList.contains('hidden')) {
      ignoringPopState = true;
      closeAdminAuthModalFromPopstate();
      setTimeout(() => {
        ignoringPopState = false;
      }, 0);
      return;
    }

    const openList = getOpenModals();
    if (openList.length > 0) {
      ignoringPopState = true;
      stepBackModal(openList[0]);
      setTimeout(() => {
        ignoringPopState = false;
      }, 0);
      return;
    }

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

/* ============================================================
   [data-close] 按鈕關閉對應彈窗
   ============================================================ */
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
        openedMailId = null;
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
}