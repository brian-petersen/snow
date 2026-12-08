/* Minimal offline shell for the snow dashboard.
 * - navigations: network first, cached shell as fallback
 * - /api/summary: network first, last good response as fallback
 * - static assets: stale-while-revalidate
 * - camera/radar images: never cached (they are live)
 */
const VERSION = 'v2'
const SHELL = `snow-shell-${VERSION}`
const RUNTIME = `snow-runtime-${VERSION}`
const SHELL_URLS = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(SHELL_URLS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== RUNTIME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName)
  try {
    const res = await fetch(request)
    const json = res.headers.get('content-type')?.includes('application/json')
    if (res.ok && (request.mode === 'navigate' || json)) cache.put(request, res.clone())
    return res
  } catch {
    const cached = await cache.match(request)
    if (cached) {
      // Mark cache fallbacks so the app can show a "couldn't refresh" banner.
      const headers = new Headers(cached.headers)
      if (request.url.includes('/api/')) headers.set('x-snow-cache', 'stale')
      return new Response(cached.body, {
        status: cached.status,
        statusText: cached.statusText,
        headers,
      })
    }
    if (request.mode === 'navigate') {
      const shell = await caches.match('/')
      if (shell) return shell
    }
    return Response.error()
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName)
  const cached = await cache.match(request)
  const network = fetch(request)
    .then((res) => {
      if (res.ok) cache.put(request, res.clone())
      return res
    })
    .catch(() => null)
  return cached || (await network) || Response.error()
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Live imagery: let the network handle it.
  if (/^\/api\/(cam|yt|radar|hdrelay)/.test(url.pathname)) return

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(request, RUNTIME))
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, SHELL))
    return
  }

  event.respondWith(staleWhileRevalidate(request, RUNTIME))
})
