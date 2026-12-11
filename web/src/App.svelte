<script lang="ts">
  import CorridorSheet from './CorridorSheet.svelte'
  import ForecastSheet from './ForecastSheet.svelte'
  import SnowSheet from './SnowSheet.svelte'
  import Snowfall from './Snowfall.svelte'
  import Snowflake from './Snowflake.svelte'
  import Sparkbars from './Sparkbars.svelte'
  import type { CamItem, CorridorView, ResortMeta, Summary } from './types.ts'

  let data = $state<Summary | null>(null)
  let error = $state<string | null>(null)
  let tick = $state(0)
  let lastRefresh = $state<number | null>(null)
  let radarOpen = $state(false)
  let radarTick = $state(0)
  let radarStill = $state(false)
  let radarFailed = $state(false)
  let openResorts = $state<Record<string, boolean>>({})
  let openCorridorCams = $state<Record<string, boolean>>({})
  let failed = $state<Record<string, boolean>>({})

  let gallery = $state<CamItem[]>([])
  let gi = $state(0)
  const openCam = $derived(gallery.length ? (gallery[gi] ?? null) : null)

  // Logo flourish: on a hover-capable pointer it runs only while hovering
  // (clicking does nothing). On touch, a tap runs it for 3s; tapping again
  // while it's running stops it early.
  let logoHover = $state(false)
  let logoBurst = $state(false)
  let logoPointer = 'mouse'
  let burstTimer: ReturnType<typeof setTimeout> | undefined
  const flaking = $derived(logoHover || logoBurst)

  function snowBurst() {
    if (logoPointer !== 'touch') return
    clearTimeout(burstTimer)
    if (logoBurst) {
      logoBurst = false
      return
    }
    logoBurst = true
    burstTimer = setTimeout(() => {
      logoBurst = false
    }, 3_000)
  }

  $effect(() => () => clearTimeout(burstTimer))

  let sheetId = $state<string | null>(null)
  const sheet = $derived(sheetId ? (data?.corridors.find((c) => c.id === sheetId) ?? null) : null)

  let fcstSlug = $state<string | null>(null)
  const fcst = $derived(fcstSlug ? (data?.forecast?.resorts.find((r) => r.slug === fcstSlug) ?? null) : null)

  let snowSlug = $state<string | null>(null)
  const snowRow = $derived(
    snowSlug ? (data?.snow.rows.find((r) => r.slug === snowSlug) ?? null) : null,
  )

  const resortNames = $derived(
    Object.fromEntries((data?.resorts ?? []).map((r) => [r.slug, r.name])) as Record<string, string>,
  )

  async function load() {
    try {
      const res = await fetch('/api/summary', { cache: 'no-store' })
      if (!res.ok) throw new Error(`API ${res.status}`)
      const next = (await res.json()) as Summary
      data = next
      lastRefresh = Date.parse(next.generatedAt) || Date.now()
      // The service worker serves the last good response when the network is down.
      error = res.headers.get('x-snow-cache') === 'stale' ? 'offline, showing saved data' : null
    } catch (err) {
      error = (err as Error).message
    }
  }

  $effect(() => {
    void load()
    const id = setInterval(() => void load(), 5 * 60_000)
    return () => clearInterval(id)
  })

  // Camera/radar images keep refreshing while the page is open.
  $effect(() => {
    const id = setInterval(() => tick++, 90_000)
    return () => clearInterval(id)
  })

  // While the radar is open, re-pull it at the NWS cadence (not every minute).
  $effect(() => {
    if (!radarOpen) return
    const id = setInterval(() => radarTick++, 5 * 60_000)
    return () => clearInterval(id)
  })

  $effect(() => {
    const sync = () => {
      const h = location.hash.replace('#', '')
      if (h.startsWith('fcst-')) {
        fcstSlug = h.slice(5)
        sheetId = null
        snowSlug = null
        return
      }
      if (h.startsWith('snow-')) {
        snowSlug = h.slice(5)
        sheetId = null
        fcstSlug = null
        return
      }
      sheetId = ['lcc', 'bcc', 'parleys'].includes(h) ? h : null
      fcstSlug = null
      snowSlug = null
    }
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  })

  // Freeze the page behind any overlay so wheel/touch scroll only moves the modal.
  const overlayOpen = $derived(!!sheetId || !!fcstSlug || !!snowSlug || !!openCam)
  $effect(() => {
    document.documentElement.classList.toggle('modal-open', overlayOpen)
    return () => document.documentElement.classList.remove('modal-open')
  })

  function openCanyon(id: string) {
    location.hash = id
    sheetId = id
    fcstSlug = null
    snowSlug = null
  }

  function openForecast(slug: string) {
    location.hash = `fcst-${slug}`
    fcstSlug = slug
    sheetId = null
    snowSlug = null
  }

  function openSnow(slug: string) {
    location.hash = `snow-${slug}`
    snowSlug = slug
    sheetId = null
    fcstSlug = null
  }

  function closeSheet() {
    history.pushState(null, '', location.pathname + location.search)
    sheetId = null
    fcstSlug = null
    snowSlug = null
  }

  function toggleResort(slug: string) {
    openResorts[slug] = !openResorts[slug]
  }

  function toggleCorridorCams(id: string) {
    openCorridorCams[id] = !openCorridorCams[id]
  }

  function openGallery(items: CamItem[], index: number) {
    gallery = items
    gi = index
  }

  function closeGallery() {
    gallery = []
    gi = 0
  }

  function step(delta: number) {
    if (!gallery.length) return
    gi = (gi + delta + gallery.length) % gallery.length
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      if (openCam) closeGallery()
      else if (sheetId || fcstSlug || snowSlug) closeSheet()
      return
    }
    if (!openCam) return
    if (e.key === 'ArrowRight') step(1)
    if (e.key === 'ArrowLeft') step(-1)
  }

  const fmt = (v: number | null): string => {
    if (v === null || v === undefined) return '—'
    if (Math.abs(v - Math.round(v)) < 0.05) return String(Math.round(v))
    return v.toFixed(1)
  }

  const camSrc = (id: string) => `/api/cam/${id}?t=${tick}`

  // The public edition is not allowed to proxy YouTube, so it hotlinks thumbnails.
  const thumbSrc = (embed: string | null | undefined) =>
    !embed
      ? ''
      : data?.edition === 'public'
        ? `https://i.ytimg.com/vi/${embed}/hqdefault.jpg`
        : `/api/yt/${embed}`

  const radarSrc = () => `/api/radar?${radarStill ? 'still=1&' : ''}t=${radarTick}`

  const dayLabel = (iso: string): string =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    })

  /** Aggregate hourly forecast into NWS 6-hour blocks (00/06/12/18Z). */
  function blockStrip(hours: { t: string; snowIn: number }[], horizon: number) {
    const SIX_H = 6 * 3600_000
    const slice = hours.slice(0, horizon)
    const values: number[] = []
    const labels: string[] = []
    if (!slice.length) return { values, labels }
    const firstMs = new Date(slice[0]!.t).getTime()
    const lastMs = new Date(slice[slice.length - 1]!.t).getTime()
    let cursor = firstMs
    let guard = 0
    while (cursor <= lastMs && guard++ < 20) {
      const boundary = Math.ceil((cursor + 1) / SIX_H) * SIX_H
      const end = Math.min(boundary, lastMs + 3600_000)
      const chunk = slice.filter((h) => {
        const t = new Date(h.t).getTime()
        return t >= cursor && t < end
      })
      if (chunk.length) {
        values.push(Math.round(chunk.reduce((a, h) => a + h.snowIn, 0) * 10) / 10)
        const day = new Date(cursor).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/Denver' })
        const time = new Date(cursor).toLocaleTimeString('en-US', { hour: 'numeric', timeZone: 'America/Denver' })
        const partial = cursor === firstMs && firstMs % SIX_H !== 0
        labels.push(partial ? 'now' : `${day} ${time}`)
      }
      cursor = end
    }
    return { values, labels }
  }

  function corridorItems(c: CorridorView): CamItem[] {
    return c.cams.map((cam) => ({ id: cam.id, label: cam.label, kind: 'image' as const, tag: null }))
  }

  function resortItems(r: ResortMeta): CamItem[] {
    return r.cams.map((cam) => ({ id: cam.id, label: cam.label, kind: cam.kind, embed: cam.embed, tag: cam.tag }))
  }

  function embedSrc(cam: CamItem): string {
    if (cam.kind === 'youtube') {
      if (cam.embed?.startsWith('live:')) {
        return `https://www.youtube-nocookie.com/embed/live_stream?channel=${cam.embed.slice(5)}&autoplay=1&mute=1`
      }
      return `https://www.youtube-nocookie.com/embed/${cam.embed}?autoplay=1&mute=1&rel=0`
    }
    return cam.embed ?? ''
  }

  function refreshLabel(ms: number): string {
    const d = new Date(ms)
    const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    if (d.toDateString() === new Date().toDateString()) return time
    return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`
  }
</script>

<svelte:window onkeydown={onKey} />

<Snowfall active={flaking} />

<header class="top">
  <h1 class="brand">
    <button
      type="button"
      class="logo-btn"
      aria-label="snow — make it snow"
      onpointerenter={(e) => {
        if (e.pointerType !== 'touch') logoHover = true
      }}
      onpointerleave={() => {
        logoHover = false
      }}
      onpointerdown={(e) => {
        logoPointer = e.pointerType
      }}
      onclick={snowBurst}
    >
      <span class="logo-flake"><Snowflake spinning={flaking} /></span>
      <span class="wordmark">snow</span>
    </button>
  </h1>
  <div class="stamp">
    {#if lastRefresh}
      <span>last refreshed at {refreshLabel(lastRefresh)}</span>
    {/if}
    <button class="ghost" onclick={() => void load()}>refresh</button>
  </div>
</header>

{#if error && !data}
  <div class="err">Couldn't reach the API: {error}</div>
{:else if error}
  <div class="banner">Couldn't refresh — {error}</div>
{/if}

{#if !data}
  <div class="skeleton">Loading… (first run fetches NOAA snow analyses and UDOT feeds)</div>
{:else}
  <section>
    <div class="sec-head">
      <h2>Recent snow</h2>
    </div>
    <div class="panel scroll-x">
      <table class="board">
        <thead>
          <tr>
            <th>Resort</th>
            <th>24h</th>
            <th class="c48">48h</th>
            <th class="c72">72h</th>
            <th>7d</th>
            <th class="cstorm">Storm</th>
            <th>Season</th>
            <th class="cbase">Base</th>
            <th class="cspark">14d</th>
          </tr>
        </thead>
        <tbody>
          {#each data.snow.rows as r (r.slug)}
            <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
            <tr
              class="row-link"
              onclick={(e) => {
                // The sparkbar column selects a day instead of opening the modal.
                if (e.target instanceof Element && e.target.closest('.sparkcell')) return
                openSnow(r.slug)
              }}
            >
              <th scope="row">
                <button class="linkish">
                  <span class="name">{r.name}</span>
                  <span class="area">{r.area}</span>
                  {#if r.measured}
                    <span
                      class="gauge"
                      title={`Measured daily snowfall at ${r.measured.label} (8,710–8,740 ft): ${fmt(r.measured.season)}" season, ${fmt(r.measured.d7)}" last 7d. The NOAA 4 km analysis above reads ${fmt(r.season)}" for the same period.`}
                    >
                      gauge {fmt(r.measured.season)}&Prime;
                    </span>
                  {/if}
                </button>
              </th>
              <td class="n" class:zero={!r.h24}>{fmt(r.h24)}<span class="unit">″</span></td>
              <td class="n c48" class:zero={!r.h48}>{fmt(r.h48)}<span class="unit">″</span></td>
              <td class="n c72" class:zero={!r.h72}>{fmt(r.h72)}<span class="unit">″</span></td>
              <td class="n" class:zero={!r.d7}>{fmt(r.d7)}<span class="unit">″</span></td>
              <td class="n cstorm" class:zero={!r.storm}>{fmt(r.storm)}<span class="unit">″</span></td>
              <td class="season">{fmt(r.season)}<span class="unit">″</span></td>
              <td class="base cbase" title={`SNOTEL ${r.wteq != null ? `${r.wteq}in SWE` : ''}`}>
                {fmt(r.base)}<span class="unit">″</span>{#if r.baseDelta != null && r.baseDelta > 0}<span class="unit"> +{fmt(r.baseDelta)}</span>{/if}
              </td>
              <td class="sparkcell cspark"><Sparkbars values={r.spark} labels={r.sparkDates.map(dayLabel)} /></td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </section>

  {#if data.forecast}
    <section>
      <div class="sec-head">
        <h2>Forecast</h2>
      </div>
      <div class="panel scroll-x">
        <table class="board">
          <thead>
            <tr>
              <th>Resort</th>
              <th>24h</th>
              <th>48h</th>
              <th>72h</th>
              <th class="cspark">48h</th>
            </tr>
          </thead>
          <tbody>
            {#each data.forecast.resorts as f (f.slug)}
              {@const strip = blockStrip(f.hours, 48)}
              <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
              <tr
                class="row-link"
                onclick={(e) => {
                  // The sparkbar column selects a block instead of opening the modal.
                  if (e.target instanceof Element && e.target.closest('.sparkcell')) return
                  openForecast(f.slug)
                }}
              >
                <th scope="row">
                  <button class="linkish">
                    <span class="name">{f.name}</span>
                    <span class="area">{f.cell}</span>
                  </button>
                </th>
                <td class="n">{fmt(f.totals.h24)}<span class="unit">″</span></td>
                <td class="n">{fmt(f.totals.h48)}<span class="unit">″</span></td>
                <td class="n">{fmt(f.totals.h72)}<span class="unit">″</span></td>
                <td class="sparkcell cspark">
                  <Sparkbars values={strip.values} labels={strip.labels} />
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </section>
  {/if}

  <section>
    <div class="sec-head">
      <h2>Radar</h2>
      <button class="ghost" aria-expanded={radarOpen} onclick={() => (radarOpen = !radarOpen)}>
        {radarOpen ? 'hide' : 'show'}
      </button>
    </div>
    {#if radarOpen}
      <div class="panel radar-panel">
        {#if radarFailed}
          <div class="radar-foot">Radar image unavailable right now.</div>
        {:else}
          <img
            src={radarSrc()}
            alt="NWS KMTX radar loop, Salt Lake City"
            onerror={() => {
              if (!radarStill) radarStill = true
              else radarFailed = true
            }}
          />
          <div class="radar-foot">
            NWS RIDGE · KMTX Salt Lake · updates about every 5 min ·
            <a href="https://radar.weather.gov/station/KMTX/" target="_blank" rel="noreferrer">high-res radar</a> ·
            <a href="https://radar.weather.gov/station/KMTX/standard" target="_blank" rel="noreferrer">standard radar</a>
          </div>
        {/if}
      </div>
    {/if}
  </section>

  <section>
    <div class="sec-head">
      <h2>Canyons</h2>
    </div>
    <div class="corridors">
      {#each data.corridors as corridor (corridor.id)}
        <article class="card">
          <div class="card-head">
            <h3><button class="linkish" onclick={() => openCanyon(corridor.id)}>{corridor.name}</button></h3>
            <span class="route">{corridor.route}</span>
          </div>

          {#if corridor.laneClosures.length}
            <div class="facts">
              {#each corridor.laneClosures.slice(0, 2) as c}
                <span class="chip closed">{c.name}</span>
              {/each}
            </div>
          {/if}

          {#if openCorridorCams[corridor.id]}
            <div class="camrow">
              {#each corridor.cams as cam, i (cam.id)}
                <button
                  class="strip-cam"
                  title={cam.label}
                  onclick={() => openGallery(corridorItems(corridor), i)}
                >
                  {#if failed[cam.id]}
                    <span class="ph"></span>
                  {:else}
                    <img
                      src={camSrc(cam.id)}
                      alt={cam.label}
                      loading="lazy"
                      onerror={() => (failed[cam.id] = true)}
                    />
                  {/if}
                </button>
              {/each}
            </div>
          {/if}

          {#if corridor.cams.length}
            <div class="card-foot">
              <button
                class="cam-toggle"
                aria-expanded={!!openCorridorCams[corridor.id]}
                onclick={() => toggleCorridorCams(corridor.id)}
              >
                <span class="caret" class:open={!!openCorridorCams[corridor.id]}>▸</span>
                {corridor.cams.length} cams
              </button>
            </div>
          {/if}
        </article>
      {/each}
    </div>
  </section>

  <section>
    <div class="sec-head">
      <h2>{data.edition === 'public' ? 'Resorts' : 'Cameras'}</h2>
    </div>
    {#each data.resorts as resort (resort.slug)}
      <div class="resort">
        <div class="resort-head">
          {#if resort.cams.length}
            <button
              class="cam-toggle"
              aria-expanded={!!openResorts[resort.slug]}
              onclick={() => toggleResort(resort.slug)}
            >
              <span class="caret" class:open={!!openResorts[resort.slug]}>▸</span>
              <span class="name">{resort.name}</span>
            </button>
          {:else}
            <span class="name">{resort.name}</span>
          {/if}
          <span class="area">{resort.area}</span>
          <span class="resort-links">
            {#each resort.links as link, i (link.href)}
              {#if i > 0}<span class="sep">·</span>{/if}
              <a href={link.href} target="_blank" rel="noreferrer">{link.label}</a>
            {/each}
          </span>
        </div>
        {#if resort.cams.length && openResorts[resort.slug]}
          <div class="camgrid">
            {#each resort.cams as cam, i (cam.id)}
            <button class="cam" onclick={() => openGallery(resortItems(resort), i)}>
              {#if cam.kind === 'image'}
                {#if failed[cam.id]}
                  <span class="ph"></span>
                {:else}
                  <img
                    src={camSrc(cam.id)}
                    alt={cam.label}
                    loading="lazy"
                    onerror={() => (failed[cam.id] = true)}
                  />
                {/if}
              {:else if cam.kind === 'youtube' && cam.embed && !cam.embed.startsWith('live:')}
                {#if failed[cam.id]}
                  <span class="ph"></span>
                {:else}
                  <img
                    src={thumbSrc(cam.embed)}
                    alt={cam.label}
                    loading="lazy"
                    onerror={() => (failed[cam.id] = true)}
                  />
                {/if}
              {:else if cam.preview}
                {#if failed[cam.id]}
                  <span class="ph"></span>
                {:else}
                  <img
                    src={`${cam.preview}?t=${tick}`}
                    alt={cam.label}
                    loading="lazy"
                    onerror={() => (failed[cam.id] = true)}
                  />
                {/if}
              {:else}
                <span class="ph"></span>
              {/if}
              {#if cam.kind !== 'image'}
                <span class="play">▶</span>
              {/if}
              {#if cam.tag}
                <span class="tag">{cam.tag}</span>
              {/if}
              <span class="lbl">{cam.label}</span>
            </button>
            {/each}
          </div>
        {/if}
      </div>
    {/each}
  </section>

  <section>
    <div class="sec-head"><h2>Links</h2></div>
    <div class="panel" style="padding: 12px">
      <div class="links">
        <div>
          <h4>Canyons &amp; roads</h4>
          <ul>
            <li><a href="https://cottonwoodcanyons.udot.utah.gov/road-information/" target="_blank" rel="noreferrer">UDOT Cottonwoods status</a></li>
            <li><a href="https://udottraffic.utah.gov/map" target="_blank" rel="noreferrer">UDOT traffic map</a></li>
            <li><a href="https://udottraffic.utah.gov/cctv?filters%5B0%5D%5Bi%5D=2&filters%5B0%5D%5Bs%5D=SR+210" target="_blank" rel="noreferrer">SR-210 cameras</a></li>
            <li><a href="https://udottraffic.utah.gov/cctv?filters%5B0%5D%5Bi%5D=2&filters%5B0%5D%5Bs%5D=SR+190" target="_blank" rel="noreferrer">SR-190 cameras</a></li>
          </ul>
        </div>
        <div>
          <h4>Forecast</h4>
          <ul>
            <li><a href="https://www.weather.gov/slc/" target="_blank" rel="noreferrer">NWS Salt Lake</a></li>
            <li><a href="https://forecast.weather.gov/MapClick.php?lat=40.5900&amp;lon=-111.6400" target="_blank" rel="noreferrer">Alta/Snowbird 7-day</a></li>
            <li><a href="https://forecast.weather.gov/MapClick.php?lat=40.6012&amp;lon=-111.5839" target="_blank" rel="noreferrer">Brighton/Solitude 7-day</a></li>
          </ul>
        </div>
        <div>
          <h4>Backcountry</h4>
          <ul>
            <li><a href="https://utahavalanchecenter.org/forecast/salt-lake" target="_blank" rel="noreferrer">UAC Salt Lake</a></li>
            <li><a href="https://avalanche.org/" target="_blank" rel="noreferrer">Avalanche.org</a></li>
            <li><a href="https://www.weather.gov/slc/AvalancheWeather" target="_blank" rel="noreferrer">NWS avalanche weather</a></li>
            <li><a href="https://wbskiing.com/desktop.php" target="_blank" rel="noreferrer">WBSkiing</a></li>
          </ul>
        </div>
        <div>
          <h4>Elsewhere</h4>
          <ul>
            <li><a href="https://wasatchroads.com/" target="_blank" rel="noreferrer">Wasatch Roads</a></li>
            <li><a href="https://snocastutah.com/" target="_blank" rel="noreferrer">SnoCast Utah</a></li>
            <li><a href="https://snowcast.ski/" target="_blank" rel="noreferrer">SnowCast</a></li>
          </ul>
        </div>
      </div>
    </div>
  </section>

  <footer>
    Snow: NOAA National Gridded Snowfall Analysis (4 km grid, 12Z runs; Alta/Snowbird and Brighton/Solitude share a
    cell) with ACIS station gauges where a real snowfall element exists. Base depth: NRCS SNOTEL. Forecast: NWS
    gridpoints. Roads: UDOT ArcGIS services. Cams: resort-owned feeds, proxied and cached. Not affiliated with any
    resort or agency — verify before you drive.
  </footer>
{/if}

{#if sheet}
  <CorridorSheet
    corridor={sheet}
    {resortNames}
    onclose={closeSheet}
    onopen={(items, index) => openGallery(items, index)}
  />
{/if}

{#if snowRow}
  <SnowSheet row={snowRow} seasonStart={data?.snow.seasonStart ?? null} onclose={closeSheet} />
{/if}

{#if fcst}
  <ForecastSheet resort={fcst} onclose={closeSheet} />
{/if}

{#if openCam}
  <div
    class="lightbox"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) closeGallery()
    }}
  >
    <div class="lb-head">
      <span class="lb-title">{openCam.label}</span>
      <span class="lb-count">{gi + 1} / {gallery.length}</span>
      <button class="close" onclick={closeGallery}>close</button>
    </div>
    <div class="lb-body">
      {#if gallery.length > 1}
        <button class="nav prev" aria-label="previous camera" onclick={() => step(-1)}>‹</button>
      {/if}
      {#if openCam.kind === 'image'}
        <img src={camSrc(openCam.id)} alt={openCam.label} />
      {:else}
        <iframe
          src={embedSrc(openCam)}
          title={openCam.label}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowfullscreen
        ></iframe>
      {/if}
      {#if gallery.length > 1}
        <button class="nav next" aria-label="next camera" onclick={() => step(1)}>›</button>
      {/if}
    </div>
  </div>
{/if}
