const prefix = 'vigor-fit:' + self.registration.scope + ':'
const key = prefix + '__REVISION__'
const assets = __ASSETS__
const index = new URL('index.html', self.registration.scope).href
const assetUrls = new Set(assets.map((file) => new URL(file, self.registration.scope).href))
const lazyUrls = new Set(__LAZY__.map((file) => new URL(file, self.registration.scope).href))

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
    event.respondWith((async () => {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 4000)
      try {
        const response = await fetch(request, { cache: 'no-cache', signal: controller.signal })
        if (response.ok) return response
      } catch { /* The current app shell remains available offline. */ }
      finally { clearTimeout(timeout) }
      const cache = await caches.open(key)
      return await cache.match(index) ?? new Response('Vigor Fit indisponível offline.', { status: 503 })
    })())
  } else if (assetUrls.has(request.url)) {
    event.respondWith(caches.open(key).then(async (cache) => await cache.match(request) ?? fetch(request)))
  } else if (lazyUrls.has(request.url)) {
    event.respondWith((async () => {
      const cache = await caches.open(key).catch(() => undefined)
      const cached = await cache?.match(request)
      if (cached) return cached
      const response = await fetch(request)
      if (response.ok) await cache?.put(request, response.clone()).catch(() => undefined)
      return response
    })())
  }
})
