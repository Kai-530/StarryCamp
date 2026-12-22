// Chat history, conversation rendering, and keyboard-aware chat interactions.

/* ============================================================
   匯入：帳號角色、API、保留期、愛心規則、聊天存取、Toast、時間相位
   ============================================================ */
import { ACCOUNT_ROLE } from './role.js';
import {
  CHAT_HISTORY_CONTEXT_LIMIT,
  CHAT_RETENTION_MS,
  getRoleChatHistory,
  saveRoleChatHistory,
} from './chat-storage.js';
import {
  HEART_RULES,
  addHearts,
  getRoleHearts,
} from './economy.js';
import {
  CHAT_API_URL,
  resolveTimePhase,
  showToast,
} from '../app.js?v=24';
import { selectedMood } from './camp.js?v=24';
import { getWeatherContextForAI } from './weather.js';
import { switchTab, lastNonChatTab } from './navigation.js';

/* ============================================================
   聊天頭像對照表：依情緒選圖
   ============================================================ */
const CHAT_AVATARS = {
  puppy: "./assets/web/03_chat/Dog's photo_ happy.webp",
  angry: "./assets/web/03_chat/Girl's photo_ angry.webp",
  cry: "./assets/web/03_chat/Girl's photo_ cry.webp",
  happy: "./assets/web/03_chat/Girl's photo_ happy.webp",
  panic: "./assets/web/03_chat/Girl's photo_ panic.webp",
  playful: "./assets/web/03_chat/Girl's photo_ playful.webp",
  shy: "./assets/web/03_chat/Girl's photo_ shy.webp",
  sleep: "./assets/web/03_chat/Girl's photo_ sleep.webp",
  heartbreaking: "./assets/web/03_chat/Girl's photo_ so heartbreaking.webp",
  talk: "./assets/web/03_chat/Girl's photo_ talk.webp",
  joy: "./assets/web/03_chat/Girl's photo_ happy.webp",
  sad: "./assets/web/03_chat/Girl's photo_ cry.webp",
  calm: "./assets/web/03_chat/Girl's photo_ happy.webp",
};

/* ============================================================
   建立歡迎訊息（第一次進聊天室或清空後用）
   ============================================================ */
function createWelcomeChatMessage() {
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return {
    sender: 'bunny',
    text: `歡迎來到『莓煩惱』！有什麼心事都可以丟給我呀！讓你的煩惱『莓』有拉～無聊的話也可以和我聊聊哦～聊什麼都可以！但是回答不一定是正確的哦！！
⚠️警告警告
·我的記性不好哦～可以再說一次哦
·如果反覆提到一件事，要制止我呀
·有時候回覆比較慢，要等我一下哦
·常胡言亂語！希望多包容一下我唷
🌙深夜模式
·如果在半夜 12 點到 5 點找我的話，每當我成功回覆一則訊息時，就會扣除 50 愛心哦～要乖乖去睡覺呀！！
（記錄最多會存 10 天哦！）`,
    time,
    avatar: CHAT_AVATARS.happy,
    timestamp: Date.now(),
    isWelcome: true,
  };
}

/* ============================================================
   過濾 AI 回覆開頭的 [emotion:xxx] 標籤
   ============================================================ */
function extractEmotionAndCleanText(rawText) {
  const str = String(rawText || '');
  const match = str.match(/^\s*\[emotion:([^\]]+)\]\s*/i);
  const emotion = match ? match[1].trim().toLowerCase() : '';
  const cleanText = str.replace(/^\s*\[emotion:[^\]]+\]\s*/i, '').trim();
  return { emotion, cleanText };
}

/* ============================================================
   清理舊聊天紀錄：移除超過保留期、補 timestamp、空清單補歡迎訊息
   ============================================================ */
function pruneOldChatHistory(role = ACCOUNT_ROLE) {
  const now = Date.now();
  const list = getRoleChatHistory(role);

  const isLegacyDefault =
    (list.length === 3 &&
      typeof list[0]?.text === 'string' &&
      list[0].text.includes('今天過得還好嗎') &&
      list[1]?.text?.includes('專題好難')) ||
    (list.length === 1 &&
      list[0]?.text === '美莓！聊天聊天！（ 紀錄最多存 10 天哦～ ）');

  if (isLegacyDefault || list.length === 0) {
    const fresh = [createWelcomeChatMessage()];
    saveRoleChatHistory(fresh, role);
    return fresh;
  }

  let changed = false;
  const kept = [];

  for (const m of list) {
    if (!m) {
      changed = true;
      continue;
    }
    const nextItem = { ...m };
    if (typeof nextItem.timestamp !== 'number') {
      nextItem.timestamp = now;
      changed = true;
    }
    if (now - nextItem.timestamp <= CHAT_RETENTION_MS) {
      kept.push(nextItem);
    } else {
      changed = true;
    }
  }

  if (kept.length === 0) {
    kept.push(createWelcomeChatMessage());
    changed = true;
  }

  if (changed) {
    saveRoleChatHistory(kept, role);
  }
  return kept;
}

/* ============================================================
   追加一則訊息到角色聊天紀錄
   ============================================================ */
function appendRoleChatMessage(msg, role = ACCOUNT_ROLE) {
  const current = pruneOldChatHistory(role);
  const next = [...current, msg];
  saveRoleChatHistory(next, role);
  return next;
}

/* ============================================================
   渲染聊天紀錄到畫面（初始載入與清空後用）
   ============================================================ */
export function renderChat() {
  const history = pruneOldChatHistory();
  const box = document.getElementById('chat-messages');
  if (!box) return;
  box.innerHTML = '';
  box.dataset.lastDateKey = '';
  history.forEach((m) => {
    appendChatDOM(m.sender, m.text, m.time, m.avatar, m.timestamp, Boolean(m.isWelcome));
  });
  box.scrollTop = box.scrollHeight;
}

/* ============================================================
   把單一訊息轉成 DOM（頭像、氣泡、時間）
   ============================================================ */
function appendChatDOM(sender, text, time, customAvatar, timestamp, skipDateDivider = false) {
  const box = document.getElementById('chat-messages');
  if (!box) return;

  const dateObj = timestamp ? new Date(timestamp) : new Date();
  const dateKey = `${dateObj.getFullYear()}-${dateObj.getMonth() + 1}-${dateObj.getDate()}`;
  const dateText = `${dateObj.getFullYear()}/${String(dateObj.getMonth() + 1).padStart(2, '0')}/${String(dateObj.getDate()).padStart(2, '0')}`;

  const lastDateKey = box.dataset.lastDateKey || '';
  if (!skipDateDivider && dateKey !== lastDateKey) {
    const divider = document.createElement('div');
    divider.className = 'chat-date-divider';
    divider.innerHTML = `<span>${dateText}</span>`;
    box.appendChild(divider);
    box.dataset.lastDateKey = dateKey;
  }

  const row = document.createElement('div');
  row.className = `chat-row ${sender === 'puppy' ? 'right' : 'left'}`;

  const avatar = sender === 'puppy'
    ? CHAT_AVATARS.puppy
    : (customAvatar || CHAT_AVATARS.happy);

  row.innerHTML = `
    <div class="chat-avatar-wrap">
      <img src="${avatar}" alt="${sender}" class="chat-avatar" />
    </div>
    <div class="chat-bubble">${extractEmotionAndCleanText(text).cleanText.replace(/\n/g, '<br>')}</div>
    <span class="chat-time">${time}</span>
  `;

  box.appendChild(row);
}

/* ============================================================
   呼叫 AI 回覆 API：帶最近上下文、心情、時間相位、天氣
   ============================================================ */
async function requestAIReply(userText) {
  const roleHistory = getRoleChatHistory();
  const recentMessages = roleHistory
    .filter((m) => !m.isWelcome)
    .slice(-CHAT_HISTORY_CONTEXT_LIMIT)
    .map((m) => ({
      role: m.sender === 'puppy' ? 'user' : 'assistant',
      content: m.text,
    }));

  const res = await fetch(CHAT_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: userText,
      history: recentMessages,
      mood: typeof selectedMood !== 'undefined' ? selectedMood : '',
      timePhase: typeof resolveTimePhase === 'function' ? resolveTimePhase() : '',
      weather: getWeatherContextForAI(),
    }),
  });

  if (!res.ok) {
    throw new Error(`API error: ${res.status}`);
  }
  return await res.json();
}

/* ============================================================
   綁定聊天室所有互動：
   送出、AI 回覆、鍵盤高度同步、返回、清空確認
   ============================================================ */
export function bindChat() {
  const form = document.getElementById('chat-form');
  const input = document.getElementById('chat-input');
  if (!form || !input) return;

  const sendBtn = form.querySelector('.chat-send-img-btn');
  const appShell = document.getElementById('app-shell');
  const chatBox = document.getElementById('chat-messages');
  const isIOSStandalone = window.navigator.standalone === true;
  const isIOSWebKit = Boolean(window.CSS?.supports?.('(-webkit-touch-callout: none)'));
  const isIOSMode = isIOSWebKit || isIOSStandalone;
  const virtualKeyboard = navigator.virtualKeyboard;
  const useVirtualKeyboardOverlay = Boolean(virtualKeyboard);

  if (virtualKeyboard && !isIOSMode) {
    virtualKeyboard.overlaysContent = true;
  }

  let baseViewportHeight = window.visualViewport
    ? window.visualViewport.height
    : window.innerHeight;
  let isInputFocused = false;
  let wasKeyboardVisible = false;
  // 只有從「鍵盤收起」狀態首次開啟鍵盤時，才安排一次訊息串平滑捲動。
  let shouldScrollOnKeyboardOpen = false;

  // 只有 AI 回覆完成或鍵盤由收起變成彈出時才呼叫；
  // 手動滑動、輸入框重新取得焦點、鍵盤收起都不會觸發。
  const scrollChatToBottom = () => {
    if (!chatBox) return;
    requestAnimationFrame(() => {
      chatBox.scrollTo({
        top: chatBox.scrollHeight,
        behavior: 'smooth',
      });
    });
  };

  const syncViewportAndKeyboard = () => {
    const vv = window.visualViewport;
    const currentHeight = vv ? vv.height : window.innerHeight;
    const offsetTop = vv ? vv.offsetTop : 0;
    const vkHeight = useVirtualKeyboardOverlay
      ? Math.round(virtualKeyboard?.boundingRect?.height || 0)
      : 0;

    if (!isInputFocused && currentHeight > baseViewportHeight) {
      baseViewportHeight = currentHeight;
    }

    const isVvKeyboardVisible = baseViewportHeight - currentHeight > 100;
    const isKeyboardVisible = useVirtualKeyboardOverlay
      ? vkHeight > 0 || isVvKeyboardVisible
      : isVvKeyboardVisible;
    if (isKeyboardVisible) {
      wasKeyboardVisible = true;
      if (shouldScrollOnKeyboardOpen) {
        shouldScrollOnKeyboardOpen = false;
        scrollChatToBottom();
      }
    } else if (wasKeyboardVisible) {
      // 系統鍵盤已收起（例如 Android 返回鍵收鍵盤）時，同步解除焦點與鍵盤狀態，恢復下次點擊動畫
      wasKeyboardVisible = false;
      isInputFocused = false;
      if (document.activeElement === input) {
        input.blur();
      }
    }

    const isChatActive = document.getElementById('page-chat')?.classList.contains('active');
    const isMoodInputActive = document.activeElement?.id === 'mood-text-input';
    // 只有「在聊天室頁面」時才允許套用 keyboard-open 隱藏導航欄
    // iOS 必須等 visualViewport 確認鍵盤真的佔用畫面後才切換版面，
    // 避免 focus 事件先觸發時輸入框瞬間跳動、鍵盤尚未完成動畫。
    const isChatKeyboardOpen = isChatActive && (isIOSMode ? isKeyboardVisible : (isInputFocused || isKeyboardVisible));
    const keepCampCanvasFixed = !isChatActive && document.getElementById('page-camp')?.classList.contains('active') && (isMoodInputActive || isKeyboardVisible);
    const safeTop = isChatKeyboardOpen || keepCampCanvasFixed ? 0 : Math.round(offsetTop);
    const fallbackKbOffset = Math.max(0, Math.round(baseViewportHeight - currentHeight - (isIOSMode ? 0 : offsetTop)));
    const chatKbOffset = isChatKeyboardOpen
      ? (vkHeight > 0 ? vkHeight : (isVvKeyboardVisible ? fallbackKbOffset : 0))
      : 0;
    // 聊天室鍵盤彈出時維持滿版畫布（VirtualKeyboard overlay + fallback --chat-kb-offset），徹底避免黑邊
    const effectiveHeight = keepCampCanvasFixed || isChatKeyboardOpen
      ? baseViewportHeight
      : currentHeight;
    if (isChatKeyboardOpen && !useVirtualKeyboardOverlay) {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }

    if (appShell) {
      appShell.style.setProperty('--base-height', `${Math.round(baseViewportHeight)}px`);
      appShell.style.setProperty('--vv-height', `${Math.round(effectiveHeight)}px`);
      appShell.style.setProperty('--vv-top', `${safeTop}px`);
      appShell.style.setProperty('--chat-kb-offset', `${chatKbOffset}px`);

      if (isChatKeyboardOpen) {
        appShell.classList.add('keyboard-open');
      } else {
        appShell.classList.remove('keyboard-open');
      }
      appShell.classList.toggle('camp-mood-keyboard-open', keepCampCanvasFixed);
    }
  };

  // iOS WebKit 在鍵盤動畫期間會密集觸發 visualViewport 事件；
  // 合併到下一個繪製影格同步，減少延遲並避免同一影格重複更新。
  let viewportSyncFrame = null;
  const scheduleViewportSync = () => {
    if (viewportSyncFrame !== null) cancelAnimationFrame(viewportSyncFrame);
    viewportSyncFrame = requestAnimationFrame(() => {
      viewportSyncFrame = null;
      syncViewportAndKeyboard();
    });
  };

  const requestViewportSync = isIOSMode ? scheduleViewportSync : syncViewportAndKeyboard;

  syncViewportAndKeyboard();

  if (virtualKeyboard) {
    virtualKeyboard.addEventListener('geometrychange', requestViewportSync);
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', requestViewportSync);
    window.visualViewport.addEventListener('scroll', requestViewportSync);
  }
  window.addEventListener('resize', requestViewportSync);

  input.addEventListener('focus', () => {
    // iOS：在鍵盤動畫開始前重新記錄可視視窗高度，避免沿用網址列
    // 展開／收合前的舊高度，造成鍵盤位移量錯誤。
    if (isIOSMode) {
      const vvBeforeKeyboard = window.visualViewport;
      if (!wasKeyboardVisible && vvBeforeKeyboard) {
        baseViewportHeight = vvBeforeKeyboard.height;
        appShell?.style.setProperty('--base-height', `${Math.round(baseViewportHeight)}px`);
      }
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
    // 若鍵盤原本已經彈出，重新點擊／重新取得輸入框焦點時不捲動。
    const vv = window.visualViewport;
    const keyboardAlreadyOpen =
      wasKeyboardVisible ||
      Boolean(vv && baseViewportHeight - vv.height > 100) ||
      Boolean(useVirtualKeyboardOverlay && (virtualKeyboard?.boundingRect?.height || 0) > 0);

    shouldScrollOnKeyboardOpen = !keyboardAlreadyOpen;
    isInputFocused = true;
    appShell?.classList.add('keyboard-open');
    syncViewportAndKeyboard();
  });

  input.addEventListener('blur', () => {
    isInputFocused = false;
    shouldScrollOnKeyboardOpen = false;
    setTimeout(() => {
      syncViewportAndKeyboard();
    }, 90);
  });

  // 按下傳送按鈕時保留輸入框焦點，避免鍵盤意外收起。
  if (sendBtn) {
    sendBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
    });
  }

  document.getElementById('btn-back-to-camp')?.addEventListener('click', () => {
    const isChatActive = document.getElementById('page-chat')?.classList.contains('active');
    if (!isChatActive) return;

    const targetTab = lastNonChatTab && lastNonChatTab !== 'chat' ? lastNonChatTab : 'camp';
    switchTab(targetTab, { fromPopstate: true });
    try {
      history.replaceState({ starryCampTab: targetTab }, '');
    } catch (_) {}
  });

  // 刪除聊天紀錄確認視窗已固定寫在 index.html，這裡只負責開關與確認動作。
  const clearChatModal = document.getElementById('clear-chat-confirm-modal');
  const cancelClearChatBtn = document.getElementById('btn-cancel-clear');
  const confirmClearChatBtn = document.getElementById('btn-confirm-clear');

  const closeClearChatModal = () => {
    clearChatModal?.classList.add('hidden');
  };

  document.getElementById('btn-clear-chat')?.addEventListener('click', () => {
    clearChatModal?.classList.remove('hidden');
  });

  clearChatModal?.addEventListener('click', (e) => {
    if (e.target === clearChatModal) closeClearChatModal();
  });

  cancelClearChatBtn?.addEventListener('click', closeClearChatModal);

  confirmClearChatBtn?.addEventListener('click', () => {
    closeClearChatModal();
    saveRoleChatHistory([createWelcomeChatMessage()]);
    renderChat();
  });

  let isReplying = false;
  const submitBtn = form.querySelector('button[type="submit"], button');

  const setReplyingState = (replying) => {
    isReplying = replying;
    if (submitBtn) {
      submitBtn.disabled = replying;
      submitBtn.style.opacity = replying ? '0.45' : '';
      submitBtn.style.pointerEvents = replying ? 'none' : '';
    }
  };

  const handleChatSubmit = async (e) => {
    e?.preventDefault?.();

    if (isReplying) return;

    const text = input.value.trim();
    if (!text) return;

    const formatHM = (d = new Date()) =>
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

    const isMidnightChatWindow = () => {
      const hour = new Date().getHours();
      return hour >= HEART_RULES.midnightStartHour && hour < HEART_RULES.midnightEndHour;
    };

    const midnightActive = isMidnightChatWindow();
    const midnightCost = HEART_RULES.midnightSendCost;
    const midnightBonus = HEART_RULES.midnightErrorBonus;
    const currentHearts = getRoleHearts();

    // 半夜時段（00:00–04:59）愛心不足門檻則攔截發送，且保留輸入框文字
    if (midnightActive && currentHearts < midnightCost) {
      showToast(`🌙 需要 ${midnightCost} 愛心才能發送哦！目前只有 ${currentHearts} 愛心，先乖乖去睡覺吧～`);
      return;
    }

    setReplyingState(true);
    // 清空後同步觸發 input，讓受控狀態／輸入法組字狀態一併更新。
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    pruneOldChatHistory();

    const now = new Date();
    const time = formatHM(now);
    appendRoleChatMessage({ sender: 'puppy', text, time, timestamp: Date.now() });
    appendChatDOM('puppy', text, time, undefined, Date.now());

    let midnightDeductedAmount = 0;
    if (midnightActive) {
      midnightDeductedAmount = midnightCost;
      addHearts(-midnightCost);
      showToast(`🌙 已扣除 ${midnightCost} 愛心，聊完早點休息哦～`);
    }

    const typingRow = document.createElement('div');
    typingRow.className = 'chat-row left';
    typingRow.innerHTML = `
      <div class="chat-avatar-wrap">
        <img src="${CHAT_AVATARS.talk}" alt="正在輸入中" class="chat-avatar" />
      </div>
      <div class="chat-bubble">正在輸入中<span class="typing-dots"><span>.</span><span>.</span><span>.</span></span></div>
    `;
    const box = document.getElementById('chat-messages');
    box?.appendChild(typingRow);

    // 每次送出訊息後，先平滑移動到最新訊息（包含「正在輸入中」）。
    // 使用者之後若手動往上查看歷史訊息，不會因為手動捲動而被持續拉回底部；
    // AI 回覆完成時則由下方既有的 scrollChatToBottom() 再移到最新回覆。
    scrollChatToBottom();

    try {
            const reply = await requestAIReply(text);
      const rawReplyText = typeof reply?.text === 'string' ? reply.text.trim() : '';
      if (!reply || !rawReplyText) {
        throw new Error('Empty AI reply');
      }

      typingRow.remove();

      const { emotion: tagEmotion, cleanText: replyText } = extractEmotionAndCleanText(rawReplyText);
      const replyTime = formatHM(new Date());
      const replyAvatar =
        reply.avatar ||
        CHAT_AVATARS[tagEmotion] ||
        CHAT_AVATARS[reply.emotion] ||
        CHAT_AVATARS.happy;

      appendRoleChatMessage({
        sender: 'bunny',
        text: replyText,
        time: replyTime,
        avatar: replyAvatar,
        timestamp: Date.now(),
      });
      appendChatDOM('bunny', replyText, replyTime, replyAvatar, Date.now());
      scrollChatToBottom();

      if (reply.moodBadge) {
        const badgeEl = document.getElementById('chat-companion-bubble');
        if (badgeEl) badgeEl.textContent = reply.moodBadge;
      }

      if (!midnightActive) {
        addHearts(HEART_RULES.chatReplyReward);
      }
    } catch (err) {
      typingRow.remove();
      const replyTime = formatHM(new Date());
      const fallbackReply = {
        text: '對不起呀美莓，我的網路好像不太順，要等一下再跟我說一次哦！',
        avatar: CHAT_AVATARS.happy,
      };
      appendRoleChatMessage({
        sender: 'bunny',
        text: fallbackReply.text,
        time: replyTime,
        avatar: fallbackReply.avatar,
        timestamp: Date.now(),
      });
      appendChatDOM('bunny', fallbackReply.text, replyTime, fallbackReply.avatar, Date.now());
      scrollChatToBottom();

      if (midnightActive) {
        const refundPlusBonus = midnightDeductedAmount + midnightBonus;
        addHearts(refundPlusBonus);
        showToast(`回覆失敗拉！已返還 ${midnightDeductedAmount} 愛心並補償 +${midnightBonus} 愛心～`);
      } else {
        addHearts(HEART_RULES.chatReplyReward);
      }
    } finally {
      setReplyingState(false);
    }
  };

  // 改由傳送按鈕直接觸發，不再使用 form submit。
  sendBtn?.addEventListener('click', handleChatSubmit);

  // Enter 傳送；中文輸入法組字時不攔截 Enter。
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      handleChatSubmit(e);
    }
  });
}