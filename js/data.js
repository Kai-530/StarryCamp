export const CONFIG = {
  anniversaryDate: '2025-03-03', // 認識紀念日（可依實際調整）
  birthdayMonth: 8,
  birthdayDay: 9,
};

export const MEMORIES_DATA = [
  {
    id: 1,
    title: '1.小小雙人戰棋',
    date: '2023/03/03', // 保留原本的日期欄位
    img: './assets/web/02_memoir/Photo1.webp',
    desc: `哦哦哦之前真的沒有想到會匹配到你耶
那個時候我朋友還跟我説
你可能是th哥他女朋友哈哈哈哈哈
就是你那個時候的隊友嘿嘿嘿
因為我們都不會唸他的名字就這麼叫他了
所以一開始才會以為你是女孩子
嗚嗚嗚嗚對不起
如果你想要截圖的話也可以跟我說哦
你們那個時候是第一名耶
我們是最後哈哈哈哈
但我只有載入遊戲的截圖 
沒有最後名次的哦`,
    unlocked: true,
    unlockHearts: 0,
  },
  {
    id: 2,
    title: '2.加到美莓好友拉',
    date: '2025/03/03',
    img: './assets/web/02_memoir/Photo2.webp',
    desc: `當初好像是早上出門前加你的
結果放學就看到你同意拉哈哈哈
好迅速好迅速
其實一開始會去加你是因為
那個時候你在鑽一待好久拉
每次都只差臨門一腳就要上去了
才會想要幫你墊一下
不希望你打的那麼辛苦嗚嗚嗚
結果被拒絕了哈哈哈哈哈
真是的真是的
美莓你太有骨氣拉`,
    unlocked: true,
    unlockHearts: 0,
  },
  {
    id: 3,
    title: '3.美莓回我了耶耶',
    date: '2025/03/04',
    img: './assets/web/02_memoir/Photo3.webp',
    desc: `我那個時候真的超奇怪的耶
哦不對不對 好像一直都很奇怪哦哈哈哈
原本想說偷偷密一下你 沒有回的話就算拉
結果你居然回我訊息了嗚嗚嗚
我直接狗叫啊啊啊啊啊啊
謝謝你那個時候沒有封鎖我呀
如果是別人的話一定會覺得
這是哪裡來的怪人哈哈哈哈哈
美莓你快點叫我哥們 
我也要當你的好哥們 嘿嘿嘿嘿`,
    unlocked: true,
    unlockHearts: 0,
  },
  {
    id: 4,
    title: '4.第一次和美莓玩！',
    date: '2025/03/11',
    img: './assets/web/02_memoir/Photo4.webp',
    desc: `激動的心 顫抖的手 嘻嘻嘻嘻嘻
我要忘光光拉 歷史有點久遠
趕快偷偷翻一下相簿嘿嘿嘿
美莓你那個時候好可惜哦
那個老男人差一隻就要三星了嗚嗚嗚
忘記他叫什麼名字拉 
不好意思哈哈哈哈哈 不要打我
美莓你那個柔伊下次輪換回來的時候
能不能叫我一下呀呀呀 我也想要換
還有還有！美莓你的=(((((要換掉了嘛
我看你掛好久了哦 你要開心一點呀！`,
    unlocked: true,
    unlockHearts: 0,
  },
];

export const FOOD_ITEMS = [
  {
    id: 'cake',
    name: '草莓蛋糕',
    emoji: '🍰',
    img: './assets/web/04_meal/Strawberry cake.webp',
    actionImg: './assets/web/06_general/Action/04_meal/Strawberry cake.webp',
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
    img: './assets/web/04_meal/Tiramisu.webp',
    actionImg: './assets/web/06_general/Action/04_meal/Tiramisu.webp',
    hearts: 25,
    fullness: 8,
    quote: '濃郁又幸福\n超好吃！♡',
    btn: { left: '18.79%', top: '21.24%' },
    icon: { left: '18.54%', top: '19.89%', width: '16.03%', height: '7.41%' }
  },
  {
    id: 'pudding',
    name: '焦糖布丁',
    emoji: '🍮',
    img: './assets/web/04_meal/Caramel pudding.webp',
    actionImg: './assets/web/06_general/Action/04_meal/Caramel pudding.webp',
    hearts: 30,
    fullness: 9,
    quote: 'ㄉㄨㄞㄉㄨㄞ\n好好吃喔！',
    btn: { left: '35.65%', top: '20.95%' },
    icon: { left: '37.43%', top: '20.62%', width: '12.82%', height: '5.92%' }
  },
  {
    id: 'cappuccino',
    name: '卡布奇諾',
    emoji: '☕',
    img: './assets/web/04_meal/Cappuccino.webp',
    actionImg: './assets/web/06_general/Action/04_meal/Cappuccino.webp',
    hearts: 20,
    fullness: 6,
    quote: '暖呼呼的\n好舒服呀～',
    btn: { left: '3.71%', top: '29.21%' },
    icon: { left: '4.94%', top: '28.43%', width: '13.35%', height: '6.17%' }
  },
  {
    id: 'honeymilk',
    name: '蜂蜜牛奶',
    emoji: '🥛',
    img: './assets/web/04_meal/Honey milk.webp',
    actionImg: './assets/web/06_general/Action/04_meal/Honey milk.webp',
    hearts: 35,
    fullness: 10,
    quote: '香香甜甜的\n牛奶好好喝♡',
    btn: { left: '20.33%', top: '28.62%' },
    icon: { left: '21.35%', top: '28.17%', width: '13.03%', height: '6.02%' }
  },
  {
    id: 'water',
    name: '燒心之水',
    emoji: '💧',
    img: './assets/web/04_meal/Water.webp',
    actionImg: './assets/web/06_general/Action/04_meal/Water.webp',
    hearts: 15,
    fullness: 5,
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
    img: './assets/web/04_meal/Strawberry cake.webp',
    actionImg: './assets/web/06_general/Action/04_meal/Strawberry cake.webp',
    hearts: 100,
    fullness: 20,
    quote: '8/9生日快樂\n呀小寶！♡'
  },
  {
    id: 'bday-tart',
    name: '莓果派對塔',
    emoji: '🍓',
    img: './assets/web/04_meal/Tiramisu.webp',
    actionImg: './assets/web/06_general/Action/04_meal/Tiramisu.webp',
    hearts: 80,
    fullness: 15,
    quote: '今天你是\n壽星最大！'
  },
  {
    id: 'bday-mac',
    name: '壽星馬卡龍',
    emoji: '🧁',
    img: './assets/web/04_meal/Caramel pudding.webp',
    actionImg: './assets/web/06_general/Action/04_meal/Caramel pudding.webp',
    hearts: 75,
    fullness: 12,
    quote: '甜度爆表的\n幸福一天 ♡'
  },
  {
    id: 'bday-waffle',
    name: '蜂蜜派對鬆餅',
    emoji: '🧇',
    img: './assets/web/04_meal/Cappuccino.webp',
    actionImg: './assets/web/06_general/Action/04_meal/Cappuccino.webp',
    hearts: 70,
    fullness: 15,
    quote: '吃一口許個\n願望吧！♡'
  },
  {
    id: 'bday-choco',
    name: '許願鮮奶油蛋糕',
    emoji: '🍰',
    img: './assets/web/04_meal/Honey milk.webp',
    actionImg: './assets/web/06_general/Action/04_meal/Honey milk.webp',
    hearts: 90,
    fullness: 18,
    quote: '許的願望\n都會實現！'
  },
  {
    id: 'bday-snack',
    name: '壽星狗狗大餐',
    emoji: '🥣',
    img: './assets/web/04_meal/Water.webp',
    actionImg: './assets/web/06_general/Action/04_meal/Water.webp',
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