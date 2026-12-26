// Mail composition, submission, and settings reply tracking.

/* ============================================================
   匯入：角色、API、Toast、雲端同步
   ============================================================ */
import {
  ACCOUNT_ROLE,
  USER_ROLE,
  getRoleDisplayName,
} from './role.js';
import { getAdminAuthHeaders } from './admin-auth.js';
import {
  CHAT_API_URL,
  showToast,
  syncCloudCampData,
} from '../app.js?v=30';

/* ============================================================
   模組狀態：目前回覆的心情 id、目標角色
   ============================================================ */
let activeReplyMoodId = null;
let activeMailTargetRole = 'user';

/* ============================================================
   已回信心情 id 集合存取（localStorage，依角色分 key）
   ============================================================ */
function getSettingsRepliedMoodIdsKey() {
  return `starry_camp_settings_replied_mood_ids_${ACCOUNT_ROLE}_v1`;
}

function loadSettingsRepliedMoodIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(getSettingsRepliedMoodIdsKey()) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch (_) {
    return new Set();
  }
}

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
   - 新信：清空標題／內文、顯示收件對象選單
   - 回信：預填標題、鎖定標題、隱藏收件對象選單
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

  const titleInput = document.getElementById('compose-mail-title-input');
  const bodyInput = document.getElementById('compose-mail-body-input');
  const modalTitle = document.getElementById('compose-modal-title');
  const targetWrap = document.getElementById('compose-mail-target-wrap');
  const targetSelect = document.getElementById('compose-mail-target-select');

  if (titleInput) {
    titleInput.value = presetTitle;
    titleInput.readOnly = lockTitle;
  }
  if (bodyInput) bodyInput.value = '';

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
   驗證標題／內文、POST /api/mail、成功後關閉彈窗並同步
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
      headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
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