import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCorridors, buildSnowBoard, snowFreshness } from './board.ts'
import { EDITION, RESORTS, findCam, isPublicEdition } from './config.ts'
import { cached } from './db.ts'
import { hdPreviewUrl, resolveHdCamera } from './sources/hdrelay.ts'
import { buildForecast } from './sources/nws.ts'
import { fetchRoadCams } from './sources/udot.ts'
import { fetchBuf, log } from './util.ts'

const app = new Hono()
const here = dirname(fileURLToPath(import.meta.url))
const webDist = resolve(here, '../../web/dist')

app.use('/api/*', cors())

// ---------------------------------------------------------------- cams

type ImageEntry = { data: ArrayBuffer; type: string; at: number }
const images = new Map<string, ImageEntry>()
const imageInflight = new Map<string, Promise<ImageEntry>>()
const IMAGE_TTL = 90_000
const COOLDOWN_MS = 5 * 60_000
const FAILURES_TO_OPEN = 3

// Per-host circuit breaker: a 502-ing origin should not get 70 retries a minute.
type HostHealth = { failures: number; until: number }
const hostHealth = new Map<string, HostHealth>()

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return 'unknown'
  }
}

function assertHostHealthy(url: string) {
  const health = hostHealth.get(hostOf(url))
  if (health && health.until > Date.now()) {
    throw new Error(`upstream ${hostOf(url)} cooling down`)
  }
}

function recordFailure(url: string) {
  const host = hostOf(url)
  const health = hostHealth.get(host) ?? { failures: 0, until: 0 }
  health.failures += 1
  if (health.failures >= FAILURES_TO_OPEN) {
    health.failures = 0
    health.until = Date.now() + COOLDOWN_MS
    log(`circuit open for ${host} (${COOLDOWN_MS / 60000} min)`)
  }
  hostHealth.set(host, health)
}

function recordSuccess(url: string) {
  hostHealth.delete(hostOf(url))
}

async function getImage(id: string, url: string, ttl = IMAGE_TTL): Promise<ImageEntry> {
  const hit = images.get(id)
  if (hit && Date.now() - hit.at < ttl) return hit

  const busy = imageInflight.get(id)
  if (busy) return busy

  assertHostHealthy(url)

  const p = (async () => {
    try {
      const data = await fetchBuf(url, { timeout: 20_000 })
      if (data.byteLength > 12_000_000) throw new Error('image too large')
      const type = guessType(url)
      const entry = { data, type, at: Date.now() }
      images.set(id, entry)
      recordSuccess(url)
      return entry
    } catch (err) {
      recordFailure(url)
      throw err
    }
  })().finally(() => imageInflight.delete(id))

  imageInflight.set(id, p)
  return p
}

function guessType(url: string) {
  if (/\.png/i.test(url)) return 'image/png'
  if (/\.gif/i.test(url)) return 'image/gif'
  if (/\.webp/i.test(url)) return 'image/webp'
  return 'image/jpeg'
}

// The public edition may only proxy government-owned imagery and direct feeds
// (YouTube). Everything resort-owned stays behind the private deployment.
function camAllowedOnEdition(id: string): boolean {
  if (!isPublicEdition()) return true
  if (id.startsWith('udot-')) return true
  const cam = findCam(id)
  return cam?.kind === 'image' && cam.access === 'public'
}

async function resolveCamUrl(id: string): Promise<string | null> {
  const cam = findCam(id)
  if (cam?.kind === 'image' && cam.src) return cam.src

  if (id.startsWith('udot-')) {
    const cams = await cached('udot:cams', 300_000, fetchRoadCams).catch(() => null)
    return cams?.value.find((c) => c.id === id)?.src ?? null
  }
  return null
}

app.get('/api/cam/:id', async (c) => {
  const id = c.req.param('id')
  if (!camAllowedOnEdition(id)) return c.text('unknown cam', 404)
  try {
    const url = await resolveCamUrl(id)
    if (!url) return c.text('unknown cam', 404)
    const img = await getImage(id, url)
    return c.body(img.data, 200, {
      'content-type': img.type,
      'cache-control': 'public, max-age=30',
      'x-upstream': url.slice(0, 120),
    })
  } catch (err) {
    return c.text(`cam unavailable: ${(err as Error).message}`, 502)
  }
})

app.get('/api/yt/:id', async (c) => {
  // The public edition hotlinks YouTube thumbnails instead of proxying them.
  if (isPublicEdition()) return c.text('not available in the public edition', 404)
  const id = c.req.param('id')
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(id)) return c.text('bad id', 400)
  try {
    const img = await getImage(`yt-${id}`, `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, 3600_000)
    return c.body(img.data, 200, { 'content-type': img.type, 'cache-control': 'public, max-age=3600' })
  } catch {
    return c.text('no thumb', 404)
  }
})

// ---------------------------------------------------------------- radar

app.get('/api/radar', async (c) => {
  const still = c.req.query('still') === '1'
  // NWS RIDGE: KMTX is the Salt Lake radar. Loop refreshes ~every 5 min.
  const url = still
    ? 'https://radar.weather.gov/ridge/standard/KMTX_0.gif'
    : 'https://radar.weather.gov/ridge/standard/KMTX_loop.gif'
  try {
    const img = await getImage(still ? 'radar-still' : 'radar-loop', url, still ? 120_000 : 180_000)
    return c.body(img.data, 200, {
      'content-type': 'image/gif',
      'cache-control': 'public, max-age=120',
    })
  } catch (err) {
    return c.text(`radar unavailable: ${(err as Error).message}`, 502)
  }
})

// ---------------------------------------------------------------- hd relay
// Snowbasin's camera provider renders the player with its own JS; /player/{id}
// only returns the config JSON. A local wrapper keeps their script out of the
// dashboard page and inside the lightbox iframe.

const HDRELAY_ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{20,32})$/i

app.get('/api/hdrelay/:id', (c) => {
  if (isPublicEdition()) return c.text('not available in the public edition', 404)
  const id = c.req.param('id')
  if (!HDRELAY_ID.test(id)) return c.text('bad id', 400)
  return c.html(`<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#snow-player{width:100%;height:100%}</style>
</head><body><div id="snow-player"></div>
<script src="https://manage.hdrelay.com/js/hdrelay.js"></script>
<script>window.addEventListener('load',function(){if(window.HDRelay)HDRelay.create({target:'snow-player',id:'${id}'})})</script>
</body></html>`)
})

app.get('/api/hdrelay/:id/preview', async (c) => {
  if (isPublicEdition()) return c.text('not available in the public edition', 404)
  const id = c.req.param('id')
  if (!HDRELAY_ID.test(id)) return c.text('bad id', 400)
  try {
    const cam = await resolveHdCamera(id)
    if (!cam.value.online) return c.text('camera offline', 503)
    const img = await getImage(`hdrelay-${id}`, hdPreviewUrl(cam.value.cameraId))
    return c.body(img.data, 200, { 'content-type': img.type, 'cache-control': 'public, max-age=30' })
  } catch (err) {
    return c.text(`preview unavailable: ${(err as Error).message}`, 502)
  }
})

// ---------------------------------------------------------------- summary

app.get('/api/snow', async (c) => {
  const board = await buildSnowBoard()
  return c.json(board)
})

app.get('/api/corridors', async (c) => {
  const corridors = await buildCorridors()
  return c.json({ corridors })
})

app.get('/api/forecast', async (c) => {
  const forecast = await buildForecast()
  return c.json(forecast)
})

app.get('/api/summary', async (c) => {
  const started = Date.now()
  const [snow, corridors, forecast] = await Promise.all([
    buildSnowBoard(),
    buildCorridors(),
    buildForecast().catch(() => null),
  ])
  const publicEdition = isPublicEdition()
  return c.json({
    edition: EDITION,
    generatedAt: new Date().toISOString(),
    ms: Date.now() - started,
    snow,
    corridors,
    forecast,
    freshness: snowFreshness(),
    resorts: RESORTS.map((r) => ({
      slug: r.slug,
      name: r.name,
      area: r.area,
      links: r.links,
      cams: r.cams
        .filter((cam) => !publicEdition || cam.access === 'public')
        .map((cam) => ({
          id: cam.id,
          label: cam.label,
          kind: cam.kind,
          tag: cam.tag ?? null,
          embed: cam.embed ?? null,
          preview:
            cam.kind === 'iframe' && cam.embed?.startsWith('/api/hdrelay/') ? `${cam.embed}/preview` : null,
        })),
    })),
  })
})

app.get('/api/health', (c) => c.json({ ok: true, uptime: process.uptime() }))

// ---------------------------------------------------------------- static

if (existsSync(webDist)) {
  app.use('/*', serveStatic({ root: webDist }))
  app.get('*', serveStatic({ path: resolve(webDist, 'index.html') }))
}

// ---------------------------------------------------------------- boot

const port = Number(process.env.PORT ?? 8787)
const host = process.env.HOST ?? '127.0.0.1'

const server = serve({ fetch: app.fetch, port, hostname: host }, (info) => {
  log(`snow api on http://${host}:${info.port}`)
  // Warm the cache so the first page load is instant and upstreams see one fetch.
  void buildSnowBoard()
    .then((b) => log(`warm: ${b.rows.length} snow rows`))
    .catch((e) => log(`warm snow failed: ${(e as Error).message}`))
  void buildCorridors()
    .then((c) => log(`warm: ${c.length} corridors`))
    .catch((e) => log(`warm corridors failed: ${(e as Error).message}`))
  void buildForecast()
    .then((f) => log(`warm: ${f.resorts.length} forecasts`))
    .catch((e) => log(`warm forecast failed: ${(e as Error).message}`))
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    log(`${signal} received, shutting down`)
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 3000).unref()
  })
}
