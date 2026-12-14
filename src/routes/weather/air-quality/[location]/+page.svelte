<script lang="ts">
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import { fade } from 'svelte/transition';

	import { page } from '$app/state';

	import { reportPageReady } from '#lib/stores/page-transition.svelte.js';
	import {
		defaultAirQualityLayout,
		requestTimezone,
		setActiveLocation,
		storedAirQualityDomain,
		storedAirQualityLayout,
		storedTimezone
	} from '#lib/stores/settings.js';

	import { formatZoned } from '#lib/utils/date.js';
	import { useNow } from '#lib/utils/now.svelte.js';
	import { skeletonOut } from '#lib/utils/skeleton-fade.js';
	import { syncSearchParams, unlessDefault } from '#lib/utils/url-state.js';

	import HourGrid from '#lib/components/charts/HourGrid.svelte';
	import { ChartContainer } from '#lib/components/charts/index.js';

	import { CanvasChart } from '#lib/charts/index.js';
	import { buildPanel } from '#lib/charts/panels.js';
	import * as m from '#lib/paraglide/messages.js';
	import { type AirQualityResult, fetchAirQuality } from '#lib/services/weather.js';

	import { useHeroActions } from '../../hero.svelte';
	import { airQualityDomainGroups } from '../../options';
	import ChartCustomizer from '../../week/[location]/ChartCustomizer.svelte';
	import MeteogramControls from '../../week/[location]/MeteogramControls.svelte';
	import ModelSelector from '../../week/[location]/ModelSelector.svelte';
	import AirQualityNow, { type PollutantReading } from './AirQualityNow.svelte';
	import { EUROPEAN_AQI, US_AQI, aqiBand } from './aqi';
	import { AIR_QUALITY_VARIABLES, AIR_QUALITY_VARIABLE_BY_KEY } from './variables';

	import type { PageData } from './$types';

	const CHART_GROUP = 'air-quality';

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

	const DEFAULT_DOMAIN = 'auto';

	// The pollutants behind the European index, each with the sub-index the API
	// derives for it, so the current readings share one scale.
	const POLLUTANTS: { name: string; variable: string; index: string }[] = [
		{ name: 'PM2.5', variable: 'pm2_5', index: 'european_aqi_pm2_5' },
		{ name: 'PM10', variable: 'pm10', index: 'european_aqi_pm10' },
		{ name: 'NO₂', variable: 'nitrogen_dioxide', index: 'european_aqi_nitrogen_dioxide' },
		{ name: 'O₃', variable: 'ozone', index: 'european_aqi_ozone' },
		{ name: 'SO₂', variable: 'sulphur_dioxide', index: 'european_aqi_sulphur_dioxide' }
	];

	// Everything a chart can hold is fetched, whatever the layout shows, so
	// rearranging the charts never waits on the network.
	const HOURLY_VARS = [
		...AIR_QUALITY_VARIABLES.map((variable) => variable.key),
		...POLLUTANTS.map((pollutant) => pollutant.index)
	];

	let domain = $state(DEFAULT_DOMAIN);

	let fetchedData: AirQualityResult | null = $state(null);

	// ─── Lifecycle ──────────────────────────────────────────────────────────────

	onMount(() => {
		// a shared link carries its domain; otherwise fall back to the stored choice
		const fromUrl = page.url.searchParams.get('domain');
		domain = fromUrl || get(storedAirQualityDomain);
		mounted = true;
	});

	// keep the plotted domain in the URL
	$effect(() => {
		if (!mounted || !domain) return;
		syncSearchParams({ domain: unlessDefault(domain, DEFAULT_DOMAIN) });
	});

	// ─── Data Fetching (only when the domain changes) ───────────────────────────

	$effect(() => {
		const selectedDomain = domain;
		if (!mounted || !selectedDomain) return;

		const loc = location;

		// versioned so a slow stale response can never overwrite a newer one
		const version = ++requestVersion;
		loading = true;
		loadError = null;

		fetchAirQuality({
			latitude: loc.latitude!,
			longitude: loc.longitude!,
			hourlyVariables: HOURLY_VARS,
			domains: selectedDomain,
			timezone: requestTimezone(loc, $storedTimezone)
		})
			.then((result: AirQualityResult) => {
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

	let current = $derived.by(() => {
		const i = nowIndex;
		if (!fetchedData || i == null) return null;
		const pollutants: PollutantReading[] = [];
		for (const { name, variable, index } of POLLUTANTS) {
			const concentration = reading(variable, i);
			if (concentration == null) continue;
			pollutants.push({
				name,
				index: reading(index, i),
				concentration,
				unit: fetchedData.variables[variable].unit
			});
		}
		const european = reading('european_aqi', i);
		const us = reading('us_aqi', i);
		if (european == null && us == null && pollutants.length === 0) return null;
		return {
			time: formatZoned(new Date(fetchedData.timestamps[i]), fetchedData.timezone, 'HH:mm'),
			european,
			us,
			pollutants
		};
	});

	// The hour grid follows the index the location has data for: the European
	// one, or the US one where a domain only reports that.
	let grid = $derived.by(() => {
		if (!fetchedData) return null;
		for (const [variable, scale] of [
			['european_aqi', EUROPEAN_AQI],
			['us_aqi', US_AQI]
		] as const) {
			const values = fetchedData.variables[variable]?.values;
			if (values?.some((v) => Number.isFinite(v))) return { values, scale };
		}
		return null;
	});

	// ─── Chart Building ─────────────────────────────────────────────────────────

	// One chart per panel of the visitor's layout that has data to show.
	let panels = $derived.by(() => {
		const variables = fetchedData?.variables;
		if (!variables) return [];
		return $storedAirQualityLayout.flatMap((panel) => {
			const def = buildPanel(panel.variables, AIR_QUALITY_VARIABLE_BY_KEY, variables);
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

<!-- the domain picker rides in the layout's location row (see weather/+layout) -->
{#snippet heroActions()}
	<div class="flex max-w-full min-w-0 items-center gap-3">
		<ModelSelector
			selectedModel={domain}
			groups={airQualityDomainGroups}
			label={m.model_air_quality()}
			onModelChange={(selected) => {
				domain = selected;
				storedAirQualityDomain.set(selected);
			}}
		/>
	</div>
{/snippet}

{#if loadError}
	<div
		class="mb-4 rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive"
	>
		Failed to load air quality data: {loadError}
	</div>
{/if}

{#if current}
	<div class="mb-6">
		<AirQualityNow {...current} />
	</div>
{/if}

{#if fetchedData && grid}
	<div class="mb-6">
		<HourGrid
			title={m.aq_hourly_heading()}
			timestamps={timestampsSec}
			timezone={fetchedData.timezone}
			values={grid.values}
			cell={(value) => {
				const band = aqiBand(grid.scale, value);
				return { color: band.color, label: band.label() };
			}}
			format={(value) => value.toFixed(0)}
			legend={grid.scale.map((band) => ({ color: band.color, label: band.label() }))}
			group={CHART_GROUP}
		/>
	</div>
{/if}

{#if fetchedData}
	<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
		<h3 class="text-lg font-bold">{m.meteograms_heading()}</h3>
		<MeteogramControls
			charts={liveCharts}
			group={CHART_GROUP}
			timestamps={timestampsSec}
			timezone={fetchedData.timezone}
			fileName="air-quality"
			onCustomize={() => (customizerOpen = true)}
		/>
	</div>
{/if}

<!-- `relative` lets the placeholder dissolve over the finished charts (skeletonOut) -->
<div class="relative">
	{#if fetchedData && panels.length === 0}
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
	{:else if fetchedData}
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
							zeroBaseLeft={panel.def.zeroBaseLeft}
							yMin={panel.def.zeroBaseLeft ? 0 : undefined}
							yMinRight={panel.def.zeroBaseRight ? 0 : undefined}
							showLegend
							height={300}
							group={CHART_GROUP}
						/>
					</ChartContainer>
				</div>
			{/each}
		</div>
	{:else}
		<!-- reserve the chart area height before data arrives (no layout shift) -->
		<div in:fade={{ duration: 200 }} out:skeletonOut>
			<ChartContainer loading chartCount={5} chartHeight={340} bleed={false} />
		</div>
	{/if}
</div>

<ChartCustomizer
	open={customizerOpen}
	onClose={() => (customizerOpen = false)}
	variables={AIR_QUALITY_VARIABLES}
	layout={storedAirQualityLayout}
	defaultLayout={defaultAirQualityLayout}
/>
