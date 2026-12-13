// Navigation history, tab activation, and tab-specific refreshes.
import { renderFeedLogs, renderFoodMenu } from './food.js';
<<<<<<< HEAD
import { renderFullnessUI, syncFullnessByElapsedTime, tabHistoryStack } from '../app.js?v=19';
=======
import { renderFullnessUI, syncFullnessByElapsedTime, tabHistoryStack } from '../app.js?v=20';

const NAVIGATION_STATE_KEY = 'starryCampNavigation';
const VALID_TABS = new Set(['camp', 'memories', 'chat', 'eat', 'sleep']);
>>>>>>> 358ae3c19ee42421c2d9ea0a691efc91319501c2

// Connect navigation controls to the shared tab-switching behavior.
export function bindNavigation() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll('[data-go]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.go));
  });
}

<<<<<<< HEAD
// Activate a page, update navigation history, and refresh tab-specific content.
export function switchTab(tabName, { fromPopstate = false } = {}) {
=======
// Mark the initial page as the base entry for app navigation history.
export function initializeNavigationHistory() {
  const activeTab = document.querySelector('.page.active')?.dataset.page || 'camp';
  tabHistoryStack.splice(0, tabHistoryStack.length, activeTab);
  history.replaceState(
    { ...history.state, [NAVIGATION_STATE_KEY]: { tab: activeTab, stack: [...tabHistoryStack] } },
    ''
  );
}

// Navigate back to the previous app page without leaving the initial page.
export function navigateBack() {
  if (tabHistoryStack.length > 1) {
    history.back();
    return;
  }

  const currentTab = document.querySelector('.page.active')?.dataset.page || 'camp';
  if (currentTab !== 'camp') switchTab('camp');
}

// Restore the app page stack from the history entry reached by browser Back.
export function restoreNavigationFromPopstate(state) {
  const navigationState = state?.[NAVIGATION_STATE_KEY];
  if (navigationState && VALID_TABS.has(navigationState.tab)) {
    const stack = Array.isArray(navigationState.stack)
      ? navigationState.stack.filter((tab) => VALID_TABS.has(tab))
      : [];
    if (stack.at(-1) !== navigationState.tab) stack.push(navigationState.tab);
    tabHistoryStack.splice(0, tabHistoryStack.length, ...(stack.length ? stack : ['camp']));
    switchTab(navigationState.tab, { fromPopstate: true });
    return;
  }

  // Skip obsolete modal entries left by versions that added history on modal open.
  if (state?.starryCampModal) {
    history.back();
    return;
  }

  // Support entries created by the previous tab-history implementation.
  if (VALID_TABS.has(state?.starryCampTab)) {
    while (tabHistoryStack.length > 1 && tabHistoryStack.at(-1) !== state.starryCampTab) {
      tabHistoryStack.pop();
    }
    if (tabHistoryStack.at(-1) !== state.starryCampTab) {
      tabHistoryStack.push(state.starryCampTab);
    }
    switchTab(state.starryCampTab, { fromPopstate: true });
    return;
  }

  if (tabHistoryStack.length > 1) {
    tabHistoryStack.pop();
    switchTab(tabHistoryStack.at(-1) || 'camp', { fromPopstate: true });
  }
}

// Re-establish the current page entry after Back dismisses an open modal.
export function restoreCurrentNavigationEntry() {
  const activeTab = document.querySelector('.page.active')?.dataset.page || 'camp';
  history.pushState(
    { ...history.state, [NAVIGATION_STATE_KEY]: { tab: activeTab, stack: [...tabHistoryStack] } },
    ''
  );
}

// Activate a page, update navigation history, and refresh tab-specific content.
export function switchTab(tabName, { fromPopstate = false } = {}) {
  if (!VALID_TABS.has(tabName)) return;
>>>>>>> 358ae3c19ee42421c2d9ea0a691efc91319501c2
  const currentActiveTab = document.querySelector('.page.active')?.dataset.page || 'camp';

  if (!fromPopstate && currentActiveTab !== tabName) {
    tabHistoryStack.push(tabName);
<<<<<<< HEAD
    history.pushState({ starryCampTab: tabName }, '');
=======
    history.pushState(
      { ...history.state, [NAVIGATION_STATE_KEY]: { tab: tabName, stack: [...tabHistoryStack] } },
      ''
    );
>>>>>>> 358ae3c19ee42421c2d9ea0a691efc91319501c2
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
