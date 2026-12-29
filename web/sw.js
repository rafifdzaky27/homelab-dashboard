// Keeps the page on the device, so that it opens at once however slow the way to the server is.
// Only the installed copy uses this file, see the end of js/app.js.
//
// The page itself comes from the device, and a newer version is fetched for the next visit. Numbers
// always come from the server; the last ones are kept only to have something to show meanwhile.
const CACHE = 'homelab';
const VERSIONED = /\/v-[0-9a-f]+\//;

async function update() {
  const cache = await caches.open(CACHE);
  const answer = await fetch('/', { cache: 'no-cache' });
  if (!answer.ok) return;
  const html = await answer.clone().text();
  if (html === await (await cache.match('/'))?.text()) return;
  const files = [...new Set([...html.matchAll(/(?:href|src)="(v-[0-9a-f]+\/[^"]+)"/g)].map((m) => `/${m[1]}`))];
  // The new page counts only once all its files are here. A failed download leaves the old one.
  await cache.addAll(files);
  await cache.put('/', answer);
  const version = files[0]?.match(VERSIONED)[0];
  for (const { url } of await cache.keys()) if (VERSIONED.test(url) && !url.includes(version)) await cache.delete(url);
}

async function keep(request) {
  const answer = await fetch(request);
  if (answer.ok) await (await caches.open(CACHE)).put(request, answer.clone());
  return answer;
}

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(update()); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname === '/' && !url.search) {
    e.waitUntil(update().catch(() => {}));
    e.respondWith(caches.match('/').then((page) => page ?? fetch(request)));
  } else if (VERSIONED.test(url.pathname)) {
    e.respondWith(caches.match(request).then((file) => file ?? keep(request)));
  } else if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(request).then((file) => {
      const fresh = keep(request);
      if (!file) return fresh;
      e.waitUntil(fresh.catch(() => {}));
      return file;
    }));
  } else if (url.pathname === '/data.json') {
    e.respondWith(keep(request));
  }
});
