export const CONFIG = {
  anniversaryDate: '2025-03-03', // 認識紀念日（可依實際調整）
  birthdayMonth: 8,
  birthdayDay: 9,
};

export const MEMORIES_DATA = [
  {
    id: 'm1',
    title: '第一次相遇 ♡',
    date: '2023/03/03',
    img: './assets/web/02_memoir/Photo1.png',
    desc: '在茫茫人海中遇見彼此，沒想到後來會一起擁有這片專屬的星空。',
    unlocked: true,
    unlockHearts: 0
  },
  {
    id: 'm2',
    title: '加好友成功 ♡',
    date: '2025/03/03',
    img: './assets/web/02_memoir/Photo2.png',
    desc: '按下加好友的那一刻，我們的日常故事也正式展開啦。',
    unlocked: true,
    unlockHearts: 0
  },
  {
    id: 'm3',
    title: '聊不停的夜晚 ♡',
    date: '2025/03/04',
    img: './assets/web/02_memoir/Photo3.png',
    desc: '一句又一句的分享與笑聲，把平凡的日子變得好溫暖。',
    unlocked: true,
    unlockHearts: 0
  },
  {
    id: 'm4',
    title: '一起玩戰棋 ♡',
    date: '2025/03/11',
    img: './assets/web/02_memoir/Photo4.png',
    desc: '並肩作戰、互相加油的快樂時光，永遠都記得。',
    unlocked: true,
    unlockHearts: 0
  },
  {
    id: 'm5',
    title: '深夜悄悄話 ♡',
    date: '解鎖條件：1,250 愛心',
    img: './assets/web/05_sleep/Story cover.png',
    desc: '「其實每次看你撐著不睡，兔兔都會偷偷擔心呢，記得早點睡喔小寶。」',
    unlocked: false,
    unlockHearts: 1250
  },
  {
    id: 'm6',
    title: '專屬小秘密 ♡',
    date: '解鎖條件：1,300 愛心',
    img: './assets/web/00_loading/Icon.png',
    desc: '「以後的每一年，我都會在唷！生日快樂呀小寶！」',
    unlocked: false,
    unlockHearts: 1300
  }
];

export const FOOD_ITEMS = [
  {
    id: 'cake',
    name: '草莓蛋糕',
    emoji: '🍰',
    img: './assets/web/04_meal/Strawberry cake.png',
    actionImg: './assets/web/06_general/Action/04_meal/Strawberry cake.png',
    hearts: 40,
    fullness: 12,
    quote: '甜甜的草莓\n好幸福呀！♡',
    btn: { left: '2.23%', top: '21.59%' },
    icon: { left: '-1.18%', top: '19.63%', width: '21.79%', height: '8.86%' }
  },
  {
    id: 'tiramisu',
    name: '提拉米蘇',
    emoji: '🍫',
    img: './assets/web/04_meal/Tiramisu.png',
    actionImg: './assets/web/06_general/Action/04_meal/Tiramisu.png',
    hearts: 45,
    fullness: 14,
    quote: '濃郁又幸福\n超好吃！♡',
    btn: { left: '18.79%', top: '21.24%' },
    icon: { left: '18.54%', top: '19.89%', width: '16.03%', height: '7.41%' }
  },
  {
    id: 'pudding',
    name: '焦糖布丁',
    emoji: '🍮',
    img: './assets/web/04_meal/Caramel pudding.png',
    actionImg: './assets/web/06_general/Action/04_meal/Caramel pudding.png',
    hearts: 35,
    fullness: 10,
    quote: 'ㄉㄨㄞㄉㄨㄞ\n好好吃喔！',
    btn: { left: '35.65%', top: '20.95%' },
    icon: { left: '37.43%', top: '20.62%', width: '12.82%', height: '5.92%' }
  },
  {
    id: 'cappuccino',
    name: '卡布奇諾',
    emoji: '☕',
    img: './assets/web/04_meal/Cappuccino.png',
    actionImg: './assets/web/06_general/Action/04_meal/Cappuccino.png',
    hearts: 30,
    fullness: 8,
    quote: '暖呼呼的\n好舒服呀～',
    btn: { left: '3.71%', top: '29.21%' },
    icon: { left: '4.94%', top: '28.43%', width: '13.35%', height: '6.17%' }
  },
  {
    id: 'honeymilk',
    name: '蜂蜜牛奶',
    emoji: '🥛',
    img: './assets/web/04_meal/Honey milk.png',
    actionImg: './assets/web/06_general/Action/04_meal/Honey milk.png',
    hearts: 40,
    fullness: 12,
    quote: '香香甜甜的\n牛奶好好喝♡',
    btn: { left: '20.33%', top: '28.62%' },
    icon: { left: '21.35%', top: '28.17%', width: '13.03%', height: '6.02%' }
  },
  {
    id: 'water',
    name: '純淨水',
    emoji: '💧',
    img: './assets/web/04_meal/Water.png',
    actionImg: './assets/web/06_general/Action/04_meal/Water.png',
    hearts: 20,
    fullness: 6,
    quote: '咕嚕咕嚕～\n好解渴呀！',
    btn: { left: '36.88%', top: '28.14%' },
    icon: { left: '37.80%', top: '27.20%', width: '13.88%', height: '6.41%' }
  }
];

export const BIRTHDAY_CAKES = [
  {
    id: 'bday-straw',
    name: '草莓生日蛋糕',
    emoji: '🎂',
    img: './assets/web/04_meal/Strawberry cake.png',
    actionImg: './assets/web/06_general/Action/04_meal/Strawberry cake.png',
    hearts: 100,
    fullness: 20,
    quote: '8/9生日快樂\n呀小寶！♡'
  },
  {
    id: 'bday-tart',
    name: '莓果派對塔',
    emoji: '🍓',
    img: './assets/web/04_meal/Tiramisu.png',
    actionImg: './assets/web/06_general/Action/04_meal/Tiramisu.png',
    hearts: 80,
    fullness: 15,
    quote: '今天你是\n壽星最大！'
  },
  {
    id: 'bday-mac',
    name: '壽星馬卡龍',
    emoji: '🧁',
    img: './assets/web/04_meal/Caramel pudding.png',
    actionImg: './assets/web/06_general/Action/04_meal/Caramel pudding.png',
    hearts: 75,
    fullness: 12,
    quote: '甜度爆表的\n幸福一天 ♡'
  },
  {
    id: 'bday-waffle',
    name: '蜂蜜派對鬆餅',
    emoji: '🧇',
    img: './assets/web/04_meal/Cappuccino.png',
    actionImg: './assets/web/06_general/Action/04_meal/Cappuccino.png',
    hearts: 70,
    fullness: 15,
    quote: '吃一口許個\n願望吧！♡'
  },
  {
    id: 'bday-choco',
    name: '許願鮮奶油蛋糕',
    emoji: '🍰',
    img: './assets/web/04_meal/Honey milk.png',
    actionImg: './assets/web/06_general/Action/04_meal/Honey milk.png',
    hearts: 90,
    fullness: 18,
    quote: '許的願望\n都會實現！'
  },
  {
    id: 'bday-snack',
    name: '壽星狗狗大餐',
    emoji: '🥣',
    img: './assets/web/04_meal/Water.png',
    actionImg: './assets/web/06_general/Action/04_meal/Water.png',
    hearts: 85,
    fullness: 25,
    quote: '汪嗚～\n最喜歡你了！'
  }
];

export const STORYBOOK_PAGES = [
  '美莓，當你點開這個錄音的時候，代表你又失眠拉。要放輕鬆哦小寶！我要開始表演拉！',
  '嘟嘟嘟嘟嘟',
  '美莓，你現在飄到了一個很高很高的天空上哦。',
  '天空上有好多好多白色的雲朵。美莓你知道嘛？這些雲朵其實是一個巨大的『棉花糖工廠』！它們每天的工作呢，就是用來吸收世界上所有不開心的情緒，然後把它們通通變成甜甜的棉花糖嘿嘿嘿。',
  '你跳上了一朵最大的雲，這朵雲軟綿綿噠，像一張超級舒服的大床。你躺下來，雲朵把你穩穩地托住。',
  '這時候呢，旁邊有一朵小雲，它慢慢地飄了過來，遞給你一顆剛做好的草莓棉花糖。你咬了一口，甜甜噠！超級好吃！',
  '這個工廠的廠長是一隻胖胖的、毛茸茸的大白熊哦！這個時候大白熊蹦蹦蹦的朝著你走了過來，用牠厚厚的手掌拍了拍你的頭，說：『今天工廠的訂單都做完拉，你也該關機休息了呀。』隨後大白熊幫你蓋上了一層厚厚的大棉被，在耳邊和你說乖乖閉上眼睛呀！晚安，要做個好夢哦！」'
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