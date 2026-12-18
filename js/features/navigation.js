// navigation.js
import { renderFeedLogs } from './food.js';
import {
  renderFullnessUI,
  syncFullnessByElapsedTime,
} from './economy.js';

/* ============================================================
   記錄進入聊天室前，使用者最後停留在哪一個分頁
   ============================================================ */
export let lastNonChatTab = 'camp';

/* ============================================================
   綁定底部導覽列與 [data-go] 按鈕的切頁事件
   ============================================================ */
export function bindNavigation() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll('[data-go]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.go));
  });
}

/* ============================================================
   切換分頁核心
   ============================================================ */
export function switchTab(tabName, { fromPopstate = false } = {}) {
  const currentActiveTab = document.querySelector('.page.active')?.dataset.page || 'camp';

  // 記錄前一個非聊天室的分頁
  if (!fromPopstate && currentActiveTab !== tabName) {
    if (currentActiveTab !== 'chat') {
      lastNonChatTab = currentActiveTab;
    }
  }

  // 切換分頁 active
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.dataset.page === tabName));
  document.querySelectorAll('.nav-tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tabName));

  // 切換背景
  const backdrop = document.getElementById('sky-backdrop');
  if (backdrop) backdrop.className = `sky-backdrop bg-${tabName}`;

  // 吃飯頁同步
  if (tabName === 'eat') {
    syncFullnessByElapsedTime();
    renderFullnessUI();
    renderFeedLogs();
  }

  // 睡覺頁：通知 sleep.js 重算進度條位置
  if (tabName === 'sleep') {
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('sleep-page-shown'));
    });
  }

  // 聊天室狀態 class
  const appShell = document.getElementById('app-shell');
  appShell?.classList.toggle('in-chat-page', tabName === 'chat');

  // 進入聊天室塞 history
  if (tabName === 'chat' && currentActiveTab !== 'chat' && !fromPopstate) {
    try {
      history.pushState({ from: currentActiveTab, to: 'chat', starryCampTab: 'chat' }, '');
    } catch (_) {}
  }

  if (tabName !== 'chat') {
    appShell?.classList.remove('keyboard-open');
  }

  // 聊天室捲到底
  if (tabName === 'chat') {
    const box = document.getElementById('chat-messages');
    if (box) {
      requestAnimationFrame(() => {
        box.scrollTop = box.scrollHeight;
      });
    }
  }

  // 底部 Click status 位置與彈跳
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