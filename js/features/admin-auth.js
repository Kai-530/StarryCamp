// admin-auth.js：
// 管理者短效 Bearer Token 管理、過期提示消耗、Worker 憑證驗證與登入流程

const ADMIN_TOKEN_STORAGE_KEY = 'starry_camp_admin_pass_v1';

// 直接呼叫 app.js 提供的共用 Toast，不另外套用字體或樣式。
function showAdminToast(message) {
  if (typeof globalThis.showToast === 'function') {
    globalThis.showToast(message);
  } else {
    console.warn('[Admin Auth] 共用 Toast 尚未就緒：', message);
  }
}

// 憑證過期後的一次性提示旗標 key
const ADMIN_AUTH_EXPIRED_NOTICE_KEY = 'starry_camp_admin_auth_expired_notice_v1';

// 記錄憑證已過期（包 try/catch 避免隱私模式或儲存受限時拋錯）
function markAdminAuthExpired() {
  try {
    localStorage.setItem(ADMIN_AUTH_EXPIRED_NOTICE_KEY, '1');
  } catch (_) {}
}

// 僅在 App 啟動載入流程中讀取一次；讀取後立即消耗，避免頁面切換重複提示。
export function consumeAdminAuthExpiredNotice() {
  try {
    const shouldNotify = localStorage.getItem(ADMIN_AUTH_EXPIRED_NOTICE_KEY) === '1';
    if (shouldNotify) localStorage.removeItem(ADMIN_AUTH_EXPIRED_NOTICE_KEY);
    return shouldNotify;
  } catch (_) {
    return false;
  }
}

// 讀取已儲存的管理者憑證（含格式檢查與過期自動清除）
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

    // 超過到期時間則標記過期並移除本地憑證
    if (Date.now() >= value.expiresAt) {
      markAdminAuthExpired();
      localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
      return null;
    }

    return value;
  } catch (_) {
    return null;
  }
}

// 取得管理者憑證（無效或已過期時回傳空字串）
export function getAdminToken() {
  return readStoredToken()?.token || '';
}

// 取得管理者 API Header（未登入時回傳空物件）
export function getAdminAuthHeaders() {
  const token = getAdminToken();

  return token
    ? { Authorization: `Bearer ${token}` }
    : {};
}

// 清除管理者憑證（可選擇是否一併標記為過期）
export function clearAdminToken({ expired = false } = {}) {
  if (expired) markAdminAuthExpired();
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

    // 伺服器判定無效／過期時清理本地憑證
    if (!response.ok) {
      clearAdminToken({ expired: true });
      return false;
    }

    return true;
  } catch (_) {
    // 網路異常時不主動清 token，避免離線誤登出
    return false;
  }
}

// 管理者密碼驗證並換取短效憑證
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

    // 驗證失敗：依狀態碼顯示對應 Toast 並拋出錯誤
    if (!response.ok || !data.token || !data.expiresAt) {
      const error = new Error(data.error || '驗證失敗');
      error.status = response.status;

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
    // 網路錯誤或其他請求錯誤（排除上方已處理的 HTTP 驗證錯誤）
    if (error.status === undefined) {
      showAdminToast('驗證連線失敗，請稍後再試哦！');
    }

    throw error;
  }
}

