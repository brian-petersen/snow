<script lang="ts">
  type Flake = {
    id: number
    x: number
    drift: number
    dur: number
    delay: number
    size: number
    opacity: number
  }

  let { active = false }: { active?: boolean } = $props()

  let flakes = $state<Flake[]>([])
  let seq = 0

  $effect(() => {
    if (!active) return

    // Intentionally not gated on prefers-reduced-motion: this is a short,
    // explicitly user-triggered flourish (hover/click on the logo), not
    // ambient animation.
    // Keep the authoritative list non-reactive so spawning doesn't retrigger
    // this effect; only the rendered copy is reactive.
    const list: Flake[] = []
    let id = seq

    const spawn = (count: number) => {
      for (let i = 0; i < count; i++) {
        list.push({
          id: ++id,
          x: Math.random() * 100,
          drift: (Math.random() - 0.5) * 150,
          dur: 1.8 + Math.random() * 1.8,
          delay: Math.random() * 0.4,
          size: 6 + Math.random() * 9,
          opacity: 0.35 + Math.random() * 0.55,
        })
      }
      if (list.length > 110) list.splice(0, list.length - 110)
      seq = id
      flakes = list.slice()
    }

    spawn(28)
    const timer = setInterval(() => spawn(5), 320)
    return () => clearInterval(timer)
  })

  function done(id: number) {
    flakes = flakes.filter((f) => f.id !== id)
  }
</script>

{#if flakes.length}
  <div class="snowfall" aria-hidden="true">
    {#each flakes as f (f.id)}
      <span
        class="flake"
        style={`left:${f.x}%;--d:${f.dur}s;--delay:${f.delay}s;--drift:${f.drift}px;--size:${f.size}px;--op:${f.opacity}`}
        onanimationend={() => done(f.id)}
      >
        ❄
      </span>
    {/each}
  </div>
{/if}

<style>
  .snowfall {
    position: fixed;
    inset: 0;
    z-index: 45;
    overflow: hidden;
    pointer-events: none;
  }
  .flake {
    position: absolute;
    top: -24px;
    font-size: var(--size);
    line-height: 1;
    color: var(--snow);
    opacity: var(--op);
    text-shadow: 0 0 6px rgba(219, 234, 254, 0.35);
    animation: flake-fall var(--d) linear var(--delay) forwards;
    will-change: transform, opacity;
  }
  @keyframes flake-fall {
    0% {
      transform: translate3d(0, 0, 0) rotate(0deg);
    }
    50% {
      transform: translate3d(var(--drift), 55vh, 0) rotate(180deg);
    }
    100% {
      transform: translate3d(0, 108vh, 0) rotate(360deg);
      opacity: 0;
    }
  }
</style>
