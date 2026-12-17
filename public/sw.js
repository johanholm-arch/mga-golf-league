// Service worker for the home screen app. Network first, always: when online, every file comes fresh
// from the server, so an update reaches everyone straight away. The last copy of each file is kept
// only so the app still opens without a connection (it then shows "You're offline").
// League data (/api/...) is never stored here.
const CACHE = 'league-app-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

const mine = u => u.origin === self.location.origin && !u.pathname.startsWith('/api/');

// The page sends the files it loaded before this worker was running, so they are kept too.
self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.type !== 'keep' || !Array.isArray(d.urls)) return;
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(d.urls.map(x => new URL(x, self.location.origin)).filter(mine).map(u => c.add(u.pathname === '/index.html' ? '/' : u.pathname + u.search).catch(() => {})))));
});

const OFFLINE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Offline</title>
<style>body{font:18px/1.5 system-ui,-apple-system,sans-serif;margin:0;padding:40px 24px;background:#F4F6F2;color:#16211A;text-align:center}button{font:inherit;font-weight:700;padding:12px 24px;border-radius:12px;border:0;background:#2E7D32;color:#fff}</style></head>
<body><h1>You're offline</h1><p>The league needs an internet connection. Check your Wi-Fi or mobile data, then try again.</p><button onclick="location.reload()">Try again</button></body></html>`;

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || !mine(u)) return;
  const nav = r.mode === 'navigate', key = nav ? '/' : r;
  e.respondWith((async () => {
    try {
      const res = await fetch(r);
      if (res.ok && res.type === 'basic' && (!nav || u.pathname === '/' || u.pathname === '/index.html')) {
        const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)).catch(() => {});
      }
      return res;
    } catch (err) {
      const hit = await caches.match(key, { ignoreSearch: nav });
      if (hit) return hit;
      if (nav) return new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      throw err;
    }
  })());
});
