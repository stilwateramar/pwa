/* Nourish service worker — network-first for the app shell (so updates show
   when online), cache fallback for offline. API calls are never cached. */
const CACHE = 'stilwater-vegan-v9';
const ASSETS = ['/', '/index.html', '/styles.css', '/app.js', '/i18n.js', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/stilwater-logo.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return; // POST/API → straight to network
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // cross-origin (fonts, youtube) → browser default
  if (url.pathname.startsWith('/api/')) return; // dynamic API → network only

  e.respondWith(
    // `cache: 'reload'` bypasses the browser HTTP cache so we always get the
    // freshest shell from the network (the installed PWA auto-updates).
    fetch(request, { cache: 'reload' })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(request, copy));
        return res;
      })
      .catch(() => caches.match(request).then((c) => c || caches.match('/')))
  );
});
