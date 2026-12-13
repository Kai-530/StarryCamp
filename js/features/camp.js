// Campsite mood selection, AI reaction display, and keyboard positioning.
import {
  ACCOUNT_ROLE,
  CHAT_API_URL,
  HEART_RULES,
  addHearts,
  cloudMoods,
  fitMoodReplyWithin45Chars,
  formatCampTimestamp,
  getRoleDisplayName,
  isBirthdayActive,
  prependRoleMoodLog,
  renderDevLogs,
  setAnimBubbleText,
  setMoodBubbleText,
  showToast,
  syncCloudCampData,
  updateSettingsUnreadDot,
<<<<<<< HEAD
} from '../app.js?v=19';
=======
} from '../app.js?v=20';
>>>>>>> 358ae3c19ee42421c2d9ea0a691efc91319501c2

export let selectedMood = null;
let campReactionTimer = null;

// Labels and character-bubble helpers used by the mood submission flow.
const MOOD_LABELS = {
  happy: '嘻之',
  sad: '嗚之',
  tired: '累之',
  angry: '怒之',
};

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

function hideMoodBubblesWhileThinking() {
  const staticBubble = document.getElementById('bubble-static');
  const animBubble = document.getElementById('bubble-anim');
  if (staticBubble) staticBubble.classList.add('hidden');
  if (animBubble) {
    animBubble.classList.add('hidden');
    animBubble.style.opacity = '0';
  }
}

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

// Bind mood selection, campsite interactions, and mood submission.
export function bindCampPage() {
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

  document.getElementById('campfire-btn')?.addEventListener('click', () => {
    const input = document.getElementById('mood-text-input');
    if (!input) return;
    input.focus();
  });

  document.getElementById('camp-chars-wrap')?.addEventListener('click', () => {
    if (isBirthdayActive()) {
      setMoodBubbleText('今天是你生日呀，應該是我摸摸你才對！♡');
    }
    addHearts(HEART_RULES.campTapReward);
  });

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

// Keep the campsite fixed while its mood input reacts to the virtual keyboard.
export function bindCampMoodKeyboardShift() {
  const campPage = document.getElementById('page-camp');
  const moodInput = document.getElementById('mood-text-input');
  const appShell = document.getElementById('app-shell');
  if (!campPage || !moodInput) return;

  const virtualKeyboard = navigator.virtualKeyboard;
  const nativeKeyboardInputs = [
    '#chat-input',
    '#reader-reply-input',
    '#compose-mail-title-input',
    '#compose-mail-body-input',
  ].join(', ');

  if (virtualKeyboard) {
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

    document.addEventListener('focusin', (event) => {
      syncKeyboardOverlay(event.target);
    });

    document.addEventListener('focusout', () => {
      setTimeout(() => syncKeyboardOverlay(), 0);
    });
  }

  let isFocused = false;
  const baseHeight = window.visualViewport
    ? window.visualViewport.height
    : window.innerHeight;

  const applyMoodShift = () => {
    if (!isFocused) {
      campPage.style.setProperty('--camp-mood-shift', '0px');
      appShell?.classList.remove('camp-mood-keyboard-open');
      return;
    }

    const vvHeight = window.visualViewport
      ? window.visualViewport.height
      : window.innerHeight;
    const keyboardHeight = virtualKeyboard?.boundingRect.height
      || Math.max(0, baseHeight - vvHeight);

    const shiftPx = keyboardHeight > 80
      ? Math.min(Math.round(keyboardHeight * 0.72), 260)
      : 0;

    campPage.style.setProperty('--camp-mood-shift', `${shiftPx}px`);
  };

  moodInput.addEventListener('focus', () => {
    isFocused = true;
    if (appShell) {
      appShell.style.setProperty('--base-height', `${Math.round(baseHeight)}px`);
      appShell.classList.add('camp-mood-keyboard-open');
    }
    applyMoodShift();
  });

  moodInput.addEventListener('blur', () => {
    isFocused = false;
    campPage.style.setProperty('--camp-mood-shift', '0px');
    const vvHeight = window.visualViewport
      ? window.visualViewport.height
      : window.innerHeight;
    if (baseHeight - vvHeight <= 80) {
      appShell?.classList.remove('camp-mood-keyboard-open');
    }
  });

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      if (isFocused) applyMoodShift();
    });
  }

  virtualKeyboard?.addEventListener('geometrychange', () => {
    if (isFocused) applyMoodShift();
  });
}
