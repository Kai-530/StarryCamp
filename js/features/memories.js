// memories.js：
// 回憶簿四張拍立得卡片渲染、愛心解鎖鎖定、星星聯動按壓與詳情翻轉彈窗

/* ============================================================
   匯入：回憶資料、目前角色愛心數
   ============================================================ */
import { MEMORIES_DATA } from '../data.js';
import { getRoleHearts } from './economy.js';

/* ============================================================
   渲染四張拍立得卡片：
   依 MEMORIES_DATA 前四筆與 svgSlots 位置配置，
   鎖定狀態顯示遮罩，點擊開啟詳情彈窗。
   ============================================================ */
export function renderMemories() {
  const grid = document.getElementById('polaroid-grid');
  if (!grid) return;
  grid.innerHTML = '';

  const currentHearts = getRoleHearts();

  // 四張拍立得在底圖上的百分比座標與傾斜角度
  const svgSlots = [
    { left: '15.85%', top: '23.5%', width: '41.36%', height: '22.97%', rot: '4.18deg' },
    { left: '54.91%', top: '27%', width: '40.75%', height: '22.64%', rot: '5.00deg' },
    { left: '16.00%', top: '47%', width: '40.34%', height: '22.41%', rot: '5.60deg' },
    { left: '53.43%', top: '50%', width: '40.91%', height: '22.73%', rot: '4.78deg' }
  ];

  MEMORIES_DATA.slice(0, 4).forEach((mem, idx) => {
    const slot = svgSlots[idx];
    // 只要已標記解鎖或愛心達標即解除鎖定
    const isLocked = !mem.unlocked && currentHearts < mem.unlockHearts;
    const card = document.createElement('div');
    const stars = document.querySelectorAll('#memory-stars .mem-star');
    const pairedStar = stars[idx] || null;
    const baseDeg = parseFloat(slot.rot) || 0;
    const turnDelta = -6;

    // 按下／放開時卡片與對應星星一起微移，並延遲收起星星彈跳狀態
    const pressTogether = (down) => {
      if (down) {
        card.style.transform = `translate(-2px, 2px) rotate(${baseDeg + turnDelta}deg) scale(0.96)`;
        pairedStar?.classList.add('is-star-pop');
      } else {
        card.style.transform = `rotate(${slot.rot})`;
        clearTimeout(pairedStar?._popTimer);
        if (pairedStar) {
          pairedStar._popTimer = setTimeout(() => {
            pairedStar.classList.remove('is-star-pop');
          }, 160);
        }
      }
    };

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

    card.addEventListener('pointerdown', () => pressTogether(true));
    card.addEventListener('pointerup', () => pressTogether(false));
    card.addEventListener('pointerleave', () => pressTogether(false));
    card.addEventListener('pointercancel', () => pressTogether(false));

    card.addEventListener('click', () => {
      pressTogether(false);
      if (isLocked) {
        return;
      }
      openMemoryModal(mem);
    });
    grid.appendChild(card);
  });
}

/* ============================================================
   開啟回憶詳情彈窗，重播翻轉進場動畫
   ============================================================ */
function openMemoryModal(mem) {
  document.getElementById('modal-mem-title').textContent = mem.title;
  document.getElementById('modal-mem-date').textContent = mem.date;
  document.getElementById('modal-mem-desc').textContent = mem.desc;

  const modal = document.getElementById('memory-modal');
  modal.classList.remove('hidden');

  const flipCard = modal.querySelector('.flip-card-inner');
  if (flipCard) {
    // 清除舊動畫並強制 reflow，確保每次開啟都能重新播放 flipIn
    flipCard.style.animation = 'none';
    flipCard.offsetHeight;
    flipCard.style.animation = 'flipIn 0.7s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards';
  }
}
