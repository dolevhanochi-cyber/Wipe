// Bump CACHE when the exported shell changes. The file bytes have to change
// or an installed worker keeps the previous copy and never runs this one.
const CACHE = 'wipe-shell-v59';

async function cacheShell(cache) {
  try {
    const response = await fetch(new Request('/', { cache: 'reload' }));
    if (!response.ok) return null;
    const html = await response.clone().text();
    const keep = new Set(['/', '/index.html']);
    await cache.put('/', response.clone());
    await cache.put('/index.html', response.clone());
    for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const raw = match[1];
      if (!raw || raw.startsWith('data:') || raw.startsWith('http:') || raw.startsWith('https:') || raw.startsWith('//')) {
        continue;
      }
      let path = raw.split('?')[0].split('#')[0];
      if (!path.startsWith('/')) path = `/${path}`;
      if (keep.has(path) || path === '/sw.js') continue;
      try {
        const asset = await fetch(new Request(path, { cache: 'reload' }));
        if (!asset.ok) continue;
        keep.add(path);
        await cache.put(path, asset);
      } catch {
        // One missing chunk does not drop the shell already stored.
      }
    }
    return keep;
  } catch {
    return null;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
      const cache = await caches.open(CACHE);
      const keep = await cacheShell(cache);
      if (keep) {
        const stale = await cache.keys();
        await Promise.all(
          stale.map((request) => {
            const path = new URL(request.url).pathname;
            if (keep.has(path)) return Promise.resolve();
            return cache.delete(request);
          }),
        );
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && url.pathname !== '/sw.js') {
          const forRequest = response.clone();
          const alias = url.pathname === '/' || url.pathname === '/index.html' ? response.clone() : null;
          caches.open(CACHE).then((cache) => {
            cache.put(request, forRequest);
            if (alias) cache.put(url.pathname === '/' ? '/index.html' : '/', alias);
          });
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === 'navigate') {
          const shell = (await caches.match('/index.html')) || (await caches.match('/'));
          if (shell) return shell;
        }
        return new Response('Offline', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }),
  );
});
