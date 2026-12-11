import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

// Localhost by default. `WEB_HOST=0.0.0.0 pnpm dev` exposes the dev server to
// other interfaces (e.g. Tailscale). 0.0.0.0/:: map to `true` so HMR advertises
// the browser's hostname instead of a literal 0.0.0.0.
const webHost = process.env.WEB_HOST
const host =
  !webHost ? 'localhost' : webHost === '0.0.0.0' || webHost === '::' || webHost === 'true' ? true : webHost

export default defineConfig({
  plugins: [svelte()],
  server: {
    host,
    port: 5173,
    // Vite 6 blocks requests with unknown Host headers (DNS rebinding guard);
    // this permits Tailscale MagicDNS names like xxx.ts.net.
    allowedHosts: ['.ts.net'],
    proxy: {
      '/api': 'http://127.0.0.1:8787',
    },
  },
})
