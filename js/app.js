import {
  CONFIG,
  MOOD_REPLIES,
  MEMORIES_DATA,
  FOOD_ITEMS,
  BIRTHDAY_CAKES,
  STORYBOOK_PAGES,
  BIRTHDAY_LETTER
} from './data.js';
import { soundEngine } from './audio.js';
import { loadState, saveState, syncMoodToCloud } from './firebase-sync.js';

const state = loadState();
let selectedMood = 'happy';
let timeOverride = 'auto';
let birthdayOverride = 'auto';
let storyPlaying = false;
let storyTimer = null;
let storyProgressSec = 0;
let storyPageIdx = 0;
let lightsOff = false;

const CHAT_API_URL = 'https://starry-camp-chat.a44911059.workers.dev';

const MAX_BUBBLE_CHARS = 12;
const BUBBLE_LINE_CHARS = 6;

function formatBubbleText(rawText, maxChars = MAX_BUBBLE_CHARS, lineLen = BUBBLE_LINE_CHARS) {
  const chars = Array.from(String(rawText || '').trim()).slice(0, maxChars);
  const line1 = chars.slice(0, lineLen).join('');
  const line2 = chars.slice(lineLen, maxChars).join('');
  return line2 ? `${line1}<br>${line2}` : line1;
}

function setMoodBubbleText(rawText) {
  const bubble = document.getElementById('bunny-mood-bubble');
  if (!bubble) return;
  bubble.innerHTML = formatBubbleText(rawText, MAX_BUBBLE_CHARS, BUBBLE_LINE_CHARS);
}

function initMoodBubble() {
  const bubble = document.getElementById('bunny-mood-bubble');
  if (!bubble) return;
  const initialText = state.customDevReply || bubble.textContent;
  setMoodBubbleText(initialText);
}

// ================= 初始化 =================
document.addEventListener('DOMContentLoaded', () => {
  registerSW();
  initMoodBubble();
  updateDatesAndStats();
  applyDayNightTheme();
  applyBirthdayMode();
  bindNavigation();
  bindCampPage();
  renderMemories();
  renderChat();
  bindChat();
  renderFoodMenu();
  bindSleepPage();
  bindSettingsModal();
  bindModals();

  initSplash();
});

document.addEventListener('contextmenu', (event) => {
  if (event.target.tagName === 'IMG') {
    event.preventDefault();
  }
});

document.addEventListener('touchstart', (event) => {
  if (event.target.tagName === 'IMG') {
    event.target.style.webkitTouchCallout = 'none';
  }
}, { passive: true });

function setSplashProgress(percent) {
  const clamped = Math.max(0, Math.min(100, percent));
  const barClip = document.getElementById('splash-bar-clip');
  const starDeco = document.getElementById('splash-star-deco');

  if (barClip) {
    barClip.style.transition = 'none';
    barClip.style.width = `${(clamped / 100) * 77.52}%`;
  }

  if (starDeco) {
    starDeco.style.transition = 'none';
    const trackStart = 9.57;
    const trackWidth = 77.52;
    const starWidth = 17.93;

    const rawLeft = trackStart + (clamped / 100) * trackWidth - starWidth * 0.65;
    const maxStarLeft = trackStart + trackWidth - starWidth + 2.5;
    const starLeft = Math.min(maxStarLeft, rawLeft);

    starDeco.style.left = `${starLeft}%`;
  }
}

async function initSplash() {
  const splash = document.getElementById('splash-screen');
  if (!splash) return;

  const startedAt = performance.now();
  setSplashProgress(5);

  let displayedProgress = 5;
  let targetProgress = 5;
  let loadingFinished = false;
  let previousFrameAt = startedAt;
  let progressFrameId = 0;
  let finishProgress;
  const progressFinished = new Promise((resolve) => { finishProgress = resolve; });

  const animateProgress = (now) => {
    const deltaSeconds = Math.min(0.05, Math.max(0, (now - previousFrameAt) / 1000));
    previousFrameAt = now;

    if (!loadingFinished) {
      const timeProgress = Math.min(90, 5 + ((now - startedAt) / 1000) * 2.2);
      targetProgress = Math.max(targetProgress, timeProgress);
    }

    const maxStepPerSecond = loadingFinished ? 48 : 13;
    const difference = targetProgress - displayedProgress;
    const step = Math.sign(difference) * Math.min(Math.abs(difference), maxStepPerSecond * deltaSeconds);
    displayedProgress += step;
    setSplashProgress(displayedProgress);

    if (loadingFinished && displayedProgress >= 99.95) {
      displayedProgress = 100;
      setSplashProgress(100);
      finishProgress();
      return;
    }
    progressFrameId = requestAnimationFrame(animateProgress);
  };
  progressFrameId = requestAnimationFrame(animateProgress);

  const imageUrls = new Set();

  document.querySelectorAll('img').forEach((img) => {
    if (img.currentSrc || img.src) imageUrls.add(img.currentSrc || img.src);
  });

  const collectCssUrls = (value) => {
    if (!value || value === 'none') return;
    const matches = value.matchAll(/url\(["']?(.*?)["']?\)/g);
    for (const match of matches) {
      const raw = match[1];
      if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) continue;
      try { imageUrls.add(new URL(raw, document.baseURI).href); } catch (_) {}
    }
  };

  document.querySelectorAll('*').forEach((el) => {
    collectCssUrls(getComputedStyle(el).backgroundImage);
    collectCssUrls(getComputedStyle(el, '::before').backgroundImage);
    collectCssUrls(getComputedStyle(el, '::after').backgroundImage);
  });

  const dynamicImages = Object.values(CHAT_AVATARS);
  dynamicImages.forEach((src) => {
    try { imageUrls.add(new URL(src, document.baseURI).href); } catch (_) {}
  });

  const urls = [...imageUrls].filter((url) => /^https?:|^file:/.test(url) || url.startsWith(location.origin));
  let completed = 0;
  const total = Math.max(urls.length, 1);
  const updateProgress = () => {
    const assetProgress = 5 + (completed / total) * 85;
    const timeProgress = Math.min(90, 5 + ((performance.now() - startedAt) / 1000) * 2.2);
    targetProgress = Math.max(targetProgress, Math.min(92, Math.max(assetProgress, timeProgress)));
  };

  const preloadOne = (url) => new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      completed += 1;
      updateProgress();
      resolve();
    };
    const timer = setTimeout(finish, 5000);

    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(finish).catch(finish);
      } else {
        finish();
      }
    };
    img.onerror = finish;
    img.src = url;
  });

  const preloadPromise = Promise.all(urls.map(preloadOne));
  const fontPromise = document.fonts?.ready ? document.fonts.ready.catch(() => {}) : Promise.resolve();
  await Promise.race([
    Promise.all([preloadPromise, fontPromise]),
    new Promise((resolve) => setTimeout(resolve, 12000))
  ]);

  const minDisplayMs = 1200;
  const elapsed = performance.now() - startedAt;
  if (elapsed < minDisplayMs) {
    await new Promise((resolve) => setTimeout(resolve, minDisplayMs - elapsed));
  }

  targetProgress = 100;
  loadingFinished = true;
  await progressFinished;
  cancelAnimationFrame(progressFrameId);
  splash.classList.add('fade-out');
  setTimeout(() => splash.classList.add('hidden'), 550);
}

function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function showToast(msg) {
  const el = document.getElementById('toast-banner');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 2600);
}

// ================= 日期與愛心數值 =================
function getDaysTogether() {
  const start = new Date(CONFIG.anniversaryDate);
  const now = new Date();
  return Math.max(1, Math.floor((now - start) / 86400000));
}

function getBirthdayDaysLeft() {
  const now = new Date();
  let target = new Date(now.getFullYear(), CONFIG.birthdayMonth - 1, CONFIG.birthdayDay);
  if (now.getMonth() === CONFIG.birthdayMonth - 1 && now.getDate() === CONFIG.birthdayDay) {
    return 0;
  }
  if (now > target) {
    target = new Date(now.getFullYear() + 1, CONFIG.birthdayMonth - 1, CONFIG.birthdayDay);
  }
  return Math.ceil((target - now) / 86400000);
}

function updateDatesAndStats() {
  document.getElementById('stat-days').textContent = getDaysTogether();
  document.getElementById('stat-hearts').textContent = state.hearts.toLocaleString();
  document.getElementById('eat-hearts').textContent = state.hearts.toLocaleString();
  document.getElementById('stat-fullness').textContent = state.fullness;
  const fullnessClip = document.getElementById('fullness-bar-clip');
  if (fullnessClip) {
    fullnessClip.style.width = `${(Math.min(100, Math.max(0, state.fullness)) / 100) * 25.60}%`;
  }

  const daysLeft = getBirthdayDaysLeft();
  const countdownEl = document.getElementById('stat-countdown-text');
  if (birthdayOverride === 'birthday' || (birthdayOverride === 'auto' && daysLeft === 0)) {
    countdownEl.innerHTML = '🎂 今天是 <strong>8/9 生日！</strong>';
  } else if (birthdayOverride === 'countdown') {
    countdownEl.innerHTML = '倒數 <strong>3</strong> 天拉拉拉！';
  } else if (daysLeft <= 7) {
    countdownEl.innerHTML = `倒數 <strong>${daysLeft}</strong> 天拉拉拉！`;
  } else {
    countdownEl.innerHTML = `生日倒數 <strong>${daysLeft}</strong> 天`;
  }
}

function addHearts(amount) {
  state.hearts += amount;
  saveState(state);
  updateDatesAndStats();
  renderMemories();
}

// ================= 五段日夜系統 =================
function resolveTimePhase() {
  if (timeOverride !== 'auto') return timeOverride;
  const h = new Date().getHours();
  if (h >= 6 && h <= 11) return 'morning';
  if (h >= 12 && h <= 17) return 'day';
  if (h >= 18 && h <= 20) return 'dusk';
  if (h >= 21 && h <= 23) return 'night';
  return 'midnight';
}

function applyDayNightTheme() {
  const shell = document.getElementById('app-shell');
  shell.classList.remove('theme-morning', 'theme-day', 'theme-dusk', 'theme-night', 'theme-midnight');
  const phase = resolveTimePhase();
  shell.classList.add(`theme-${phase}`);

  const zzz = document.getElementById('sleepy-zzz');
  if (phase === 'midnight') {
    zzz.classList.remove('hidden');
    setMoodBubbleText('哈欠…黑眼圈跑出來了啦，美莓快去睡覺覺 🌙');
  } else {
    zzz.classList.add('hidden');
    if (state.customDevReply) {
      setMoodBubbleText(state.customDevReply);
    }
  }
}

// ================= 導覽列切換 =================
function bindNavigation() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll('[data-go]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.go));
  });
}

function switchTab(tabName) {
  soundEngine.playChime(620, 0.12);
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.dataset.page === tabName));
  document.querySelectorAll('.nav-tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tabName));
  const backdrop = document.getElementById('sky-backdrop');
  backdrop.className = `sky-backdrop bg-${tabName}`;

  const appShell = document.getElementById('app-shell');
  appShell?.classList.toggle('in-chat-page', tabName === 'chat');

  if (tabName === 'chat') {
    const box = document.getElementById('chat-messages');
    if (box) {
      requestAnimationFrame(() => {
        box.scrollTop = box.scrollHeight;
      });
    }
  }

  const statusImg = document.getElementById('nav-click-status');
  if (statusImg) {
    const posMap = {
      camp: { left: '0.09%', width: '26.54%' },
      memories: { left: '19.09%', width: '27.18%' },
      chat: { left: '37.95%', width: '27.43%' },
      eat: { left: '56.81%', width: '27.60%' },
      sleep: { left: '76.11%', width: '26.14%' }
    };
    const pos = posMap[tabName] || posMap.camp;
    statusImg.style.left = pos.left;
    statusImg.style.width = pos.width;
  }
}

// ================= 頁面 1：露營地 & 心情紀錄 =================
function bindCampPage() {
  document.querySelectorAll('.mood-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedMood = btn.dataset.mood;
      document.querySelectorAll('.mood-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  document.getElementById('campfire-btn')?.addEventListener('click', () => {
    soundEngine.playChime(740, 0.2);
    document.getElementById('mood-text-input').focus();
    showToast('🔥 營火劈啪作響，寫下今天的心情吧！');
  });

  document.getElementById('camp-chars-wrap').addEventListener('click', () => {
    soundEngine.playChime(880, 0.15);
    const pat = document.getElementById('pat-hearts');
    pat.classList.remove('hidden');
    setTimeout(() => pat.classList.add('hidden'), 1100);
    if (isBirthdayActive()) {
      setMoodBubbleText('今天是你生日呀，應該是我摸摸你才對！♡');
    }
    addHearts(5);
  });

  document.getElementById('btn-submit-mood').addEventListener('click', async () => {
    const input = document.getElementById('mood-text-input');
    const text = input.value.trim() || '（沒有寫文字，只傳送了心情）';
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const entry = { mood: selectedMood, text, time: timeStr };
    state.moodLogs.unshift(entry);
    saveState(state);
    await syncMoodToCloud(entry);

    const replies = MOOD_REPLIES[selectedMood] || MOOD_REPLIES.happy;
    const rawReply = state.customDevReply || replies[Math.floor(Math.random() * replies.length)];
    setMoodBubbleText(rawReply);

    input.value = '';
    addHearts(15);
    soundEngine.playChime(780, 0.22);
    renderDevLogs();
  });
}

// ================= 頁面 2：回憶牆 =================
function renderMemories() {
  const grid = document.getElementById('polaroid-grid');
  grid.innerHTML = '';

  const svgSlots = [
    { left: '15.85%', top: '22%', width: '41.36%', height: '22.97%', rot: '4.18deg' },
    { left: '54.91%', top: '25%', width: '40.75%', height: '22.64%', rot: '5.00deg' },
    { left: '16.00%', top: '46%', width: '40.34%', height: '22.41%', rot: '5.60deg' },
    { left: '53.43%', top: '49%', width: '40.91%', height: '22.73%', rot: '4.78deg' }
  ];

  MEMORIES_DATA.slice(0, 4).forEach((mem, idx) => {
    const slot = svgSlots[idx];
    const isLocked = !mem.unlocked && state.hearts < mem.unlockHearts;
    const card = document.createElement('div');
    card.className = `svg-el polaroid-card ${isLocked ? 'locked' : ''}`;
    card.style.left = slot.left;
    card.style.top = slot.top;
    card.style.width = slot.width;
    card.style.height = slot.height;
    card.style.transform = `rotate(${slot.rot})`;
    card.style.transformOrigin = '0 0';
    card.innerHTML = `
      <div class="polaroid-photo-wrap">
        <img src="${mem.img}" alt="${mem.title}" />
        ${isLocked ? `<div class="polaroid-lock-overlay"><span class="lock-icon">🔒</span><span>${mem.unlockHearts} 愛心解鎖</span></div>` : ''}
      </div>
      <div class="polaroid-title">${mem.title}</div>
      <div class="polaroid-date">${mem.date}</div>
    `;
    card.addEventListener('click', () => {
      if (isLocked) {
        showToast(`🔒 需要 ${mem.unlockHearts} 愛心才能解鎖「${mem.title}」`);
        return;
      }
      openMemoryModal(mem);
    });
    grid.appendChild(card);
  });
}

function openMemoryModal(mem) {
  soundEngine.playChime(820, 0.25);
  document.getElementById('modal-mem-img').src = mem.img;
  document.getElementById('modal-mem-title').textContent = mem.title;
  document.getElementById('modal-mem-date').textContent = mem.date;
  document.getElementById('modal-mem-desc').textContent = mem.desc;
  document.getElementById('memory-modal').classList.remove('hidden');

  document.getElementById('btn-play-mem-voice').onclick = () => {
    soundEngine.speakFallback(mem.desc);
  };
}

// ================= 頁面 3：LINE 風 AI 聊天室 =================
const CHAT_AVATARS = {
  puppy: "./assets/web/03_chat/Dog's photo_ happy.png",
  happy: "./assets/web/03_chat/Girl's photo_ happy.png",
  shy: "./assets/web/03_chat/Girl's photo_ shy.png",
  heartbreaking: "./assets/web/03_chat/Girl's photo_ so heartbreaking.png",
};

const CHAT_RETENTION_MS = 10 * 24 * 60 * 60 * 1000;

function createWelcomeChatMessage() {
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return {
    sender: 'bunny',
    text: '美莓！聊天聊天！\n（ 紀錄最多存 10 天哦～ ）',
    time,
    avatar: CHAT_AVATARS.happy,
    timestamp: Date.now(),
    isWelcome: true,
  };
}

function pruneOldChatHistory() {
  const now = Date.now();
  const list = Array.isArray(state.chatHistory) ? state.chatHistory : [];

  const isLegacyDefault =
    (list.length === 3 &&
      typeof list[0]?.text === 'string' &&
      list[0].text.includes('今天過得還好嗎') &&
      list[1]?.text?.includes('專題好難')) ||
    (list.length === 1 &&
      list[0]?.text === '美莓！聊天聊天！（ 紀錄最多存 10 天哦～ ）');

  if (isLegacyDefault || list.length === 0) {
    state.chatHistory = [createWelcomeChatMessage()];
    saveState(state);
    return;
  }

  let changed = false;
  const kept = [];

  for (const m of list) {
    if (!m) {
      changed = true;
      continue;
    }
    if (typeof m.timestamp !== 'number') {
      m.timestamp = now;
      changed = true;
    }
    if (now - m.timestamp <= CHAT_RETENTION_MS) {
      kept.push(m);
    } else {
      changed = true;
    }
  }

  if (kept.length === 0) {
    kept.push(createWelcomeChatMessage());
    changed = true;
  }

  if (changed) {
    state.chatHistory = kept;
    saveState(state);
  }
}

function renderChat() {
  pruneOldChatHistory();
  const box = document.getElementById('chat-messages');
  box.innerHTML = '';
  state.chatHistory.forEach((m) => appendChatDOM(m.sender, m.text, m.time, m.avatar));
  box.scrollTop = box.scrollHeight;
}

function appendChatDOM(sender, text, time, customAvatar) {
  const box = document.getElementById('chat-messages');
  const row = document.createElement('div');
  row.className = `chat-row ${sender === 'puppy' ? 'right' : 'left'}`;
  const avatar = sender === 'puppy'
    ? CHAT_AVATARS.puppy
    : (customAvatar || CHAT_AVATARS.happy);
  row.innerHTML = `
    <img src="${avatar}" alt="${sender}" class="chat-avatar" />
    <div class="chat-bubble">${String(text || '').replace(/\n/g, '<br>')}</div>
    <span class="chat-time">${time}</span>
  `;
  box.appendChild(row);
  box.scrollTop = box.scrollHeight;
}

async function requestAIReply(userText) {
  const recentMessages = state.chatHistory
    .filter((m) => !m.isWelcome)
    .slice(-8)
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
    }),
  });

  if (!res.ok) {
    throw new Error(`API error: ${res.status}`);
  }
  return await res.json();
}

function bindChat() {
  const form = document.getElementById('chat-form');
  const input = document.getElementById('chat-input');
  const sendBtn = form.querySelector('.chat-send-img-btn');
  const appShell = document.getElementById('app-shell');
  const chatBox = document.getElementById('chat-messages');

  let baseViewportHeight = window.visualViewport
    ? window.visualViewport.height
    : window.innerHeight;
  let isInputFocused = false;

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

    if (!isInputFocused && currentHeight > baseViewportHeight) {
      baseViewportHeight = currentHeight;
    }

    const isKeyboardVisible = baseViewportHeight - currentHeight > 100;
    const isChatActive = document.getElementById('page-chat')?.classList.contains('active');
    const isKeyboardOpen = isInputFocused || isKeyboardVisible;
    const safeTop = (isChatActive && isKeyboardOpen) ? 0 : Math.round(offsetTop);

    if (isChatActive && isKeyboardOpen) {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }

    if (appShell) {
      appShell.style.setProperty('--base-height', `${Math.round(baseViewportHeight)}px`);
      appShell.style.setProperty('--vv-height', `${Math.round(currentHeight)}px`);
      appShell.style.setProperty('--vv-top', `${safeTop}px`);

      if (isKeyboardOpen) {
        appShell.classList.add('keyboard-open');
        scrollChatToBottom();
      } else {
        appShell.classList.remove('keyboard-open');
      }
    }
  };

  syncViewportAndKeyboard();

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncViewportAndKeyboard);
    window.visualViewport.addEventListener('scroll', syncViewportAndKeyboard);
  }
  window.addEventListener('resize', syncViewportAndKeyboard);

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

  if (sendBtn) {
    sendBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (input.value.trim()) {
        form.requestSubmit();
      }
    });
  }

  document.getElementById('btn-chat-easter')?.addEventListener('click', () => {
    input.value = '生日快樂';
    input.focus();
  });

  document.getElementById('btn-back-to-camp')?.addEventListener('click', () => {
    switchTab('camp');
  });

  function openConfirmClearChatModal(onConfirm) {
    document.getElementById('clear-chat-confirm-modal')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'clear-chat-confirm-modal';
    overlay.style.cssText = `
      position: fixed;
      inset: 0;
      background: rgba(20, 16, 40, 0.55);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 9999;
      padding: 20px;
      opacity: 0;
      transition: opacity 0.3s ease;
    `;

    overlay.innerHTML = `
      <div id="clear-modal-content" style="
        position: relative;
        width: 85%;
        max-width: 320px;
        display: flex;
        flex-direction: column;
        align-items: center;
        transform: scale(0.7);
        opacity: 0;
        transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
      ">
        <img src="./assets/web/06_general/Frame/Delete.png" alt="警告" style="width: 100%; height: auto; display: block; filter: drop-shadow(0 10px 20px rgba(0,0,0,0.3));" />
        <div style="
          position: absolute;
          bottom: 8%;
          display: flex;
          gap: -80px;
          width: 87%;
          justify-content: center;
        ">
          <button class="modal-btn-anim" id="btn-cancel-clear" style="
            background: none; border: none; padding: 0; cursor: pointer; width: 40%; transform: translateX(10px);
          ">
            <img src="./assets/web/06_general/Frame/No.png" alt="取消" style="width: 100%; height: auto; display: block;" />
          </button>
          <button class="modal-btn-anim" id="btn-confirm-clear" style="
            background: none; border: none; padding: 0; cursor: pointer; width: 47%; transform: translateX(-2px);
          ">
            <img src="./assets/web/06_general/Frame/Yes.png" alt="確認刪除" style="width: 100%; height: auto; display: block;" />
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    requestAnimationFrame(() => {
      overlay.style.opacity = '1';
      const content = document.getElementById('clear-modal-content');
      content.style.transform = 'scale(1)';
      content.style.opacity = '1';
    });

    const closeModal = (callback) => {
      overlay.style.opacity = '0';
      const content = document.getElementById('clear-modal-content');
      content.style.transform = 'scale(0.8)';
      content.style.opacity = '0';

      setTimeout(() => {
        overlay.remove();
        if (callback) callback();
      }, 300);
    };

    document.getElementById('btn-cancel-clear').addEventListener('click', () => {
      closeModal();
    });

    document.getElementById('btn-confirm-clear').addEventListener('click', () => {
      closeModal(onConfirm);
    });
  }

  document.getElementById('btn-clear-chat').addEventListener('click', () => {
    openConfirmClearChatModal(() => {
      state.chatHistory = [createWelcomeChatMessage()];
      saveState(state);
      renderChat();
    });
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

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (isReplying) return;

    const text = input.value.trim();
    if (!text) return;

    setReplyingState(true);
    input.value = '';

    pruneOldChatHistory();

    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    state.chatHistory.push({ sender: 'puppy', text, time, timestamp: Date.now() });
    saveState(state);
    appendChatDOM('puppy', text, time);

    const typingRow = document.createElement('div');
    typingRow.className = 'chat-row left';
    typingRow.innerHTML = `
      <img src="${CHAT_AVATARS.happy}" class="chat-avatar" />
      <div class="chat-bubble">正在輸入中<span class="typing-dots"><span>.</span><span>.</span><span>.</span></span></div>
    `;
    const box = document.getElementById('chat-messages');
    box.appendChild(typingRow);
    box.scrollTop = box.scrollHeight;

    try {
      const reply = await requestAIReply(text);
      typingRow.remove();

      const replyAvatar = reply.avatar || CHAT_AVATARS[reply.emotion] || CHAT_AVATARS.happy;
      state.chatHistory.push({
        sender: 'bunny',
        text: reply.text,
        time,
        avatar: replyAvatar,
        timestamp: Date.now(),
      });
      saveState(state);
      appendChatDOM('bunny', reply.text, time, replyAvatar);

      if (reply.moodBadge) {
        const badgeEl = document.getElementById('chat-companion-bubble');
        if (badgeEl) badgeEl.textContent = reply.moodBadge;
      }
      if (typeof addHearts === 'function') addHearts(5);
    } catch (err) {
      typingRow.remove();
      const fallbackReply = generateBunnyReply(text);
      const fallbackAvatar = fallbackReply.avatar || CHAT_AVATARS.happy;
      state.chatHistory.push({
        sender: 'bunny',
        text: fallbackReply.text,
        time,
        avatar: fallbackAvatar,
        timestamp: Date.now(),
      });
      saveState(state);
      appendChatDOM('bunny', fallbackReply.text, time, fallbackAvatar);
      if (typeof addHearts === 'function') addHearts(5);
    } finally {
      setReplyingState(false);
    }
  });
}

// ================= 頁面 4：吃飯（Pointer Events 拖拉餵食） =================
function renderFoodMenu() {
  const grid = document.getElementById('food-menu-grid');
  if (!grid) return;
  grid.innerHTML = '';
  const items = isBirthdayActive() ? BIRTHDAY_CAKES : FOOD_ITEMS;

  items.forEach((item, idx) => {
    const slot = FOOD_ITEMS[idx] || FOOD_ITEMS[0];
    const btnPos = item.btn || slot.btn;
    const iconPos = item.icon || slot.icon;

    const btnBg = document.createElement('img');
    btnBg.src = './assets/web/04_meal/Food button.png';
    btnBg.alt = '';
    btnBg.className = 'svg-el svg-img svg-food-btn-bg';
    btnBg.style.left = btnPos.left;
    btnBg.style.top = btnPos.top;
    btnBg.style.width = '14.48%';
    btnBg.style.height = '5.56%';
    btnBg.style.transform = 'matrix(0.99779505,-0.06637045,0.0828248,0.99656412,0,0)';
    btnBg.style.transformOrigin = '0 0';
    grid.appendChild(btnBg);

    const btn = document.createElement('button');
    btn.className = 'svg-el svg-food-drag-item';
    btn.type = 'button';
    btn.title = item.name;
    btn.style.left = iconPos.left;
    btn.style.top = iconPos.top;
    btn.style.width = iconPos.width;
    btn.style.height = iconPos.height;
    btn.innerHTML = `<img src="${item.img}" alt="${item.name}" />`;
    btn.addEventListener('pointerdown', (e) => startFoodDrag(e, item));
    grid.appendChild(btn);

    const label = document.createElement('div');
    label.className = 'svg-el food-name-label';
    label.textContent = item.name;
    label.style.left = btnPos.left;
    label.style.top = `calc(${btnPos.top} + 5.7%)`;
    label.style.width = '14.48%';
    label.style.transform = 'rotate(-3.8deg)';
    label.style.transformOrigin = '0 0';
    grid.appendChild(label);
  });
}

function startFoodDrag(e, item) {
  e.preventDefault();
  const ghost = document.getElementById('drag-ghost');
  const mouth = document.getElementById('puppy-mouth-target');
  ghost.innerHTML = `<img src="${item.img}" alt="${item.name}" />`;
  ghost.classList.remove('hidden');
  moveGhost(e.clientX, e.clientY);

  const onMove = (ev) => {
    moveGhost(ev.clientX, ev.clientY);
    const rect = mouth.getBoundingClientRect();
    const hit = ev.clientX >= rect.left - 24 && ev.clientX <= rect.right + 24 &&
                ev.clientY >= rect.top - 24 && ev.clientY <= rect.bottom + 24;
    mouth.classList.toggle('highlight', hit);
  };

  const onUp = (ev) => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    ghost.classList.add('hidden');
    mouth.classList.remove('highlight');

    const rect = mouth.getBoundingClientRect();
    const hit = ev.clientX >= rect.left - 30 && ev.clientX <= rect.right + 30 &&
                ev.clientY >= rect.top - 30 && ev.clientY <= rect.bottom + 30;
    if (hit) {
      feedPuppy(item);
    }
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}

function moveGhost(x, y) {
  const ghost = document.getElementById('drag-ghost');
  ghost.style.left = `${x}px`;
  ghost.style.top = `${y}px`;
}

function feedPuppy(item) {
  soundEngine.playChime(920, 0.2);
  state.fullness = Math.min(100, state.fullness + item.fullness);
  addHearts(item.hearts);

  const l1 = document.getElementById('feed-log-1');
  const l2 = document.getElementById('feed-log-2');
  const l3 = document.getElementById('feed-log-3');
  if (l3 && l2 && l1) {
    l3.textContent = l2.textContent;
    l2.textContent = l1.textContent;
    l1.textContent = `${item.emoji} ${item.name} +${item.hearts} 💗`;
  }
  const quoteEl = document.getElementById('puppy-eat-quote');
  if (quoteEl) {
    const raw = String(item.quote || '');
    const cleanQuote = raw.replace(/\n/g, '').slice(0, 12);
    if (raw.includes('\n')) {
      const [line1, line2] = raw.split('\n');
      quoteEl.innerHTML = `${line1.slice(0, 6)}<br>${(line2 || '').slice(0, 6)}`;
    } else if (cleanQuote.length > 6) {
      const mid = Math.ceil(cleanQuote.length / 2);
      quoteEl.innerHTML = `${cleanQuote.slice(0, mid)}<br>${cleanQuote.slice(mid)}`;
    } else {
      quoteEl.textContent = cleanQuote;
    }
  }

  const charsImg = document.getElementById('eat-chars-img');
  const targetSrc = item.actionImg || './assets/web/06_general/Action/04_meal/Strawberry cake.png';
  charsImg.style.transition = 'opacity 0.22s ease';
  charsImg.style.opacity = '0.2';
  setTimeout(() => {
    charsImg.src = targetSrc;
    charsImg.style.opacity = '1';
  }, 180);
  clearTimeout(charsImg._t);
  charsImg._t = setTimeout(() => {
    charsImg.style.opacity = '0.2';
    setTimeout(() => {
      charsImg.src = './assets/web/06_general/Action/04_meal/Normal.png';
      charsImg.style.opacity = '1';
    }, 180);
  }, 1700);

  const chew = document.getElementById('chew-effect');
  if (chew) {
    chew.classList.remove('hidden');
    setTimeout(() => chew.classList.add('hidden'), 1000);
  }
}

function renderStoryPage() {
  document.getElementById('storybook-page-content').textContent = STORYBOOK_PAGES[storyPageIdx];
  document.getElementById('story-page-num').textContent = `${storyPageIdx + 1} / ${STORYBOOK_PAGES.length}`;
}

// ================= 🎂 8/9 生日限定活動 =================
function isBirthdayActive() {
  if (birthdayOverride === 'birthday') return true;
  if (birthdayOverride === 'auto' && getBirthdayDaysLeft() === 0) return true;
  return false;
}

function isCountdownActive() {
  if (birthdayOverride === 'countdown') return true;
  const d = getBirthdayDaysLeft();
  return birthdayOverride === 'auto' && d > 0 && d <= 7;
}

function applyBirthdayMode() {
  const bday = isBirthdayActive();
  const cd = isCountdownActive();

  document.getElementById('mystery-box-btn').classList.toggle('hidden', !cd);
  document.getElementById('party-hats').classList.toggle('hidden', !bday);
  document.getElementById('birthday-cake-prop').classList.toggle('hidden', !bday);
  document.getElementById('shooting-stars-hunt').classList.toggle('hidden', !bday);
  document.getElementById('fireworks-canvas').classList.toggle('hidden', !bday);

  if (bday) {
    renderShootingStarsHunt();
    startFireworks();
  }
  renderFoodMenu();
  renderMemories();
  updateDatesAndStats();
}

function renderShootingStarsHunt() {
  const container = document.getElementById('shooting-stars-hunt');
  container.innerHTML = '';
  const positions = [
    { left: '14%', top: '18%' },
    { left: '72%', top: '14%' },
    { left: '46%', top: '10%' },
    { left: '22%', top: '42%' },
    { left: '80%', top: '48%' }
  ];
  positions.forEach((pos, idx) => {
    if (state.foundStars.includes(idx)) return;
    const btn = document.createElement('button');
    btn.className = 'hunt-star-btn';
    btn.textContent = '🌠';
    btn.style.left = pos.left;
    btn.style.top = pos.top;
    btn.addEventListener('click', () => {
      state.foundStars.push(idx);
      saveState(state);
      btn.remove();
      soundEngine.playChime(1040, 0.25);
      if (state.foundStars.length >= 5) {
        openLetterModal('💌 神秘箱子的超長告白信', BIRTHDAY_LETTER);
      } else {
        showToast(`🌠 找到第 ${state.foundStars.length}/5 顆流星！`);
      }
    });
    container.appendChild(btn);
  });
}

function openLetterModal(title, body) {
  document.getElementById('letter-title').textContent = title;
  document.getElementById('letter-body').innerHTML = body.replace(/\n/g, '<br>');
  document.getElementById('letter-modal').classList.remove('hidden');
}

function startFireworks() {
  const canvas = document.getElementById('fireworks-canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = canvas.offsetWidth || 400;
  canvas.height = canvas.offsetHeight || 700;
  if (canvas._running) return;
  canvas._running = true;

  const particles = [];
  const spawn = () => {
    const cx = Math.random() * canvas.width;
    const cy = 60 + Math.random() * (canvas.height * 0.35);
    const colors = ['#ffb3c6', '#ffe082', '#b5ead7', '#c7ceea'];
    const color = colors[Math.floor(Math.random() * colors.length)];
    for (let i = 0; i < 22; i++) {
      const a = (Math.PI * 2 * i) / 22;
      const spd = 1.5 + Math.random() * 2.5;
      particles.push({ x: cx, y: cy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, life: 45, color });
    }
  };
  spawn();
  const loop = () => {
    if (!isBirthdayActive()) {
      canvas._running = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (Math.random() < 0.04) spawn();
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.03;
      p.life--;
      ctx.globalAlpha = Math.max(0, p.life / 45);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      if (p.life <= 0) particles.splice(i, 1);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

// ================= 設定與彈窗控制 =================
function bindSettingsModal() {
  document.getElementById('btn-open-settings').addEventListener('click', () => {
    renderDevLogs();
    document.getElementById('settings-modal').classList.remove('hidden');
  });

  document.getElementById('select-time-override').addEventListener('change', (e) => {
    timeOverride = e.target.value;
    applyDayNightTheme();
  });

  document.getElementById('select-birthday-override').addEventListener('change', (e) => {
    birthdayOverride = e.target.value;
    applyBirthdayMode();
  });

  document.getElementById('btn-save-dev-reply').addEventListener('click', () => {
    const val = document.getElementById('dev-custom-reply').value.trim();
    state.customDevReply = val;
    saveState(state);
    if (val) setMoodBubbleText(val);
    showToast('👩‍💻 已從後台更新兔兔的安慰回應！');
  });
}

function renderDevLogs() {
  const el = document.getElementById('dev-mood-logs');
  el.innerHTML = state.moodLogs
    .slice(0, 8)
    .map((l) => `<div>[${l.time}] <strong>${l.mood}</strong>：${l.text}</div>`)
    .join('');
}

function bindModals() {
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.close).classList.add('hidden');
    });
  });

  document.getElementById('mystery-box-btn').addEventListener('click', () => {
    const msg = '這是秘密！不告訴你嘻嘻嘻！';
    showToast(msg);
    setMoodBubbleText(msg);
  });

  document.getElementById('btn-open-birthday').addEventListener('click', () => {
    document.getElementById('birthday-welcome-modal').classList.add('hidden');
    soundEngine.playChime(980, 0.35);
    soundEngine.speakFallback('美莓！生日快樂呀！快點來點蠟燭許願哦！');
  });

  document.getElementById('btn-blow-candle').addEventListener('click', async () => {
    const blowSuccess = () => {
      document.getElementById('candle-8').classList.add('blown');
      document.getElementById('candle-9').classList.add('blown');
      soundEngine.playChime(1120, 0.3);
      openLetterModal('🎂 專屬生日賀卡', '許願成功！蠟燭熄滅囉～\n祝最可愛的美莓 8/9 生日快樂，願你的每個願望都在星空下實現 ♡');
    };
    blowSuccess();
  });

  document.getElementById('btn-open-puzzle').addEventListener('click', () => {
    initPuzzle();
    document.getElementById('puzzle-modal').classList.remove('hidden');
  });
}

function initPuzzle() {
  const grid = document.getElementById('puzzle-grid');
  const winMsg = document.getElementById('puzzle-win-msg');
  winMsg.classList.add('hidden');
  let order = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort(() => Math.random() - 0.5);
  let selectedIdx = null;

  const render = () => {
    grid.innerHTML = '';
    order.forEach((tileVal, idx) => {
      const div = document.createElement('div');
      div.className = `puzzle-tile ${selectedIdx === idx ? 'selected' : ''}`;
      div.style.backgroundImage = "url('./assets/web/06_general/Action/01_campsite/Action1.png')";
      const x = (tileVal % 3) * 50;
      const y = Math.floor(tileVal / 3) * 50;
      div.style.backgroundPosition = `${x}% ${y}%`;
      div.addEventListener('click', () => {
        if (selectedIdx === null) {
          selectedIdx = idx;
          render();
        } else {
          [order[selectedIdx], order[idx]] = [order[idx], order[selectedIdx]];
          selectedIdx = null;
          render();
          if (order.every((v, i) => v === i)) {
            winMsg.classList.remove('hidden');
            soundEngine.speakFallback('以後的每一年，我都會在唷！生日快樂呀小寶！');
          }
        }
      });
      grid.appendChild(div);
    });
  };
  render();
}

// ================= 頁面 5：睡覺（白噪音、故事書） =================
function bindSleepPage() {
  document.querySelectorAll('.wn-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const active = soundEngine.toggleWhiteNoise(btn.dataset.noise);
      document.querySelectorAll('.wn-btn').forEach((b) => b.classList.toggle('active', b.dataset.noise === active));
    });
  });

  const togglePlayStory = () => {
    storyPlaying = !storyPlaying;
    const playBtn = document.getElementById('btn-play-story');
    playBtn?.classList.toggle('playing', storyPlaying);
    if (storyPlaying) {
      soundEngine.speakFallback(STORYBOOK_PAGES.join(' '));
      storyTimer = setInterval(() => {
        storyProgressSec = Math.min(756, storyProgressSec + 1);
        const ratio = storyProgressSec / 756;
        const clipEl = document.getElementById('story-progress-clip');
        const dotEl = document.getElementById('story-drag-dot');
        if (clipEl) clipEl.style.width = `${ratio * 53.78}%`;
        if (dotEl) dotEl.style.left = `${45 + ratio * 34}%`;
      }, 1000);
    } else {
      clearInterval(storyTimer);
      window.speechSynthesis?.cancel();
    }
  };

  document.getElementById('btn-play-story')?.addEventListener('click', togglePlayStory);
  document.getElementById('btn-auto-story')?.addEventListener('click', togglePlayStory);

  document.getElementById('btn-manual-story')?.addEventListener('click', () => {
    storyPageIdx = 0;
    renderStoryPage();
    document.getElementById('storybook-modal')?.classList.remove('hidden');
  });

  document.getElementById('btn-story-prev')?.addEventListener('click', () => {
    if (storyPageIdx > 0) { storyPageIdx--; renderStoryPage(); }
  });
  document.getElementById('btn-story-next')?.addEventListener('click', () => {
    if (storyPageIdx < STORYBOOK_PAGES.length - 1) { storyPageIdx++; renderStoryPage(); }
  });
}