import { getAuthDeviceId } from './admin-auth.js';

const USER_MAIL_TOKEN_KEY = 'starry_camp_user_mail_pass_v1';

function readToken() {
  try {
    const value = JSON.parse(localStorage.getItem(USER_MAIL_TOKEN_KEY) || 'null');
    return value && typeof value.token === 'string' ? value.token : '';
  } catch (_) { return ''; }
}
export function getUserMailAuthHeaders() {
  const token = readToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}
export function hasUserMailToken() { return Boolean(readToken()); }
export function clearUserMailToken() {
  try { localStorage.removeItem(USER_MAIL_TOKEN_KEY); } catch (_) {}
}
export async function verifyUserMailToken(apiUrl) {
  if (!readToken()) return false;
  try {
    const response = await fetch(`${apiUrl}/api/user/mail/verify`, {
      method: 'GET',
      headers: getUserMailAuthHeaders()
    });

    // 只有 Token 已失效／不被接受時才清除；暫時性伺服器錯誤或斷線不清除。
    if (response.status === 401 || response.status === 403) {
      clearUserMailToken();
      return false;
    }
    if (!response.ok) return false;

    const data = await response.json().catch(() => ({}));
    return data.success === true;
  } catch (_) {
    return false;
  }
}
export async function authenticateUserMail(apiUrl, password) {
  const response = await fetch(`${apiUrl}/api/user/mail/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, deviceId: getAuthDeviceId() })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.token) {
    const error = new Error(data.error || '驗證失敗');
    error.status = response.status;
    error.remainingAttempts = data.remainingAttempts;
    error.locked = data.locked;
    throw error;
  }
  try { localStorage.setItem(USER_MAIL_TOKEN_KEY, JSON.stringify({ token: data.token })); } catch (_) {}
  return true;
}
