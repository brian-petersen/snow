export type CamKind = 'image' | 'youtube' | 'iframe'
export type CamTag = 'lift' | 'parking' | 'stake' | 'terrain' | 'road'
export type CamAccess = 'public' | 'restricted'
export type Edition = 'public' | 'private'

/** `SNOW_EDITION=public` drops resort-owned imagery; everything else is the full private dashboard. */
export const EDITION: Edition = process.env.SNOW_EDITION === 'public' ? 'public' : 'private'
export const isPublicEdition = () => EDITION === 'public'

export type Cam = {
  id: string
  label: string
  kind: CamKind
  /** For image cams: upstream URL fetched and cached by the server. */
  src?: string
  /** For youtube: video id, or `live:<channelId>`. For iframe: page URL. */
  embed?: string
  tag?: CamTag
  /** Whether this feed may appear in the public edition. Defaults to restricted. */
  access?: CamAccess
}

export type Resort = {
  slug: string
  name: string
  area: 'LCC' | 'BCC' | 'Park City' | 'Ogden'
  lat: number
  lon: number
  snotel: string
  /** ACIS station with a real daily snowfall element, if one exists. */
  acis?: { id: string; label: string; proxy?: boolean }
  cams: Cam[]
  links: { label: string; href: string }[]
}

const jpeg = (id: string, label: string, src: string, tag: CamTag = 'terrain'): Cam => ({
  id,
  label,
  kind: 'image',
  src,
  tag,
  access: 'restricted',
})

const yt = (id: string, label: string, video: string, tag: CamTag = 'terrain'): Cam => ({
  id,
  label,
  kind: 'youtube',
  embed: video,
  tag,
  access: 'public',
})

const ALTA_CDN = 'https://alta-webcams.sfo3.cdn.digitaloceanspaces.com'
const RS = 'https://backend.roundshot.com/cams'

export const RESORTS: Resort[] = [
  {
    slug: 'alta',
    name: 'Alta',
    area: 'LCC',
    lat: 40.5897,
    lon: -111.6396,
    snotel: '766:UT:SNTL',
    acis: { id: 'USC00420072', label: 'Alta gauge' },
    links: [
      { label: 'conditions', href: 'https://www.alta.com/status' },
      { label: 'lifts', href: 'https://www.alta.com/lift-terrain-status' },
      { label: 'cams', href: 'https://www.alta.com/weather' },
      { label: 'map', href: 'https://www.alta.com/plan-your-trip#maps' },
      { label: 'parking', href: 'https://www.alta.com/getting-here/parking-info' },
    ],
    cams: [
      jpeg('alta-collins-stake', 'Collins Snow Stake', `${ALTA_CDN}/Collins_Snow_Stake.jpg`, 'stake'),
      jpeg('alta-collins-dtc', 'Collins Gulch', ALTA_CDN + '/collins_dtc.jpg'),
      jpeg('alta-high-rustler', 'High Rustler', ALTA_CDN + '/Highrustler.jpg'),
      jpeg('alta-superior', 'Superior', `${ALTA_CDN}/Superior.jpg`),
      jpeg('alta-greeley', 'Greeley', `${ALTA_CDN}/Greeley.jpg`),
      jpeg('alta-sugar-peak', 'Sugar Peak', `${ALTA_CDN}/sugar_peak.jpg`),
    ],
  },
  {
    slug: 'snowbird',
    name: 'Snowbird',
    area: 'LCC',
    lat: 40.5831,
    lon: -111.6554,
    snotel: '766:UT:SNTL',
    acis: { id: 'USC00420072', label: 'Alta gauge (proxy)', proxy: true },
    links: [
      { label: 'conditions', href: 'https://www.snowbird.com/the-mountain/mountain-report/' },
      { label: 'lifts', href: 'https://www.snowbird.com/the-mountain/mountain-report/lift-trail-report/' },
      { label: 'cams', href: 'https://www.snowbird.com/the-mountain/webcams/view-all-webcams/' },
      { label: 'map', href: 'https://www.snowbird.com/the-mountain/maps/winter-trail-map/' },
      { label: 'parking', href: 'https://www.snowbird.com/the-mountain/mountain-report/parking-status/' },
    ],
    cams: [
      jpeg('sb-hidden-peak', 'Hidden Peak 360', RS + '/09123258cc29cd6e86d3af9a3836c150/optional'),
      jpeg('sb-peruvian', 'Peruvian Gulch', RS + '/44cfff4ff2a218a1178dbb105d95846a/medium'),
      jpeg('sb-powder-paradise', 'Powder Paradise', `${RS}/48fc223c0ed88474ecc2f884bf39de63/medium`),
    ],
  },
  {
    slug: 'brighton',
    name: 'Brighton',
    area: 'BCC',
    lat: 40.6012,
    lon: -111.5839,
    snotel: '366:UT:SNTL',
    acis: { id: 'USC00427846', label: 'Silver Lake gauge' },
    links: [
      { label: 'conditions', href: 'https://www.brightonresort.com/conditions' },
      { label: 'cams', href: 'https://www.youtube.com/@brightonresort9647/streams' },
      { label: 'map', href: 'https://www.brightonresort.com/trail-maps' },
      { label: 'parking', href: 'https://www.brightonresort.com/getting-here-and-parking' },
    ],
    cams: [
      yt('brighton-parking', 'Parking Lot', '4a-3iEM7bHk', 'parking'),
      yt('brighton-milly', 'Milly Express', 'N-d3MuOagLg', 'lift'),
      yt('brighton-explorer', 'Explorer Lift', 'vMwQRjlfqtA', 'lift'),
      yt('brighton-crest', 'Top of Crest Lift', 'Zv8HYwaXjBg', 'lift'),
      yt('brighton-great-western', 'Great Western', 'RPIfUKjRQgI', 'lift'),
      yt('brighton-great-western-2', 'Great Western (upper)', 'kuL4EgK4oYU', 'lift'),
      yt('brighton-majestic', 'Majestic Uphill', 'Y4jUF38n3gM'),
      yt('brighton-molly-greens', 'Molly Greens View', 'uZ24vqOWEkQ'),
    ],
  },
  {
    slug: 'solitude',
    name: 'Solitude',
    area: 'BCC',
    lat: 40.6211,
    lon: -111.5933,
    snotel: '366:UT:SNTL',
    acis: { id: 'USC00427846', label: 'Silver Lake gauge (proxy)', proxy: true },
    links: [
      { label: 'conditions', href: 'https://www.solitudemountain.com/mountain-and-village/conditions-and-maps' },
      { label: 'cams', href: 'https://www.solitudemountain.com/mountain-and-village/webcams' },
      { label: 'map', href: 'https://www.solitudemountain.com/mountain-and-village/mountain-information/maps' },
      { label: 'parking', href: 'https://www.solitudemountain.com/discover-solitude/getting-here-parking' },
    ],
    cams: [
      yt('sol-moonbeam-parking', 'Moonbeam Parking Lot', 'k5Lg7GsnMRs', 'parking'),
      yt('sol-moonbeam-line', 'Moonbeam Lift Line', 'NSiItCGabfo', 'lift'),
      yt('sol-eagle-line', 'Eagle Express Lift Line', 'oWaG8txpW1c', 'lift'),
      yt('sol-link-line', 'Link Lift Line', 'Yx3QmuKfwjY', 'lift'),
      yt('sol-powderhorn', 'Powderhorn', 'xNER0JHrqLg'),
      yt('sol-powderhorn-line', 'Powderhorn II Lift Line', 'yeoBog_kSzc', 'lift'),
      yt('sol-apex-line', 'Apex & Sunrise Lift Lines', 'l2X9DlRzX54', 'lift'),
      yt('sol-honeycomb', 'Honeycomb Canyon', 'ta-4QZbfMXc'),
      yt('sol-sunshine', 'Sunshine Bowl', 'Lnznapxh2xM'),
      yt('sol-stake', 'Snowstake', 'lkEM6EC8NVA', 'stake'),
      yt('sol-extra', 'Solitude cam', 'Yblyfl97Mhc'),
    ],
  },
  {
    slug: 'deer-valley',
    name: 'Deer Valley',
    area: 'Park City',
    lat: 40.637,
    lon: -111.478,
    snotel: '814:UT:SNTL',
    links: [
      { label: 'conditions', href: 'https://www.deervalley.com/explore-the-mountain/mountain-report' },
      { label: 'lift waits', href: 'https://www.deervalley.com/explore-the-mountain/mountain-report/chairlift-wait-times' },
      { label: 'cams', href: 'https://www.deervalley.com/explore-the-mountain/webcams' },
      { label: 'map', href: 'https://www.deervalley.com/explore-the-mountain/interactive-grooming-map' },
      { label: 'parking', href: 'https://www.deervalley.com/plan-your-trip/getting-here' },
    ],
    cams: [
      jpeg('dv-1', 'Deer Valley cam 1', 'https://assets3.webcam.io/w/Pdk6V9/latest_hd.jpg'),
      jpeg('dv-2', 'Deer Valley cam 2', 'https://assets3.webcam.io/w/z3ZQaP/latest_hd.jpg'),
      jpeg('dv-3', 'Deer Valley cam 3', 'https://assets3.webcam.io/w/PnB87P/latest_hd.jpg'),
      jpeg('dv-4', 'Deer Valley cam 4', 'https://assets1.webcam.io/w/zonXgP/latest_hd.jpg'),
      jpeg('dv-5', 'Deer Valley cam 5', 'https://assets4.webcam.io/w/zNJZwz/latest_hd.jpg'),
      jpeg('dv-6', 'Deer Valley cam 6', 'https://assets3.webcam.io/w/9BDqAz/latest_hd.jpg'),
      jpeg('dv-7', 'Deer Valley cam 7', 'https://assets3.webcam.io/w/zO8xZM/latest_hd.jpg'),
      jpeg('dv-8', 'Deer Valley cam 8', 'https://assets3.webcam.io/w/z2DED9/latest_hd.jpg', 'stake'),
      {
        id: 'dv-live-1',
        label: 'Empire Express Livestream',
        kind: 'youtube',
        embed: 'r8qiPv9XCOM',
        tag: 'lift',
        access: 'public',
      },
      {
        id: 'dv-live-2',
        label: 'Revelator Express Livestream',
        kind: 'youtube',
        embed: 'XZjubaPbamE',
        tag: 'lift',
        access: 'public',
      },
    ],
  },
  {
    slug: 'snowbasin',
    name: 'Snowbasin',
    area: 'Ogden',
    lat: 41.216,
    lon: -111.857,
    snotel: '332:UT:SNTL',
    links: [
      { label: 'conditions', href: 'https://www.snowbasin.com/The-Mountain/Mountain-Report' },
      { label: 'cams', href: 'https://www.snowbasin.com/The-Mountain/Web-Cams' },
      { label: 'map', href: 'https://www.snowbasin.com/The-Mountain/Trail-Maps' },
      { label: 'parking', href: 'https://www.snowbasin.com/About/Getting-Here' },
    ],
    cams: [
      'f9e1b19a-a72f-4319-8c01-0fd3e4392efb',
      '5af99fc0-02f8-4dc2-8e9a-ba20ad3093c5',
      '62101bfb8db58d080b9eac84',
      '61e1c348e73e870b5583f203',
      '64d11bfc3523045919f02c59',
      '6192dda05233cdcad76d7dbb',
      '621944fbaaab8d0820944246',
      '65652b917efa88233092a64d',
    ].map((id, i) => ({
      id: `sb-widget-${i + 1}`,
      label: i === 0 ? 'Snow Stake (24h)' : `Snowbasin cam ${i + 1}`,
      kind: 'iframe' as const,
      embed: `/api/hdrelay/${id}`,
      access: 'restricted' as const,
    })),
  },
]

export type Corridor = {
  id: 'lcc' | 'bcc' | 'parleys'
  name: string
  route: string
  resorts: string[]
  camFilter: string
}

export const CORRIDORS: Corridor[] = [
  {
    id: 'lcc',
    name: 'Little Cottonwood',
    route: 'SR-210',
    resorts: ['alta', 'snowbird'],
    camFilter: 'SR-210',
  },
  {
    id: 'bcc',
    name: 'Big Cottonwood',
    route: 'SR-190',
    resorts: ['brighton', 'solitude'],
    camFilter: 'SR-190',
  },
  {
    id: 'parleys',
    name: "Parley's",
    route: 'I-80',
    resorts: ['deer-valley'],
    camFilter: 'Parleys',
  },
]

export const resortBySlug = (slug: string) => RESORTS.find((r) => r.slug === slug)
export const allCams = () => RESORTS.flatMap((r) => r.cams.map((c) => ({ ...c, resort: r.slug })))
export const findCam = (id: string) => allCams().find((c) => c.id === id)
