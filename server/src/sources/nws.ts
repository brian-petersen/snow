import { RESORTS } from '../config.ts'
import { cached } from '../db.ts'
import { UA, fetchJson, mapLimit } from '../util.ts'

const API = 'https://api.weather.gov'
const HORIZON = 72
const GRID_TTL = 30 * 60_000
const POINT_TTL = 30 * 24 * 3600_000

// ---------------------------------------------------------------- types

type PointsResponse = {
  properties: { gridId: string; gridX: number; gridY: number }
}

type GridValue<T = number> = { validTime: string; value: T | null }
type WeatherEntry = { coverage: string | null; weather: string | null; intensity: string | null }

type GridResponse = {
  properties: {
    updateTime?: string
    temperature?: { values: GridValue[] }
    windSpeed?: { values: GridValue[] }
    windGust?: { values: GridValue[] }
    probabilityOfPrecipitation?: { values: GridValue[] }
    snowfallAmount?: { values: GridValue[] }
    weather?: { values: GridValue<WeatherEntry[]>[] }
  }
}

export type ForecastHour = {
  t: string
  tempF: number | null
  windMph: number | null
  gustMph: number | null
  pop: number | null
  snowIn: number
  weather: string | null
}

export type ResortForecast = {
  slug: string
  name: string
  cell: string
  updatedAt: string | null
  hours: ForecastHour[]
  totals: { h6: number; h12: number; h24: number; h48: number; h72: number }
  maxGust24: number | null
  minTemp: number | null
  maxTemp: number | null
}

export type ForecastData = {
  asOf: string
  resorts: ResortForecast[]
}

// ---------------------------------------------------------------- interval helpers

/** "2026-11-30T06:00:00+00:00/PT6H" -> { start, end } in epoch ms. */
function span(validTime: string): { start: number; end: number } {
  const [iso, duration] = validTime.split('/')
  const start = Date.parse(iso ?? '')
  return { start, end: start + parseDuration(duration ?? 'PT1H') }
}

function parseDuration(d: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(d)
  if (!m) return 3600_000
  const days = Number(m[1] ?? 0)
  const hours = Number(m[2] ?? 0)
  const minutes = Number(m[3] ?? 0)
  return ((days * 24 + hours) * 60 + minutes) * 60_000
}

function at<T>(values: GridValue<T>[] | undefined, t: number): T | null {
  if (!values) return null
  const mid = t + 1800_000
  for (const v of values) {
    if (v.value === null || v.value === undefined) continue
    const s = span(v.validTime)
    if (mid >= s.start && mid < s.end) return v.value
  }
  return null
}

/**
 * Accumulation layers (snowfallAmount) hold the total for the whole interval,
 * not a rate. Spread it across the interval's hours so hourly sums are correct.
 */
function atRate(values: GridValue[] | undefined, t: number): number | null {
  if (!values) return null
  const mid = t + 1800_000
  for (const v of values) {
    if (v.value === null || v.value === undefined) continue
    const s = span(v.validTime)
    if (mid >= s.start && mid < s.end) {
      const hours = (s.end - s.start) / 3600_000
      return hours > 0 ? v.value / hours : v.value
    }
  }
  return null
}

const COVERAGE: Record<string, string> = {
  slight_chance: 'Slight chance',
  chance: 'Chance',
  likely: 'Likely',
  occasional: 'Occasional',
  definite: '',
  frequent: 'Frequent',
  areas: 'Areas of',
  numerous: 'Numerous',
  patchy: 'Patchy',
  none: '',
}

function weatherAt(values: GridValue<WeatherEntry[]>[] | undefined, t: number): string | null {
  const list = at(values, t)
  const entry = list?.find((e) => e.weather)
  if (!entry?.weather) return null
  const coverage = entry.coverage ? (COVERAGE[entry.coverage] ?? entry.coverage.replace(/_/g, ' ')) : ''
  const name = entry.weather.replace(/_/g, ' ')
  const text = `${coverage} ${name}`.trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// ---------------------------------------------------------------- grid fetch (conditional)

const gridCache = new Map<string, { lastModified: string | null; data: GridResponse }>()

async function getGrid(office: string, x: number, y: number): Promise<GridResponse> {
  const key = `${office}/${x},${y}`
  const meta = gridCache.get(key)
  const headers: Record<string, string> = { 'User-Agent': UA, accept: 'application/geo+json' }
  if (meta?.lastModified) headers['If-Modified-Since'] = meta.lastModified

  const res = await fetch(`${API}/gridpoints/${office}/${x},${y}`, {
    headers,
    signal: AbortSignal.timeout(30_000),
    redirect: 'follow',
  })
  if (res.status === 304 && meta) return meta.data
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for gridpoints ${key}`)

  const data = (await res.json()) as GridResponse
  gridCache.set(key, { lastModified: res.headers.get('last-modified'), data })
  return data
}

// ---------------------------------------------------------------- construction

async function getPoints(resort: (typeof RESORTS)[number]) {
  return cached<PointsResponse>(`nws:point:${resort.slug}`, POINT_TTL, () =>
    fetchJson<PointsResponse>(`${API}/points/${resort.lat.toFixed(4)},${resort.lon.toFixed(4)}`),
  )
}

export async function fetchForecast(): Promise<ForecastData> {
  const nowHour = Math.floor(Date.now() / 3600_000) * 3600_000
  const times = Array.from({ length: HORIZON }, (_, i) => nowHour + i * 3600_000)

  const resorts = await mapLimit(RESORTS, 3, async (resort) => {
    const point = await getPoints(resort)
    const p = point.value.properties
    const grid = await getGrid(p.gridId, p.gridX, p.gridY)
    const props = grid.properties

    const hours: ForecastHour[] = times.map((t) => {
      const tempC = at<number>(props.temperature?.values, t)
      const wind = at<number>(props.windSpeed?.values, t)
      const gust = at<number>(props.windGust?.values, t)
      const pop = at<number>(props.probabilityOfPrecipitation?.values, t)
      const snowMm = atRate(props.snowfallAmount?.values, t)
      return {
        t: new Date(t).toISOString(),
        tempF: tempC === null ? null : Math.round((tempC * 9) / 5 + 32),
        windMph: wind === null ? null : Math.round(wind * 0.621371),
        gustMph: gust === null ? null : Math.round(gust * 0.621371),
        pop: pop === null ? null : Math.round(pop),
        snowIn: snowMm === null ? 0 : Math.round((snowMm / 25.4) * 100) / 100,
        weather: weatherAt(props.weather?.values, t),
      }
    })

    const total = (n: number) => Math.round(hours.slice(0, n).reduce((a, h) => a + h.snowIn, 0) * 10) / 10
    const gusts = hours.slice(0, 24).map((h) => h.gustMph).filter((v): v is number => v !== null)
    const temps = hours.map((h) => h.tempF).filter((v): v is number => v !== null)

    return {
      slug: resort.slug,
      name: resort.name,
      cell: `${p.gridId} ${p.gridX},${p.gridY}`,
      updatedAt: props.updateTime ?? null,
      hours,
      totals: { h6: total(6), h12: total(12), h24: total(24), h48: total(48), h72: total(72) },
      maxGust24: gusts.length ? Math.max(...gusts) : null,
      minTemp: temps.length ? Math.min(...temps) : null,
      maxTemp: temps.length ? Math.max(...temps) : null,
    }
  })

  return { asOf: new Date().toISOString(), resorts }
}

export async function buildForecast(): Promise<ForecastData> {
  return (await cached<ForecastData>('nws:forecast', GRID_TTL, fetchForecast)).value
}
