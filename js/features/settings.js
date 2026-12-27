// Settings modal controls and admin password gate.
import { HAS_SETTINGS_BUTTON } from './role.js';
import { authenticateAdmin, verifyAdminToken } from './admin-auth.js';
import { markAllIncomingMoodsAsSeen, renderDevLogs, syncCloudCampData, CHAT_API_URL } from '../app.js?v=35';
import { openComposeMailModal } from './mail.js';

const ADMIN_AUTH_STATE_KEY = 'starryCampAdminAuthModal';
let activeCloseAuthFromPopstate = null;

export function closeAdminAuthModalFromPopstate() {
  if (typeof activeCloseAuthFromPopstate === 'function') {
    activeCloseAuthFromPopstate();
  }
}

export function bindSettingsModal() {
  const authModal = document.getElementById('admin-auth-modal');
  const dots = document.getElementById('admin-auth-dots');
  const errorEl = document.getElementById('admin-auth-error');
  const loadingEl = document.getElementById('admin-auth-loading');
  const keypad = document.getElementById('admin-auth-keypad');
  let password = '';
  let busy = false;
  let pushedAuthState = false;
  let closingByCode = false;

  const renderDots = () => {
    if (!dots) return;
    [...dots.children]
      .filter((node) => node.tagName === 'SPAN')
      .forEach((dot, index) => dot.classList.toggle('filled', index < password.length));
    dots.setAttribute('aria-label', `已輸入 ${password.length} 位密碼`);
  };

  const setBusy = (value) => {
    busy = value;
    keypad?.querySelectorAll('button').forEach((button) => { button.disabled = value; });
    const cancel = document.getElementById('btn-cancel-admin-auth');
    if (cancel) cancel.disabled = value;
    loadingEl?.classList.toggle('hidden', !value);
  };

  const resetPasswordState = () => {
    password = '';
    renderDots();
    if (errorEl) errorEl.textContent = '';
    setBusy(false);
  };

  const closeAuth = ({ fromPopstate = false } = {}) => {
    const wasOpen = Boolean(authModal && !authModal.classList.contains('hidden'));
    authModal?.classList.add('hidden');
    resetPasswordState();

    if (!wasOpen) {
      pushedAuthState = false;
      return;
    }

    if (!fromPopstate && pushedAuthState) {
      pushedAuthState = false;
      closingByCode = true;
      try {
        history.back();
      } catch (_) {
        closingByCode = false;
      }
    } else {
      pushedAuthState = false;
    }
  };

  const showAuth = () => {
    resetPasswordState();
    authModal?.classList.remove('hidden');

    if (!pushedAuthState) {
      pushedAuthState = true;
      try {
        history.pushState({ [ADMIN_AUTH_STATE_KEY]: true }, '', window.location.href);
      } catch (_) {
        pushedAuthState = false;
      }
    }
  };

  activeCloseAuthFromPopstate = () => {
    if (closingByCode) {
      closingByCode = false;
      return;
    }
    closeAuth({ fromPopstate: true });
  };

  const openAdminSettings = async () => {
    markAllIncomingMoodsAsSeen();
    document.getElementById('settings-modal')?.classList.remove('hidden');

    const ok = await syncCloudCampData(false);
    renderDevLogs();
    markAllIncomingMoodsAsSeen();

    if (!ok) {
      document.getElementById('settings-modal')?.classList.add('hidden');
      showToast('同步失敗，請重新輸入管理員密碼哦！');
      showAuth();
    }
  };

  const submitPassword = async () => {
    if (busy || password.length !== 6) return;
    setBusy(true);
    if (errorEl) errorEl.textContent = '';
    try {
      await authenticateAdmin(CHAT_API_URL, password);
      closeAuth();
      await openAdminSettings();
    } catch (error) {
      password = '';
      renderDots();
      if (errorEl) {
        errorEl.textContent = error.status === 429
          ? '嘗試次數太多拉，請稍後再試哦！'
          : '錯拉錯拉，再試一次呀！';
      }
      dots?.classList.remove('shake');
      void dots?.offsetWidth;
      dots?.classList.add('shake');
      setBusy(false);
    }
  };

  document.getElementById('btn-open-settings')?.addEventListener('click', async () => {
    if (!HAS_SETTINGS_BUTTON) return;
    if (await verifyAdminToken(CHAT_API_URL)) {
      await openAdminSettings();
    } else {
      showAuth();
    }
  });

  keypad?.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button || busy) return;
    if (button.dataset.action === 'backspace') {
      password = password.slice(0, -1);
      renderDots();
      if (errorEl) errorEl.textContent = '';
      return;
    }
    const digit = button.dataset.digit;
    if (!/^\d$/.test(digit || '') || password.length >= 6) return;
    password += digit;
    renderDots();
    if (errorEl) errorEl.textContent = '';
    if (password.length === 6) submitPassword();
  });

  document.getElementById('btn-cancel-admin-auth')?.addEventListener('click', () => closeAuth());
  authModal?.addEventListener('click', (event) => {
    if (event.target === authModal && !busy) closeAuth();
  });
  document.getElementById('btn-open-new-mail')?.addEventListener('click', () => {
    openComposeMailModal({ presetTitle: '', moodId: null, lockTitle: false, targetRole: 'user' });
  });
  document.getElementById('btn-back-to-settings')?.addEventListener('click', () => {
    document.getElementById('compose-mail-modal')?.classList.add('hidden');
    markAllIncomingMoodsAsSeen();
    document.getElementById('settings-modal')?.classList.remove('hidden');
  });
}
