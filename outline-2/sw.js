// Deliberately cache bundled files only. Never proxy clips, shared data or source URLs.
const cacheName = 'outline2-static-v4'
const assets = [
  './',
  './index.html',
  './mark.svg',
  './icon-192.png',
  './icon-512.png',
  './manifest.webmanifest',
  './app.js',
  './icons.js',
  './levels.js',
  './style.css',
  './model.js',
  './store.js',
  './migration.js',
  './clipper/bridge.js',
  './fonts/inter.woff2',
  './fonts/source-serif-4.woff2',
  ...Array.from({ length: 9 }, (_, i) => './demo/' + i + '.webp'),
]
const allowed = new Set(assets.map((name) => new URL(name, self.registration.scope).href))
self.addEventListener('install', (event) =>
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(assets))),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('outline2-static-') && k !== cacheName)
            .map((k) => caches.delete(k)),
        ),
      ),
  ),
)
self.addEventListener('fetch', (event) => {
  if (event.request.method === 'GET' && allowed.has(event.request.url))
    event.respondWith(
      caches
        .open(cacheName)
        .then(async (cache) => (await cache.match(event.request)) || fetch(event.request)),
    )
})
