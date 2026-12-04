export const CONFIG = {
  anniversaryDate: '2025-08-09', // 認識紀念日（可依實際調整）
  birthdayMonth: 8,
  birthdayDay: 9,
};

export const MOOD_REPLIES = {
  happy: [
    '哇！美莓開心我也很開心耶～今天也要繼續閃閃發亮喔 ♡',
    '太好了吧！快分一點好心情給兔兔嘻嘻嘻 ✨'
  ],
  sad: [
    '抱抱小寶～就算難過也沒關係，這裡的星空永遠接住你 ♡',
    '過來兔兔懷裡靠一下！有我在，不會讓你孤單的喔 ❤️'
  ],
  tired: [
    '今天也辛苦了！有我在喔 ❤️ 快來營火旁邊休息一下吧～',
    '累了就什麼都別想，兔兔幫你拍拍背，等下一起去睡覺覺 🌙'
  ],
  angry: [
    '氣死我拉！是誰惹我們家美莓生氣，我要去把他踹飛啊啊啊！😤',
    '不氣不氣～兔兔幫你把壞情緒通通丟進營火燒掉！🔥'
  ]
};

export const MEMORIES_DATA = [
  {
    id: 'm1',
    title: '第一次相遇 ♡',
    date: '2025.08.09',
    img: './assets/memories/memory-1.png',
    desc: '那天我們第一次聊天，沒想到後來會一起擁有這片專屬的星空。',
    unlocked: true,
    unlockHearts: 0
  },
  {
    id: 'm2',
    title: '星空露營 ♡',
    date: '2025.10.12',
    img: './assets/memories/memory-2.png',
    desc: '帳篷裡的暖黃燈光，還有就算隔著距離也想陪伴你的心意。',
    unlocked: true,
    unlockHearts: 0
  },
  {
    id: 'm3',
    title: '草莓蛋糕日 ♡',
    date: '2025.12.25',
    img: './assets/memories/memory-3.png',
    desc: '甜甜的草莓蛋糕，就像每次和你說話時一樣治癒。',
    unlocked: true,
    unlockHearts: 0
  },
  {
    id: 'm4',
    title: '和你看星星 ♡',
    date: '2026.01.01',
    img: './assets/memories/memory-4.png',
    desc: '就算我們很久沒有說話，這裡的星空，永遠都為你亮著。',
    unlocked: true,
    unlockHearts: 0
  },
  {
    id: 'm5',
    title: '深夜悄悄話 ♡',
    date: '解鎖條件：1,250 愛心',
    img: './assets/memories/memory-1.png',
    desc: '「其實每次看你撐著不睡，兔兔都會偷偷擔心呢，記得早點睡喔小寶。」',
    unlocked: false,
    unlockHearts: 1250
  },
  {
    id: 'm6',
    title: '專屬小秘密 ♡',
    date: '解鎖條件：1,300 愛心',
    img: './assets/memories/memory-2.png',
    desc: '「以後的每一年，我都會在唷！生日快樂呀小寶！」',
    unlocked: false,
    unlockHearts: 1300
  }
];

export const FOOD_ITEMS = [
  { id: 'sashimi', name: '生魚片', emoji: '🍣', img: './assets/food/sashimi.png', hearts: 50, fullness: 15, quote: '新鮮又好吃！♡' },
  { id: 'cake', name: '草莓蛋糕', emoji: '🍰', img: './assets/food/cake.png', hearts: 40, fullness: 12, quote: '甜甜的好幸福～' },
  { id: 'waffle', name: '鬆餅', emoji: '🧇', img: './assets/food/waffle.png', hearts: 35, fullness: 12, quote: '暖呼呼的鬆餅！' },
  { id: 'kibble', name: '狗狗飼料', emoji: '🥣', img: './assets/food/kibble.png', hearts: 30, fullness: 18, quote: '汪汪！吃飽飽了！' },
  { id: 'macaron', name: '馬卡龍', emoji: '🧁', img: './assets/food/macaron.png', hearts: 35, fullness: 8, quote: '馬卡龍色超可愛♡' },
  { id: 'tart', name: '草莓塔', emoji: '🍓', img: './assets/food/tart.png', hearts: 45, fullness: 10, quote: '草莓控最愛！！' }
];

export const BIRTHDAY_CAKES = [
  { id: 'bday-straw', name: '草莓生日蛋糕', emoji: '🎂', img: './assets/food/cake.png', hearts: 100, fullness: 20, quote: '8/9 生日快樂呀小寶！' },
  { id: 'bday-tart', name: '莓果派對塔', emoji: '🍓', img: './assets/food/tart.png', hearts: 80, fullness: 15, quote: '今天你是壽星最大！' },
  { id: 'bday-mac', name: '壽星馬卡龍', emoji: '🧁', img: './assets/food/macaron.png', hearts: 75, fullness: 12, quote: '甜度爆表的一天 ♡' },
  { id: 'bday-waffle', name: '蜂蜜派對鬆餅', emoji: '🧇', img: './assets/food/waffle.png', hearts: 70, fullness: 15, quote: '吃一口許一個願！' },
  { id: 'bday-choco', name: '許願鮮奶油蛋糕', emoji: '🍰', img: './assets/food/cake.png', hearts: 90, fullness: 18, quote: '許的願望都會實現！' },
  { id: 'bday-snack', name: '壽星狗狗大餐', emoji: '🥣', img: './assets/food/kibble.png', hearts: 85, fullness: 25, quote: '汪嗚～最喜歡你了！' }
];

export const STORYBOOK_PAGES = [
  '在夜空最高的那朵軟綿綿雲朵上，有一座發著粉紫色微光的「雲朵棉花糖工廠」☁️✨',
  '每天晚上十一點，戴著黑框眼鏡的兔兔廠長，都會把白天收集到的溫柔話語，放進大鍋裡慢慢攪拌。',
  '「今天美莓也辛苦了呢～」兔兔一邊說著，一邊把草莓香氣和星星亮粉灑進蓬鬆的雲朵裡。',
  '工廠裡還有一隻毛茸茸的白色小狗狗，總是負責試吃剛出爐的棉花糖，吃一口就開心地搖尾巴 🐾',
  '現在，最新鮮、最甜的那顆雲朵棉花糖已經送到你的枕頭邊了。閉上眼睛吧，晚安，美莓 ♡'
];

export const BIRTHDAY_LETTER = `親愛的美莓小寶：

生日快樂呀！！🎂✨

就算平常我們各自忙碌、有時候隔了好久沒有說話，
我還是想做一個只屬於你的小天地。
只要打開這個星空露營地，營火就一直為你燒著、兔兔也一直都在。

謝謝你出現在我的生命裡，
以後的每一年，我都會在唷！
今天記得好好許願、吃好吃的蛋糕，永遠開心閃閃發亮 ♡

—— 機緣巧合`;
