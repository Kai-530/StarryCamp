
// settings.js：
// 管理者 PIN 驗證彈窗控制、history 返回同步與設定／寫信彈窗切換

import { HAS_SETTINGS_BUTTON, ACCOUNT_ROLE } from './role.js';

import {
  authenticateAdmin,
  authenticateAdminMail,
  verifyAdminToken,
  verifyAdminMailToken
} from './admin-auth.js';

import {
  authenticateUserMail,
  verifyUserMailToken
} from './user-mail-auth.js';

import {
  markAllIncomingMoodsAsSeen,
  renderDevLogs,
  syncCloudCampData,
  CHAT_API_URL,
  showToast
} from '../app.js?v=38';

import { openComposeMailModal } from './mail.js';

const ADMIN_AUTH_STATE_KEY = 'starryCampAdminAuthModal';

let activeCloseAuthFromPopstate = null;
let mailboxAccessHandler = null;

export function requestMailboxAccess(onSuccess) {
  return mailboxAccessHandler
    ? mailboxAccessHandler(onSuccess)
    : false;
}

// ============================================================
// 驗證介面文字設定
// ============================================================

const AUTH_TEXTS = {
  admin_settings: {
    title: '專屬功能驗證',
    description: '每天最多可輸錯 3 次\n超過將鎖定 24 小時哦！',
  },

  admin_mail: {
    title: '管理員密碼驗證',
    description: '每天最多可輸錯 3 次\n超過將鎖定 24 小時哦！',
  },

  user_mail: {
    title: '美莓密碼驗證',
    description: '每天最多可輸錯 3 次\n超過將鎖定 24 小時哦！',
  },
};

// ============================================================
// 從外部 popstate 監聽器關閉驗證彈窗
// ============================================================

export function closeAdminAuthModalFromPopstate() {
  if (typeof activeCloseAuthFromPopstate === 'function') {
    activeCloseAuthFromPopstate();
  }
}

// ============================================================
// 綁定驗證彈窗與設定頁事件
// ============================================================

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
  let authPurpose = 'admin_settings';
  let authSuccessCallback = null;

  const renderDots = () => {
    if (!dots) return;

    [...dots.children]
      .filter((node) => node.tagName === 'SPAN')
      .forEach((dot, index) => {
        dot.classList.toggle('filled', index < password.length);
      });

    dots.setAttribute(
      'aria-label',
      `已輸入 ${password.length} 位密碼`
    );
  };

  const setBusy = (value) => {
    busy = value;

    keypad?.querySelectorAll('button').forEach((button) => {
      button.disabled = value;
    });

    const cancel = document.getElementById('btn-cancel-admin-auth');

    if (cancel) {
      cancel.disabled = value;
    }

    loadingEl?.classList.toggle('hidden', !value);
  };

  const resetPasswordState = () => {
    password = '';
    renderDots();

    if (errorEl) {
      errorEl.textContent = '';
    }

    setBusy(false);
  };

  const closeAuth = ({ fromPopstate = false } = {}) => {
    const wasOpen = Boolean(
      authModal && !authModal.classList.contains('hidden')
    );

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

  const showAuth = (purpose = 'admin_settings', onSuccess = null) => {
    authPurpose = purpose;
    authSuccessCallback = onSuccess;

    const heading = authModal?.querySelector('h3');
    const description = authModal?.querySelector('p');

    const currentText =
      AUTH_TEXTS[purpose] || AUTH_TEXTS.admin_settings;

    if (heading) {
      heading.textContent = currentText.title;
    }

    if (description) {
      description.textContent = currentText.description;
      description.style.whiteSpace = 'pre-line';
    }

    resetPasswordState();
    authModal?.classList.remove('hidden');

    if (!pushedAuthState) {
      pushedAuthState = true;

      try {
        history.pushState(
          { [ADMIN_AUTH_STATE_KEY]: true },
          '',
          window.location.href
        );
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

  // ============================================================
  // 開啟管理者設定面板
  // ============================================================

  const openAdminSettings = async () => {
    markAllIncomingMoodsAsSeen();

    document.getElementById('settings-modal')
      ?.classList.remove('hidden');

    const ok = await syncCloudCampData(false);

    renderDevLogs();
    markAllIncomingMoodsAsSeen();

    if (!ok) {
      document.getElementById('settings-modal')
        ?.classList.add('hidden');

      showToast('同步失敗，請重新輸入管理員密碼哦！');
      showAuth('admin_settings');
    }
  };

  // ============================================================
  // 送出六位數密碼
  // ============================================================

  const submitPassword = async () => {
    if (busy || password.length !== 6) return;

    setBusy(true);

    if (errorEl) {
      errorEl.textContent = '';
    }

    try {
      // 美莓專屬信箱
      if (authPurpose === 'user_mail') {
        await authenticateUserMail(CHAT_API_URL, password);

      // 管理員專屬信箱
      } else if (authPurpose === 'admin_mail') {
        await authenticateAdminMail(CHAT_API_URL, password);

      // 管理員設定頁
      } else {
        await authenticateAdmin(CHAT_API_URL, password);
      }

      const purpose = authPurpose;
      const callback = authSuccessCallback;

      closeAuth({ fromPopstate: true });

      try {
        history.replaceState(
          {},
          '',
          window.location.href
        );
      } catch (_) {}

      if (purpose === 'admin_settings') {
        showToast('驗證成功！歡迎呀～');

      } else if (purpose === 'admin_mail') {
        showToast('驗證成功！歡迎呀～');

      } else if (purpose === 'user_mail') {
        showToast('驗證成功！歡迎呀～');
      }

      if (purpose === 'admin_settings') {
        await openAdminSettings();

      } else if (typeof callback === 'function') {
        await callback();
      }

    } catch (error) {
      password = '';
      renderDots();

      if (error.status === 429) {
        if (errorEl) {
          errorEl.textContent =
            '已達錯誤次數上限，請 24 小時後再試哦！';
        }

        showToast(
          '密碼錯誤次數已用完，請 24 小時後再試哦！'
        );

      } else if (Number.isFinite(error.remainingAttempts)) {
        const remaining = error.remainingAttempts;

        if (errorEl) {
          errorEl.textContent =
            `密碼不正確，還可以試 ${remaining} 次哦！`;
        }

        showToast(
          `密碼不正確，目前還可以輸入 ${remaining} 次哦！`
        );

      } else {
        if (errorEl) {
          errorEl.textContent =
            '錯拉錯拉，再試一次呀！';
        }

        showToast('密碼驗證失敗，請再試一次哦！');
      }

      dots?.classList.remove('shake');
      void dots?.offsetWidth;
      dots?.classList.add('shake');

      setBusy(false);
    }
  };

  // ============================================================
  // 信箱開啟權限判斷
  // ============================================================

  mailboxAccessHandler = async (onSuccess) => {
    const role = ACCOUNT_ROLE;

    if (role === 'tester') {
      if (onSuccess) {
        await onSuccess();
      }

      return true;
    }

    if (
      role === 'admin' &&
      await verifyAdminMailToken(CHAT_API_URL)
    ) {
      if (onSuccess) {
        await onSuccess();
      }

      return true;
    }

    if (
      role !== 'admin' &&
      await verifyUserMailToken(CHAT_API_URL)
    ) {
      if (onSuccess) {
        await onSuccess();
      }

      return true;
    }

    showAuth(
      role === 'admin' ? 'admin_mail' : 'user_mail',
      onSuccess
    );

    return false;
  };

  // ============================================================
  // 管理員設定按鈕
  // ============================================================

  document.getElementById('btn-open-settings')
    ?.addEventListener('click', async () => {
      if (!HAS_SETTINGS_BUTTON) return;

      if (await verifyAdminToken(CHAT_API_URL)) {
        await openAdminSettings();
      } else {
        showAuth('admin_settings');
      }
    });

  // ============================================================
  // 數字小鍵盤輸入
  // ============================================================

  keypad?.addEventListener('click', (event) => {
    const button = event.target.closest('button');

    if (!button || busy) return;

    if (button.dataset.action === 'backspace') {
      password = password.slice(0, -1);
      renderDots();

      if (errorEl) {
        errorEl.textContent = '';
      }

      return;
    }

    const digit = button.dataset.digit;

    if (!/^\d$/.test(digit || '') || password.length >= 6) {
      return;
    }

    password += digit;
    renderDots();

    if (errorEl) {
      errorEl.textContent = '';
    }

    if (password.length === 6) {
      submitPassword();
    }
  });

  // ============================================================
  // 取消按鈕與點擊遮罩關閉驗證彈窗
  // ============================================================

  document.getElementById('btn-cancel-admin-auth')
    ?.addEventListener('click', () => {
      closeAuth();
    });

  authModal?.addEventListener('click', (event) => {
    if (event.target === authModal && !busy) {
      closeAuth();
    }
  });

  // ============================================================
  // 從設定頁開啟寫信彈窗
  // ============================================================

  document.getElementById('btn-open-new-mail')
    ?.addEventListener('click', () => {
      openComposeMailModal({
        presetTitle: '',
        moodId: null,
        lockTitle: false,
        targetRole: 'user'
      });
    });

  // ============================================================
  // 從寫信彈窗返回設定頁
  // ============================================================

  document.getElementById('btn-back-to-settings')
    ?.addEventListener('click', () => {
      document.getElementById('compose-mail-modal')
        ?.classList.add('hidden');

      markAllIncomingMoodsAsSeen();

      document.getElementById('settings-modal')
        ?.classList.remove('hidden');
    });
}
