# snow

A private dashboard for six Wasatch resorts: recent snow totals, canyon conditions, and every live camera
on one page. No accounts, no keys, no scraping.

## Run it

```sh
mise install        # node 26 + pnpm
pnpm install
pnpm dev            # api on :8787, web on :5173 (localhost only)
```

Open <http://localhost:5173>. In production, `pnpm build && pnpm start` serves the built UI from the API on
<http://127.0.0.1:8787>.

To reach the dev server from another device, use `pnpm dev:all` (or `WEB_HOST=0.0.0.0 pnpm dev`), then open
`http://<tailscale-ip>:5173` or your MagicDNS name. The API still binds to localhost; `/api/*` is reached
through Vite's proxy. `WEB_HOST` can also be a specific address.

## What's on the page

| Section | Content | Source | Refresh |
|---|---|---|---|
| Snow | 6 resorts × 24h / 48h / 72h / 7d / storm / season + 14-day sparkline + base depth; row opens a per-resort detail sheet | NOAA National Gridded Snowfall Analysis (4 km, 12Z), NRCS SNOTEL | 3 h |
| Gauge | Measured daily snowfall where a real station exists | ACIS / GHCN-Daily: `ALTA`, `SILVER LAKE BRIGHTON` | 1 h |
| Forecast | 6 resorts × 72 h: snow, temp, wind, gust, POP, NWS weather text; hourly chart + 6 h blocks | `api.weather.gov` gridpoints | 30 min |
| Canyons | LCC, BCC, Parley's: plow count, lane closures, avalanche closure zones, every road cam | UDOT ArcGIS services | 2–5 min |
| Cameras | 46 resort cams + 25 UDOT road cams, proxied and cached; corridor sheet per canyon | resort feeds, UDOT CCTV | 90 s |
| Links | official status / forecast / avalanche pages | — | — |

### Snow numbers

The 24/48/72 h, 7 d, storm and season columns all come from one source: the 12Z National Gridded Snowfall
Analysis. Each daily 24-hour TIF is sampled at the resort coordinates (3×3 max around the point), and the
columns are sums of those daily analyses, so every row shares the same clock and method. Clicking a row opens
a per-resort sheet with the full 14-day series, trailing 7-day totals, base depth/SWE and gauge readings.

Two caveats, both visible in the UI:

- The grid is 4 km, so Alta/Snowbird share a cell, as do Brighton/Solitude. Their numbers will match.
- Two stations publish real daily snowfall (Alta at 8,710 ft, Silver Lake Brighton at 8,740 ft). Those are
  shown as `gauge`, and they usually read *lower* than the gridded analysis. Different measurement, not a bug.

Deer Valley and Snowbasin have no snowfall gauge in the public record, so their numbers are analysis-only.

### Forecast numbers

Each resort's NWS gridpoint (`/gridpoints/SLC/x,y`) is fetched every 30 minutes with `If-Modified-Since`, so most
refreshes are `304`s. `snowfallAmount` (mm) is converted to inches, temperature to °F, wind to mph, and the
variable-length grid intervals are expanded into hourly buckets for the next 72 hours. Accumulation layers hold the
total for their whole interval, so they are divided across the interval's hours before summing — otherwise a 6-hour
value would be counted six times. The 24/48/72 h columns are sums of those hourly buckets. Grid update time is shown
per resort; this is model guidance, not a measurement.

### Road numbers

UDOT's canyon travel-time services (`CC_Routes_TT`, `Summit_County_Travel_Times`) are not used. They published
data dated March 2025 and appear to be populated only during canyon operations, so the dashboard shows the
things that are live instead: plows, lane closures, avalanche closure zones, message signs and cameras.

## Installable

The built app is a PWA: `manifest.webmanifest`, generated icons, and a small service worker (`public/sw.js`).
Navigations are network-first with a cached shell fallback, `/api/summary` is network-first with the last good
response cached, static assets are stale-while-revalidate, and live camera/radar images are never cached. Open the
production build in a browser and use "Install app" / "Add to Home Screen". Service worker registration is skipped
in dev (`pnpm dev`), so HMR is unaffected.

## Editions

`SNOW_EDITION` selects the imagery policy; one image serves both.

- **`private`** (default): every feed is proxied and cached — resort image cams, YouTube thumbnails, HD Relay
  players, UDOT road cams, and NWS radar.
- **`public`**: only imagery we can redistribute is served — NWS radar, UDOT road cams, and YouTube cams.
  YouTube thumbnails are hotlinked from `i.ytimg.com` instead of proxied. Resort-owned image cams and
  Snowbasin's HD Relay players are omitted, and their proxy routes (`/api/yt`, `/api/hdrelay/*`, and
  non-UDOT `/api/cam/*`) return 404. Resort names and external links stay visible.

Run the same image twice with different editions:

```sh
docker run -d --name snow-private -p 8787:8787 -v snow-private:/app/data snow
docker run -d --name snow-public  -p 8788:8787 -v snow-public:/app/data \
  -e SNOW_EDITION=public snow
```

## Docker

```sh
docker build -t snow .
docker run -d --name snow -p 8787:8787 -v snow-data:/app/data --restart unless-stopped snow
```

The image is multi-stage: Node 26 builds the web app (`vite build`) and compiles the server to `server/dist`, then the
runtime stage installs production dependencies only and runs as the unprivileged `node` user. It listens on
`0.0.0.0:8787`, and `/app/data` holds the SQLite snapshot — mount a volume there or you lose the cache on restart.
`/api/health` is used for the Docker healthcheck. Environment overrides: `PORT`, `HOST`, `SNOW_DB`, `SNOW_UA`,
`SNOW_EDITION`.

`SNOW_UA` is the User-Agent sent to every upstream; NWS asks for a descriptive one with a contact, so set your
own when deploying:

```sh
docker run -d --name snow -p 8787:8787 -v snow-data:/app/data \
  -e SNOW_UA='snow-dashboard/0.1 (+https://github.com/<you>/snow; you@example.com)' \
  --restart unless-stopped snow
```

## Layout

```
server/src/
  config.ts            resorts, corridors, camera inventory
  board.ts             joins sources into the two API shapes
  db.ts                SQLite cache (stale-while-revalidate) + travel-time history
  sources/nohrsc.ts    NOAA TIF download + raster sampling
  sources/acis.ts      observed daily snowfall
  sources/snotel.ts    snow depth / SWE
  sources/nws.ts       NWS gridpoints: 72 h forecast
  sources/udot.ts      closures, camera inventory
  sources/hdrelay.ts   Snowbasin player -> camera id + still frames
  index.ts             Hono app, /api/*, camera proxy
web/src/               Svelte 5 single page (board, snow sheet, corridor sheet, forecast sheet)
```

## Fetching policy

One server, one fetch per source per TTL, cached in SQLite so a restart never stampedes upstream. Images are
proxied and cached for 90 s instead of being hotlinked from every browser, and a per-host circuit breaker stops
retrying an origin for 5 minutes after three consecutive failures. Snowbasin's cameras render through
HD Relay's own player inside an iframe (`/api/hdrelay/:id`), with still frames for the tiles from their
snapshot endpoint (`/api/hdrelay/:id/preview`) so their script never runs in the dashboard page.

## Notes

- Not affiliated with any resort or agency. Verify before you drive.
- The 4 km analysis is not a measurement; the gauges are sparse. Treat these as comparison numbers.
