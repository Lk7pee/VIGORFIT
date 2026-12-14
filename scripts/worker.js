const prefix = 'vigor-fit:' + self.registration.scope + ':'
const key = prefix + '__REVISION__'
const assets = __ASSETS__
const index = new URL('index.html', self.registration.scope).href
const assetUrls = new Set(assets.map((file) => new URL(file, self.registration.scope).href))

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(key)
    await cache.addAll(assets.map((url) => new Request(url, { cache: 'reload' })))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter((name) => name.startsWith(prefix) && name !== key)
      .map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  if (request.mode === 'navigate') {
    event.respondWith(caches.open(key).then(async (cache) => await cache.match(index) ?? fetch(request)))
  } else if (assetUrls.has(request.url)) {
    event.respondWith(caches.open(key).then(async (cache) => await cache.match(request) ?? fetch(request)))
  }
})
