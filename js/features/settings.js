// settings.js：
// 管理者 PIN 驗證彈窗控制、history 返回同步與設定／寫信彈窗切換

import { HAS_SETTINGS_BUTTON } from './role.js';
import { authenticateAdmin, verifyAdminToken } from './admin-auth.js';
import { markAllIncomingMoodsAsSeen, renderDevLogs, syncCloudCampData, CHAT_API_URL } from '../app.js?v=37';
import { openComposeMailModal } from './mail.js';

const ADMIN_AUTH_STATE_KEY = 'starryCampAdminAuthModal';
let activeCloseAuthFromPopstate = null;

// 供外部 popstate 監聽器呼叫，關閉目前開啟中的管理者驗證彈窗
export function closeAdminAuthModalFromPopstate() {
  if (typeof activeCloseAuthFromPopstate === 'function') {
    activeCloseAuthFromPopstate();
  }
}

// 綁定管理者驗證小鍵盤、設定面板開啟與寫信彈窗往返事件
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

  // 更新 6 顆密碼點填滿狀態與無障礙標籤
  const renderDots = () => {
    if (!dots) return;
    [...dots.children]
      .filter((node) => node.tagName === 'SPAN')
      .forEach((dot, index) => dot.classList.toggle('filled', index < password.length));
    dots.setAttribute('aria-label', `已輸入 ${password.length} 位密碼`);
  };

  // 切換驗證進行中的鎖定與載入提示
  const setBusy = (value) => {
    busy = value;
    keypad?.querySelectorAll('button').forEach((button) => { button.disabled = value; });
    const cancel = document.getElementById('btn-cancel-admin-auth');
    if (cancel) cancel.disabled = value;
    loadingEl?.classList.toggle('hidden', !value);
  };

  // 重設密碼輸入、錯誤訊息與鎖定狀態
  const resetPasswordState = () => {
    password = '';
    renderDots();
    if (errorEl) errorEl.textContent = '';
    setBusy(false);
  };

  // 關閉驗證彈窗；若非由 popstate 觸發且曾 pushState，則退回一筆 history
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

  // 顯示驗證彈窗並寫入 history state，讓手機返回鍵可先關彈窗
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

  // 吸收由程式呼叫 history.back() 觸發的那一次 popstate
  activeCloseAuthFromPopstate = () => {
    if (closingByCode) {
      closingByCode = false;
      return;
    }
    closeAuth({ fromPopstate: true });
  };

  // 開啟管理者設定面板並同步雲端資料；同步失敗則退回驗證彈窗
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

  // 送出 6 位數管理者密碼；失敗時清空並重播 shake 動畫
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

  // 點擊設定按鈕：先檢查既有 token 是否有效，無效才開 PIN 彈窗
  document.getElementById('btn-open-settings')?.addEventListener('click', async () => {
    if (!HAS_SETTINGS_BUTTON) return;
    if (await verifyAdminToken(CHAT_API_URL)) {
      await openAdminSettings();
    } else {
      showAuth();
    }
  });

  // 數字小鍵盤輸入與倒退鍵處理（滿 6 位自動送出）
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

  // 取消按鈕與點擊遮罩關閉驗證彈窗
  document.getElementById('btn-cancel-admin-auth')?.addEventListener('click', () => closeAuth());
  authModal?.addEventListener('click', (event) => {
    if (event.target === authModal && !busy) closeAuth();
  });

  // 從設定頁開啟寫信彈窗，或從寫信彈窗返回設定頁
  document.getElementById('btn-open-new-mail')?.addEventListener('click', () => {
    openComposeMailModal({ presetTitle: '', moodId: null, lockTitle: false, targetRole: 'user' });
  });
  document.getElementById('btn-back-to-settings')?.addEventListener('click', () => {
    document.getElementById('compose-mail-modal')?.classList.add('hidden');
    markAllIncomingMoodsAsSeen();
    document.getElementById('settings-modal')?.classList.remove('hidden');
  });
}

