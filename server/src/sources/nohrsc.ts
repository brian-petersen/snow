import { fromArrayBuffer } from 'geotiff'
import { RESORTS } from '../config.ts'
import { fetchBuf, fetchText, log, mapLimit } from '../util.ts'

const BASE = 'https://www.nohrsc.noaa.gov/snowfall/data'

export type NohrscDaily = { date: string; stamp: string; values: Record<string, number> }

export type NohrscData = {
  source: 'noaa'
  asOf: string
  daily: NohrscDaily[]
  season: Record<string, number>
  seasonStart: string | null
}

const POINTS = RESORTS.map((r) => ({ slug: r.slug, lat: r.lat, lon: r.lon }))

let bootMonthCache: Map<string, string[]> | null = null

async function listMonth(yyyymm: string): Promise<string[]> {
  const url = `${BASE}/${yyyymm}/`
  try {
    const html = await fetchText(url, { timeout: 30_000 })
    const hrefs = html.match(/href="([^"]+\.tif)"/g) ?? []
    // NOHRSC stores a run in the directory of the month it was *published*,
    // which is not always the month of its timestamp (e.g. the seasonal file).
    return hrefs.map((h) => `${yyyymm}/${h.slice(6, -1)}`)
  } catch (err) {
    log(`nohrsc: month ${yyyymm} unavailable (${(err as Error).message})`)
    return []
  }
}

function monthsBack(n: number): string[] {
  const out: string[] = []
  const d = new Date()
  for (let i = 0; i < n; i++) {
    out.push(`${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`)
    d.setUTCMonth(d.getUTCMonth() - 1)
  }
  return out
}

type Runs = { daily: { date: string; stamp: string; file: string }[]; seasonal: { file: string; start: string } | null }

export async function discoverRuns(wantDays = 14): Promise<Runs> {
  const files: string[] = []
  for (const m of monthsBack(3)) files.push(...(await listMonth(m)))

  const dailies = new Map<string, { stamp: string; file: string }>()
  let seasonal: { file: string; start: string; end: string } | null = null

  for (const path of files) {
    const f = path.split('/').pop() ?? ''
    const m = /^sfav2_CONUS_24h_(\d{10})\.tif$/.exec(f)
    if (m) {
      const stamp = m[1]!
      if (stamp.slice(8, 10) !== '12') continue // mid-day analysis only: 12Z = ~5am MST
      dailies.set(stamp.slice(0, 8), { stamp, file: path })
      continue
    }
    const s = /^sfav2_CONUS_(\d{10})_to_(\d{10})\.tif$/.exec(f)
    if (s) {
      if (!seasonal || s[2]! > seasonal.end) seasonal = { file: path, start: s[1]!, end: s[2]! }
    }
  }

  const daily = [...dailies.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, wantDays)
    .map(([date, v]) => ({ date, stamp: v.stamp, file: v.file }))
    .reverse()

  return { daily, seasonal: seasonal ? { file: seasonal.file, start: seasonal.start } : null }
}

type Grid = { values: Float32Array; width: number; height: number; origin: [number, number]; res: [number, number] }

async function sample(url: string): Promise<Record<string, number>> {
  const buf = await fetchBuf(url)
  const tiff = await fromArrayBuffer(buf)
  const img = await tiff.getImage()
  const origin = img.getOrigin() as [number, number, number]
  const res = img.getResolution() as [number, number, number]

  const out: Record<string, number> = {}
  for (const p of POINTS) {
    const col = Math.floor((p.lon - origin[0]) / res[0])
    const row = Math.floor((origin[1] - p.lat) / Math.abs(res[1]))
    const x0 = Math.max(0, col - 1)
    const y0 = Math.max(0, row - 1)
    const x1 = Math.min(img.getWidth(), col + 2)
    const y1 = Math.min(img.getHeight(), row + 2)
    const win = (await img.readRasters({ window: [x0, y0, x1, y1], interleave: true })) as unknown as Float32Array
    let best = 0
    for (const v of win) {
      if (Number.isFinite(v) && v > -90000 && v > best) best = v
    }
    out[p.slug] = Math.round(best * 10) / 10
  }
  return out
}

export async function fetchNohrsc(): Promise<NohrscData> {
  const runs = await discoverRuns(14)
  if (!runs.daily.length) throw new Error('no NOHRSC daily analyses found')

  const daily = await mapLimit(runs.daily, 3, async (d) => {
    const url = `${BASE}/${d.file}`
    const values = await sample(url)
    return { date: clockDate(d.stamp), stamp: d.stamp, values }
  })

  let season: Record<string, number> = {}
  let seasonStart: string | null = null
  if (runs.seasonal) {
    seasonStart = clockDate(runs.seasonal.start)
    const url = `${BASE}/${runs.seasonal.file}`
    try {
      season = await sample(url)
    } catch (err) {
      log(`nohrsc: seasonal sample failed: ${(err as Error).message}`)
    }
  }

  const latest = daily[daily.length - 1]!
  return {
    source: 'noaa',
    asOf: `${clockDate(latest.stamp)} 12Z`,
    daily: daily.filter((d) => Object.keys(d.values).length > 0),
    season,
    seasonStart,
  }
}

/** 2026112712 -> 2026-11-27 (the 12Z analysis is the ~5am MST observation day). */
function clockDate(stamp: string): string {
  return `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}`
}
