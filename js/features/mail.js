// Mail composition, submission, and settings reply tracking.
import {
  ACCOUNT_ROLE,
  CHAT_API_URL,
  USER_ROLE,
  getRoleDisplayName,
  showToast,
  syncCloudCampData,
<<<<<<< HEAD
} from '../app.js?v=19';
=======
} from '../app.js?v=20';
>>>>>>> 358ae3c19ee42421c2d9ea0a691efc91319501c2

let activeReplyMoodId = null;
let activeMailTargetRole = 'user';

// Persist which mood threads have already received a settings-page reply.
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

// Prepare the compose dialog for a new message or a reply to a mood thread.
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

// Validate and send a composed mail, then refresh the cloud-backed inbox.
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
      headers: { 'Content-Type': 'application/json' },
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
