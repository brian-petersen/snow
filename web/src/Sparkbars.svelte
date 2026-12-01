<script lang="ts">
  let { values, labels }: { values: number[]; labels: string[] } = $props()

  let hover = $state<number | null>(null)
  let bars = $state<HTMLDivElement | null>(null)

  /** Select the slot nearest the pointer/finger so touch works and taps don't toggle off. */
  function pick(clientX: number) {
    const el = bars
    if (!el || !values.length) return
    let best = 0
    let bestDist = Infinity
    for (let i = 0; i < el.children.length; i++) {
      const rect = (el.children[i] as HTMLElement).getBoundingClientRect()
      const dist = Math.abs(clientX - (rect.left + rect.width / 2))
      if (dist < bestDist) {
        bestDist = dist
        best = i
      }
    }
    hover = best
  }

  const max = $derived(Math.max(...values, 1))

  /** Pixel height inside the 18px strip; zeros still get a visible stub. */
  const barPx = (v: number): number => (v > 0 ? Math.max(3, Math.round((v / max) * 15)) : 2)

  function fmt(v: number | undefined): string {
    if (v === null || v === undefined) return '0'
    return Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1)
  }

  function label(i: number): string {
    return `${labels[i] ?? ''} · ${fmt(values[i])}″`
  }
</script>

<!-- Readout sits above the bars so the pointer never covers it. -->
<div
  class="sparkwrap"
  role="presentation"
  onpointerdown={(e) => pick(e.clientX)}
  onpointermove={(e) => {
    if (e.pointerType === 'mouse' || e.buttons) pick(e.clientX)
  }}
  onpointerleave={(e) => {
    if (e.pointerType === 'mouse') hover = null
  }}
>
  <div class="readout" aria-live="polite">{hover !== null ? label(hover) : ''}</div>
  <div class="bars" bind:this={bars}>
    {#each values as v, i}
      <span class="slot" class:on={hover === i} title={label(i)} role="presentation">
        <span
          class="bar"
          class:on={hover === i}
          class:zero={v <= 0}
          style={`height:${barPx(v)}px`}
        ></span>
      </span>
    {/each}
  </div>
</div>
