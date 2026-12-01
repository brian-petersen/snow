<script lang="ts">
  import { CORRIDOR_LINKS } from './links.ts'
  import type { CamItem, CorridorView } from './types.ts'

  let {
    corridor,
    resortNames,
    onclose,
    onopen,
  }: {
    corridor: CorridorView
    resortNames: Record<string, string>
    onclose: () => void
    onopen: (items: CamItem[], index: number) => void
  } = $props()

  let failed = $state<Record<string, boolean>>({})

  const items: CamItem[] = $derived(
    corridor.cams.map((cam) => ({ id: cam.id, label: cam.label, kind: 'image' as const, tag: null })),
  )
  const link = $derived(CORRIDOR_LINKS[corridor.id] ?? 'https://udottraffic.utah.gov/map')
  const names = $derived(corridor.resorts.map((s) => resortNames[s] ?? s).join(' · '))
</script>

<div
  class="sheet"
  role="dialog"
  aria-modal="true"
  aria-label={corridor.name}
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
        <h2>{corridor.name}</h2>
        <span class="route">{corridor.route}</span>
        <span class="sheet-sub">{names}</span>
      </div>
      <button class="close" onclick={onclose}>close</button>
    </header>

    <div class="facts">
      {#each corridor.laneClosures as c}
        <span class="chip closed">{c.name}</span>
      {/each}
      <a class="chip" href={link} target="_blank" rel="noreferrer">UDOT status →</a>
    </div>

    <div class="sheet-cams">
      {#each items as cam, i (cam.id)}
        <button class="cam" onclick={() => onopen(items, i)}>
          {#if failed[cam.id]}
            <span class="ph"></span>
          {:else}
            <img
              src={`/api/cam/${cam.id}`}
              alt={cam.label}
              loading="lazy"
              onerror={() => (failed[cam.id] = true)}
            />
          {/if}
          <span class="lbl">{cam.label}</span>
        </button>
      {/each}
    </div>
  </div>
</div>
