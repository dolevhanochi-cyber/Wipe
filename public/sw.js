// Bump CACHE when the exported shell changes. The file bytes have to change
// or an installed worker keeps the previous copy and never runs this one.
const CACHE = 'wipe-shell-v66b';
// Filled after export by scripts/precache-manifest.mjs. Every /_expo/static file.
const PRECACHE = [];

async function cacheShell(cache) {
  const urls = new Set(['/', '/index.html', ...PRECACHE]);
  let shellStored = false;
  try {
    const response = await fetch(new Request('/', { cache: 'reload' }));
    if (response.ok) {
      const html = await response.clone().text();
      await cache.put('/', response.clone());
      await cache.put('/index.html', response.clone());
      shellStored = true;
      for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
        const raw = match[1];
        if (!raw || raw.startsWith('data:') || raw.startsWith('http:') || raw.startsWith('https:') || raw.startsWith('//')) {
          continue;
        }
        let path = raw.split('?')[0].split('#')[0];
        if (!path.startsWith('/')) path = `/${path}`;
        if (path !== '/sw.js') urls.add(path);
      }
    }
  } catch {
    // The manifest list is still cached below.
  }
  for (const path of urls) {
    if (shellStored && (path === '/' || path === '/index.html')) continue;
    try {
      const asset = await fetch(new Request(path, { cache: 'reload' }));
      if (asset.ok) await cache.put(path, asset);
    } catch {
      // One missing file does not drop the rest of the shell.
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cacheShell(cache);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
      const cache = await caches.open(CACHE);
      await cacheShell(cache);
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
