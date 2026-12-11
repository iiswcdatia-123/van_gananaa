// =============================================================
// VanGananaa — service worker (offline use)
// • The whole app (index.html with the species lists and Excel writer, icons) is saved on the
//   phone the first time it opens. After that it opens and works without internet.
// • When online, the page is fetched fresh (falls back to the saved copy after 4 s).
//   A changed version is installed in the background; the app then shows "Update now".
// • Field records are kept in the phone's browser storage, not here, so updates never touch them.
// • Requests to Google (usage count, Drive backup, sign-in) are not intercepted.
// =============================================================
const VERSION = '6e8647b3c9';
const APP = 'vg-app-' + VERSION;
const PRECACHE = ['./', 'index.html', 'config.js', 'manifest.json', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP).then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('vg-app-') && k !== APP) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

const timeout = (ms) => new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // Google, terrain-elevation service etc. go straight to the network

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(APP);
      const saved = (await c.match('index.html')) || (await c.match('./'));
      try {
        const r = await Promise.race([fetch(req), timeout(4000)]);
        if (r && r.ok) { c.put('index.html', r.clone()); return r; }
        return saved || r;
      } catch (err) {
        return saved || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.endsWith('/config.js')) { // settings file: always the newest when online
    e.respondWith((async () => {
      const c = await caches.open(APP);
      try { const r = await Promise.race([fetch(req, { cache: 'no-cache' }), timeout(4000)]); if (r && r.ok) { c.put('config.js', r.clone()); return r; } } catch (err) { /* offline */ }
      return (await c.match('config.js')) || new Response('', { headers: { 'Content-Type': 'text/javascript' } });
    })());
    return;
  }

  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(APP).then((c) => c.put(req, copy)); }
    return r;
  })));
});
