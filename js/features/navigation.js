// Navigation history, tab activation, and tab-specific refreshes.
import { renderFeedLogs } from './food.js';
import {
  renderFullnessUI,
  syncFullnessByElapsedTime,
  previousTab,
  setPreviousTab,
} from '../app.js';

const VALID_TABS = new Set(['camp', 'memories', 'chat', 'eat', 'sleep']);

// Connect navigation controls to the shared tab-switching behavior.
export function bindNavigation() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll('[data-go]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.go));
  });
}

// Navigate back once to the recorded previous page; stay put if none exists.
export function navigateBack() {
  const currentTab = document.querySelector('.page.active')?.dataset.page || 'camp';
  if (previousTab && previousTab !== currentTab) {
    const targetTab = previousTab;
    setPreviousTab(null);
    switchTab(targetTab, { fromBackAction: true });
    history.pushState({ starryCampTab: targetTab, isGuard: true }, '');
  }
}

// Activate a page and record only the immediate previous tab.
export function switchTab(tabName, { fromBackAction = false } = {}) {
  if (!VALID_TABS.has(tabName)) return;

  const currentActiveTab = document.querySelector('.page.active')?.dataset.page || 'camp';

  if (!fromBackAction && currentActiveTab !== tabName) {
    setPreviousTab(currentActiveTab);
    history.pushState(
      { starryCampPrevTab: currentActiveTab, starryCampTab: tabName },
      ''
    );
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