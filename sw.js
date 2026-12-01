// 台股交易計算機 — Service Worker
//
// 策略:同源 GET 才攔截
//   - 頁面導覽 (navigate):network-first,逾時、離線或伺服器錯誤 (404 / 5xx) 才退回快取
//       → 線上一律拿到最新 index.html,才會載入新版 app.js 並註冊新版 SW
//       (舊版 cache-first 會讓舊 index.html → 舊 app.js → 註冊同一個舊 SW,永遠卡在舊版)
//   - 其他靜態資源:cache-first (URL 帶 ?v= 版本號,換版即換 URL)
//   - 只快取本工具自己的檔案 (下方清單 + 首頁);tests.html、截圖等其他檔案照常連網,不佔快取
//   - 維持「零外部請求」承諾:跨域 URL 直接跳過,不做任何攔截或代理
//
// 版本失效:
//   - 註冊時帶 ?v=X.Y.Z query (app.js 的 navigator.serviceWorker.register)
//   - 改 APP_VERSION 即視為新 SW,安裝時一次下載全部核心檔案 (略過瀏覽器 HTTP 快取),
//     全部成功才接管,並刪除本工具的舊版快取
//   - 只刪 twstock-calc- 開頭的快取:github.io 同一個網域下的其他專案共用 CacheStorage,不能誤刪
//
// 開發注意:
//   - SW 不能跑在 file:// 協議 — 必須 http server 或 https
//   - 若改了快取清單但沒改版本,瀏覽器不會重新觸發 install
const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
const CACHE_PREFIX = 'twstock-calc-';
const CACHE = CACHE_PREFIX + VERSION;
// 必須與 index.html 實際請求的 URL 完全一致 (含 ?v=),否則首次安裝後離線開啟會 cache miss
// 核心檔案:任一抓不到就整個安裝失敗 (沒有它們離線也開不起來,不如繼續用舊版)
const CORE_ASSETS = [
  './',
  './index.html',
  `./theme-init.js?v=${VERSION}`,
  `./styles.css?v=${VERSION}`,
  `./app.js?v=${VERSION}`,
];
// 選用檔案:個別快取,抓不到 (例如部署時漏傳圖示) 也不影響新版安裝
const OPTIONAL_ASSETS = [
  './manifest.json',
  './icons/icon-light.svg',
  './icons/apple-touch-icon.png',
  './icons/apple-touch-icon-dark.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];
// 行動網路不穩時,導覽請求最多等這麼久就先用快取顯示
const NAV_TIMEOUT_MS = 3000;

const abs = u => new URL(u, self.location.href).href;
const ASSET_URLS = new Set([...CORE_ASSETS, ...OPTIONAL_ASSETS].map(abs));
const PAGE_URL = abs('./');
// cache: 'reload':安裝時一律向伺服器拿最新檔案,不用瀏覽器 HTTP 快取裡的舊檔
// (GitHub Pages 會讓瀏覽器快取 10 分鐘,剛部署完安裝新版時可能拿到舊檔,存進新版快取)
const fresh = u => new Request(u, { cache: 'reload' });

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(CORE_ASSETS.map(fresh)).then(() =>
        Promise.all(OPTIONAL_ASSETS.map(u => c.add(fresh(u)).catch(() => {})))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// 只快取成功的同源回應;配額滿 / 私密模式等失敗無聲略過,不影響回應
function putInCache(key, resp) {
  if (resp.ok && resp.type === 'basic') {
    const clone = resp.clone();
    caches.open(CACHE).then(c => c.put(key, clone)).catch(() => {});
  }
  return resp;
}

// 本工具的首頁:'./'、'./index.html' (忽略 ?utm=… 之類的網址參數)
function isAppPage(url) {
  const u = new URL(url);
  u.search = '';
  u.hash = '';
  return u.href === PAGE_URL || u.href === abs('./index.html');
}

// 導覽請求的離線備援:./ (每次線上開啟都會更新) → index.html (安裝時存的)
function cachedPage() {
  return caches.match(PAGE_URL).then(r => r || caches.match(abs('./index.html')));
}

function networkFirst(req) {
  // 首頁一律存成同一份 ('./'),不會因為網址帶不同參數而存出好幾份
  const network = fetch(req).then(resp => {
    // 404 / 5xx 當成失敗,改用快取;轉址 (opaqueredirect,status 0) 照常交給瀏覽器處理,
    // 例如之後改用自訂網域時,已安裝的使用者仍會被導向新網址
    if (resp.status >= 400) throw new Error('HTTP ' + resp.status);
    return putInCache(PAGE_URL, resp);
  });
  network.catch(() => {});  // 已改用快取回應時,避免網路失敗變成 unhandled rejection
  // 逾時:有快取就先用快取;沒快取就繼續等網路
  const timeout = new Promise(res => setTimeout(res, NAV_TIMEOUT_MS)).then(() => cachedPage());
  return Promise.race([network, timeout])
    .then(r => r || network)
    .catch(() => cachedPage().then(r => r || fetch(req).catch(() => Response.error())));
}

function cacheFirst(req) {
  return caches.match(req).then(cached => {
    if (cached) return cached;
    const resp = fetch(req);
    // 只把本工具自己的檔案寫入快取 (例如安裝時沒抓到的選用圖示)
    return ASSET_URLS.has(req.url) ? resp.then(r => putInCache(req, r)) : resp;
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // 維持零外部請求承諾:跨域不攔截、不代理
  if (new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // 只接管本工具的首頁;同網域的其他頁面 (tests.html 等) 照常連網
    if (isAppPage(req.url)) e.respondWith(networkFirst(req));
    return;
  }
  e.respondWith(cacheFirst(req));
});
