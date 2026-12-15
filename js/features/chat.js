// Chat history, conversation rendering, and keyboard-aware chat interactions.
import {
  ACCOUNT_ROLE,
  CHAT_API_URL,
  CHAT_HISTORY_CONTEXT_LIMIT,
  CHAT_RETENTION_MS,
  HEART_RULES,
  addHearts,
  getRoleChatHistory,
  getRoleHearts,
  resolveTimePhase,
  saveRoleChatHistory,
  showToast,
} from '../app.js?v=21';
import { selectedMood } from './camp.js';
import { getWeatherContextForAI } from './weather.js';
import { switchTab, lastNonChatTab } from './navigation.js';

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
};

// Create, prune, and persist the role-specific conversation history.
function createWelcomeChatMessage() {
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return {
    sender: 'bunny',
    text: `歡迎來到『莓煩惱』！有什麼心事都可以丟給我呀！讓你的煩惱『莓』有拉～無聊的話也可以和我聊聊哦～聊什麼都可以！但是回答不一定是正確的哦！！
⚠️警告警告
·我的記憶力不好！需要重新告訴我
·如果反覆提到一件事，可以制止我
·有時候回覆會慢一點，要等一下哦
·常胡言亂語！希望能包容一下我唷
🌙深夜模式
·如果在半夜 12 點到 5 點找我的話，每當我成功回覆一則訊息時，就會扣除 50 愛心哦～要乖乖去睡覺呀！！
（記錄最多會存 10 天哦！）`,
    time,
    avatar: CHAT_AVATARS.happy,
    timestamp: Date.now(),
    isWelcome: true,
  };
}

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

function appendRoleChatMessage(msg, role = ACCOUNT_ROLE) {
  const current = pruneOldChatHistory(role);
  const next = [...current, msg];
  saveRoleChatHistory(next, role);
  return next;
}

// Render saved messages and their chat bubbles.
export function renderChat() {
  const history = pruneOldChatHistory();
  const box = document.getElementById('chat-messages');
  if (!box) return;
  box.innerHTML = '';
  history.forEach((m) => appendChatDOM(m.sender, m.text, m.time, m.avatar));
  box.scrollTop = box.scrollHeight;
}

function appendChatDOM(sender, text, time, customAvatar) {
  const box = document.getElementById('chat-messages');
  if (!box) return;
  const row = document.createElement('div');
  row.className = `chat-row ${sender === 'puppy' ? 'right' : 'left'}`;
  const avatar = sender === 'puppy'
    ? CHAT_AVATARS.puppy
    : (customAvatar || CHAT_AVATARS.happy);
  row.innerHTML = `
    <div class="chat-avatar-wrap">
      <img src="${avatar}" alt="${sender}" class="chat-avatar" />
    </div>
    <div class="chat-bubble">${String(text || '').replace(/\n/g, '<br>')}</div>
    <span class="chat-time">${time}</span>
  `;
  box.appendChild(row);
  box.scrollTop = box.scrollHeight;
}

// Request an assistant reply using the recent conversation context.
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

// Bind message sending, chat rendering, and keyboard-aware viewport behavior.
export function bindChat() {
  const form = document.getElementById('chat-form');
  const input = document.getElementById('chat-input');
  if (!form || !input) return;

  const sendBtn = form.querySelector('.chat-send-img-btn');
  const appShell = document.getElementById('app-shell');
  const chatBox = document.getElementById('chat-messages');
  const virtualKeyboard = navigator.virtualKeyboard;
  const useVirtualKeyboardOverlay = Boolean(virtualKeyboard);

  if (virtualKeyboard) {
    virtualKeyboard.overlaysContent = true;
  }

  let baseViewportHeight = window.visualViewport
    ? window.visualViewport.height
    : window.innerHeight;
  let isInputFocused = false;
  let wasKeyboardVisible = false;

  const scrollChatToBottom = () => {
    if (!chatBox) return;
    requestAnimationFrame(() => {
      chatBox.scrollTop = chatBox.scrollHeight;
      setTimeout(() => {
        chatBox.scrollTop = chatBox.scrollHeight;
      }, 120);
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
    const isChatKeyboardOpen = isChatActive && (isInputFocused || isKeyboardVisible);
    const keepCampCanvasFixed = !isChatActive && document.getElementById('page-camp')?.classList.contains('active') && (isMoodInputActive || isKeyboardVisible);
    const safeTop = isChatKeyboardOpen || keepCampCanvasFixed ? 0 : Math.round(offsetTop);
    const fallbackKbOffset = Math.max(0, Math.round(baseViewportHeight - currentHeight - offsetTop));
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
        scrollChatToBottom();
      } else {
        appShell.classList.remove('keyboard-open');
      }
      appShell.classList.toggle('camp-mood-keyboard-open', keepCampCanvasFixed);
    }
  };

  syncViewportAndKeyboard();

  if (virtualKeyboard) {
    virtualKeyboard.addEventListener('geometrychange', syncViewportAndKeyboard);
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncViewportAndKeyboard);
    window.visualViewport.addEventListener('scroll', syncViewportAndKeyboard);
  }
  window.addEventListener('resize', syncViewportAndKeyboard);

  // 僅在鍵盤尚未彈出時，點擊輸入框才播放訊息串向上滑入動畫；
  // 鍵盤已彈出後再次點擊不播放，直到鍵盤收起後才恢復。
  if (chatBox) {
    input.addEventListener('pointerdown', () => {
      const vv = window.visualViewport;
      const currentHeight = vv ? vv.height : window.innerHeight;
      const vkHeight = useVirtualKeyboardOverlay
        ? Math.round(virtualKeyboard?.boundingRect?.height || 0)
        : 0;
      const keyboardVisibleNow = vkHeight > 0 || baseViewportHeight - currentHeight > 100;
      const keyboardAlreadyOpen =
        appShell?.classList.contains('keyboard-open') || isInputFocused || keyboardVisibleNow;
      if (keyboardAlreadyOpen) return;

      chatBox.classList.remove('chat-messages-tap-rise');
      void chatBox.offsetWidth;
      chatBox.classList.add('chat-messages-tap-rise');
    });

    chatBox.addEventListener('animationend', (event) => {
      if (event.animationName === 'chatMessagesTapRise') {
        chatBox.classList.remove('chat-messages-tap-rise');
      }
    });
  }

  input.addEventListener('focus', () => {
    isInputFocused = true;
    appShell?.classList.add('keyboard-open');
    syncViewportAndKeyboard();
    scrollChatToBottom();
  });

  input.addEventListener('blur', () => {
    isInputFocused = false;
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

  document.getElementById('btn-chat-easter')?.addEventListener('click', () => {
    input.value = '生日快樂';
    input.focus();
  });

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
    input.value = '';

    pruneOldChatHistory();

    const now = new Date();
    const time = formatHM(now);
    appendRoleChatMessage({ sender: 'puppy', text, time, timestamp: Date.now() });
    appendChatDOM('puppy', text, time);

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
    if (box) box.scrollTop = box.scrollHeight;

    try {
      const reply = await requestAIReply(text);
      const replyText = typeof reply?.text === 'string' ? reply.text.trim() : '';
      if (!reply || !replyText) {
        throw new Error('Empty AI reply');
      }

      typingRow.remove();

      const replyTime = formatHM(new Date());
      const replyAvatar = reply.avatar || CHAT_AVATARS[reply.emotion] || CHAT_AVATARS.happy;
      appendRoleChatMessage({
        sender: 'bunny',
        text: replyText,
        time: replyTime,
        avatar: replyAvatar,
        timestamp: Date.now(),
      });
      appendChatDOM('bunny', replyText, replyTime, replyAvatar);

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
        text: '對不起呀美莓，我的網路好像不太順或伺服器有點忙，要等一下再跟我說一次哦！',
        avatar: CHAT_AVATARS.happy,
      };
      appendRoleChatMessage({
        sender: 'bunny',
        text: fallbackReply.text,
        time: replyTime,
        avatar: fallbackReply.avatar,
        timestamp: Date.now(),
      });
      appendChatDOM('bunny', fallbackReply.text, replyTime, fallbackReply.avatar);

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