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

// ================= 初始化 =================
document.addEventListener('DOMContentLoaded', () => {
  registerSW();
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
});

function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function showToast(msg) {
  const el = document.getElementById('toast-banner');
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
  const bubble = document.getElementById('bunny-mood-bubble');
  if (phase === 'midnight') {
    zzz.classList.remove('hidden');
    bubble.innerHTML = '哈欠…黑眼圈跑出來了啦，美莓快去睡覺覺 🌙';
  } else {
    zzz.classList.add('hidden');
    if (state.customDevReply) {
      bubble.textContent = state.customDevReply;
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

  document.getElementById('campfire-btn').addEventListener('click', () => {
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
      document.getElementById('bunny-mood-bubble').textContent =
        '今天是你生日呀，應該是我摸摸你才對！♡';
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
    const reply = state.customDevReply || replies[Math.floor(Math.random() * replies.length)];
    document.getElementById('bunny-mood-bubble').textContent = reply;

    input.value = '';
    addHearts(15);
    soundEngine.playChime(780, 0.22);
    showToast('💗 心情已紀錄並同步給機緣巧合 (+15 愛心)');
    renderDevLogs();
  });
}

// ================= 頁面 2：回憶牆 =================
function renderMemories() {
  const grid = document.getElementById('polaroid-grid');
  grid.innerHTML = '';

  // 依照 02_memoir.svg 內 4 個 Polaroid photos.png 的精準座標與旋轉角度（已換算 SVG 原點旋轉偏移）
  const svgSlots = [
    { left: '21.92%', top: '26.69%', width: '32.20%', height: '22.51%', rot: '5.60deg' },
    { left: '52.10%', top: '26.28%', width: '32.66%', height: '22.84%', rot: '4.78deg' },
    { left: '22.31%', top: '48.69%', width: '32.53%', height: '22.75%', rot: '5.00deg' },
    { left: '52.71%', top: '48.01%', width: '33.01%', height: '23.08%', rot: '4.18deg' }
  ];

  MEMORIES_DATA.slice(0, 4).forEach((mem, idx) => {
    const slot = svgSlots[idx];
    const card = document.createElement('div');
    card.className = 'svg-el polaroid-card';
    card.style.left = slot.left;
    card.style.top = slot.top;
    card.style.width = slot.width;
    card.style.height = slot.height;
    card.style.transform = `rotate(${slot.rot})`;
    card.style.transformOrigin = '0 0';
    card.innerHTML = `
      <div class="polaroid-photo-wrap"></div>
      <div class="polaroid-title">${mem.title}</div>
      <div class="polaroid-date">${mem.date}</div>
    `;
    card.addEventListener('click', () => openMemoryModal(mem));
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
function renderChat() {
  const box = document.getElementById('chat-messages');
  box.innerHTML = '';
  state.chatHistory.forEach((m) => appendChatDOM(m.sender, m.text, m.time));
  box.scrollTop = box.scrollHeight;
}

function appendChatDOM(sender, text, time) {
  const box = document.getElementById('chat-messages');
  const row = document.createElement('div');
  row.className = `chat-row ${sender === 'puppy' ? 'right' : 'left'}`;
  const avatar = sender === 'puppy'
    ? "./assets/ui/03_chat/Dog's photo_ happy.png"
    : "./assets/ui/03_chat/Girl's photo_ happy.png";
  row.innerHTML = `
    <img src="${avatar}" alt="${sender}" class="chat-avatar" />
    <div class="chat-bubble">${text.replace(/\n/g, '<br>')}</div>
    <span class="chat-time">${time}</span>
  `;
  box.appendChild(row);
  box.scrollTop = box.scrollHeight;
}

function bindChat() {
  const form = document.getElementById('chat-form');
  const input = document.getElementById('chat-input');

  document.getElementById('btn-chat-easter').addEventListener('click', () => {
    input.value = '生日快樂';
    input.focus();
  });

  document.getElementById('btn-clear-chat').addEventListener('click', () => {
    state.chatHistory = state.chatHistory.slice(0, 3);
    saveState(state);
    renderChat();
    showToast('💬 已重置聊天紀錄');
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';

    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    state.chatHistory.push({ sender: 'puppy', text, time });
    saveState(state);
    appendChatDOM('puppy', text, time);

    // 顯示「正在輸入...」跳動點點
    const typingRow = document.createElement('div');
    typingRow.className = 'chat-row left';
    typingRow.innerHTML = `
      <img src="./assets/ui/03_chat/Girl's photo_ happy.png" class="chat-avatar" />
      <div class="chat-bubble">正在輸入... <span class="typing-dots"><span></span><span></span><span></span></span></div>
    `;
    const box = document.getElementById('chat-messages');
    box.appendChild(typingRow);
    box.scrollTop = box.scrollHeight;

    setTimeout(() => {
      typingRow.remove();
      const reply = generateBunnyReply(text);
      state.chatHistory.push({ sender: 'bunny', text: reply.text, time });
      saveState(state);
      appendChatDOM('bunny', reply.text, time);
      document.getElementById('chat-companion-bubble').textContent = reply.moodBadge;
      const headerAv = document.getElementById('chat-header-avatar');
      if (reply.avatar) headerAv.src = reply.avatar;
      if (reply.voice) soundEngine.speakFallback(reply.voice);
      addHearts(5);
    }, 900);
  });
}

function generateBunnyReply(userText) {
  if (userText.includes('生日快樂')) {
    return {
      text: '美莓！！你居然發現隱藏彩蛋了！🎂✨\n謝謝你陪我來到這片星空，以後的每個生日我都要跟你一起過！愛你唷小寶 ♡',
      moodBadge: '😳 害羞臉紅中… ♡',
      avatar: "./assets/ui/03_chat/Girl's photo_ shy.png",
      voice: '美莓！生日快樂呀！以後的每個生日，兔兔都會在這裡陪你一起過喔！'
    };
  }
  if (userText.includes('累') || userText.includes('煩') || userText.includes('難過')) {
    return {
      text: '呼呼～小寶辛苦了！過來給兔兔抱一下好不好？\n不管發生什麼事，我都會站在你這邊的 ❤️',
      moodBadge: '💗 心疼抱抱美莓 💗',
      avatar: "./assets/ui/03_chat/Girl's _ so heartbreaking.png"
    };
  }
  if (userText.includes('箱子') || userText.includes('秘密')) {
    return {
      text: '這是秘密！不告訴你嘻嘻嘻！🤫✨',
      moodBadge: '🤭 偷偷笑嘻嘻',
      avatar: "./assets/ui/03_chat/Girl's photo_ shy.png"
    };
  }
  const defaults = [
    { text: '美莓～聽到你跟我說話就覺得超開心耶！今天有沒有好好吃飯呀？ ♡', moodBadge: '💗 有我在喔！💗', avatar: "./assets/ui/03_chat/Girl's photo_ happy.png" },
    { text: '哈哈真的假的啦！兔兔都快笑死了，小寶怎麼這麼可愛～', moodBadge: '😆 開心晃耳朵', avatar: "./assets/ui/03_chat/Girl's photo_ happy.png" },
    { text: '就算隔著距離，只要你叫我，我隨時都在喔小寶 ✨', moodBadge: '🌙 星空永遠為你亮著', avatar: "./assets/ui/03_chat/Girl's photo_ shy.png" }
  ];
  return defaults[Math.floor(Math.random() * defaults.length)];
}

// ================= 頁面 4：吃飯（Pointer Events 拖拉餵食） =================
function renderFoodMenu() {
  const grid = document.getElementById('food-menu-grid');
  if (!grid) return;
  grid.innerHTML = '';
  const items = isBirthdayActive() ? BIRTHDAY_CAKES : FOOD_ITEMS;

  items.forEach((item) => {
    const btn = document.createElement('button');
    btn.className = 'food-item-btn';
    btn.type = 'button';
    btn.innerHTML = `<img src="${item.img}" alt="${item.name}" /><span>${item.name}</span>`;
    btn.addEventListener('pointerdown', (e) => startFoodDrag(e, item));
    grid.appendChild(btn);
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

  document.getElementById('last-fed-badge').textContent = `${item.emoji} ${item.name} +${item.hearts} 💗`;
  document.getElementById('puppy-eat-quote').textContent = item.quote;
  document.getElementById('eat-speech-bubble').innerHTML = `好好吃呀～<br>謝謝你 ♡`;

  const charsImg = document.getElementById('eat-chars-img');
  charsImg.src = './assets/ui/04_meal/Feed.png';
  clearTimeout(charsImg._t);
  charsImg._t = setTimeout(() => {
    charsImg.src = './assets/ui/04_meal/Normal.png';
  }, 1200);

  const chew = document.getElementById('chew-effect');
  chew.classList.remove('hidden');
  setTimeout(() => chew.classList.add('hidden'), 1000);
}

// ================= 頁面 5：睡覺（關燈、白噪音、故事書） =================
function bindSleepPage() {
  document.getElementById('btn-toggle-lights').addEventListener('click', () => {
    lightsOff = !lightsOff;
    document.getElementById('sleep-dark-overlay').classList.toggle('hidden', !lightsOff);
    document.getElementById('btn-toggle-lights').textContent = lightsOff ? '💡 開燈' : '💡 關燈';
    if (lightsOff) {
      soundEngine.playChime(440, 0.3);
      showToast('🌙 晚安，小夜燈已經點亮囉');
    }
  });

  document.querySelectorAll('.wn-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const active = soundEngine.toggleWhiteNoise(btn.dataset.noise);
      document.querySelectorAll('.wn-btn').forEach((b) => b.classList.toggle('active', b.dataset.noise === active));
    });
  });

  const togglePlayStory = () => {
    storyPlaying = !storyPlaying;
    document.getElementById('btn-play-story').textContent = storyPlaying ? '⏸' : '▶';
    if (storyPlaying) {
      soundEngine.speakFallback(STORYBOOK_PAGES.join(' '));
      storyTimer = setInterval(() => {
        storyProgressSec = Math.min(756, storyProgressSec + 1);
        const pct = (storyProgressSec / 756) * 100;
        document.getElementById('story-progress-fill').style.width = `${pct}%`;
        const m = String(Math.floor(storyProgressSec / 60)).padStart(2, '0');
        const s = String(storyProgressSec % 60).padStart(2, '0');
        document.getElementById('story-time-label').textContent = `${m}:${s} / 12:36`;
      }, 1000);
    } else {
      clearInterval(storyTimer);
      window.speechSynthesis?.cancel();
    }
  };

  document.getElementById('btn-play-story').addEventListener('click', togglePlayStory);
  document.getElementById('btn-auto-story').addEventListener('click', togglePlayStory);

  document.getElementById('btn-manual-story').addEventListener('click', () => {
    storyPageIdx = 0;
    renderStoryPage();
    document.getElementById('storybook-modal').classList.remove('hidden');
  });

  document.getElementById('btn-story-prev').addEventListener('click', () => {
    if (storyPageIdx > 0) { storyPageIdx--; renderStoryPage(); }
  });
  document.getElementById('btn-story-next').addEventListener('click', () => {
    if (storyPageIdx < STORYBOOK_PAGES.length - 1) { storyPageIdx++; renderStoryPage(); }
  });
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
    if (birthdayOverride === 'birthday') {
      document.getElementById('settings-modal').classList.add('hidden');
      document.getElementById('birthday-welcome-modal').classList.remove('hidden');
    }
  });

  document.getElementById('btn-save-dev-reply').addEventListener('click', () => {
    const val = document.getElementById('dev-custom-reply').value.trim();
    state.customDevReply = val;
    saveState(state);
    if (val) document.getElementById('bunny-mood-bubble').textContent = val;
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
    showToast('這是秘密！不告訴你嘻嘻嘻！');
    document.getElementById('bunny-mood-bubble').textContent = '這是秘密！不告訴你嘻嘻嘻！';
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
      div.style.backgroundImage = "url('./assets/memories/memory-1.png')";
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
