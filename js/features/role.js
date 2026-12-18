// Account role resolution and role-derived constants.

/* ============================================================
   角色解析：URL ?role= 優先，其次 localStorage，預設 user
   ============================================================ */
const ROLE_STORAGE_KEY = 'starry_camp_account_role_v1';
export const VALID_ACCOUNT_ROLES = ['admin', 'user', 'tester'];
const ROLE_FROM_URL = (new URLSearchParams(window.location.search).get('role') || '').toLowerCase();

let savedAccountRole = 'user';
try {
  const storedRole = (localStorage.getItem(ROLE_STORAGE_KEY) || '').toLowerCase();
  if (VALID_ACCOUNT_ROLES.includes(storedRole)) savedAccountRole = storedRole;
} catch (_) {}

let resolvedAccountRole = savedAccountRole;
if (VALID_ACCOUNT_ROLES.includes(ROLE_FROM_URL)) {
  resolvedAccountRole = ROLE_FROM_URL;
  try {
    localStorage.setItem(ROLE_STORAGE_KEY, resolvedAccountRole);
  } catch (_) {}
}

export const ACCOUNT_ROLE = resolvedAccountRole;
export const USER_ROLE = ACCOUNT_ROLE === 'admin' ? 'USER_ME' : 'USER_MEIMEI';
export const HAS_SETTINGS_BUTTON = ACCOUNT_ROLE === 'admin';

/* ============================================================
   取得目前角色
   ============================================================ */
export function getCurrentAccountRole() {
  try {
    const stored = (localStorage.getItem(ROLE_STORAGE_KEY) || '').toLowerCase();
    if (VALID_ACCOUNT_ROLES.includes(stored)) return stored;
  } catch (_) {}
  return ACCOUNT_ROLE || 'user';
}

/* ============================================================
   故事收藏 localStorage key（依角色分開）
   ============================================================ */
export function getStoryFavoriteStorageKey(role = getCurrentAccountRole()) {
  const safeRole = VALID_ACCOUNT_ROLES.includes(String(role).toLowerCase())
    ? String(role).toLowerCase()
    : 'user';
  return `starry_camp_fav_story_v1_${safeRole}`;
}

/* ============================================================
   角色顯示名稱
   ============================================================ */
export function getRoleDisplayName(roleKeyOrSenderRole) {
  if (roleKeyOrSenderRole === 'admin' || roleKeyOrSenderRole === 'USER_ME') {
    return 'SerendiPityuu';
  }
  if (roleKeyOrSenderRole === 'tester') {
    return '測試賬號';
  }
  return '櫻花風美莓拿鐵';
}