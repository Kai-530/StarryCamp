// chat.js：
// 聊天紀錄清理與渲染、情緒頭像預載、AI 回覆與天氣上下文、深夜愛心扣點與鍵盤位移同步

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
} from '../app.js?v=37';
import { selectedMood } from './camp.js?v=37';
import { getWeatherContextForAI, ensureWeatherContextForAI } from './weather.js';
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
};

// 預載頭貼，避免第一次 AI 回覆時圖片空白
window.__starryPreloadedAvatars = Object.values(CHAT_AVATARS).map((src) => {
  const img = new Image();
  img.src = src;
  return img;
});

/* ============================================================
   HTML 跳脫：避免 <script>、<b> 等標籤被當作 HTML 解析
   ============================================================ */
function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ============================================================
   建立歡迎訊息（第一次進聊天室或清空後用）
   ============================================================ */
function createWelcomeChatMessage() {
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return {
    sender: 'bunny',
    text: `歡迎來到『莓煩惱』！有什麼心事都可以丟給我呀～讓你的煩惱『莓』有拉～無聊也可以和我聊聊哦！聊什麼都可以！但是回答不一定是正確噠～
⚠️警告警告
·我的記性不好哦～可以再說一次呀
·如果反覆提到一件事，可以制止我
·當話太多時，可以讓我少打一點～
·有時候回覆比較慢，要等我一下哦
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

/* ============================================================
   瞬間貼底（無滾動動畫，專供進入聊天室與清空後用）
   ============================================================ */
function jumpChatToBottomInstant(box) {
  if (!box) return;
  const applyInstant = () => {
    try {
      box.scrollTo({ top: box.scrollHeight, behavior: 'instant' });
    } catch (_) {
      // 舊版瀏覽器不支援 behavior: 'instant' 時暫關 scrollBehavior 再還原
      box.style.scrollBehavior = 'auto';
      box.scrollTop = box.scrollHeight;
      box.style.scrollBehavior = '';
    }
  };
  applyInstant();
  // 雙層 rAF 等版面與圖片完成排版後再貼底一次
  requestAnimationFrame(() => {
    applyInstant();
    requestAnimationFrame(applyInstant);
  });
}

/* ============================================================
   過濾 AI 回覆中的 [emotion:xxx] 標籤（含全形括號、殘留與多行開頭）
   ============================================================ */
function extractEmotionAndCleanText(rawText) {
  const str = String(rawText || '');
  const match = str.match(
    /(?:^|\s*)[\[\uff3b]?\s*emotion\s*:\s*(angry|cry|happy|panic|playful|shy|sleep|heartbreaking)\s*[\]\uff3d]?/i
  );
  const emotion = match ? match[1].trim().toLowerCase() : '';
  const cleanText = str
    .replace(
      /(?:^|\s*)[\[\uff3b]?\s*emotion\s*:\s*(angry|cry|happy|panic|playful|shy|sleep|heartbreaking)\s*[\]\uff3d]?[\s:：\-–—]*/gi,
      '\n'
    )
    .replace(/[\[\uff3b]?\s*emotion\s*:[^\r\n\]\uff3d]*$/gi, '')
    .replace(/^\s*\n+/, '')
    .trim();
  return { emotion, cleanText };
}

/* ============================================================
   清理舊聊天紀錄：移除超過保留期、補 timestamp、空清單補歡迎訊息
   ============================================================ */
function pruneOldChatHistory(role = ACCOUNT_ROLE) {
  const now = Date.now();
  const list = getRoleChatHistory(role);

  // 偵測並替換早期預設測試對話，避免舊資料干擾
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
    if (nextItem.sender === 'bunny' && typeof nextItem.text === 'string') {
      const cleaned = extractEmotionAndCleanText(nextItem.text).cleanText;
      if (cleaned !== nextItem.text) {
        nextItem.text = cleaned;
        changed = true;
      }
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
  const normalizedMsg =
    msg?.sender === 'bunny' && typeof msg.text === 'string'
      ? { ...msg, text: extractEmotionAndCleanText(msg.text).cleanText }
      : msg;
  const next = [...current, normalizedMsg];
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

  // 進去聊天室：直接瞬間停留在最新訊息，不要滾動動畫
  jumpChatToBottomInstant(box);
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

  // 跨日自動插入日期分隔線
  const lastDateKey = box.dataset.lastDateKey || '';
  if (!skipDateDivider && dateKey !== lastDateKey) {
    const divider = document.createElement('div');
    divider.className = 'chat-date-divider';
    divider.innerHTML = `<span>${escapeHtml(dateText)}</span>`;
    box.appendChild(divider);
    box.dataset.lastDateKey = dateKey;
  }

  const row = document.createElement('div');
  row.className = `chat-row ${sender === 'puppy' ? 'right' : 'left'}`;

  const avatar = sender === 'puppy'
    ? CHAT_AVATARS.puppy
    : (customAvatar || CHAT_AVATARS.happy);

  const safeText = sender === 'bunny'
    ? extractEmotionAndCleanText(text).cleanText
    : String(text || '');
  const escapedText = escapeHtml(safeText).replace(/\n/g, '<br>');

  row.innerHTML = `
    <div class="chat-avatar-wrap">
      <img src="${escapeHtml(avatar)}" alt="${escapeHtml(sender)}" class="chat-avatar" />
    </div>
    <div class="chat-bubble">${escapedText}</div>
    <span class="chat-time">${escapeHtml(time)}</span>
  `;

  box.appendChild(row);
}

/* ============================================================
   呼叫 AI 回覆 API：帶最近上下文、心情、時間相位、天氣
   ============================================================ */
function isWeatherQuestion(text) {
  return /(天氣|氣溫|溫度|降雨|下雨|會不會下雨|天氣預報|weather|temperature|rain)/i.test(String(text || ''));
}

async function requestAIReply(userText) {
  const roleHistory = pruneOldChatHistory();
  let weatherResult = { context: getWeatherContextForAI(), status: 'not_requested' };

  // 只有詢問天氣時才使用 GPS；未啟用定位時由 AI 在聊天訊息中提醒。
  if (isWeatherQuestion(userText)) {
    weatherResult = await ensureWeatherContextForAI();
  }

  const weatherContext = weatherResult?.context ?? null;
  const weatherStatus = weatherResult?.status || 'weather_unavailable';
  const recentMessages = roleHistory
    .filter((m) => !m.isWelcome)
    .slice(-CHAT_HISTORY_CONTEXT_LIMIT)
    .map((m) => ({
      role: m.sender === 'puppy' ? 'user' : 'assistant',
      content:
        m.sender === 'bunny'
          ? extractEmotionAndCleanText(m.text).cleanText
          : m.text,
    }));

  const res = await fetch(CHAT_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: userText,
      history: recentMessages,
      mood: typeof selectedMood !== 'undefined' ? selectedMood : '',
      timePhase: typeof resolveTimePhase === 'function' ? resolveTimePhase() : '',
      weather: weatherContext,
      weatherStatus,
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
  let shouldScrollOnKeyboardOpen = false;

  // 平滑滾動：只在打開鍵盤或送出／收到新訊息時使用
  const scrollChatToBottom = () => {
    if (!chatBox) return;
    requestAnimationFrame(() => {
      chatBox.scrollTo({
        top: chatBox.scrollHeight,
        behavior: 'smooth',
      });
    });
  };

  // 若是從別的分頁切進 page-chat，直接瞬間貼底不跑動畫
  const pageChat = document.getElementById('page-chat');
  if (pageChat && typeof MutationObserver !== 'undefined') {
    let wasChatActive = pageChat.classList.contains('active');
    const chatVisibilityObserver = new MutationObserver(() => {
      const isActiveNow = pageChat.classList.contains('active');
      if (isActiveNow && !wasChatActive) {
        jumpChatToBottomInstant(chatBox);
      }
      wasChatActive = isActiveNow;
    });
    chatVisibilityObserver.observe(pageChat, { attributes: true, attributeFilter: ['class'] });
  }

  // 同步可視視窗高度、鍵盤偏移量與 CSS 狀態旗標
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
      wasKeyboardVisible = false;
      isInputFocused = false;
      if (document.activeElement === input) {
        input.blur();
      }
    }

    const isChatActive = document.getElementById('page-chat')?.classList.contains('active');
    const isMoodInputActive = document.activeElement?.id === 'mood-text-input';
    const isChatKeyboardOpen = isChatActive && (isIOSMode ? isKeyboardVisible : (isInputFocused || isKeyboardVisible));
    const keepCampCanvasFixed = !isChatActive && document.getElementById('page-camp')?.classList.contains('active') && (isMoodInputActive || isKeyboardVisible);
    const safeTop = isChatKeyboardOpen || keepCampCanvasFixed ? 0 : Math.round(offsetTop);
    const fallbackKbOffset = Math.max(0, Math.round(baseViewportHeight - currentHeight - (isIOSMode ? 0 : offsetTop)));
    const chatKbOffset = isChatKeyboardOpen
      ? (vkHeight > 0 ? vkHeight : (isVvKeyboardVisible ? fallbackKbOffset : 0))
      : 0;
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
    // 延遲同步讓鍵盤收合動畫先完成，避免誤判
    setTimeout(() => {
      syncViewportAndKeyboard();
    }, 90);
  });

  if (sendBtn) {
    // 防止點送出鈕時讓輸入框失焦導致鍵盤閃爍收合
    sendBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
    });
  }

  // 返回按鈕：回到上一個非聊天分頁並同步 history 狀態
  document.getElementById('btn-back-to-camp')?.addEventListener('click', () => {
    const isChatActive = document.getElementById('page-chat')?.classList.contains('active');
    if (!isChatActive) return;

    const targetTab = lastNonChatTab && lastNonChatTab !== 'chat' ? lastNonChatTab : 'camp';
    switchTab(targetTab, { fromPopstate: true });
    try {
      history.replaceState({ starryCampTab: targetTab }, '');
    } catch (_) {}
  });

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
    showToast('聊天紀錄已經清空拉！');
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

    if (midnightActive && currentHearts < midnightCost) {
      showToast(`🌙 目前只有 ${currentHearts} 愛心哦，先乖乖去睡覺呀～`);
      return;
    }

    setReplyingState(true);
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    pruneOldChatHistory();

    const now = new Date();
    const time = formatHM(now);
    appendRoleChatMessage({ sender: 'puppy', text, time, timestamp: Date.now() });
    appendChatDOM('puppy', text, time, undefined, Date.now());

    // 深夜時段先扣點，若後續 API 失敗再於 catch 退還並補償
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

  sendBtn?.addEventListener('click', handleChatSubmit);

  // 排除組字中（isComposing / keyCode 229）的 Enter，避免中文輸入法誤送出
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      handleChatSubmit(e);
    }
  });
}

