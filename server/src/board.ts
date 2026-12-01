import { CORRIDORS, RESORTS, type Corridor } from './config.ts'
import { cached, cacheAge } from './db.ts'
import { fetchAcis } from './sources/acis.ts'
import { fetchNohrsc, type NohrscData } from './sources/nohrsc.ts'
import { fetchSnotel } from './sources/snotel.ts'
import { fetchLaneClosures, fetchRoadCams } from './sources/udot.ts'
import { addDays, denverDay, waterYearStart } from './util.ts'

const NOAA_TTL = 12 * 3600_000
const ACIS_TTL = 3600_000
const SNOTEL_TTL = 1800_000
const CLOSURE_TTL = 300_000
const CAM_TTL = 300_000

// ------------------------------------------------------------------ snow

export type SnowRow = {
  slug: string
  name: string
  area: string
  lat: number
  lon: number
  h24: number | null
  h48: number | null
  h72: number | null
  d7: number | null
  storm: number | null
  season: number | null
  spark: number[]
  sparkDates: string[]
  base: number | null
  wteq: number | null
  baseDelta: number | null
  asOf: string
  measured: { label: string; d7: number | null; season: number | null } | null
}

const sum = (vals: number[]) => vals.reduce((a, b) => a + b, 0)
const lastN = (vals: number[], n: number) => vals.slice(-n)

function stormTotal(vals: number[]): number {
  let total = 0
  let dry = 0
  for (let i = vals.length - 1; i >= 0; i--) {
    const v = vals[i]!
    if (v > 0.049) {
      total += v
      dry = 0
    } else {
      dry++
      if (dry >= 2) break
    }
  }
  return Math.round(total * 10) / 10
}

type AcisBundle = Record<string, { label: string; days: { date: string; snow: number | null }[] }>

async function getNohrsc() {
  return cached<NohrscData>('nohrsc', NOAA_TTL, fetchNohrsc)
}

async function getAcis() {
  const start = waterYearStart()
  const end = denverDay()
  const stations = RESORTS.filter((r) => r.acis).map((r) => ({ r, acis: r.acis! }))
  const unique = [...new Map(stations.map((s) => [s.acis.id, s.acis])).values()]
  const fetched = await Promise.all(
    unique.map((a) => fetchAcis(a.id, a.label, start, end).catch(() => null)),
  )
  const bundle: AcisBundle = {}
  for (const a of fetched) {
    if (!a) continue
    bundle[a.station] = {
      label: a.label,
      days: a.days.map((d) => ({ date: d.date, snow: d.snow })),
    }
  }
  return bundle
}

async function getSnotel() {
  const triplets = [...new Set(RESORTS.map((r) => r.snotel))]
  const end = denverDay()
  const begin = addDays(end, -10)
  return fetchSnotel(triplets, begin, end)
}

export type SnowBoard = {
  asOf: string
  seasonStart: string | null
  rows: SnowRow[]
}

export async function buildSnowBoard(): Promise<SnowBoard> {
  const [noaa, acis, snotel] = await Promise.all([
    getNohrsc(),
    cached<AcisBundle>('acis:stations', ACIS_TTL, getAcis).catch(() => null),
    cached('snotel', SNOTEL_TTL, getSnotel).catch(() => null),
  ])

  const daily = noaa.value.daily
  const dates = daily.map((d) => d.date)
  const asOf = noaa.value.asOf

  const rows: SnowRow[] = RESORTS.map((resort) => {
    const series = daily.map((d) => d.values[resort.slug] ?? 0)
    const station = snotel?.value?.[resort.snotel] ?? null

    let measured: SnowRow['measured'] = null
    if (resort.acis && acis?.value?.[resort.acis.id]) {
      const bundle = acis.value[resort.acis.id]!
      const ordered = bundle.days
        .filter((d) => d.snow !== null)
        .sort((a, b) => (a.date < b.date ? -1 : 1))
        .map((d) => d.snow as number)
      const season = Math.round(sum(ordered) * 10) / 10
      measured = {
        label: resort.acis.label,
        d7: Math.round(sum(lastN(ordered, 7)) * 10) / 10,
        season,
      }
    }

    return {
      slug: resort.slug,
      name: resort.name,
      area: resort.area,
      lat: resort.lat,
      lon: resort.lon,
      h24: series.at(-1) ?? null,
      h48: Math.round(sum(lastN(series, 2)) * 10) / 10,
      h72: Math.round(sum(lastN(series, 3)) * 10) / 10,
      d7: Math.round(sum(lastN(series, 7)) * 10) / 10,
      storm: stormTotal(series),
      season: noaa.value.season[resort.slug] ?? null,
      spark: series,
      sparkDates: dates,
      base: station?.depth ?? null,
      wteq: station?.wteq ?? null,
      baseDelta: station?.depthDelta ?? null,
      asOf,
      measured,
    }
  })

  return { asOf, seasonStart: noaa.value.seasonStart, rows }
}

// ------------------------------------------------------------------ corridors

export type CorridorView = {
  id: string
  name: string
  route: string
  resorts: string[]
  laneClosures: { name: string; route: string; severity: string | null }[]
  cams: { id: string; label: string; src: string }[]
}

export async function buildCorridors(): Promise<CorridorView[]> {
  const [lanes, cams] = await Promise.all([
    cached('udot:lanes', CLOSURE_TTL, fetchLaneClosures).catch(() => null),
    cached('udot:cams', CAM_TTL, fetchRoadCams).catch(() => null),
  ])

  return CORRIDORS.map((corridor: Corridor) => ({
    id: corridor.id,
    name: corridor.name,
    route: corridor.route,
    resorts: corridor.resorts,
    laneClosures: (lanes?.value ?? [])
      .filter((c) => c.route === corridor.route.replace('-', ' '))
      .map((c) => ({ name: c.name, route: c.route, severity: c.severity })),
    cams: [
      ...new Map(
        (cams?.value ?? [])
          .filter((c) => c.route === corridor.route)
          .map((c) => [c.id, { id: c.id, label: c.label, src: c.src }]),
      ).values(),
    ],
  }))
}

// ------------------------------------------------------------------ freshness

export function snowFreshness() {
  return { noaa: cacheAge('nohrsc') }
}
