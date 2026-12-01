<script lang="ts">
  import type { ForecastHour, ResortForecast } from './types.ts'

  let { resort, onclose }: { resort: ResortForecast; onclose: () => void } = $props()

  let hover = $state<number | null>(null)
  let chartEl = $state<SVGSVGElement | null>(null)

  /** Map a pointer/finger position to the 6h block under it. Taps select and stay selected. */
  function pickBlock(clientX: number) {
    const el = chartEl
    if (!el || !blocks.length) return
    const rect = el.getBoundingClientRect()
    if (!rect.width) return
    const frac = Math.min(0.999999, Math.max(0, (clientX - rect.left) / rect.width))
    const i = blocks.findIndex((b) => frac >= b.i0 / N && frac < b.i1 / N)
    if (i >= 0) hover = i
  }

  const hours: ForecastHour[] = $derived(resort.hours)
  const N = $derived(hours.length || 72)

  const temps = $derived(hours.map((h) => h.tempF).filter((v): v is number => v !== null))
  const minT = $derived(temps.length ? Math.min(...temps) : 0)
  const maxT = $derived(temps.length ? Math.max(...temps) : minT + 1)
  const spanT = $derived(maxT - minT || 1)

  function tempY(t: number | null): number {
    if (t === null) return 95
    return 95 - ((t - minT) / spanT) * 80
  }

  const tempPoints = $derived(
    hours.map((h, i) => `${(((i + 0.5) / N) * 100).toFixed(2)},${tempY(h.tempF).toFixed(1)}`).join(' '),
  )

  const dayMarks = $derived(
    hours
      .map((h, i) => ({ i, d: new Date(h.t) }))
      .filter(({ d }) => new Date(d.toLocaleString('en-US', { timeZone: 'America/Denver' })).getHours() === 0)
      .map(({ i, d }) => ({
        left: (i / N) * 100,
        label: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/Denver' }),
      })),
  )

  const SIX_H = 6 * 3600_000

  const dayOf = (ms: number) =>
    new Date(ms).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/Denver' })
  const timeOf = (ms: number) =>
    new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', timeZone: 'America/Denver' })

  // Rows (and chart bars) follow NWS's own 6-hour grid blocks (00/06/12/18Z).
  const blocks = $derived.by(() => {
    if (!hours.length) return []
    const firstMs = new Date(hours[0]!.t).getTime()
    const lastMs = new Date(hours[hours.length - 1]!.t).getTime()
    const rows = []
    let startIdx = 0
    let cursor = firstMs
    let guard = 0

    while (startIdx < hours.length && guard++ < 20) {
      const boundary = Math.ceil((cursor + 1) / SIX_H) * SIX_H
      const blockEnd = Math.min(boundary, lastMs + 3600_000)

      let endIdx = startIdx
      while (endIdx < hours.length && new Date(hours[endIdx]!.t).getTime() < blockEnd) endIdx++
      if (endIdx === startIdx) break

      const chunk = hours.slice(startIdx, endIdx)
      const snow = chunk.reduce((a, h) => a + h.snowIn, 0)
      const ts = chunk.map((h) => h.tempF).filter((v): v is number => v !== null)
      const winds = chunk.map((h) => h.windMph).filter((v): v is number => v !== null)
      const gusts = chunk.map((h) => h.gustMph).filter((v): v is number => v !== null)
      const pops = chunk.map((h) => h.pop).filter((v): v is number => v !== null)
      const weather = chunk.map((h) => h.weather).find((w) => w && w.length > 2) ?? null
      const partial = cursor === firstMs && firstMs % SIX_H !== 0
      const crosses = dayOf(blockEnd) !== dayOf(cursor)

      rows.push({
        key: chunk[0]!.t,
        i0: startIdx,
        i1: endIdx,
        time: `${partial ? 'now' : `${dayOf(cursor)} ${timeOf(cursor)}`}–${crosses ? `${dayOf(blockEnd)} ` : ''}${timeOf(blockEnd)}`,
        snow: Math.round(snow * 10) / 10,
        temp: ts.length ? `${Math.round(Math.min(...ts))}–${Math.round(Math.max(...ts))}°` : '—',
        wind: winds.length ? Math.round(Math.max(...winds)) : null,
        gust: gusts.length ? Math.round(Math.max(...gusts)) : null,
        pop: pops.length ? Math.round(Math.max(...pops)) : null,
        weather,
      })

      cursor = blockEnd
      startIdx = endIdx
    }
    return rows
  })

  const maxBlockSnow = $derived(Math.max(0.2, ...blocks.map((b) => b.snow)))

  const hoverBlock = $derived(hover !== null ? (blocks[hover] ?? null) : null)

  function blockText(b: NonNullable<typeof hoverBlock>): string {
    const bits = [
      b.time,
      `${b.snow}″`,
      b.temp,
      b.gust !== null ? `gust ${b.gust} mph` : null,
      b.pop !== null ? `${b.pop}%` : null,
      b.weather,
    ].filter((x): x is string => Boolean(x))
    return bits.join(' · ')
  }

  const fmt = (v: number | null): string => (v === null ? '—' : String(Math.round(v)))

  const updated = $derived(
    resort.updatedAt
      ? new Date(resort.updatedAt).toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          timeZone: 'America/Denver',
        })
      : '—',
  )
</script>

<div
  class="sheet"
  role="dialog"
  aria-modal="true"
  aria-label={`${resort.name} forecast`}
  tabindex="-1"
  onclick={(e) => {
    if (e.target === e.currentTarget) onclose()
  }}
  onkeydown={(e) => {
    if (e.key === 'Escape') onclose()
  }}
>
  <div class="sheet-panel">
    <header class="sheet-head">
      <div class="sheet-title">
        <h2>{resort.name}</h2>
        <span class="route">{resort.cell}</span>
        <span class="sheet-sub">updated {updated}</span>
      </div>
      <button class="close" onclick={onclose}>close</button>
    </header>

    <div class="fc-totals">
      <span>next 6h <b>{resort.totals.h6}″</b></span>
      <span>24h <b>{resort.totals.h24}″</b></span>
      <span>48h <b>{resort.totals.h48}″</b></span>
      <span>72h <b>{resort.totals.h72}″</b></span>
      <span>gust <b>{fmt(resort.maxGust24)} mph</b></span>
    </div>

    <div class="fc-readout">{hoverBlock ? blockText(hoverBlock) : ''}</div>

    <div class="fc-chart" role="presentation">
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        bind:this={chartEl}
        onpointerdown={(e) => pickBlock(e.clientX)}
        onpointermove={(e) => {
          if (e.pointerType === 'mouse' || e.buttons) pickBlock(e.clientX)
        }}
        onpointerleave={(e) => {
          if (e.pointerType === 'mouse') hover = null
        }}
      >
        {#each blocks as b, bi (b.key)}
          <rect
            class="fc-bar"
            class:on={hover === bi}
            class:zero={b.snow <= 0}
            x={(b.i0 / N) * 100 + 0.8}
            y={100 - (b.snow > 0 ? (b.snow / maxBlockSnow) * 88 : 1.4)}
            width={Math.max(0.6, ((b.i1 - b.i0) / N) * 100 - 1.6)}
            height={b.snow > 0 ? (b.snow / maxBlockSnow) * 88 : 1.4}
          ></rect>
        {/each}
        <polyline class="fc-temp" points={tempPoints} vector-effect="non-scaling-stroke"></polyline>
        {#if hover !== null && hoverBlock}
          <rect
            class="fc-block-hl"
            x={(hoverBlock.i0 / N) * 100}
            y="0"
            width={((hoverBlock.i1 - hoverBlock.i0) / N) * 100}
            height="100"
          ></rect>
        {/if}
        {#each blocks as b (b.key)}
          <rect
            class="fc-hit"
            x={(b.i0 / N) * 100}
            y="0"
            width={((b.i1 - b.i0) / N) * 100}
            height="100"
            role="presentation"
          ></rect>
        {/each}
      </svg>
      <div class="fc-days">
        {#each dayMarks as m}
          <span style={`left:${m.left}%`}>{m.label}</span>
        {/each}
      </div>
      <div class="fc-legend">
        <span>bars = snow per 6 h block, peak {maxBlockSnow}″</span>
        <span>line = temp {minT}–{maxT}°F</span>
      </div>
    </div>

    <div class="scroll-x">
      <table class="fc-table">
        <thead>
          <tr>
            <th>6h block</th>
            <th>Snow</th>
            <th>Temp</th>
            <th>Wind</th>
            <th>Gust</th>
            <th>POP</th>
            <th>Sky</th>
          </tr>
        </thead>
        <tbody>
          {#each blocks as b (b.key)}
            <tr
              class:hot={hoverBlock?.key === b.key}
              onmouseenter={() => (hover = blocks.indexOf(b))}
              onmouseleave={() => (hover = null)}
            >
              <td>{b.time}</td>
              <td class="snow">{b.snow ? `${b.snow}″` : '—'}</td>
              <td>{b.temp}</td>
              <td>{fmt(b.wind)} mph</td>
              <td>{fmt(b.gust)} mph</td>
              <td>{b.pop === null ? '—' : `${b.pop}%`}</td>
              <td class="sky">{b.weather ?? '—'}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
</div>
