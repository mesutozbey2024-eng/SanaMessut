const CACHE_VERSION = 'v5';
const SHELL_CACHE = `sanamessut-shell-${CACHE_VERSION}`;
const RUNTIME_CACHE = `sanamessut-runtime-${CACHE_VERSION}`;
const SHELL_URLS = ['/', '/index.html', '/manifest.json', '/icons/icon-192.png', '/icons/icon-512.png'];
const DATA_PATHS = ['/auth/v1/', '/rest/v1/', '/functions/v1/', '/realtime/'];
const MAX_RUNTIME_ENTRIES = 500;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      const indexResponse = await fetch('/index.html', { cache: 'reload' });
      await cache.put('/index.html', indexResponse.clone());
      await Promise.allSettled(SHELL_URLS.filter((url) => url !== '/index.html').map((url) => cache.add(new Request(url, { cache: 'reload' }))));
      const html = await indexResponse.text();
      const assetUrls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
        .map((match) => match[1])
        .filter((url) => url.startsWith('/') && !url.startsWith('//'));
      await Promise.allSettled(assetUrls.map(async (url) => {
        const response = await fetch(url, { cache: 'reload' });
        if (response.ok) await cache.put(url, response);
      }));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const currentShell = await caches.open(SHELL_CACHE);
      const keys = await caches.keys();
      for (const key of keys) {
        if (!key.startsWith('sanamessut-') || key === SHELL_CACHE || key === RUNTIME_CACHE) continue;
        const oldCache = await caches.open(key);
        const entries = await oldCache.keys();
        await Promise.all(entries.map(async (request) => {
          if (!(await currentShell.match(request))) {
            const response = await oldCache.match(request);
            if (response) await currentShell.put(request, response);
          }
        }));
        await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

async function trimRuntimeCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_RUNTIME_ENTRIES) return;
  await Promise.all(keys.slice(0, keys.length - MAX_RUNTIME_ENTRIES).map((key) => cache.delete(key)));
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (DATA_PATHS.some((path) => url.pathname.startsWith(path))) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(SHELL_CACHE);
          await cache.put('/index.html', response.clone());
        }
        return response;
      } catch {
        const shell = await caches.open(SHELL_CACHE);
        return (await shell.match('/index.html')) || (await shell.match('/')) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const shell = await caches.open(SHELL_CACHE);
    const cachedShell = await shell.match(request);
    if (cachedShell) return cachedShell;
    const runtime = await caches.open(RUNTIME_CACHE);
    const cachedRuntime = await runtime.match(request);
    if (cachedRuntime) return cachedRuntime;
    try {
      const response = await fetch(request);
      if (response.ok && (url.origin === self.location.origin || response.type === 'cors')) {
        await runtime.put(request, response.clone());
        await trimRuntimeCache(runtime);
      }
      return response;
    } catch {
      return cachedRuntime || cachedShell || Response.error();
    }
  })());
});
