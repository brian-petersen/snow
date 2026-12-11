<script lang="ts">
  let { spinning = false }: { spinning?: boolean } = $props()

  const arms = [0, 60, 120, 180, 240, 300]
</script>

<svg
  class="flake"
  class:spinning
  viewBox="0 0 36 36"
  role="presentation"
  aria-hidden="true"
  focusable="false"
>
  {#each arms as angle (angle)}
    <g transform={`rotate(${angle} 18 18)`}>
      <g
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M18 18V4.6" />
        <path d="M18 11.2 13.9 6.6M18 11.2l4.1-4.6" />
        <path d="M18 7.6 15.4 4.9M18 7.6l2.6-2.7" />
      </g>
    </g>
  {/each}
  <circle cx="18" cy="18" r="3" fill="#eef6ff" />
</svg>

<style>
  .flake {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .flake.spinning {
    animation: flake-spin 1.5s linear infinite;
    transform-origin: 50% 50%;
    will-change: transform;
  }
  @keyframes flake-spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
