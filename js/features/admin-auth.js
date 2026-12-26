
// Short-lived admin bearer token. The password is never persisted in the browser.
const ADMIN_TOKEN_STORAGE_KEY = 'starry_camp_admin_pass_v1';

// 顯示 StarryCamp 原本的 Toast
function showAdminToast(message) {
  if (typeof globalThis.showToast === 'function') {
    globalThis.showToast(message);
  } else {
    console.warn('[Admin Auth]', message);
  }
}

// 讀取已儲存的管理者憑證
function readStoredToken() {
  try {
    const value = JSON.parse(
      localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) || 'null'
    );

    if (
      !value ||
      typeof value.token !== 'string' ||
      !Number.isFinite(value.expiresAt)
    ) {
      return null;
    }

    if (Date.now() >= value.expiresAt) {
      localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
      return null;
    }

    return value;
  } catch (_) {
    return null;
  }
}

// 取得管理者憑證
export function getAdminToken() {
  return readStoredToken()?.token || '';
}

// 取得管理者 API Header
export function getAdminAuthHeaders() {
  const token = getAdminToken();

  return token
    ? { Authorization: `Bearer ${token}` }
    : {};
}

// 清除管理者憑證
export function clearAdminToken() {
  try {
    localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
  } catch (_) {}
}

// 向 Worker 確認目前憑證是否有效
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
      clearAdminToken();
      return false;
    }

    return true;
  } catch (_) {
    return false;
  }
}

// 管理者密碼驗證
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

    // 驗證失敗
    if (!response.ok || !data.token || !data.expiresAt) {
      const error = new Error(data.error || '驗證失敗');
      error.status = response.status;

      showAdminToast(
        response.status === 401
          ? '密碼好像不太對，再試一次吧！'
          : (data.error || '管理者驗證失敗，請稍後再試！')
      );

      throw error;
    }

    // 儲存 Worker 核發的短效憑證
    try {
      localStorage.setItem(
        ADMIN_TOKEN_STORAGE_KEY,
        JSON.stringify({
          token: data.token,
          expiresAt: Number(data.expiresAt)
        })
      );
    } catch (_) {}

    // 驗證成功
    showAdminToast('管理者驗證成功！歡迎回來 ♡');

    return true;

  } catch (error) {
    // 網路錯誤或其他請求錯誤
    if (error.status === undefined) {
      showAdminToast('驗證連線失敗，請稍後再試哦！');
    }

    throw error;
  }
}
