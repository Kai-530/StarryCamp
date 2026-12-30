
// admin-auth.js：
// 管理者長期 Bearer Token 管理、過期提示消耗、Worker 憑證驗證與登入流程

const ADMIN_TOKEN_STORAGE_KEY = 'starry_camp_admin_pass_v1';
const ADMIN_MAIL_TOKEN_KEY = 'starry_camp_admin_mail_pass_v1';

// 直接呼叫 app.js 提供的共用 Toast
function showAdminToast(message) {
  if (typeof globalThis.showToast === 'function') {
    globalThis.showToast(message);
  } else {
    console.warn('[Admin Auth] 共用 Toast 尚未就緒：', message);
  }
}

// 憑證過期後的一次性提示旗標
const ADMIN_AUTH_EXPIRED_NOTICE_KEY =
  'starry_camp_admin_auth_expired_notice_v1';

function markAdminAuthExpired() {
  try {
    localStorage.setItem(ADMIN_AUTH_EXPIRED_NOTICE_KEY, '1');
  } catch (_) {}
}

export function consumeAdminAuthExpiredNotice() {
  try {
    const shouldNotify =
      localStorage.getItem(ADMIN_AUTH_EXPIRED_NOTICE_KEY) === '1';

    if (shouldNotify) {
      localStorage.removeItem(ADMIN_AUTH_EXPIRED_NOTICE_KEY);
    }

    return shouldNotify;
  } catch (_) {
    return false;
  }
}

// ============================================================
// 管理員設定頁 Token
// ============================================================

function readStoredToken() {
  try {
    const value = JSON.parse(
      localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) || 'null'
    );

    if (!value || typeof value.token !== 'string') {
      return null;
    }

    if (
      Number.isFinite(value.expiresAt) &&
      Date.now() >= value.expiresAt
    ) {
      markAdminAuthExpired();
      localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
      return null;
    }

    return value;
  } catch (_) {
    return null;
  }
}

export function getAdminToken() {
  return readStoredToken()?.token || '';
}

export function getAdminAuthHeaders() {
  const token = getAdminToken();

  return token
    ? { Authorization: `Bearer ${token}` }
    : {};
}

export function clearAdminToken({ expired = false } = {}) {
  if (expired) {
    markAdminAuthExpired();
  }

  try {
    localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
  } catch (_) {}
}

export async function verifyAdminToken(apiUrl) {
  if (!readStoredToken()) return false;

  try {
    const response = await fetch(
      `${apiUrl}/api/admin/verify`,
      {
        method: 'POST',
        headers: getAdminAuthHeaders()
      }
    );

    if (!response.ok) {
      clearAdminToken({ expired: true });
      return false;
    }

    return true;
  } catch (_) {
    return false;
  }
}

export async function authenticateAdmin(apiUrl, password) {
  try {
    const response = await fetch(
      `${apiUrl}/api/admin/auth`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ password })
      }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.token) {
      const error = new Error(data.error || '驗證失敗');

      error.status = response.status;
      error.remainingAttempts = data.remainingAttempts;
      error.locked = data.locked;

      let message = '管理者驗證失敗，請稍後再試哦！';

      if (response.status === 401) {
        message = '密碼不太對哦，再試一次呀！';
      } else if (response.status === 429) {
        message = '嘗試次數太多拉，請稍後再試哦！';
      } else if (!response.ok) {
        message = '驗證服務暫時無法使用，請稍後再試哦！';
      }

      showAdminToast(message);
      throw error;
    }

    try {
      localStorage.setItem(
        ADMIN_TOKEN_STORAGE_KEY,
        JSON.stringify({
          token: data.token,
          expiresAt: Number.isFinite(Number(data.expiresAt))
            ? Number(data.expiresAt)
            : null
        })
      );
    } catch (storageError) {
      console.error('[Admin Auth] Token 儲存失敗：', storageError);
      throw storageError;
    }

    showAdminToast('管理者驗證成功！歡迎回來 ♡');

    return true;

  } catch (error) {
    if (error.status === undefined) {
      showAdminToast('驗證連線失敗，請稍後再試哦！');
    }

    throw error;
  }
}

// ============================================================
// 管理員專屬信箱 Token
// ============================================================

export function getAdminMailAuthHeaders() {
  try {
    const value = JSON.parse(
      localStorage.getItem(ADMIN_MAIL_TOKEN_KEY) || 'null'
    );

    return value?.token
      ? { Authorization: `Bearer ${value.token}` }
      : {};
  } catch (_) {
    return {};
  }
}

export function hasAdminMailToken() {
  return Boolean(getAdminMailAuthHeaders().Authorization);
}

export function clearAdminMailToken() {
  try {
    localStorage.removeItem(ADMIN_MAIL_TOKEN_KEY);
  } catch (_) {}
}

// 管理員信箱密碼驗證並儲存 Worker 核發的 Token
export async function authenticateAdminMail(apiUrl, password) {
  const response = await fetch(
    `${apiUrl}/api/admin/mail/auth`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ password })
    }
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok || !data.token) {
    const error = new Error(data.error || '驗證失敗');

    error.status = response.status;
    error.remainingAttempts = data.remainingAttempts;
    error.locked = data.locked;

    throw error;
  }

  try {
    localStorage.setItem(
      ADMIN_MAIL_TOKEN_KEY,
      JSON.stringify({ token: data.token })
    );

    // 確認寫入後可以正確讀取
    const saved = JSON.parse(
      localStorage.getItem(ADMIN_MAIL_TOKEN_KEY) || 'null'
    );

    if (saved?.token !== data.token) {
      throw new Error('管理員信箱 Token 寫入後讀取不一致');
    }

  } catch (error) {
    console.error(
      '[Admin Mail Auth] Token 儲存失敗：',
      error
    );

    throw error;
  }

  return true;
}

// 向 Worker 確認管理員信箱 Token 是否有效
export async function verifyAdminMailToken(apiUrl) {
  const headers = getAdminMailAuthHeaders();

  if (!headers.Authorization) {
    return false;
  }

  try {
    const response = await fetch(
      `${apiUrl}/api/sync?role=admin`,
      { headers }
    );

    if (!response.ok) {
      clearAdminMailToken();
      return false;
    }

    const data = await response.json();

    return Array.isArray(data.mails);

  } catch (_) {
    // 網路異常時不清除 Token，避免離線時誤登出
    return false;
  }
}
