// navigation.js
import { renderFeedLogs } from './food.js';
import { renderFullnessUI, syncFullnessByElapsedTime } from '../app.js?v=19';

export function bindNavigation() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll('[data-go]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.go));
  });

  // 🚨 新增這段：接收來自 app.js 的返回指令
  window.addEventListener('starry-camp-go-back-tab', () => {
    switchTab(lastNonChatTab, { fromPopstate: true });
  });
}

// 記錄進入聊天室前，使用者最後停留在哪一個分頁
export let lastNonChatTab = 'camp';

export function switchTab(tabName, { fromPopstate = false } = {}) {
  const currentActiveTab = document.querySelector('.page.active')?.dataset.page || 'camp';

  // 記錄前一個非聊天室的分頁
  if (!fromPopstate && currentActiveTab !== tabName) {
    if (currentActiveTab !== 'chat') {
      lastNonChatTab = currentActiveTab;
    }
  }

  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.dataset.page === tabName));
  document.querySelectorAll('.nav-tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tabName));
  const backdrop = document.getElementById('sky-backdrop');
  if (backdrop) backdrop.className = `sky-backdrop bg-${tabName}`;

  if (tabName === 'eat') {
    syncFullnessByElapsedTime();
    renderFullnessUI();
    renderFeedLogs();
  }

  const appShell = document.getElementById('app-shell');
  appShell?.classList.toggle('in-chat-page', tabName === 'chat');
  
  // 🚨 關鍵：只有在「進入聊天室」且「不是透過返回鍵」時，才加入歷史紀錄
  if (tabName === 'chat' && currentActiveTab !== 'chat' && !fromPopstate) {
    history.pushState({ from: currentActiveTab, to: 'chat' }, '');
  }

  if (tabName !== 'chat') {
    appShell?.classList.remove('keyboard-open');
  }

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

    statusImg.classList.remove('is-bouncing');
    void statusImg.offsetWidth;
    statusImg.classList.add('is-bouncing');
  }
}