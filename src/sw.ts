/// <reference lib="webworker" />
import { precacheAndRoute, createHandlerBoundToURL, cleanupOutdatedCaches } from 'workbox-precaching'
import { registerRoute, NavigationRoute } from 'workbox-routing'
import { CacheFirst } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'

declare const self: ServiceWorkerGlobalScope

self.skipWaiting()
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

// Files shared to the app from other apps (e.g. WhatsApp) arrive here.
self.addEventListener('fetch', (event: FetchEvent) => {
  const url = new URL(event.request.url)
  if (event.request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith((async () => {
      const form = await event.request.formData()
      const cache = await caches.open('mx-share')
      for (const k of await cache.keys()) await cache.delete(k)
      let i = 0
      for (const f of form.getAll('files')) {
        if (!(f instanceof File)) continue
        await cache.put(`/shared/${i++}`, new Response(f, { headers: { 'Content-Type': f.type, 'X-Name': encodeURIComponent(f.name) } }))
      }
      return Response.redirect('/share', 303)
    })())
  }
})

// App pages work offline.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }))

// Heavy engines and AI models: download once, then reuse offline.
registerRoute(
  ({ url, request }) =>
    url.pathname.startsWith('/assets/') || url.pathname.startsWith('/engines/') ||
    /(^|\.)(jsdelivr\.net|huggingface\.co|hf\.co|unpkg\.com|staticimgly\.com|tessdata\.projectnaptha\.com)$/.test(url.hostname) ||
    request.destination === 'worker',
  new CacheFirst({ cacheName: 'mx-engines', plugins: [new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 120 })] })
)
