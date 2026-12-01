import { fetchJson } from '../util.ts'

export type SnotelPoint = {
  triplet: string
  depth: number | null
  wteq: number | null
  depthDelta: number | null
  wteqDelta: number | null
  asOf: string | null
}

type AwdbResponse = {
  stationTriplet: string
  data: {
    stationElement: { elementCode: string }
    values: { date: string; value: number | null }[]
  }[]
}[]

export async function fetchSnotel(triplets: string[], begin: string, end: string): Promise<Record<string, SnotelPoint>> {
  const url = new URL('https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data')
  url.searchParams.set('stationTriplets', triplets.join(','))
  url.searchParams.set('elements', 'SNWD,WTEQ')
  url.searchParams.set('duration', 'DAILY')
  url.searchParams.set('beginDate', begin)
  url.searchParams.set('endDate', end)
  url.searchParams.set('getFlags', 'false')

  const res = await fetchJson<AwdbResponse>(url.toString(), { timeout: 40_000 })
  const out: Record<string, SnotelPoint> = {}

  for (const station of res) {
    const point: SnotelPoint = {
      triplet: station.stationTriplet,
      depth: null,
      wteq: null,
      depthDelta: null,
      wteqDelta: null,
      asOf: null,
    }
    for (const el of station.data) {
      const vals = el.values.filter((v) => v.value !== null)
      const last = vals[vals.length - 1]
      const prev = vals[vals.length - 2]
      const code = el.stationElement.elementCode
      if (code === 'SNWD') {
        point.depth = last?.value ?? null
        point.depthDelta = last && prev && last.value !== null && prev.value !== null ? Math.round((last.value - prev.value) * 10) / 10 : null
        point.asOf = last?.date ?? null
      } else if (code === 'WTEQ') {
        point.wteq = last?.value ?? null
        point.wteqDelta = last && prev && last.value !== null && prev.value !== null ? Math.round((last.value - prev.value) * 100) / 100 : null
        point.asOf = point.asOf ?? last?.date ?? null
      }
    }
    out[station.stationTriplet] = point
  }
  return out
}
