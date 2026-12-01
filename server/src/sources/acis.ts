import { postJson } from '../util.ts'

export type AcisDay = { date: string; snow: number | null; depth: number | null }
export type AcisData = {
  station: string
  label: string
  days: AcisDay[]
}

type AcisResponse = {
  meta?: { name?: string }
  data?: [string, string, string][]
}

/**
 * Daily observed snowfall from ACIS / GHCN-Daily. Only two Wasatch stations publish
 * a real `snow` element: Alta (8,710 ft) and Silver Lake Brighton (8,740 ft).
 */
export async function fetchAcis(station: string, label: string, start: string, end: string): Promise<AcisData> {
  const res = await postJson<AcisResponse>('https://data.rcc-acis.org/StnData', {
    sid: station,
    sdate: start,
    edate: end,
    elems: ['snow', 'snwd'],
    output: 'json',
  })

  const days: AcisDay[] = []
  for (const row of res.data ?? []) {
    const [date, snow, depth] = row
    days.push({ date: date!, snow: parseSnow(snow), depth: parseSnow(depth) })
  }
  return { station, label, days }
}

/** ACIS uses T for trace, M for missing, S for a multi-day total. */
function parseSnow(v: string | undefined): number | null {
  if (v === undefined) return null
  const t = v.trim()
  if (t === 'T') return 0
  if (t === 'M' || t === 'S' || t === '') return null
  const n = Number(t.replace(/[A-Za-z]/g, ''))
  return Number.isFinite(n) ? n : null
}
