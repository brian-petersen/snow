export type SnowRow = {
  slug: string
  name: string
  area: string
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

export type CorridorView = {
  id: string
  name: string
  route: string
  resorts: string[]
  laneClosures: { name: string; route: string; severity: string | null }[]
  cams: { id: string; label: string; src: string }[]
}

export type ResortMeta = {
  slug: string
  name: string
  area: string
  links: { label: string; href: string }[]
  cams: {
    id: string
    label: string
    kind: 'image' | 'youtube' | 'iframe'
    tag: string | null
    embed: string | null
    preview: string | null
  }[]
}

export type Summary = {
  edition: 'public' | 'private'
  generatedAt: string
  ms: number
  snow: { asOf: string; seasonStart: string | null; rows: SnowRow[] }
  corridors: CorridorView[]
  forecast: Forecast | null
  freshness: Record<string, number | null>
  resorts: ResortMeta[]
}

export type CamKind = 'image' | 'youtube' | 'iframe'

export type CamItem = {
  id: string
  label: string
  kind: CamKind
  embed?: string | null
  tag?: string | null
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

export type Forecast = {
  asOf: string
  resorts: ResortForecast[]
}
