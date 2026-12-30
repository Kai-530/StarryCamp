// navigation.js：
// 分頁切換核心、導覽事件綁定、聊天室 history 狀態與底部指示條動畫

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

  // 僅在非 popstate 且分頁確實變更時，保留前一個非聊天室分頁供返回使用
  if (!fromPopstate && currentActiveTab !== tabName) {
    if (currentActiveTab !== 'chat') {
      lastNonChatTab = currentActiveTab;
    }
  }

  // 離開睡飽飽時通知 sleep.js 立即停止白噪音並清除按鈕狀態
  if (currentActiveTab === 'sleep' && tabName !== 'sleep') {
    window.dispatchEvent(new Event('sleep-page-hidden'));
  }

  // 切換分頁與導覽列 active 狀態
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.dataset.page === tabName));
  document.querySelectorAll('.nav-tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tabName));

  // 切換全站天空背景 class
  const backdrop = document.getElementById('sky-backdrop');
  if (backdrop) backdrop.className = `sky-backdrop bg-${tabName}`;

  // 吃飯頁同步：先補扣經過時間的飽足度衰減，再刷新條與三格紀錄
  if (tabName === 'eat') {
    syncFullnessByElapsedTime();
    renderFullnessUI();
    renderFeedLogs();
  }

  // 睡覺頁：延後至下一影格通知 sleep.js 重算進度條位置
  if (tabName === 'sleep') {
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('sleep-page-shown'));
    });
  }

  // 聊天室狀態 class 與離開時的鍵盤狀態清理
  const appShell = document.getElementById('app-shell');
  appShell?.classList.toggle('in-chat-page', tabName === 'chat');

  // 進入聊天室寫入 history，讓返回鍵／手勢可回到先前分頁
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

  // 底部 Click status 位置與彈跳（強制 reflow 重播 is-bouncing）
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

