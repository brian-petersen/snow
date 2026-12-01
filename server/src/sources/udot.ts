import { fetchJson } from '../util.ts'

const UDOT_AGO = 'https://services.arcgis.com/pA2nEVnB6tquxgOW/arcgis/rest/services'

type Feature<T> = { attributes: T }

async function query<T>(base: string, layer: string, params: Record<string, string>): Promise<T[]> {
  const url = new URL(`${base}/${layer}/query`)
  url.searchParams.set('f', 'json')
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  const res = await fetchJson<{ features?: Feature<T>[] }>(url.toString())
  return (res.features ?? []).map((f) => f.attributes)
}

// ---------------------------------------------------------------- closures

export type LaneClosure = {
  name: string
  route: string
  severity: string | null
  start: number | null
  end: number | null
}

type LaneRow = {
  ClosureName: string
  Route: string
  Severity: string | null
  StartDate: number | null
  EndDate: number | null
}

export async function fetchLaneClosures(): Promise<LaneClosure[]> {
  const rows = await query<LaneRow>(UDOT_AGO, 'Lane_Closures/FeatureServer/0', {
    where: "Active='True' AND Route IN ('SR 210','SR 190','I-80')",
    outFields: 'ClosureName,Route,Severity,StartDate,EndDate',
  })
  return rows.map((r) => ({
    name: r.ClosureName,
    route: r.Route,
    severity: r.Severity,
    start: r.StartDate,
    end: r.EndDate,
  }))
}

// ---------------------------------------------------------------- cameras

export type RoadCam = { id: string; label: string; route: string; src: string; online: boolean }

type CctvRow = { DisplayName: string; ImageUrl: string; IsOnline: string }

export async function fetchRoadCams(): Promise<RoadCam[]> {
  const routes = ['SR-210', 'SR-190', 'Parleys']
  const rows = await Promise.all(
    routes.map((r) =>
      query<CctvRow>(UDOT_AGO, 'CCTV/FeatureServer/0', {
        where: `DisplayName LIKE '%${r}%'`,
        outFields: 'DisplayName,ImageUrl,IsOnline',
      }).catch(() => [] as CctvRow[]),
    ),
  )
  const seen = new Set<string>()
  const out: RoadCam[] = []
  for (const r of rows.flat()) {
    if (!r.ImageUrl || seen.has(r.ImageUrl)) continue // UDOT sometimes lists one camera twice
    seen.add(r.ImageUrl)
    const id = `udot-${r.ImageUrl.split('/').pop()?.replace('.jpeg', '') ?? encodeURIComponent(r.DisplayName)}`
    out.push({
      id,
      label: r.DisplayName.replace(/\s+/g, ' ').trim(),
      route: /SR-210/.test(r.DisplayName) ? 'SR-210' : /SR-190/.test(r.DisplayName) ? 'SR-190' : 'I-80',
      src: r.ImageUrl.replace('http://', 'https://'),
      online: r.IsOnline?.toLowerCase() === 'true',
    })
  }
  return out
}
