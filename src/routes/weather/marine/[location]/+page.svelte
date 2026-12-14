<script lang="ts">
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import { fade } from 'svelte/transition';

	import { page } from '$app/state';

	import { reportPageReady } from '#lib/stores/page-transition.svelte.js';
	import {
		defaultMarineLayout,
		requestTimezone,
		setActiveLocation,
		storedMarineLayout,
		storedMarineModel,
		storedTimezone,
		storedUnits
	} from '#lib/stores/settings.js';

	import { formatZoned } from '#lib/utils/date.js';
	import { buildLocationRoute } from '#lib/utils/location.js';
	import { useNow } from '#lib/utils/now.svelte.js';
	import { skeletonOut } from '#lib/utils/skeleton-fade.js';
	import { syncSearchParams, unlessDefault } from '#lib/utils/url-state.js';

	import HourGrid from '#lib/components/charts/HourGrid.svelte';
	import { ChartContainer } from '#lib/components/charts/index.js';

	import { CanvasChart } from '#lib/charts/index.js';
	import { buildPanel } from '#lib/charts/panels.js';
	import { href } from '#lib/i18n.js';
	import * as m from '#lib/paraglide/messages.js';
	import { type MarineForecastResult, fetchMarineForecast } from '#lib/services/weather.js';

	import { useHeroActions } from '../../hero.svelte';
	import { marineModelGroups } from '../../options';
	import ChartCustomizer from '../../week/[location]/ChartCustomizer.svelte';
	import MeteogramControls from '../../week/[location]/MeteogramControls.svelte';
	import ModelSelector from '../../week/[location]/ModelSelector.svelte';
	import MarineNow, { type WaveReading } from './MarineNow.svelte';
	import { findNearestWaveForecast } from './nearest-sea';
	import { SEA_STATES, seaState } from './sea-state';
	import { MARINE_VARIABLES, MARINE_VARIABLE_BY_KEY } from './variables';

	import type { NearbyCity } from '#lib/services/nearby-cities.js';
	import type { PageData } from './$types';

	const CHART_GROUP = 'marine';

	// ─── Display State (does NOT trigger data re-fetch) ─────────────────────────

	let customizerOpen = $state(false);

	// ─── Data Fetch State ───────────────────────────────────────────────────────

	// charts persist across refetches; entries are null while unmounted
	let chartComponents: (CanvasChart | null)[] = $state([]);
	let mounted = $state(false);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let requestVersion = 0;

	let { data }: { data: PageData } = $props();

	// The page cross-fade and the loading veil wait for this. It has to be the
	// request settling, with data or with an error, and not data being present:
	// after a change of location the previous forecast is still on screen.
	reportPageReady(() => !loading);

	useHeroActions(heroActions);

	// the URL is the source of truth: location comes from the load function,
	// which is also correct on hydrated prerendered pages. The persisted store
	// only mirrors it so the header and bare /weather/* redirects follow along.
	let location = $derived(data.location);
	$effect(() => {
		setActiveLocation(data.location);
	});

	const DEFAULT_MODEL = 'best_match';

	// Headings are read for the current hour and the arrow row, never plotted.
	const DIRECTION_VARS = [
		'wave_direction',
		'wind_wave_direction',
		'swell_wave_direction',
		'ocean_current_direction'
	];

	// Everything a chart can hold is fetched, whatever the layout shows, so
	// rearranging the charts never waits on the network.
	const HOURLY_VARS = [...MARINE_VARIABLES.map((variable) => variable.key), ...DIRECTION_VARS];

	let params = $state({
		model: DEFAULT_MODEL,
		temperature_unit: 'celsius',
		wind_speed_unit: 'kmh'
	});

	// units live in a persisted store; mirror them into params so a change
	// re-runs the fetch effect (which reads params.*_unit)
	$effect(() => {
		params.temperature_unit = $storedUnits.temperature_unit;
		params.wind_speed_unit = $storedUnits.wind_speed_unit;
	});

	let fetchedData: MarineForecastResult | null = $state(null);

	// ─── Lifecycle ──────────────────────────────────────────────────────────────

	onMount(() => {
		// a shared link carries its model; otherwise fall back to the stored choice
		const fromUrl = page.url.searchParams.get('model');
		params.model = fromUrl || get(storedMarineModel);
		mounted = true;
	});

	// keep the plotted wave model in the URL
	$effect(() => {
		const model = params.model;
		if (!mounted || !model) return;
		syncSearchParams({ model: unlessDefault(model, DEFAULT_MODEL) });
	});

	// ─── Data Fetching (only when params.model or the units change) ─────────────

	$effect(() => {
		const model = params.model;
		if (!mounted || !model) return;

		const loc = location;

		// versioned so a slow stale response can never overwrite a newer one
		const version = ++requestVersion;
		loading = true;
		loadError = null;

		fetchMarineForecast({
			latitude: loc.latitude!,
			longitude: loc.longitude!,
			hourlyVariables: HOURLY_VARS,
			model,
			temperature_unit: params.temperature_unit as 'celsius' | 'fahrenheit',
			wind_speed_unit: params.wind_speed_unit as 'kmh' | 'ms' | 'mph' | 'kn',
			timezone: requestTimezone(loc, $storedTimezone)
		})
			.then((result: MarineForecastResult) => {
				if (version !== requestVersion) return;
				fetchedData = result;
				loading = false;
			})
			.catch((err: unknown) => {
				if (version !== requestVersion) return;
				loadError = err instanceof Error ? err.message : String(err);
				loading = false;
			});
	});

	// ─── Chart Building ─────────────────────────────────────────────────────────

	// Timestamps from the service are in milliseconds; CanvasChart uses seconds.
	let timestampsSec = $derived.by(() =>
		fetchedData ? fetchedData.timestamps.map((t) => t / 1000) : []
	);

	// Inland grid cells answer with NaN for every hour rather than an error.
	let noSeaHere = $derived.by(() => {
		if (!fetchedData) return false;
		const wave = fetchedData.variables['wave_height'];
		return wave != null && !wave.values.some((v) => Number.isFinite(v));
	});

	// Inland there is nothing to plot, so the warning offers the nearest city
	// that does have waves. The search follows the selected wave model, whose
	// reach decides what counts as being on a coast.
	let nearestSea = $state<NearbyCity | null>(null);
	$effect(() => {
		nearestSea = null;
		if (!noSeaHere) return;
		let stale = false;
		findNearestWaveForecast(location.latitude!, location.longitude!, params.model)
			.then((city) => {
				if (!stale) nearestSea = city;
			})
			// the warning stands on its own when the search fails
			.catch(() => {});
		return () => {
			stale = true;
		};
	});

	const distance = (km: number) =>
		$storedUnits.wind_speed_unit === 'mph'
			? `${Math.round(km * 0.621371)} mi`
			: `${Math.round(km)} km`;

	// ─── Current Readings ───────────────────────────────────────────────────────

	const clock = useNow();

	// the hour the clock is in; null once the page outlives its forecast
	let nowIndex = $derived.by((): number | null => {
		if (!fetchedData) return null;
		const now = clock.current.getTime();
		const i = fetchedData.timestamps.findLastIndex((t) => t <= now);
		return i !== -1 && now < fetchedData.timestamps[i] + 3_600_000 ? i : null;
	});

	const reading = (variable: string, i: number): number | null => {
		const value = fetchedData?.variables[variable]?.values[i];
		return value != null && Number.isFinite(value) ? value : null;
	};

	const waveReading = (prefix: string, i: number): WaveReading | null => {
		const height = reading(`${prefix}_height`, i);
		if (height == null) return null;
		return {
			height,
			period: reading(`${prefix}_period`, i),
			direction: reading(`${prefix}_direction`, i)
		};
	};

	let current = $derived.by(() => {
		const i = nowIndex;
		if (!fetchedData || i == null) return null;
		const waves = waveReading('wave', i);
		if (!waves) return null;
		const temperature = reading('sea_surface_temperature', i);
		const velocity = reading('ocean_current_velocity', i);
		return {
			time: formatZoned(new Date(fetchedData.timestamps[i]), fetchedData.timezone, 'HH:mm'),
			waves,
			windWaves: waveReading('wind_wave', i),
			swell: waveReading('swell_wave', i),
			temperature:
				temperature == null
					? null
					: { value: temperature, unit: fetchedData.variables['sea_surface_temperature'].unit },
			current:
				velocity == null
					? null
					: {
							velocity,
							unit: fetchedData.variables['ocean_current_velocity'].unit,
							direction: reading('ocean_current_direction', i)
						}
		};
	});

	// Where the waves come from, as the arrow row over the wave height chart.
	let waveArrows = $derived.by((): { t: number; deg: number }[] => {
		const directions = fetchedData?.variables['wave_direction']?.values ?? [];
		const out: { t: number; deg: number }[] = [];
		for (let i = 0; i < timestampsSec.length; i++) {
			if (Number.isFinite(directions[i])) out.push({ t: timestampsSec[i], deg: directions[i] });
		}
		return out;
	});

	// One chart per panel of the visitor's layout that has data to show.
	let panels = $derived.by(() => {
		const variables = fetchedData?.variables;
		if (!variables) return [];
		return $storedMarineLayout.flatMap((panel) => {
			const def = buildPanel(panel.variables, MARINE_VARIABLE_BY_KEY, variables);
			return def ? [{ id: panel.id, def }] : [];
		});
	});

	// each mounted chart paired with its panel title, so the export is labelled
	let liveCharts = $derived(
		panels.flatMap((panel, i) => {
			const chart = chartComponents[i];
			return chart ? [{ chart, title: panel.def.title }] : [];
		})
	);
</script>

<!-- the wave model picker rides in the layout's location row (see weather/+layout) -->
{#snippet heroActions()}
	<div class="flex max-w-full min-w-0 items-center gap-3">
		<ModelSelector
			selectedModel={params.model ?? DEFAULT_MODEL}
			groups={marineModelGroups}
			label={m.model_marine()}
			onModelChange={(model) => {
				params.model = model;
				storedMarineModel.set(model);
			}}
		/>
	</div>
{/snippet}

{#if noSeaHere}
	<div
		class="mb-4 flex items-start gap-2 rounded-md border border-amber-300/60 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-200"
	>
		<svg
			class="mt-0.5 h-4 w-4 shrink-0"
			fill="none"
			stroke="currentColor"
			viewBox="0 0 24 24"
			stroke-width="2"
		>
			<path
				stroke-linecap="round"
				stroke-linejoin="round"
				d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"
			/>
		</svg>
		<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
			<span>{m.err_nodata_title()} {m.err_nodata_hint()}</span>
			{#if nearestSea}
				<a
					class="cursor-pointer rounded-md border border-amber-500/50 bg-background/60 px-3 py-1 text-xs font-semibold transition-colors hover:bg-background"
					href={href('/weather/marine/[location]', {
						location: buildLocationRoute({
							id: nearestSea.id,
							name: nearestSea.name,
							latitude: nearestSea.latitude,
							longitude: nearestSea.longitude,
							feature_code: 'PPL',
							population: nearestSea.population
						})
					})}
				>
					{m.no_data_try_city({ city: nearestSea.name })} · {distance(nearestSea.distanceKm)}
				</a>
			{/if}
		</div>
	</div>
{/if}

{#if loadError}
	<div
		class="mb-4 rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive"
	>
		Failed to load marine data: {loadError}
	</div>
{/if}

{#if fetchedData && !noSeaHere}
	<div class="sea-scale mb-6 grid gap-6">
		{#if current}
			<MarineNow {...current} />
		{/if}
		<HourGrid
			title={m.marine_hourly_heading()}
			timestamps={timestampsSec}
			timezone={fetchedData.timezone}
			values={fetchedData.variables['wave_height'].values}
			cell={(height) => {
				const sea = seaState(height);
				return { color: sea.color, label: sea.label() };
			}}
			format={(height) => `${height.toFixed(1)} m`}
			legend={SEA_STATES.map((sea) => ({ color: sea.color, label: sea.label() }))}
			group={CHART_GROUP}
		/>
	</div>
{/if}

{#if fetchedData && !noSeaHere}
	<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
		<h3 class="text-lg font-bold">{m.meteograms_heading()}</h3>
		<MeteogramControls
			charts={liveCharts}
			group={CHART_GROUP}
			timestamps={timestampsSec}
			timezone={fetchedData.timezone}
			fileName="wave-forecast"
			onCustomize={() => (customizerOpen = true)}
		/>
	</div>
{/if}

<!-- `relative` lets the placeholder dissolve over the finished charts (skeletonOut) -->
<div class="relative">
	{#if fetchedData && !noSeaHere && panels.length === 0}
		<div
			class="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground"
		>
			{m.meteograms_none_before()}
			<button
				class="cursor-pointer font-semibold text-primary underline-offset-2 hover:underline"
				onclick={() => (customizerOpen = true)}
			>
				{m.meteograms_none_action()}
			</button>.
		</div>
	{:else if fetchedData && !noSeaHere}
		<!-- full-bleed graphs until lg / contained card on lg+; titles stay within
		     the page margins (padded), the graphs bleed to the edges -->
		<div class="-mx-3 border-y border-border/70 bg-card shadow-sm lg:mx-0 lg:rounded-2xl lg:border">
			{#each panels as panel, i (panel.id)}
				<div class="px-0 pt-1.5 pb-1 lg:px-4 lg:pb-3 {i > 0 ? 'border-t border-border/50' : ''}">
					<div class="mb-1 px-3 lg:px-0">
						<h4 class="truncate text-sm font-bold tracking-tight">
							<span class="hidden lg:inline">{panel.def.title}</span>
							<span class="lg:hidden">{panel.def.titleShort}</span>
						</h4>
					</div>
					<ChartContainer {loading} chartCount={1} chartHeight={300} minWidth={520} bleed={false}>
						<CanvasChart
							bind:this={chartComponents[i]}
							timestamps={timestampsSec}
							timezone={fetchedData.timezone}
							series={panel.def.series}
							bands={fetchedData.daylightBands}
							unit={panel.def.unit}
							unitRight={panel.def.unitRight}
							showCredit={i === panels.length - 1}
							windArrows={panel.def.keys.includes('wave_height') ? waveArrows : []}
							zeroBaseLeft={panel.def.zeroBaseLeft}
							yMinRight={panel.def.zeroBaseRight ? 0 : undefined}
							showLegend
							height={300}
							group={CHART_GROUP}
						/>
					</ChartContainer>
				</div>
			{/each}
		</div>
	{:else if !fetchedData}
		<!-- reserve the chart area height before data arrives (no layout shift) -->
		<div in:fade={{ duration: 200 }} out:skeletonOut>
			<ChartContainer loading chartCount={4} chartHeight={340} bleed={false} />
		</div>
	{/if}
</div>

<ChartCustomizer
	open={customizerOpen}
	onClose={() => (customizerOpen = false)}
	variables={MARINE_VARIABLES}
	layout={storedMarineLayout}
	defaultLayout={defaultMarineLayout}
/>

<style>
	/* One blue from near the surface (calm) to the far end of the ramp (high),
	   so a calm sea recedes into the card on either theme. */
	.sea-scale {
		--sea-1: #cce3fd;
		--sea-2: #9dc8f7;
		--sea-3: #6aabf1;
		--sea-4: #338ced;
		--sea-5: #2370cd;
		--sea-6: #1757ac;
		--sea-7: #0e3d7e;
	}

	:global(.dark) .sea-scale {
		--sea-1: #0e3d7e;
		--sea-2: #1757ac;
		--sea-3: #2370cd;
		--sea-4: #338ced;
		--sea-5: #6aabf1;
		--sea-6: #9dc8f7;
		--sea-7: #cce3fd;
	}
</style>
