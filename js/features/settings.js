// Settings modal controls and the transition to the mail composer.
import {
  HAS_SETTINGS_BUTTON,
  markAllIncomingMoodsAsSeen,
  renderDevLogs,
  syncCloudCampData,
<<<<<<< HEAD
} from '../app.js?v=19';
=======
} from '../app.js?v=20';
>>>>>>> 358ae3c19ee42421c2d9ea0a691efc91319501c2
import { openComposeMailModal } from './mail.js';

// Bind settings access, unread indicators, and new-mail composition controls.
export function bindSettingsModal() {
  document.getElementById('btn-open-settings')?.addEventListener('click', async () => {
    if (!HAS_SETTINGS_BUTTON) return;
    markAllIncomingMoodsAsSeen();
    renderDevLogs();
    document.getElementById('settings-modal')?.classList.remove('hidden');
    await syncCloudCampData(false);
    markAllIncomingMoodsAsSeen();
  });

  document.getElementById('btn-open-new-mail')?.addEventListener('click', () => {
    openComposeMailModal({
      presetTitle: '',
      moodId: null,
      lockTitle: false,
      targetRole: 'user',
    });
  });

  document.getElementById('btn-back-to-settings')?.addEventListener('click', () => {
    document.getElementById('compose-mail-modal')?.classList.add('hidden');
    markAllIncomingMoodsAsSeen();
    document.getElementById('settings-modal')?.classList.remove('hidden');
  });
}
