# <img src="static/favicon.svg" width="32" height="32" align="top" alt=""> Drizz.li

[![codecov](https://codecov.io/gh/open-meteo/drizz.li/graph/badge.svg?token=ONBCGBA8PU)](https://codecov.io/gh/open-meteo/drizz.li)
[![Tests & Build](https://github.com/open-meteo/drizz.li/actions/workflows/build.yml/badge.svg)](https://github.com/open-meteo/drizz.li/actions/workflows/build.yml)
[![GitHub licence](https://img.shields.io/github/license/open-meteo/drizz.li)](https://github.com/open-meteo/drizz.li/blob/main/LICENSE)

A high-performance weather forecast website, part of the
[Open-Meteo](https://open-meteo.com/) project. Built with SvelteKit and powered
by the Open-Meteo APIs.

The site ships as a fully static bundle: forecasts are fetched directly by the
visitor's browser and rendered on their device. No accounts, no ads, no
analytics or tracking scripts. The one piece of server-side code is a Cloudflare
Worker endpoint that reports back the approximate location Cloudflare already
derived from the request, so a first visit opens on the right city.

## Pages

| Route                               | What it shows                                                             |
| ----------------------------------- | ------------------------------------------------------------------------- |
| `/weather/week/[location]`          | 7-day forecast: daily cards, hourly table, meteograms                     |
| `/weather/soundings/[location]`     | Interactive forecast skew-T soundings, fetched one selected day at a time |
| `/weather/compare/[location]`       | The same forecast across models, side by side                             |
| `/weather/previous-runs/[location]` | The current forecast next to what earlier model runs said                 |
| `/weather/14-day/[location]`        | 14-day ensemble outlook                                                   |
| `/weather/seasonal/[location]`      | Monthly outlook for the months ahead, against the climate normal          |
| `/weather/historical/[location]`    | Reanalysis archive back to 1940, with climate-normal comparison           |
| `/weather/maps/`                    | The Open-Meteo map viewer (`maps.open-meteo.com`) in an iframe            |

Locations come from Open-Meteo's geocoding API. A location is encoded in the
path either as a city slug or as a coordinate pair (`52.09N5.12E`).

## Tech stack

- **Framework**: [SvelteKit](https://kit.svelte.dev/) Svelte 5
- **Language**: [TypeScript](https://www.typescriptlang.org/)
- **Styling**: Tailwind CSS 4 with [shadcn-svelte](https://shadcn-svelte.com/)
  components (`src/lib/components/ui`)
- **i18n**: [Paraglide JS](https://inlang.com/m/gerre34r/library-inlang-paraglideJs)
  with the locale in the URL path (`en`, `de`, `es`, `fr`, `it`)
- **Data**: [Open-Meteo API](https://open-meteo.com/) through the `openmeteo`
  SDK, using the FlatBuffers transport rather than JSON
- **Visualization**: custom canvas charts (`src/lib/charts`)
- **Tests**: Vitest, with a browser project driven by Playwright

## Project structure

```
messages/            translated strings, one JSON file per locale (inlang)
project.inlang/      inlang project settings
scripts/             assets.mjs (R2 asset sync), build-cities.mjs
src/lib/charts/      canvas chart engine (CanvasChart.svelte + helpers)
src/lib/components/  shared UI, navigation, shadcn-svelte primitives
src/lib/services/    weather.ts - every Open-Meteo request goes through here
src/lib/stores/      persisted settings (location, model, units, theme, ...)
src/lib/utils/       date/location/URL helpers, maps domain mapping
src/routes/weather/  the forecast pages
static/data/cities/  GeoNames city tiles (pulled from R2, gitignored)
static/images/       country flags and weather icons (pulled from R2, gitignored)
worker/              the Cloudflare Worker: /api/geo, and nothing else
```

## Developing

Install dependencies, pull the static assets and start the dev server:

```sh
npm install
npm run assets:pull
npm run dev

# or start the server and open the app in a new browser tab
npm run dev -- --open
```

The dev and preview servers set `Cross-Origin-Opener-Policy` and
`Cross-Origin-Embedder-Policy` (see `vite.config.ts`), because the embedded map
needs the page to be cross-origin isolated. Production needs the same headers,
see below.

Other scripts:

```sh
npm run check      # svelte-check
npm run lint       # prettier --check + eslint
npm run format     # prettier --write
npm run test       # vitest, single run
```

### Translations

Strings live in `messages/<locale>.json` and are compiled into
`src/lib/paraglide/` (generated, gitignored) by the Paraglide Vite plugin.
Add a key to every locale file; `import * as m from '#lib/paraglide/messages.js'`
then exposes it as `m.your_key()`.

Long-form pages (about, imprint, privacy) are not message keys but one Svelte
file per locale under `src/routes/**/content/`.

### Static assets

The large static assets - the city tiles, country flags and weather icons -
live in a public R2 bucket rather than git (`scripts/assets.config.json` maps
each bucket prefix to its `static/` directory, all of them gitignored).

```sh
npm run assets:pull   # download everything listed in the manifests
npm run assets:push   # upload local changes + regenerate manifests (maintainers)
```

`assets:pull` needs no credentials, verifies checksums, prunes files that left
the manifest and is a fast no-op when everything already matches - it also runs
automatically before every build (`prebuild`) and in CI. `assets:push` needs
`rclone` and the `R2_*` credentials from `.env`; prefixes marked `readonly` in
the config (the weather icons) have their canonical copy in another repo and
are never pushed from here.

### City data

`static/data/cities/` holds GeoNames towns cut into 10x10 degree tiles, which
is what the "nearby cities" section reads. Regenerate with:

```sh
node scripts/build-cities.mjs
npm run assets:push cities
```

## Building

```sh
npm run build
```

`npm run preview` serves the production build locally. For unprerendered
localized weather-location URLs, it serves `build/404.html` with status 200 so
hard reloads boot the client router. Prerendered pages keep their own HTML;
missing assets, API requests and unknown routes do not use this preview fallback.
Rebuild after application changes; restart preview after Vite configuration changes.

The build prerenders the static pages and the city pages listed in
`src/routes/weather/locations/city-names100.json` (base locale only, for every
per-location route). Everything else - unlisted cities, coordinate routes,
localized city pages - is served by the SPA fallback described below. A
transient geocoding failure skips that one page instead of failing the build.

City URLs use `name_geonamesId`, with the name in the language of the page. The
ID determines the city; the geocoder localizes its name without changing its
identity. The popular cities listed in `src/lib/utils/location-aliases.json` are
the exception: each keeps a bare name as its URL (`/weather/week/berlin`), the
same in every language, pinned to a GeoNames ID because a name alone can be
ambiguous. Keep that file in sync when adding prerendered cities. Any other bare
name resolves once through search and redirects to its ID-bearing URL.
`paraglide.config.js` supplies the same locale and trailing-slash settings to
both Vite and `npm run paraglide`.

## Releases

Releases are cut by [semantic-release](https://semantic-release.gitbook.io/)
from the conventional-commit messages on `main` (see `.releaserc`). The
[release workflow](.github/workflows/release.yml) runs nightly and on demand
via `workflow_dispatch`; it no-ops when nothing releasable has landed.

`fix:` bumps the patch, `feat:` bumps the minor, and `build(deps):` counts as a
patch so dependabot updates show up in the notes. While the project is in beta
the version stays in the `0.x` range: a breaking change is mapped to a minor
bump instead of a major one, so nothing can reach `1.0.0` by accident. Drop that
rule from `.releaserc` when the beta ends.

Each release writes the new version into `package.json` and `package-lock.json`
and pushes them back as a `chore(release): x.y.z [skip ci]` commit, so the
committed version, the git tag and the GitHub release always agree. The package
is `private`, so `@semantic-release/npm` only rewrites those files and never
publishes to the registry.

## Deployment (Cloudflare Workers)

The build output in `build/` is a fully static site, served by a Worker with a
[static assets](https://developers.cloudflare.com/workers/static-assets/)
binding. `wrangler.jsonc` holds the whole deployment configuration; the build
command is `npm run build`.

### 1. SPA fallback

Listed city pages are prerendered in all five locales and all five weather views,
so their localized canonical URLs return `200` with translated metadata.

Pages that are not prerendered (unlisted cities, GPS coordinate routes like
`/weather/week/52.09N5.12E/`) are served by `404.html`, which boots the app and
resolves the location client-side. That is what `not_found_handling:
"404-page"` in `wrangler.jsonc` does.

### 2. `/api/geo` (the only dynamic route)

`worker/index.ts` answers `/api/geo` with the approximate location Cloudflare
derives from the request, so a first-time visitor lands on their own city
instead of the default one baked into the prerendered HTML. Everything else is
served from the asset store without invoking the Worker at all, which is what
`assets.run_worker_first: ["/api/*"]` pins down.

The endpoint reads `request.cf`, which needs no configuration. It also accepts
the `CF-IPCity` / `CF-IPLatitude` / … request headers, so enabling the "Add
visitor location headers" managed transform in the dashboard is optional rather
than required. The response is per-visitor and marked `no-store`.

Locally there is no Cloudflare, so the dev and preview servers answer `/api/geo`
themselves (see `vite.config.ts`). `DEV_GEO="Lisbon,PT,38.72,-9.14,Europe/Lisbon"`
moves the stub, `DEV_GEO=off` turns it off to get the behaviour of a plain
static host.

### 3. Caching

Workers serves every asset as `public, max-age=0, must-revalidate`, and
`static/_headers` gives images, data and the manifest a day instead. The
content-hashed bundle under `/_app/immutable/` deliberately keeps the default:
header rules also apply to a 404, so a script requested while a deployment is
still spreading would stay broken in that browser.

### 4. Cross-origin isolation (SharedArrayBuffer for the embedded map)

The `/weather/maps/` page embeds `maps.open-meteo.com`, which uses
`SharedArrayBuffer` for its decoding worker pool. A cross-origin iframe only
gets `SharedArrayBuffer` when the **embedding** page is cross-origin isolated,
so this site must be served with:

```
# static/_headers
/*
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
```

(The map already serves `Cross-Origin-Resource-Policy: cross-origin` and its own
COOP/COEP, so it is embeddable under these headers. All other assets are
same-origin and the weather APIs are CORS requests, so `require-corp` is safe
here.)

## Licence

Drizz.li is open-source under the GNU Affero General Public Licence Version 3
(AGPLv3) or any later version. You can [find the licence here](LICENSE).
Exceptions are third party source-code with individual licensing in each file.

### Soundings

The soundings page uses hardcoded model pressure levels and forecast limits in
`src/lib/soundings/models.ts`. Each forecast request covers only the selected local
calendar day; visited days are cached for the active location/model. Surface-only
models are excluded, and missing profile fields remain optional. Calculations use
Celsius, hPa, metres and m/s internally. Surface values use the nearest model grid
cell without elevation downscaling. The normal forecast endpoint serves both forecasts and the preceding 7 days
of history. Older dates are not selectable. The rolling day strip
and Left/Right keys navigate across historical and forecast days without a
calendar picker. Day and hour controls retain gaps and repeated
DST hours; stepping across midnight loads only the newly selected day. Chart axes
stay fixed across the selected day. Hover, touch dragging and keyboard inspection
label trace intersections without interpolating across missing values. Each finite
trace sample has a point marker. The pressure ceiling and pressure labels sit inside the plot; wind arrows and numeric speeds use a
compact inset band on wider charts. Narrow charts show wind only on inspection. The near-square plot
scales to the available vertical space.

Skew-T geometry and thermodynamic helpers are adapted from
[meteo-fly](https://github.com/terraputix/meteo-fly), under GPL-3.0; the adapted files
carry their source and license notices. The chart extends to at least 1050 hPa,
with a shaded, hatched region below the model surface. Supplied trace values
remain visible and inspectable in this region. Pointer-driven parcel guides do
not calculate CAPE or CIN.

Surface-based CAPE/CIN uses a fixed parcel initialized from the model surface
pressure and 2 m temperature/dew point, independently of pointer guides. The
parcel follows a dry adiabat at constant mixing ratio to saturation, then a
pseudoadiabat (liquid water, immediate condensate removal). Virtual temperature
is used for numerical buoyancy. The traditional display shows the actual parcel
temperature, starting at the surface temperature, and approximate shading against
the actual environmental temperature. Its crossings and shaded regions are
computed separately from the corrected totals; the original T/Td traces remain unchanged. Crossings are interpolated in log pressure. CAPE sums positive
areas above the first LFC at/above saturation, while CIN sums negative areas
below it. Negative layers above the LFC are not shaded as CIN. Positive
actual-temperature areas between the model surface and cloud base receive a
lighter warm fill labelled sub-cloud positive buoyancy, even without a moist
LFC. This display-only shading does not contribute to the CAPE/CIN totals. Its
environmental boundary follows the plotted pressure-level temperature trace,
including interpolation to the model surface where covered, rather than an
invented connection to the separate 2 m temperature marker. No shading is drawn
where that trace is unavailable or below the model surface.

The calculation excludes below-ground samples and stops at missing T/Td values.
Complete totals require a contiguous profile through 100 hPa and nonpositive
buoyancy at the top; otherwise only the valid portion is drawn, with totals
marked unavailable. No LFC means zero CAPE and undefined CIN, not zero CIN. These
are approximate, model-level diagnostics, with no ice-phase or entrainment
correction. No additional requests are made. Values and status accompany PNG
exports; changing the displayed pressure ceiling does not change the totals.

The energy integral follows the [MetPy documentation](https://unidata.github.io/MetPy/latest/api/generated/metpy.calc.cape_cin.html);
its published reference sounding is checked within 5% for this approximation.
