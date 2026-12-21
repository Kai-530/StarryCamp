// Campsite mood selection, AI reaction display, and keyboard positioning.

/* ============================================================
   匯入：角色、愛心、心情紀錄、app.js 共用工具
   ============================================================ */
import {
  ACCOUNT_ROLE,
  getRoleDisplayName,
} from './role.js';
import {
  HEART_RULES,
  addHearts,
} from './economy.js';
import { prependRoleMoodLog } from './chat-storage.js';
import {
  CHAT_API_URL,
  cloudMoods,
  fitMoodReplyWithin45Chars,
  formatCampTimestamp,
  renderDevLogs,
  setAnimBubbleText,
  showToast,
  syncCloudCampData,
  updateSettingsUnreadDot,
} from '../app.js?v=24';

/* ============================================================
   模組狀態：目前選中的心情、AI 回覆氣泡計時器
   ============================================================ */
export let selectedMood = null;
let campReactionTimer = null;

/* ============================================================
   心情標籤對照表
   ============================================================ */
const MOOD_LABELS = {
  happy: '嘻之',
  sad: '嗚之',
  tired: '累之',
  angry: '怒之',
};

/* ============================================================
   切換露營地角色動畫：思考中／平常
   ============================================================ */
function setCampCharacterThinking(isThinking) {
  const idleGif = document.querySelector('#camp-chars-wrap .action-gif');
  const thinkingGif = document.getElementById('action-frame-3');
  if (!idleGif || !thinkingGif) return;

  if (isThinking) {
    idleGif.classList.add('hidden');
    thinkingGif.classList.remove('hidden');
  } else {
    thinkingGif.classList.add('hidden');
    idleGif.classList.remove('hidden');
  }
}

/* ============================================================
   送出心情時先把兩個氣泡藏起來
   ============================================================ */
function hideMoodBubblesWhileThinking() {
  const staticBubble = document.getElementById('bubble-static');
  const animBubble = document.getElementById('bubble-anim');
  if (staticBubble) staticBubble.classList.add('hidden');
  if (animBubble) {
    animBubble.classList.add('hidden');
    animBubble.style.opacity = '0';
  }
}

/* ============================================================
   顯示 AI 心情回覆氣泡，15 秒後回到預設氣泡
   ============================================================ */
function showAiMoodReplyBubble(replyText) {
  const staticBubble = document.getElementById('bubble-static');
  const animBubble = document.getElementById('bubble-anim');
  const animText = document.getElementById('bubble-anim-text');

  setCampCharacterThinking(false);

  if (animText) {
    setAnimBubbleText(replyText);
  }
  if (staticBubble && animBubble) {
    staticBubble.classList.add('hidden');
    animBubble.classList.remove('hidden');
    animBubble.style.opacity = '1';
  }

  clearTimeout(campReactionTimer);
  campReactionTimer = setTimeout(() => {
    if (animBubble) {
      animBubble.style.opacity = '0';
      animBubble.classList.add('hidden');
    }
    if (staticBubble) {
      staticBubble.classList.remove('hidden');
    }
  }, 15000);
}

/* ============================================================
   綁定露營地互動：
   心情選擇、點角色加愛心、送出心情、AI 回覆
   ============================================================ */
export function bindCampPage() {
  // 心情按鈕切換
  document.querySelectorAll('.mood-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const clickedMood = btn.dataset.mood;
      if (selectedMood === clickedMood) {
        selectedMood = null;
        btn.classList.remove('active');
      } else {
        selectedMood = clickedMood;
        document.querySelectorAll('.mood-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      }
    });
  });

  // 點營火聚焦輸入框
  document.getElementById('campfire-btn')?.addEventListener('click', () => {
    const input = document.getElementById('mood-text-input');
    if (!input) return;
    input.focus();
  });

  // 點角色加愛心
  document.getElementById('camp-chars-wrap')?.addEventListener('click', () => {
    addHearts(HEART_RULES.campTapReward);
  });

  // 送出心情
  document.getElementById('btn-submit-mood')?.addEventListener('click', async () => {
    const input = document.getElementById('mood-text-input');
    const customText = (input?.value || '').trim();

    if (!selectedMood && !customText) {
      showToast('請先點選心情或輸入文字再送出哦！');
      return;
    }

    const tagLabel = selectedMood ? (MOOD_LABELS[selectedMood] || selectedMood) : '';
    const explicitMoodText = tagLabel && customText ? `${tagLabel}：${customText}` : (tagLabel || customText);

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const formattedTime = formatCampTimestamp(now);

    // 心情紀錄本機數值依權限獨立存
    const entry = {
      mood: selectedMood || 'note',
      text: explicitMoodText,
      time: timeStr,
      formattedTime,
      accountRole: ACCOUNT_ROLE,
    };
    prependRoleMoodLog(entry);

    if (input) input.value = '';
    selectedMood = null;
    document.querySelectorAll('.mood-btn').forEach((b) => b.classList.remove('active'));

    addHearts(HEART_RULES.moodSubmitReward);

    clearTimeout(campReactionTimer);
    hideMoodBubblesWhileThinking();
    setCampCharacterThinking(true);

    let replyText = `收到美莓的「${explicitMoodText}」拉，我一直都在這裡陪著你哦！`;
    try {
      const roleChannel = ACCOUNT_ROLE === 'tester' ? 'tester' : 'user';
      const res = await fetch(`${CHAT_API_URL}/api/mood`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mood: explicitMoodText,
          formattedTime,
          origin: 'mood_station',
          role: ACCOUNT_ROLE,
          channel: roleChannel,
          senderName: getRoleDisplayName(ACCOUNT_ROLE),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.mascotReply) {
        replyText = fitMoodReplyWithin45Chars(data.mascotReply, 45);
      }
      if (data?.mood) {
        cloudMoods.unshift({
          ...data.mood,
          origin: 'mood_station',
          initialAccountRole: roleChannel,
          isDirectMail: false,
        });
      }
    } catch (_) {}

    showAiMoodReplyBubble(replyText);

    renderDevLogs();
    updateSettingsUnreadDot();
    await syncCloudCampData(true);
  });
}

/* ============================================================
   iOS 虛擬鍵盤：只平移情緒回收站，不移動露營地其他元素
   Android 保留原本鍵盤處理方式。
   ============================================================ */
export function bindCampMoodKeyboardShift() {
  const campPage = document.getElementById('page-camp');
  const moodInput = document.getElementById('mood-text-input');
  const appShell = document.getElementById('app-shell');
  if (!campPage || !moodInput) return;

  const virtualKeyboard = navigator.virtualKeyboard;
  const isIOSMode = Boolean(
    window.CSS?.supports?.('(-webkit-touch-callout: none)') ||
    window.navigator.standalone === true
  );
  const nativeKeyboardInputs = [
    '#reader-reply-input',
    '#compose-mail-title-input',
    '#compose-mail-body-input',
  ].join(', ');

  // Android 維持原本 VirtualKeyboard overlay 行為；iOS 不改動全域鍵盤設定。
  if (virtualKeyboard && !isIOSMode) {
    virtualKeyboard.overlaysContent = true;

    const syncKeyboardOverlay = (target = document.activeElement) => {
      virtualKeyboard.overlaysContent = !(
        target instanceof Element && target.matches(nativeKeyboardInputs)
      );
    };

    document.addEventListener('pointerdown', (event) => {
      if (event.target instanceof Element && event.target.closest(nativeKeyboardInputs)) {
        virtualKeyboard.overlaysContent = false;
      }
    }, true);

    document.addEventListener('focusin', (event) => syncKeyboardOverlay(event.target));
    document.addEventListener('focusout', () => setTimeout(() => syncKeyboardOverlay(), 0));
  }

  let isFocused = false;
  let pendingIOSBlur = false;
  let baseHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  let iosBlurFallbackTimer = null;
  let currentShiftPx = 0;
  let hasIOSPreFocusHeight = false;

  const getViewportHeight = () => window.visualViewport
    ? window.visualViewport.height
    : window.innerHeight;

  // 在 iOS 真正取得焦點、鍵盤開始動畫前先記錄高度。
  // 只在輸入框觸控時記錄，避免 focus 時鍵盤已先縮小 visualViewport。
  const captureIOSBaseHeight = () => {
    if (!isIOSMode || isFocused) return;
    baseHeight = getViewportHeight();
    hasIOSPreFocusHeight = true;
  };
  moodInput.addEventListener('touchstart', captureIOSBaseHeight, { passive: true });
  moodInput.addEventListener('pointerdown', captureIOSBaseHeight, { passive: true });

  const resetMoodShift = () => {
    isFocused = false;
    pendingIOSBlur = false;
    currentShiftPx = 0;
    campPage.style.setProperty('--camp-mood-shift', '0px');
    appShell?.classList.remove('camp-mood-keyboard-open');
    hasIOSPreFocusHeight = false;
  };

  const applyMoodShift = () => {
    const vv = window.visualViewport;
    const vvHeight = vv ? vv.height : window.innerHeight;
    const keyboardHeight = virtualKeyboard?.boundingRect?.height
      || Math.max(0, baseHeight - vvHeight);

    // iOS blur 會早於鍵盤完全收起；等可視視窗恢復後才復位。
    if (isIOSMode && pendingIOSBlur && keyboardHeight <= 80) {
      resetMoodShift();
      return;
    }
    if (!isFocused) return;

    if (isIOSMode) {
      if (keyboardHeight <= 80) {
        currentShiftPx = 0;
        campPage.style.setProperty('--camp-mood-shift', '0px');
        return;
      }

      // 以送出按鈕底部作為整個心情輸入區的最低點，確保輸入框與送出按鈕
      // 都留在鍵盤上方；扣回目前 transform，避免 resize 時反覆計算造成抖動。
      const target = document.getElementById('btn-submit-mood')
        || moodInput.closest('.mood-input-container')
        || moodInput;
      const rect = target.getBoundingClientRect();
      const keyboardTop = (vv ? vv.offsetTop : 0) + vvHeight;
      const unshiftedBottom = rect.bottom + currentShiftPx;
      const nextShiftPx = Math.max(0, Math.ceil(unshiftedBottom - keyboardTop + 12));

      currentShiftPx = nextShiftPx;
      campPage.style.setProperty('--camp-mood-shift', `${nextShiftPx}px`);
      return;
    }

    // Android 沿用原本的位移算法，不更動其行為。
    const shiftPx = keyboardHeight > 80
      ? Math.min(Math.round(keyboardHeight * 0.72), 260)
      : 0;
    currentShiftPx = shiftPx;
    campPage.style.setProperty('--camp-mood-shift', `${shiftPx}px`);
  };

  moodInput.addEventListener('focus', () => {
    if (isIOSMode) {
      if (iosBlurFallbackTimer) clearTimeout(iosBlurFallbackTimer);
      pendingIOSBlur = false;
      // 優先使用 touchstart/pointerdown 在鍵盤彈出前取得的高度。
      if (!hasIOSPreFocusHeight) baseHeight = getViewportHeight();
    }
    isFocused = true;
    if (appShell) {
      appShell.style.setProperty('--base-height', `${Math.round(baseHeight)}px`);
      appShell.classList.add('camp-mood-keyboard-open');
    }
    applyMoodShift();
  });

  moodInput.addEventListener('blur', () => {
    if (isIOSMode) {
      pendingIOSBlur = true;
      applyMoodShift();
      // 若瀏覽器沒有送出最後一次 visualViewport resize，仍確保能恢復原位。
      iosBlurFallbackTimer = setTimeout(() => {
        if (pendingIOSBlur) resetMoodShift();
      }, 700);
      return;
    }

    isFocused = false;
    currentShiftPx = 0;
    campPage.style.setProperty('--camp-mood-shift', '0px');
    const vvHeight = getViewportHeight();
    if (baseHeight - vvHeight <= 80) {
      appShell?.classList.remove('camp-mood-keyboard-open');
    }
  });

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      if (isFocused || pendingIOSBlur) applyMoodShift();
    });
    if (isIOSMode) {
      window.visualViewport.addEventListener('scroll', () => {
        if (isFocused || pendingIOSBlur) applyMoodShift();
      });
    }
  }

  virtualKeyboard?.addEventListener('geometrychange', () => {
    if (isFocused || pendingIOSBlur) applyMoodShift();
  });
}
