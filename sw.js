/* 単語カード Service Worker
   - 初回アクセス時に、アプリの画面とプログラムをすべてキャッシュ → 以後オフラインで動く
   - 画面（HTML）は「キャッシュを先に表示 → 裏でネットから最新を取得」。次に開いたときに更新が反映されます
   - pdf.js などの大きいファイルはキャッシュ優先
   ファイルを大きく変えたときは VERSION を上げると、古いキャッシュが確実に入れ替わります */
const VERSION = 'v1.7.6';
const CACHE = 'tangocard-' + VERSION;
const ASSETS = [
  './',
  './index.html',
  './print-sheet.pdf',
  './planets.js',
  './manifest.webmanifest',
  './vendor/pdf.min.mjs',
  './vendor/pdf.worker.min.mjs',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('tangocard-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // 大きくて変わらないファイル：キャッシュ優先
  if (url.pathname.includes('/vendor/') || url.pathname.includes('/icons/')) {
    e.respondWith(caches.match(req).then(hit => hit || fetchAndCache(req)));
    return;
  }

  // 画面（ページ遷移）：キャッシュを先に返し、裏で更新
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req, { ignoreSearch: true }) || await cache.match('./index.html');
      const net = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || new Response('オフラインです', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })());
    return;
  }

  // そのほか：キャッシュを先に返し、裏で更新（stale-while-revalidate）
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetchAndCache(req, cache);
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  })());
});

async function fetchAndCache(req, cache) {
  cache = cache || await caches.open(CACHE);
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}
