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
} from '../app.js?v=33';
import { getAdminAuthHeaders } from './admin-auth.js';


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

  // 點角色加愛心：只使用角色圖片所在的紫色區域，不使用過大的角色容器判定。
  // 範圍以露營地畫布比例計算，讓兔兔頭部也能點擊，並排除情緒回收站與上方對話框。
  const campPage = document.getElementById('page-camp');
  campPage?.addEventListener('click', (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;

    // 點到心情區、對話泡泡或任何互動控制時，不發放角色點擊愛心。
    if (target.closest(
      '#mood-section-wrapper, #camp-bubble-container, button, input, textarea, a, [role="button"]'
    )) return;

    const rect = campPage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const xRatio = (e.clientX - rect.left) / rect.width;
    const yRatio = (e.clientY - rect.top) / rect.height;

    // 紫色框：保留原本左右與下緣，只將上緣稍微往上延伸，讓女孩帽子也能點擊。
    if (xRatio < 0.24 || xRatio > 0.984) return;
    if (yRatio < 0.245 || yRatio > 0.545) return;

    addHearts(HEART_RULES.campTapReward);
    showToast('哎呀哎呀 別毆我拉！薅到 5 愛心 ♡');
  });



  // 送出心情：只有 API 確認接受後，才記錄本機紀錄、發放愛心並顯示成功提示。
  const submitMoodBtn = document.getElementById('btn-submit-mood');
  submitMoodBtn?.addEventListener('click', async () => {
    const input = document.getElementById('mood-text-input');
    const customText = (input?.value || '').trim();

    if (!selectedMood && !customText) {
      showToast('請先點選心情或輸入文字再送出哦！');
      return;
    }

    // 離線時不清空輸入、不建立本機紀錄，也不發放送出獎勵。
    const offlineMessage = '您目前處於離綫狀態哦！等待網路回復之後再重新送出呀~';
    if (!navigator.onLine) {
      showAiMoodReplyBubble(offlineMessage);
      showToast('目前處於離線狀態，心情尚未送出哦！');
      return;
    }

    if (submitMoodBtn) submitMoodBtn.disabled = true;

    const tagLabel = selectedMood ? (MOOD_LABELS[selectedMood] || selectedMood) : '';
    const explicitMoodText = tagLabel && customText ? `${tagLabel}：${customText}` : (tagLabel || customText);

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const formattedTime = formatCampTimestamp(now);

    clearTimeout(campReactionTimer);
    hideMoodBubblesWhileThinking();
    setCampCharacterThinking(true);

    try {
      const roleChannel = ACCOUNT_ROLE === 'tester' ? 'tester' : 'user';
      const res = await fetch(`${CHAT_API_URL}/api/mood`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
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

      // HTTP 非成功狀態或 API 回傳錯誤，都不能當作已送達。
      if (!res.ok || data?.error || data?.success === false) {
        throw new Error(data?.error || data?.message || 'Mood submission failed');
      }

      // 管理員端已由 API 接受後，才更新本機紀錄與送出獎勵。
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

      if (data?.mood) {
        cloudMoods.unshift({
          ...data.mood,
          origin: 'mood_station',
          initialAccountRole: roleChannel,
          isDirectMail: false,
        });
      }

      showToast('收到心情拉！正在送往機緣巧合的路上...');

      const replyText = data?.mascotReply
        ? fitMoodReplyWithin45Chars(data.mascotReply, 45)
        : `收到美莓的「${explicitMoodText}」拉，我一直都在這裡陪著你哦！`;
      showAiMoodReplyBubble(replyText);

      renderDevLogs();
      updateSettingsUnreadDot();
      await syncCloudCampData(true);
    } catch (error) {
      setCampCharacterThinking(false);

      if (!navigator.onLine) {
        showAiMoodReplyBubble(offlineMessage);
        showToast('目前處於離線狀態，心情尚未送出哦！');
      } else {
        showAiMoodReplyBubble('哎呀！這次心情好像沒有成功送出去，請稍後再試一次哦！');
        showToast('心情送出失敗了，請稍後再試一次哦！');
      }
    } finally {
      if (submitMoodBtn) submitMoodBtn.disabled = false;
    }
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
  let baselineCardBottom = null;
  let shiftRafId = null;

  const getViewportHeight = () => window.visualViewport
    ? window.visualViewport.height
    : window.innerHeight;

  const resetOuterScroll = () => {
    if (window.scrollY !== 0 || window.scrollX !== 0) {
      window.scrollTo(0, 0);
    }
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };

  // 在 iOS 真正取得焦點、鍵盤開始動畫前先記錄高度。
  const captureIOSBaseHeight = () => {
    if (!isIOSMode || isFocused) return;
    baseHeight = getViewportHeight();
    hasIOSPreFocusHeight = true;
  };
  moodInput.addEventListener('touchstart', captureIOSBaseHeight, { passive: true });
  moodInput.addEventListener('pointerdown', captureIOSBaseHeight, { passive: true });

  const resetMoodShift = () => {
    if (shiftRafId !== null) {
      cancelAnimationFrame(shiftRafId);
      shiftRafId = null;
    }
    isFocused = false;
    pendingIOSBlur = false;
    currentShiftPx = 0;
    baselineCardBottom = null;
    campPage.style.setProperty('--camp-mood-shift', '0px');
    appShell?.classList.remove('camp-mood-keyboard-open');
    hasIOSPreFocusHeight = false;
    if (isIOSMode) resetOuterScroll();
  };

  const applyMoodShift = () => {
    const vv = window.visualViewport;
    const vvHeight = vv ? vv.height : window.innerHeight;
    const offsetTop = vv ? vv.offsetTop : 0;
    const keyboardHeight = virtualKeyboard?.boundingRect?.height
      || Math.max(0, baseHeight - vvHeight - offsetTop);

    // iOS blur 會早於鍵盤完全收起；等可視視窗恢復後才復位。
    if (isIOSMode && pendingIOSBlur && keyboardHeight <= 80) {
      resetMoodShift();
      return;
    }
    if (!isFocused) return;

    if (isIOSMode) {
      if (keyboardHeight <= 80) {
        currentShiftPx = 0;
        baselineCardBottom = null;
        campPage.style.setProperty('--camp-mood-shift', '0px');
        return;
      }

      // 防止 Safari 偷偷捲動外層造成二次位移。
      resetOuterScroll();

      const moodCard = campPage.querySelector('.mood-card')
        || document.getElementById('btn-submit-mood');
      if (!moodCard) return;

      if (baselineCardBottom === null) {
        baselineCardBottom = moodCard.getBoundingClientRect().bottom + currentShiftPx;
      }
      const visibleBottom = baseHeight - keyboardHeight;
      const nextShiftPx = Math.max(
        0,
        Math.min(Math.ceil(baselineCardBottom - visibleBottom + 12), Math.round(keyboardHeight))
      );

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

  const scheduleMoodShift = () => {
    if (shiftRafId !== null) cancelAnimationFrame(shiftRafId);
    shiftRafId = requestAnimationFrame(() => {
      shiftRafId = null;
      applyMoodShift();
    });
  };

  moodInput.addEventListener('focus', () => {
    if (isIOSMode) {
      if (iosBlurFallbackTimer) clearTimeout(iosBlurFallbackTimer);
      pendingIOSBlur = false;
      if (!hasIOSPreFocusHeight) baseHeight = getViewportHeight();
    }
    isFocused = true;
    baselineCardBottom = null;
    if (appShell) {
      appShell.style.setProperty('--base-height', `${Math.round(baseHeight)}px`);
      appShell.classList.add('camp-mood-keyboard-open');
    }
    scheduleMoodShift();
  });

  moodInput.addEventListener('blur', () => {
    if (isIOSMode) {
      pendingIOSBlur = true;
      scheduleMoodShift();
      iosBlurFallbackTimer = setTimeout(() => {
        if (pendingIOSBlur) resetMoodShift();
      }, 700);
      return;
    }

    isFocused = false;
    currentShiftPx = 0;
    baselineCardBottom = null;
    campPage.style.setProperty('--camp-mood-shift', '0px');
    const vvHeight = getViewportHeight();
    if (baseHeight - vvHeight <= 80) {
      appShell?.classList.remove('camp-mood-keyboard-open');
    }
  });

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      if (isFocused || pendingIOSBlur) scheduleMoodShift();
    });
    if (isIOSMode) {
      window.visualViewport.addEventListener('scroll', () => {
        if (isFocused || pendingIOSBlur) scheduleMoodShift();
      });
    }
  }

  virtualKeyboard?.addEventListener('geometrychange', () => {
    if (isFocused || pendingIOSBlur) scheduleMoodShift();
  });

  window.addEventListener('pagehide', resetMoodShift);
}