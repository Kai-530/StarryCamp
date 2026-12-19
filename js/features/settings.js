// Settings modal controls and the transition to the mail composer.

/* ============================================================
   匯入：角色常數、app.js 共用工具、寫信彈窗
   ============================================================ */
import { HAS_SETTINGS_BUTTON } from './role.js';
import {
  markAllIncomingMoodsAsSeen,
  renderDevLogs,
  syncCloudCampData,
} from '../app.js?v=23';
import { openComposeMailModal } from './mail.js';

/* ============================================================
   綁定設定彈窗互動：
   1. 點齒輪開設定（僅 admin 可用）
   2. 點「寫信」開寫信彈窗
   3. 從寫信彈窗返回設定
   ============================================================ */
export function bindSettingsModal() {
  /* 點齒輪開設定：
     1. 非 admin 直接 return
     2. 先把心情標記已讀、重繪列表
     3. 開彈窗
     4. 同步雲端後再標記一次已讀（避免同步帶來的新資料未標記） */
  document.getElementById('btn-open-settings')?.addEventListener('click', async () => {
    if (!HAS_SETTINGS_BUTTON) return;
    markAllIncomingMoodsAsSeen();
    renderDevLogs();
    document.getElementById('settings-modal')?.classList.remove('hidden');
    await syncCloudCampData(false);
    markAllIncomingMoodsAsSeen();
  });

  /* 點「寫信」：以空白標題、非回信模式開啟寫信彈窗 */
  document.getElementById('btn-open-new-mail')?.addEventListener('click', () => {
    openComposeMailModal({
      presetTitle: '',
      moodId: null,
      lockTitle: false,
      targetRole: 'user',
    });
  });

  /* 從寫信彈窗返回設定：關寫信、標記已讀、開設定 */
  document.getElementById('btn-back-to-settings')?.addEventListener('click', () => {
    document.getElementById('compose-mail-modal')?.classList.add('hidden');
    markAllIncomingMoodsAsSeen();
    document.getElementById('settings-modal')?.classList.remove('hidden');
  });
}