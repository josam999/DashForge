/* DashForge offline shell: the editor keeps working without a network. */
const CACHE = 'dashforge-v8';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './js/app.js',
  './js/parse.js',
  './js/charts.js',
  './js/insights.js',
  './vendor/fflate.min.js',
  './samples/sample-sales.xlsx',
  './manifest.webmanifest',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin !== location.origin) return;
  /* network first, cache as the fallback: cache-first kept a returning visitor
     on whatever shell they first downloaded until the cache name was bumped by
     hand, so a deploy that forgot the bump never reached them. Offline still
     works, it just answers from the cache when the network does not. */
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(e.request).then((hit) => hit || caches.match('./index.html'))),
  );
});
