// sw.js：
// PWA Service Worker（OneSignal 推播整合、版本化預載與清理、音訊 Range 離線切片與分流快取）

importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");

const CACHE_NAME = 'starry-camp-v39';
const OWNED_CACHE_PREFIX = 'starry-camp-';

// 專案內 assets 資料夾的所有素材。
const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./manifest-admin.json",
  "./manifest-user.json",
  "./manifest-tester.json",
  "./assets/audio/story.mp3?v=2",

  "./assets/icons/apple-touch-icon-v2.png",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",

  "./assets/web/00_loading/Icon.webp",
  "./assets/web/00_loading/Load decoration.webp",
  "./assets/web/00_loading/Load point.webp",
  "./assets/web/00_loading/Loading progress bar.webp",
  "./assets/web/00_loading/Loading progress.webp",
  "./assets/web/00_loading/Loading.webp",
  "./assets/web/00_loading/Sleep.webp",

  "./assets/web/01_campsite/Angry frame.webp",
  "./assets/web/01_campsite/Bell.webp",
  "./assets/web/01_campsite/Btn-read-all.webp",
  "./assets/web/01_campsite/Btn-view.webp",
  "./assets/web/01_campsite/Close-btn.webp",
  "./assets/web/01_campsite/Date frame.webp",
  "./assets/web/01_campsite/Diary.webp",
  "./assets/web/01_campsite/Emotional recycling station.webp",
  "./assets/web/01_campsite/Envelope-icon.webp",
  "./assets/web/01_campsite/Gps.webp",
  "./assets/web/01_campsite/Happy frame.webp",
  "./assets/web/01_campsite/Inbox-bg-no.webp",
  "./assets/web/01_campsite/Inbox-bg.webp",
  "./assets/web/01_campsite/Mail-read.webp",
  "./assets/web/01_campsite/Mail-unread.webp",
  "./assets/web/01_campsite/Mood-input frame.webp",
  "./assets/web/01_campsite/Pop.webp",
  "./assets/web/01_campsite/Rainy.webp",
  "./assets/web/01_campsite/Sad frame.webp",
  "./assets/web/01_campsite/Sunny.webp",
  "./assets/web/01_campsite/Time frame.webp",
  "./assets/web/01_campsite/Tired frame.webp",

  "./assets/web/02_memoir/Notebook.webp",
  "./assets/web/02_memoir/Photo1.webp",
  "./assets/web/02_memoir/Photo2.webp",
  "./assets/web/02_memoir/Photo3.webp",
  "./assets/web/02_memoir/Photo4.webp",
  "./assets/web/02_memoir/Polaroid photos.webp",
  "./assets/web/02_memoir/Stationery.webp",

  "./assets/web/03_chat/Dog's photo_ happy.webp",
  "./assets/web/03_chat/Garbage can.webp",
  "./assets/web/03_chat/Girl's _ head.webp",
  "./assets/web/03_chat/Girl's photo_ angry.webp",
  "./assets/web/03_chat/Girl's photo_ cry.webp",
  "./assets/web/03_chat/Girl's photo_ happy.webp",
  "./assets/web/03_chat/Girl's photo_ panic.webp",
  "./assets/web/03_chat/Girl's photo_ playful.webp",
  "./assets/web/03_chat/Girl's photo_ shy.webp",
  "./assets/web/03_chat/Girl's photo_ sleep.webp",
  "./assets/web/03_chat/Girl's photo_ so heartbreaking.webp",
  "./assets/web/03_chat/Girl's photo_ talk.webp",
  "./assets/web/03_chat/Message send button.webp",
  "./assets/web/03_chat/Message sending box.webp",

  "./assets/web/04_meal/Cappuccino.webp",
  "./assets/web/04_meal/Caramel pudding.webp",
  "./assets/web/04_meal/Food button.webp",
  "./assets/web/04_meal/Full frame.webp",
  "./assets/web/04_meal/Honey milk.webp",
  "./assets/web/04_meal/Hunger bar.webp",
  "./assets/web/04_meal/Hungry frame.webp",
  "./assets/web/04_meal/Meal frame.webp",
  "./assets/web/04_meal/Menu.webp",
  "./assets/web/04_meal/Satiety value_fullness.webp",
  "./assets/web/04_meal/Satiety value_hunger.webp",
  "./assets/web/04_meal/Strawberry cake.webp",
  "./assets/web/04_meal/Tiramisu.webp",
  "./assets/web/04_meal/Water.webp",

  "./assets/web/05_sleep/Campfire sound.webp",
  "./assets/web/05_sleep/Pause button.webp",
  "./assets/web/05_sleep/Play button.webp",
  "./assets/web/05_sleep/Play drag button.webp",
  "./assets/web/05_sleep/Playback progress bar.webp",
  "./assets/web/05_sleep/Playback progress.webp",
  "./assets/web/05_sleep/Rain sound.webp",
  "./assets/web/05_sleep/Read-book.webp",
  "./assets/web/05_sleep/Repeat playback button.webp",
  "./assets/web/05_sleep/Sleep frame.webp",
  "./assets/web/05_sleep/Story book.webp",
  "./assets/web/05_sleep/Story box.webp",
  "./assets/web/05_sleep/Story cover.webp",
  "./assets/web/05_sleep/Story frame.webp",
  "./assets/web/05_sleep/Waves sound.webp",
  "./assets/web/05_sleep/White noise.webp",

  "./assets/web/06_general/Action/00_loading/Action-gif.gif",
  "./assets/web/06_general/Action/01_campsite/Action-gif.gif",
  "./assets/web/06_general/Action/01_campsite/Action-gif2.gif",
  "./assets/web/06_general/Action/02_memoir/Action-gif.gif",
  "./assets/web/06_general/Action/04_meal/Cappuccino.webp",
  "./assets/web/06_general/Action/04_meal/Caramel pudding.webp",
  "./assets/web/06_general/Action/04_meal/Honey milk.webp",
  "./assets/web/06_general/Action/04_meal/Normal-eat.webp",
  "./assets/web/06_general/Action/04_meal/Normal.webp",
  "./assets/web/06_general/Action/04_meal/Strawberry cake.webp",
  "./assets/web/06_general/Action/04_meal/Tiramisu.webp",
  "./assets/web/06_general/Action/04_meal/Water.webp",

  "./assets/web/06_general/Decoration/Claw decoration.webp",
  "./assets/web/06_general/Decoration/Heart blank.webp",
  "./assets/web/06_general/Decoration/Heart filling.webp",
  "./assets/web/06_general/Decoration/Moon decoration.webp",
  "./assets/web/06_general/Decoration/Mouse.webp",
  "./assets/web/06_general/Decoration/Puppy review.webp",
  "./assets/web/06_general/Decoration/Settings.webp",
  "./assets/web/06_general/Decoration/Star decorations.webp",

  "./assets/web/06_general/Frame/Bubble-box3.webp",
  "./assets/web/06_general/Frame/Button.webp",
  "./assets/web/06_general/Frame/Delete.webp",
  "./assets/web/06_general/Frame/Delete2.webp",
  "./assets/web/06_general/Frame/Frame1.webp",
  "./assets/web/06_general/Frame/Frame2.webp",
  "./assets/web/06_general/Frame/Frame3.webp",
  "./assets/web/06_general/Frame/Frame4.webp",
  "./assets/web/06_general/Frame/Frame5.webp",
  "./assets/web/06_general/Frame/Heart frame.webp",
  "./assets/web/06_general/Frame/No.webp",
  "./assets/web/06_general/Frame/Yes.webp",

  "./assets/web/06_general/Guided/Campsite.webp",
  "./assets/web/06_general/Guided/Chat.webp",
  "./assets/web/06_general/Guided/Click status.webp",
  "./assets/web/06_general/Guided/Guided tour.webp",
  "./assets/web/06_general/Guided/Meal.webp",
  "./assets/web/06_general/Guided/Memoir.webp",
  "./assets/web/06_general/Guided/Sleep.webp",

  "./assets/web/06_general/Texture/Texture1.webp",
  "./assets/web/06_general/Texture/Texture3.webp",

  "./assets/web/background/00_loading.webp",
  "./assets/web/background/01_campsite.webp",
  "./assets/web/background/02_memoir.webp",
  "./assets/web/background/03_chat.webp",
  "./assets/web/background/04_meal.webp",
  "./assets/web/background/05_sleep.webp",
];

/* 安裝階段：開啟目前版本快取並容錯預載素材，完成後立即接管 */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        // 逐一快取，單一素材失敗不會讓整份素材清單全部失敗。
        const results = await Promise.allSettled(
          PRECACHE_ASSETS.map((asset) => cache.add(asset))
        );
        const failed = results
          .map((result, index) => result.status === 'rejected' ? PRECACHE_ASSETS[index] : null)
          .filter(Boolean);
        if (failed.length) {
          console.warn('[StarryCamp] 以下素材預載失敗，之後連線時仍會嘗試快取：', failed);
        }
      })
      .then(() => self.skipWaiting())
  );
});

/* 啟用階段：刪除同前綴的舊版快取，並接管既有分頁 */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(OWNED_CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

// 支援音訊 Range 請求：離線時從已快取的完整 MP3 切出瀏覽器要求的片段。
async function matchCachedRequest(request) {
  const cached = await caches.match(request.url);
  if (!cached) return undefined;

  const rangeHeader = request.headers.get('range');
  if (!rangeHeader) return cached;

  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return cached;

  const fullBuffer = await cached.arrayBuffer();
  const total = fullBuffer.byteLength;
  let start;
  let end;

  // 處理後綴範圍（如 bytes=-500）與一般起訖範圍
  if (match[1] === '') {
    const suffixLength = Number(match[2]);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
    }
    start = Math.max(0, total - suffixLength);
    end = total - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? total - 1 : Math.min(Number(match[2]), total - 1);
  }

  if (!Number.isFinite(start) || start < 0 || start >= total || end < start) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
  }

  const headers = new Headers(cached.headers);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Range', `bytes ${start}-${end}/${total}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(fullBuffer.slice(start, end + 1), {
    status: 206,
    statusText: 'Partial Content',
    headers
  });
}

/* 請求攔截：僅處理同源 GET；導航與 CSS/JS 走 network-first，媒體素材走 cache-first */
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 導航請求：network-first，失敗回 cache 或 index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        const fallback = await caches.match('./index.html');
        if (fallback) return fallback;
        return new Response('目前離線中，請稍後再連線哦', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })
    );
    return;
  }

  const isCodeOrStyle = /\.(?:css|js)$/i.test(url.pathname);
  const isMediaOrAsset =
    url.pathname.startsWith('/StarryCamp/assets/') ||
    /\.(?:webp|png|jpe?g|gif|svg|ico|woff2?|ttf|otf|mp3|m4a|ogg|wav)$/i.test(url.pathname);

  // CSS / JS：network-first，改版會拿到新版，失敗才回 cache
  if (isCodeOrStyle) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request.url, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // 圖片、GIF、SVG、字型、音訊：cache-first，素材沒變就不重新下載
  if (isMediaOrAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return matchCachedRequest(request);
        return fetch(request).then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request.url, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // 其他：network-first，失敗才回 cache
  event.respondWith(
    fetch(request).catch(() => caches.match(request))
  );
});
