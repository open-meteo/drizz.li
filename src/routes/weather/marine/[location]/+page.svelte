<script lang="ts">
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import { fade } from 'svelte/transition';

	import { page } from '$app/state';

	import { reportPageReady } from '#lib/stores/page-transition.svelte.js';
	import {
		requestTimezone,
		setActiveLocation,
		storedMarineModel,
		storedTimezone,
		storedUnits
	} from '#lib/stores/settings.js';

	import { formatZoned } from '#lib/utils/date.js';
	import { useNow } from '#lib/utils/now.svelte.js';
	import { skeletonOut } from '#lib/utils/skeleton-fade.js';
	import { syncSearchParams, unlessDefault } from '#lib/utils/url-state.js';

	import { Label } from '#lib/components/ui/label/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';

	import HourGrid from '#lib/components/charts/HourGrid.svelte';
	import { ChartContainer, ChartToolbar } from '#lib/components/charts/index.js';

	import { CanvasChart, type ChartSeries, SERIES_COLORS } from '#lib/charts/index.js';
	import * as m from '#lib/paraglide/messages.js';
	import { type MarineForecastResult, fetchMarineForecast } from '#lib/services/weather.js';

	import { useHeroActions } from '../../hero.svelte';
	import { marineModelGroups } from '../../options';
	import ModelSelector from '../../week/[location]/ModelSelector.svelte';
	import MarineNow, { type WaveReading } from './MarineNow.svelte';
	import { SEA_STATES, seaState } from './sea-state';

	import type { PageData } from './$types';

	const CHART_GROUP = 'marine';

	// ─── Display State (does NOT trigger data re-fetch) ─────────────────────────

	let showLegend = $state(true);

	// ─── Data Fetch State ───────────────────────────────────────────────────────

	let chartComponents: CanvasChart[] = $state([]);
	let mounted = $state(false);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let requestVersion = 0;

	let { data }: { data: PageData } = $props();

	// the page cross-fade waits for this before revealing the new page
	reportPageReady(() => fetchedData != null || loadError != null);

	useHeroActions(heroActions);

	// the URL is the source of truth: location comes from the load function,
	// which is also correct on hydrated prerendered pages. The persisted store
	// only mirrors it so the header and bare /weather/* redirects follow along.
	let location = $derived(data.location);
	$effect(() => {
		setActiveLocation(data.location);
	});

	const DEFAULT_MODEL = 'best_match';

	// The charts, grouped by what reads well on one y-scale.
	const CHART_SPECS: { title: string; vars: [string, string][] }[] = [
		{
			title: 'Wave height',
			vars: [
				['wave_height', 'Significant'],
				['wind_wave_height', 'Wind waves'],
				['swell_wave_height', 'Swell']
			]
		},
		{
			title: 'Wave period',
			vars: [
				['wave_period', 'Mean'],
				['wind_wave_period', 'Wind waves'],
				['swell_wave_period', 'Swell']
			]
		},
		{
			title: 'Sea surface temperature',
			vars: [['sea_surface_temperature', 'SST']]
		},
		{
			title: 'Ocean current',
			vars: [['ocean_current_velocity', 'Current']]
		}
	];

	// Headings are read for the current hour and the arrow row, never plotted.
	const DIRECTION_VARS = [
		'wave_direction',
		'wind_wave_direction',
		'swell_wave_direction',
		'ocean_current_direction'
	];

	const HOURLY_VARS = [
		...CHART_SPECS.flatMap((spec) => spec.vars.map(([name]) => name)),
		...DIRECTION_VARS
	];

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

	// components persist across refetches; entries are null while unmounted
	let liveCharts = $derived(chartComponents.filter((chart) => chart != null));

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

	interface ChartDef {
		title?: string;
		subtitle?: string;
		unit: string;
		showCredit: boolean;
		series: ChartSeries[];
	}

	// null breaks the line where the model has no water instead of plotting zero
	const clean = (values: number[]): (number | null)[] =>
		values.map((v) => (Number.isFinite(v) ? v : null));

	let chartDefs = $derived.by((): ChartDef[] => {
		if (!fetchedData) return [];

		const defs: ChartDef[] = [];

		for (const spec of CHART_SPECS) {
			const series: ChartSeries[] = [];
			let unit = '';

			for (const [si, [varName, label]] of spec.vars.entries()) {
				const varData = fetchedData.variables[varName];
				if (!varData) continue;
				const values = clean(varData.values);
				if (!values.some((v) => v != null)) continue;
				if (!unit && varData.unit) unit = varData.unit;
				series.push({
					name: label,
					type: 'line',
					color: SERIES_COLORS[si % SERIES_COLORS.length],
					data: values,
					width: si === 0 ? 2.5 : 1.5,
					fill: si === 0,
					fillOpacity: 0.12,
					format: (v) => `${v.toFixed(1)} ${unit}`.trim()
				});
			}

			if (series.length === 0) continue;

			defs.push({
				title: spec.title,
				subtitle: unit ? `hourly values (${unit})` : undefined,
				unit,
				showCredit: false,
				series
			});
		}

		if (defs.length > 0) defs[defs.length - 1].showCredit = true;
		return defs;
	});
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
		<span>{m.err_nodata_title()} {m.err_nodata_hint()}</span>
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

<!-- `relative` lets the placeholder dissolve over the finished charts (skeletonOut) -->
<div class="relative">
	{#if fetchedData && !noSeaHere}
		<!-- full-bleed graphs until lg / contained card on lg+; titles stay within
		     the page margins (padded), the graphs bleed to the edges -->
		<div class="-mx-3 border-y border-border/70 bg-card shadow-sm lg:mx-0 lg:rounded-2xl lg:border">
			{#each chartDefs as def, i (i)}
				<div class="px-0 pt-1.5 pb-1 lg:px-4 lg:pb-3 {i > 0 ? 'border-t border-border/50' : ''}">
					<div class="mb-1 px-3 lg:px-0">
						<h4 class="text-sm font-bold tracking-tight">{def.title}</h4>
						{#if def.subtitle}
							<p class="text-xs text-muted-foreground">{def.subtitle}</p>
						{/if}
					</div>
					<ChartContainer {loading} chartCount={1} chartHeight={300} minWidth={520} bleed={false}>
						<CanvasChart
							bind:this={chartComponents[i]}
							timestamps={timestampsSec}
							timezone={fetchedData.timezone}
							series={def.series}
							bands={fetchedData.daylightBands}
							unit={def.unit}
							showCredit={def.showCredit}
							windArrows={def.title === 'Wave height' ? waveArrows : []}
							zeroBaseLeft={def.title !== 'Sea surface temperature'}
							{showLegend}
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

<!-- ─── Toolbar: Controls + Download ───────────────────────────────────────── -->

{#if !noSeaHere}
	<div class="mt-6 md:mt-10">
		<ChartToolbar charts={liveCharts} fileName="wave-forecast">
			{#snippet controls()}
				<div class="flex items-center gap-2">
					<Switch id="show_legend" name="Show legend" bind:checked={showLegend} />
					<Label for="show_legend" class="cursor-pointer text-base leading-none"
						>{m.legend_show()}</Label
					>
				</div>
			{/snippet}
		</ChartToolbar>
	</div>
{/if}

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
