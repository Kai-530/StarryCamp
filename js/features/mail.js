// mail.js：
// 寫信彈窗開啟、依角色與對象分開的草稿暫存、已回信心情追蹤與寄信同步

/* ============================================================
   匯入：角色、API、Toast、雲端同步
   ============================================================ */
import {
  ACCOUNT_ROLE,
  USER_ROLE,
  getRoleDisplayName,
} from './role.js';
import { getAdminMailAuthHeaders } from './admin-auth.js';
import { getUserMailAuthHeaders } from './user-mail-auth.js';

import {
  CHAT_API_URL,
  showToast,
  syncCloudCampData,
} from '../app.js?v=40';

/* ============================================================
   模組狀態：目前回覆的心情 id、目標角色
   ============================================================ */
let activeReplyMoodId = null;
let activeMailTargetRole = 'user';

/* ============================================================
   草稿工具（localStorage，依角色 + 新信/回信對象分 key）
   ============================================================ */
// 組合草稿 storage key：回信依 moodId 隔離，新信依收件角色隔離
function getMailDraftKey(moodId = activeReplyMoodId, targetRole = activeMailTargetRole) {
  const scope = moodId ? `reply_${moodId}` : `new_${targetRole}`;
  return `starry_camp_mail_draft_${ACCOUNT_ROLE}_${scope}_v1`;
}

// 讀取指定範圍的草稿內容
function readMailDraft(moodId = activeReplyMoodId, targetRole = activeMailTargetRole) {
  try {
    const raw = JSON.parse(localStorage.getItem(getMailDraftKey(moodId, targetRole)) || 'null');
    if (!raw || typeof raw !== 'object') return null;
    return {
      title: String(raw.title || ''),
      content: String(raw.content || ''),
      targetRole: raw.targetRole === 'tester' ? 'tester' : 'user',
    };
  } catch (_) {
    return null;
  }
}

// 儲存目前草稿；若標題與內文皆為空則移除對應 key
function saveMailDraft(moodId = activeReplyMoodId, targetRole = activeMailTargetRole) {
  const titleInput = document.getElementById('compose-mail-title-input');
  const bodyInput = document.getElementById('compose-mail-body-input');
  const title = titleInput?.value ?? '';
  const content = bodyInput?.value ?? '';
  const key = getMailDraftKey(moodId, targetRole);

  try {
    if (!title.trim() && !content.trim()) {
      localStorage.removeItem(key);
      return;
    }
    localStorage.setItem(
      key,
      JSON.stringify({ title, content, targetRole, updatedAt: Date.now() })
    );
  } catch (_) {}
}

// 清除指定範圍的草稿（通常於寄信成功後呼叫）
function clearMailDraft(moodId = activeReplyMoodId, targetRole = activeMailTargetRole) {
  try {
    localStorage.removeItem(getMailDraftKey(moodId, targetRole));
  } catch (_) {}
}

// 綁定寫信彈窗的輸入、切換收件人與離頁草稿保存監聽（單次綁定）
function bindComposeDraftListeners() {
  const modal = document.getElementById('compose-mail-modal');
  if (!modal || modal.dataset.draftBound === '1') return;
  modal.dataset.draftBound = '1';

  const titleInput = document.getElementById('compose-mail-title-input');
  const bodyInput = document.getElementById('compose-mail-body-input');
  const targetSelect =
    document.getElementById('compose-recipient-select') ||
    document.getElementById('compose-mail-target-select');

  const persist = () => saveMailDraft(activeReplyMoodId, activeMailTargetRole);

  titleInput?.addEventListener('input', persist);
  bodyInput?.addEventListener('input', persist);
  targetSelect?.addEventListener('change', () => {
    const nextRole = targetSelect.value === 'tester' ? 'tester' : 'user';
    if (!activeReplyMoodId) {
      // 新信切換收件對象時，載入該對象各自的草稿
      activeMailTargetRole = nextRole;
      const draft = readMailDraft(null, nextRole);
      if (titleInput && !titleInput.readOnly) {
        titleInput.value = draft ? draft.title : '';
      }
      if (bodyInput) {
        bodyInput.value = draft ? draft.content : '';
      }
    }
    persist();
  });

  window.addEventListener('pagehide', persist);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') persist();
  });
}

/* ============================================================
   已回信心情 id 集合存取（localStorage，依角色分 key）
   ============================================================ */
function getSettingsRepliedMoodIdsKey() {
  return `starry_camp_settings_replied_mood_ids_${ACCOUNT_ROLE}_v1`;
}

// 讀取已回信心情 id Set
function loadSettingsRepliedMoodIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(getSettingsRepliedMoodIdsKey()) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch (_) {
    return new Set();
  }
}

// 儲存已回信心情 id Set
function saveSettingsRepliedMoodIds(idSet) {
  try {
    localStorage.setItem(getSettingsRepliedMoodIdsKey(), JSON.stringify([...idSet]));
  } catch (_) {}
}

/* ============================================================
   標記／查詢某則心情是否已在設定頁回信
   ============================================================ */
export function markMoodAsRepliedInSettings(moodId) {
  if (!moodId) return;
  const repliedSet = loadSettingsRepliedMoodIds();
  repliedSet.add(String(moodId));
  saveSettingsRepliedMoodIds(repliedSet);
}

export function hasRepliedMoodInSettings(moodId) {
  if (!moodId) return false;
  return loadSettingsRepliedMoodIds().has(String(moodId));
}

/* ============================================================
   開啟寫信彈窗：
   - 新信：還原該收件對象的草稿（標題＋內文）、顯示收件對象選單
   - 回信：鎖定並預填標題、還原該則心情的回信草稿
   ============================================================ */
export function openComposeMailModal({
  presetTitle = '',
  moodId = null,
  lockTitle = false,
  targetRole = 'user',
}) {
  activeReplyMoodId = moodId;
  const isNewAdminCompose = ACCOUNT_ROLE === 'admin' && !moodId;
  activeMailTargetRole = targetRole === 'tester' ? 'tester' : 'user';

  bindComposeDraftListeners();

  const titleInput = document.getElementById('compose-mail-title-input');
  const bodyInput = document.getElementById('compose-mail-body-input');
  const modalTitle = document.getElementById('compose-modal-title');
  const targetWrap = document.getElementById('compose-mail-target-wrap');
  const targetSelect =
    document.getElementById('compose-recipient-select') ||
    document.getElementById('compose-mail-target-select');

  const draft = readMailDraft(moodId, activeMailTargetRole);

  if (titleInput) {
    titleInput.value = lockTitle ? presetTitle : (draft?.title || presetTitle);
    titleInput.readOnly = lockTitle;
  }
  if (bodyInput) {
    bodyInput.value = draft?.content || '';
  }

  // 僅管理者撰寫新信時顯示並啟用收件對象選擇
  if (targetWrap) {
    targetWrap.classList.toggle('hidden', !isNewAdminCompose);
  }
  if (targetSelect) {
    targetSelect.value = activeMailTargetRole;
    targetSelect.disabled = !isNewAdminCompose;
  }

  if (modalTitle) {
    const targetLabel = activeMailTargetRole === 'tester' ? '測試' : '美莓';
    const text = lockTitle ? `回信給${targetLabel}` : '莓你不信';
    modalTitle.innerHTML = text.split('').map(char => `<span>${char}</span>`).join('');
  }

  document.getElementById('compose-mail-modal')?.classList.remove('hidden');
}

/* ============================================================
   送出信件：
   驗證標題／內文、POST /api/mail、成功後才清除草稿並清空輸入框
   ============================================================ */
export async function submitCloudMail() {
  const titleInput = document.getElementById('compose-mail-title-input');
  const bodyInput = document.getElementById('compose-mail-body-input');
  const targetSelect =
    document.getElementById('compose-recipient-select') ||
    document.getElementById('compose-mail-target-select');

  const title = (titleInput?.value || '').trim();
  const content = (bodyInput?.value || '').trim();
  const isNewAdminCompose = ACCOUNT_ROLE === 'admin' && !activeReplyMoodId;
  const targetRole = isNewAdminCompose
    ? (targetSelect?.value === 'tester' ? 'tester' : 'user')
    : activeMailTargetRole;

  if (!title || !content) {
    showToast('請先填寫信件標題與內文呀！');
    return;
  }

  const sendBtn = document.getElementById('btn-send-compose-mail');
  if (sendBtn) sendBtn.disabled = true;

  try {
    const res = await fetch(`${CHAT_API_URL}/api/mail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(ACCOUNT_ROLE === 'admin' ? getAdminMailAuthHeaders() : ACCOUNT_ROLE === 'user' ? getUserMailAuthHeaders() : {}) },
      body: JSON.stringify({
        title,
        content,
        moodId: activeReplyMoodId,
        isDirectMail: !activeReplyMoodId,
        inboxOnly: isNewAdminCompose,
        fromMood: Boolean(activeReplyMoodId),
        targetRole,
        channel: targetRole,
        accountRole: ACCOUNT_ROLE,
        senderRole: USER_ROLE,
        senderName: getRoleDisplayName(ACCOUNT_ROLE),
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success !== false) {
      clearMailDraft(activeReplyMoodId, targetRole);
      if (titleInput && !titleInput.readOnly) titleInput.value = '';
      if (bodyInput) bodyInput.value = '';
      document.getElementById('compose-mail-modal')?.classList.add('hidden');
      await syncCloudCampData(false);
      const targetLabel = targetRole === 'tester' ? '測試帳號' : '美莓';
      showToast(`信件已寄出給${targetLabel}拉！`);
    } else {
      showToast(data.error || data.message || '寄出失敗，請稍後再試哦！');
    }
  } catch (_) {
    showToast('網路卡卡嘟，送不出去呀，稍後再試哦！');
  } finally {
    if (sendBtn) sendBtn.disabled = false;
  }
}
