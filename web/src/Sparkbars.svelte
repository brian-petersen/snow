<script lang="ts">
  let { values, labels }: { values: number[]; labels: string[] } = $props()

  let hover = $state<number | null>(null)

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
<div class="sparkwrap" onmouseleave={() => (hover = null)} role="presentation">
  <div class="readout" aria-live="polite">{hover !== null ? label(hover) : ''}</div>
  <div class="bars">
    {#each values as v, i}
      <span
        class="slot"
        class:on={hover === i}
        title={label(i)}
        role="presentation"
        onmouseenter={() => (hover = i)}
        onclick={() => (hover = hover === i ? null : i)}
      >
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
