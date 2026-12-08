export const UA = process.env.SNOW_UA?.trim() || 'snow-dashboard/0.1 (personal)'

export function log(...args: unknown[]) {
  const t = new Date().toISOString().slice(11, 19)
  console.log(`[${t}]`, ...args)
}

type FetchOpts = { timeout?: number; headers?: Record<string, string>; method?: string; body?: string }

async function request(url: string, opts: FetchOpts = {}): Promise<Response> {
  const res = await fetch(url, {
    method: opts.method ?? 'GET',
    body: opts.body,
    headers: { 'User-Agent': UA, accept: '*/*', ...opts.headers },
    signal: AbortSignal.timeout(opts.timeout ?? 25_000),
    redirect: 'follow',
  })
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`)
  return res
}

export async function fetchJson<T>(url: string, opts: FetchOpts = {}): Promise<T> {
  const res = await request(url, { ...opts, headers: { accept: 'application/json', ...opts.headers } })
  return (await res.json()) as T
}

export async function fetchText(url: string, opts: FetchOpts = {}): Promise<string> {
  const res = await request(url, { ...opts, headers: { accept: 'text/html', ...opts.headers } })
  return res.text()
}

export async function fetchBuf(url: string, opts: FetchOpts = {}): Promise<ArrayBuffer> {
  const res = await request(url, { timeout: 60_000, ...opts })
  return res.arrayBuffer()
}

export async function postJson<T>(url: string, body: unknown, opts: FetchOpts = {}): Promise<T> {
  const res = await request(url, {
    timeout: opts.timeout ?? 40_000,
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', accept: 'application/json', ...opts.headers },
  })
  return (await res.json()) as T
}

export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || v === 'M' || v === 'S' || v === '-9999') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

export function round(n: number | null, digits = 1): number | null {
  if (n === null) return null
  const f = 10 ** digits
  return Math.round(n * f) / f
}

const denverDayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Denver',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function denverDay(d: Date = new Date()): string {
  return denverDayFmt.format(d)
}

export function denverParts(d: Date = new Date()) {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Denver',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d)
  return p
}

/** Local (America/Denver) date string `YYYY-MM-DD` for an epoch ms value. */
export function dayOf(ms: number): string {
  return denverDay(new Date(ms))
}

/** Water year starts Oct 1. */
export function waterYearStart(today = new Date()): string {
  const d = denverDay(today)
  const y = Number(d.slice(0, 4))
  const m = Number(d.slice(5, 7))
  const startYear = m >= 10 ? y : y - 1
  return `${startYear}-10-01`
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function daysBetween(a: string, b: string): number {
  const da = Date.parse(`${a}T12:00:00Z`)
  const db = Date.parse(`${b}T12:00:00Z`)
  return Math.round((db - da) / 86_400_000)
}

/** Simple concurrency limiter. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const i = next++
      if (i >= items.length) return
      out[i] = await fn(items[i]!, i)
    }
  })
  await Promise.all(workers)
  return out
}
