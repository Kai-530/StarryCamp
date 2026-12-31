// camp.js：
// 露營地心情（按鈕及文字）選擇、點角色加愛心、送出心情與 AI 氣泡冷卻、iOS／虛擬鍵盤位移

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
} from '../app.js?v=39';
import { getAdminAuthHeaders } from './admin-auth.js';
import { soundEngine } from '../audio.js';

/* ============================================================
   模組狀態：目前選中的心情、AI 回覆氣泡計時器、冷卻鎖定
   ============================================================ */
export let selectedMood = null;
let campReactionTimer = null;
let isMoodBubbleCoolingDown = false;
let isSubmittingMood = false;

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
   同步心情輸入框與心情按鈕的互斥狀態：
   - 有非空白文字時，停用所有按鈕並清除已選按鈕（文字優先）
   - 文字清空後，恢復按鈕可點狀態
   ============================================================ */
function syncMoodInputAndButtonsState() {
  const input = document.getElementById('mood-text-input');
  const moodBtns = Array.from(document.querySelectorAll('.mood-btn'));
  const hasText = Boolean((input?.value || '').trim());

  if (hasText) {
    selectedMood = null;
    moodBtns.forEach((btn) => {
      btn.classList.remove('active');
      btn.disabled = true;
      btn.setAttribute('aria-disabled', 'true');
    });
  } else {
    moodBtns.forEach((btn) => {
      btn.disabled = false;
      btn.setAttribute('aria-disabled', 'false');
    });
  }
}

/* ============================================================
   更新心情送出冷卻狀態（不設 disabled，確保連點仍能觸發攔截）
   ============================================================ */
function setMoodSubmitCooldownState(isCooling) {
  isMoodBubbleCoolingDown = Boolean(isCooling);
  const submitMoodBtn = document.getElementById('btn-submit-mood');
  if (!submitMoodBtn) return;
  // 保留可點擊狀態以便攔截並提示冷卻中
  submitMoodBtn.setAttribute('aria-disabled', isMoodBubbleCoolingDown ? 'true' : 'false');
  submitMoodBtn.classList.toggle('is-mood-cooldown', isMoodBubbleCoolingDown);
}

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
   顯示 AI 心情回覆氣泡，15 秒後回到預設氣泡並解除冷卻
   ============================================================ */
function showAiMoodReplyBubble(replyText, { lockCooldown = false } = {}) {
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

  if (lockCooldown) {
    setMoodSubmitCooldownState(true);
  }

  // 重新排程 15 秒倒數，避免多次送出時提早切回預設氣泡
  clearTimeout(campReactionTimer);
  campReactionTimer = setTimeout(() => {
    if (animBubble) {
      animBubble.style.opacity = '0';
      animBubble.classList.add('hidden');
    }
    if (staticBubble) {
      staticBubble.classList.remove('hidden');
    }
    setMoodSubmitCooldownState(false);
  }, 15000);
}

/* ============================================================
   綁定露營地互動：
   心情選擇、點角色加愛心、送出心情、AI 回覆
   ============================================================ */
export function bindCampPage() {
  const moodInput = document.getElementById('mood-text-input');

  // 心情按鈕切換（輸入文字時停用；再次點擊同一顆可取消選取）
  document.querySelectorAll('.mood-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      if ((moodInput?.value || '').trim()) {
        syncMoodInputAndButtonsState();
        return;
      }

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

  // 監聽輸入框變化：開始輸入時取消按鈕選取並鎖定按鈕；清空後恢復
  moodInput?.addEventListener('input', syncMoodInputAndButtonsState);
  moodInput?.addEventListener('compositionend', syncMoodInputAndButtonsState);
  syncMoodInputAndButtonsState();

  // 點營火聚焦輸入框
  document.getElementById('campfire-btn')?.addEventListener('click', () => {
    if (!moodInput) return;
    moodInput.focus();
  });

  // 點角色加愛心：只使用角色圖片所在的紫色區域
  const campPage = document.getElementById('page-camp');
  campPage?.addEventListener('click', (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;

    // 排除互動控制項與氣泡／回收站區域，避免誤觸加愛心
    if (target.closest(
      '#mood-section-wrapper, #camp-bubble-container, button, input, textarea, a, [role="button"]'
    )) return;

    const rect = campPage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const xRatio = (e.clientX - rect.left) / rect.width;
    const yRatio = (e.clientY - rect.top) / rect.height;

    if (xRatio < 0.24 || xRatio > 0.984) return;
    if (yRatio < 0.245 || yRatio > 0.545) return;

    soundEngine.playChime(720, 0.12);
    addHearts(HEART_RULES.campTapReward);
    showToast('哎呀哎呀 別毆我拉！薅到 5 愛心 ♡');
  });

  // 送出心情：先檢查是否有內容，再攔截送出中與冷卻期間；只有 API 成功才清空輸入、發獎勵與寫紀錄
  const submitMoodBtn = document.getElementById('btn-submit-mood');
  submitMoodBtn?.addEventListener('click', async () => {
    const input = document.getElementById('mood-text-input');
    const customText = (input?.value || '').trim();
    const moodToSubmit = customText ? null : selectedMood;

    if (!moodToSubmit && !customText) {
      showToast('請先點選心情或輸入文字再送出哦！');
      return;
    }

    if (isSubmittingMood) {
      showToast('心情正在送出中，請稍等一下哦！');
      return;
    }

    if (isMoodBubbleCoolingDown) {
      showToast('哎呀沒送出去！等上方氣泡變回原本的再試一次哦～');
      return;
    }

    const offlineMessage = '您目前處於離線狀態哦！等待網路恢復之後再重新送出呀~';
    if (!navigator.onLine) {
      showAiMoodReplyBubble(offlineMessage, { lockCooldown: false });
      showToast('目前為離線狀態，心情尚未送出哦！');
      return;
    }

    isSubmittingMood = true;

    const tagLabel = moodToSubmit ? (MOOD_LABELS[moodToSubmit] || moodToSubmit) : '';
    const explicitMoodText = customText || tagLabel;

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

      if (!res.ok || data?.error || data?.success === false) {
        throw new Error(data?.error || data?.message || 'Mood submission failed');
      }

      // 只有送出成功後才清空輸入框、取消心情選取並記錄本機與雲端狀態
      const entry = {
        mood: moodToSubmit || 'note',
        text: explicitMoodText,
        time: timeStr,
        formattedTime,
        accountRole: ACCOUNT_ROLE,
      };
      prependRoleMoodLog(entry);

      if (input) input.value = '';
      selectedMood = null;
      syncMoodInputAndButtonsState();
      addHearts(HEART_RULES.moodSubmitReward);

      if (data?.mood) {
        cloudMoods.unshift({
          ...data.mood,
          origin: 'mood_station',
          initialAccountRole: roleChannel,
          isDirectMail: false,
        });
      }

      showToast('收到心情拉！等待機緣巧合回覆哦...');

      const replyText = data?.mascotReply
        ? fitMoodReplyWithin45Chars(data.mascotReply, 30)
        : `收到美莓的「${explicitMoodText}」拉，我一直都在這裡陪著你哦！`;
      showAiMoodReplyBubble(replyText, { lockCooldown: true });

      renderDevLogs();
      updateSettingsUnreadDot();
      await syncCloudCampData(true);
    } catch (error) {
      setCampCharacterThinking(false);
      setMoodSubmitCooldownState(false);

      if (!navigator.onLine) {
        showAiMoodReplyBubble(offlineMessage, { lockCooldown: false });
        showToast('目前處於離線狀態，心情尚未送出哦！');
      } else {
        showAiMoodReplyBubble('哎呀！這次心情好像沒有成功送出去，請稍後再試一次哦！', { lockCooldown: false });
        showToast('心情送出失敗拉，已保留你的心情，請稍後再試一次哦！');
      }
    } finally {
      isSubmittingMood = false;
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
  // 信件／寫信輸入框走原生鍵盤推擠，不讓 VirtualKeyboard 覆蓋內容
  const nativeKeyboardInputs = [
    '#reader-reply-input',
    '#compose-mail-title-input',
    '#compose-mail-body-input',
  ].join(', ');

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

  // 防止 iOS 聚焦時外層 window/document 產生殘留捲動
  const resetOuterScroll = () => {
    if (window.scrollY !== 0 || window.scrollX !== 0) {
      window.scrollTo(0, 0);
    }
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };

  // 聚焦前先抓基準視窗高度，避免 Safari 工具列收合造成計算偏差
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

      resetOuterScroll();

      const moodCard = campPage.querySelector('.mood-card')
        || document.getElementById('btn-submit-mood');
      if (!moodCard) return;

      // 鎖定首次計算時的卡片底部基準，避免多次平移疊加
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

    const shiftPx = keyboardHeight > 80
      ? Math.min(Math.round(keyboardHeight * 0.72), 260)
      : 0;
    currentShiftPx = shiftPx;
    campPage.style.setProperty('--camp-mood-shift', `${shiftPx}px`);
  };

  // 以 rAF 合併 visualViewport resize/scroll 的高頻觸發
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
      // iOS 鍵盤收合事件有時延遲，700ms 保底重設狀態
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

