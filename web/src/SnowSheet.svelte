<script lang="ts">
  import type { SnowRow } from './types.ts'

  let {
    row,
    seasonStart,
    onclose,
  }: { row: SnowRow; seasonStart: string | null; onclose: () => void } = $props()

  let hover = $state<number | null>(null)
  let chartEl = $state<SVGSVGElement | null>(null)

  const values = $derived(row.spark)
  const dates = $derived(row.sparkDates)
  const N = $derived(values.length || 14)

  const peak = $derived(Math.max(0, ...values))
  const maxSnow = $derived(Math.max(0.1, peak))

  /** Trailing 7-day total at each day in the series. */
  const rolling = $derived(
    values.map(
      (_, i) =>
        Math.round(values.slice(Math.max(0, i - 6), i + 1).reduce((a, b) => a + b, 0) * 10) / 10,
    ),
  )
  const peakRoll = $derived(Math.max(0, ...rolling))
  const maxRoll = $derived(Math.max(0.1, peakRoll))

  const barHeight = (v: number): number => (v > 0 ? Math.max(1.2, (v / maxSnow) * 82) : 1.2)
  const rollY = (v: number): number => 96 - (v / maxRoll) * 82

  const rollPoints = $derived(
    rolling.map((v, i) => `${(((i + 0.5) / N) * 100).toFixed(2)},${rollY(v).toFixed(1)}`).join(' '),
  )

  const marks = $derived(
    values
      .map((_, i) => i)
      .filter((i) => (N - 1 - i) % 2 === 0)
      .map((i) => ({
        left: ((i + 0.5) / N) * 100,
        label: dateLabel(dates[i], { weekday: 'short', day: 'numeric' }),
      })),
  )

  const hoverIdx = $derived(hover !== null && hover >= 0 && hover < N ? hover : null)

  /** Map a pointer position to the day under it. Taps select and stay selected. */
  function pickDay(clientX: number) {
    const el = chartEl
    if (!el || !values.length) return
    const rect = el.getBoundingClientRect()
    if (!rect.width) return
    const frac = Math.min(0.999999, Math.max(0, (clientX - rect.left) / rect.width))
    hover = Math.floor(frac * N)
  }

  function dateLabel(iso: string | undefined, opts: Intl.DateTimeFormatOptions): string {
    if (!iso) return ''
    const d = new Date(`${iso}T12:00:00Z`)
    if (Number.isNaN(d.getTime())) return ''
    return d.toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' })
  }

  function dayText(i: number): string {
    const bits = [
      dateLabel(dates[i], { weekday: 'short', month: 'short', day: 'numeric' }),
      `${fmt(values[i])}″`,
      `7d ${fmt(rolling[i])}″`,
    ]
    return bits.join(' · ')
  }

  function fmt(v: number | null | undefined): string {
    if (v === null || v === undefined) return '—'
    return Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1)
  }

  const sub = $derived(`as of ${row.asOf}${seasonStart ? ` · season from ${seasonStart}` : ''}`)
</script>

<div
  class="sheet"
  role="dialog"
  aria-modal="true"
  aria-label={`${row.name} recent snow`}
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
        <h2>{row.name}</h2>
        <span class="route">{row.area}</span>
        <span class="sheet-sub">{sub}</span>
      </div>
      <button class="close" onclick={onclose}>close</button>
    </header>

    <div class="fc-totals">
      <span>24h <b>{fmt(row.h24)}″</b></span>
      <span>48h <b>{fmt(row.h48)}″</b></span>
      <span>72h <b>{fmt(row.h72)}″</b></span>
      <span>7d <b>{fmt(row.d7)}″</b></span>
      <span>storm <b>{fmt(row.storm)}″</b></span>
      <span>season <b>{fmt(row.season)}″</b></span>
      <span>base <b>{fmt(row.base)}″</b>{#if row.baseDelta != null && row.baseDelta !== 0} <b>{row.baseDelta > 0 ? '+' : ''}{fmt(row.baseDelta)}″</b>{/if}</span>
      <span>SWE <b>{fmt(row.wteq)}″</b></span>
      {#if row.measured}
        <span title={row.measured.label}>gauge 7d <b>{fmt(row.measured.d7)}″</b></span>
        <span title={row.measured.label}>gauge season <b>{fmt(row.measured.season)}″</b></span>
      {/if}
    </div>

    <div class="fc-readout">{hoverIdx !== null ? dayText(hoverIdx) : ''}</div>

    <div class="fc-chart" role="presentation">
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        bind:this={chartEl}
        onpointerdown={(e) => pickDay(e.clientX)}
        onpointermove={(e) => {
          if (e.pointerType === 'mouse' || e.buttons) pickDay(e.clientX)
        }}
        onpointerleave={(e) => {
          if (e.pointerType === 'mouse') hover = null
        }}
      >
        {#each values as v, i (dates[i] ?? i)}
          <rect
            class="fc-bar"
            class:on={hover === i}
            class:zero={v <= 0}
            x={(i / N) * 100 + 0.7}
            y={96 - barHeight(v)}
            width={Math.max(0.8, 100 / N - 1.4)}
            height={barHeight(v)}
          ></rect>
        {/each}
        <polyline class="sn-roll" points={rollPoints} vector-effect="non-scaling-stroke"></polyline>
        {#if hoverIdx !== null}
          <rect
            class="fc-block-hl"
            x={(hoverIdx / N) * 100}
            y="0"
            width={100 / N}
            height="100"
          ></rect>
        {/if}
        {#each values as v, i (dates[i] ?? i)}
          <rect
            class="fc-hit"
            x={(i / N) * 100}
            y="0"
            width={100 / N}
            height="100"
            role="presentation"
          ></rect>
        {/each}
      </svg>
      <div class="fc-days">
        {#each marks as m}
          <span style={`left:${m.left}%`}>{m.label}</span>
        {/each}
      </div>
      <div class="fc-legend">
        <span>bars = daily snowfall, peak {fmt(peak)}″</span>
        <span>line = trailing 7-day total, peak {fmt(peakRoll)}″</span>
      </div>
    </div>

    <div class="scroll-x">
      <table class="fc-table">
        <thead>
          <tr>
            <th>Day</th>
            <th>Snow</th>
            <th>7d ending here</th>
          </tr>
        </thead>
        <tbody>
          {#each values.map((_, i) => i).reverse() as i (dates[i] ?? i)}
            <tr
              class:hot={hover === i}
              onmouseenter={() => (hover = i)}
              onmouseleave={() => (hover = null)}
            >
              <td>{dateLabel(dates[i], { weekday: 'short', month: 'short', day: 'numeric' })}</td>
              <td class="snow">{values[i] ? `${fmt(values[i])}″` : '—'}</td>
              <td>{fmt(rolling[i])}″</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

  </div>
</div>
