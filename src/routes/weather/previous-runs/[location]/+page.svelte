<script lang="ts">
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import { fade } from 'svelte/transition';

	import { page } from '$app/state';

	import { reportPageReady } from '#lib/stores/page-transition.svelte.js';
	import {
		requestTimezone,
		setActiveLocation,
		storedModel,
		storedTimezone,
		storedUnits
	} from '#lib/stores/settings.js';

	import { skeletonOut } from '#lib/utils/skeleton-fade.js';
	import { syncSearchParams, unlessDefault } from '#lib/utils/url-state.js';

	import { ChartContainer, ChartToolbar } from '#lib/components/charts/index.js';
	import LocationMetadata from '#lib/components/location-metadata.svelte';

	import { CHART_COLORS, CanvasChart, type ChartSeries } from '#lib/charts/index.js';
	import * as m from '#lib/paraglide/messages.js';
	import {
		type FriendlyWeatherError,
		type PreviousRunsResult,
		fetchPreviousRuns,
		humanizeWeatherError
	} from '#lib/services/weather.js';

	import { useHeroActions } from '../../hero.svelte';
	import ModelSelector from '../../week/[location]/ModelSelector.svelte';
	import { PREVIOUS_DAYS, leadValues } from './previous-runs';

	import type { PageData } from './$types';

	const CHART_GROUP = 'previous-runs';

	// One chart per variable; temperatures scale from the data instead of from zero.
	const VARIABLES = [
		{ key: 'temperature_2m', label: m.var_temperature, zeroBase: false },
		{ key: 'precipitation', label: m.var_precipitation, zeroBase: true },
		{ key: 'wind_speed_10m', label: m.var_wind, zeroBase: true }
	];

	// One blue that fades with the age of the forecast, so the order reads off
	// the colour. Three steps are as many as stay apart from each other and from
	// the card on both themes; the same goes for the faintest one.
	const LEAD_OPACITY = [1, 0.78, 0.6];
	const leadColor = (i: number) => `rgba(37, 125, 224, ${LEAD_OPACITY[i] ?? 0.6})`;

	// ─── Data Fetch State ───────────────────────────────────────────────────────

	// charts persist across refetches; entries are null while unmounted
	let chartComponents: (CanvasChart | null)[] = $state([]);
	let mounted = $state(false);
	let loading = $state(true);
	let loadError = $state<FriendlyWeatherError | null>(null);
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

	let model = $state(DEFAULT_MODEL);

	let fetchedData: PreviousRunsResult | null = $state(null);

	// ─── Lifecycle ──────────────────────────────────────────────────────────────

	onMount(() => {
		// a shared link carries its model; otherwise fall back to the stored choice
		model = page.url.searchParams.get('model') || get(storedModel);
		mounted = true;
	});

	// keep the plotted model in the URL
	$effect(() => {
		if (!mounted) return;
		syncSearchParams({ model: unlessDefault(model, DEFAULT_MODEL) });
	});

	// ─── Data Fetching (only when the model or the units change) ────────────────

	$effect(() => {
		if (!mounted) return;

		const loc = location;

		// versioned so a slow stale response can never overwrite a newer one
		const version = ++requestVersion;
		loading = true;
		loadError = null;

		fetchPreviousRuns({
			latitude: loc.latitude!,
			longitude: loc.longitude!,
			hourlyVariables: VARIABLES.map((variable) => variable.key),
			previousDays: PREVIOUS_DAYS,
			model,
			...$storedUnits,
			timezone: requestTimezone(loc, $storedTimezone)
		})
			.then((result) => {
				if (version !== requestVersion) return;
				fetchedData = result;
				loading = false;
			})
			.catch((err: unknown) => {
				if (version !== requestVersion) return;
				loadError = humanizeWeatherError(err);
				loading = false;
			});
	});

	// ─── Chart Building ─────────────────────────────────────────────────────────

	// Timestamps from the service are in milliseconds; CanvasChart uses seconds.
	let timestampsSec = $derived.by(() =>
		fetchedData ? fetchedData.timestamps.map((t) => t / 1000) : []
	);

	const leadName = (day: number) =>
		day === 1 ? m.previous_runs_day_before() : m.previous_runs_days_before({ days: day });

	let charts = $derived.by(() => {
		if (!fetchedData) return [];
		const { variables, timestamps } = fetchedData;
		const now = Date.now();

		return VARIABLES.flatMap((variable) => {
			const hourly = variables[variable.key];
			const format = (v: number) => `${v.toFixed(1)} ${hourly.unit}`;
			const current = leadValues(hourly.byDay[0], timestamps, 0, now);
			// a regional model answers with NaN outside its area
			if (!current.some((v) => v != null)) return [];

			// Oldest first: the series drawn last lies on top, and that is the
			// current forecast.
			const series: ChartSeries[] = PREVIOUS_DAYS.flatMap((day, i): ChartSeries[] => {
				const values = leadValues(hourly.byDay[day], timestamps, day, now);
				// a model that runs two days ahead has no forecast from a week before
				if (!values.some((v) => v != null)) return [];
				return [{ name: leadName(day), type: 'line', color: leadColor(i), data: values, format }];
			}).reverse();
			series.push({
				name: m.previous_runs_current(),
				type: 'line',
				color: CHART_COLORS.average,
				data: current,
				width: 3,
				outline: true,
				format
			});

			return [{ ...variable, unit: hourly.unit, series }];
		});
	});

	let noData = $derived(fetchedData != null && charts.length === 0);
	let leadsMissing = $derived(charts.some((chart) => chart.series.length <= PREVIOUS_DAYS.length));

	// each mounted chart paired with its title, so the export is labelled
	let liveCharts = $derived(
		charts.flatMap((def, i) => {
			const chart = chartComponents[i];
			return chart ? [{ chart, title: def.label() }] : [];
		})
	);
</script>

<LocationMetadata {location} view="previous-runs" />

<!-- Model selection forms part of the shared forecast heading. -->
{#snippet heroActions()}
	<div class="flex max-w-full min-w-0 items-center gap-3">
		<ModelSelector
			selectedModel={model}
			onModelChange={(selected) => {
				model = selected;
				storedModel.set(selected);
			}}
		/>
	</div>
{/snippet}

{#snippet notice(text: string)}
	<div
		class="mb-4 rounded-md border border-amber-300/60 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-200"
	>
		{text}
	</div>
{/snippet}

<p class="mb-4 max-w-3xl text-sm text-muted-foreground">{m.previous_runs_explainer()}</p>

{#if loadError}
	<div class="mb-4 rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm">
		<p class="font-semibold text-destructive">{loadError.title}</p>
		{#if loadError.hint}<p class="mt-0.5 text-destructive/90">{loadError.hint}</p>{/if}
	</div>
{:else if noData}
	{@render notice(`${m.err_nodata_title()} ${m.err_nodata_hint()}`)}
{:else if leadsMissing}
	{@render notice(m.previous_runs_missing())}
{/if}

<!-- `relative` lets the placeholder dissolve over the finished charts (skeletonOut) -->
<div class="relative">
	{#if fetchedData}
		<!-- full-bleed graphs until lg / contained card on lg+; titles stay within
		     the page margins (padded), the graphs bleed to the edges -->
		<div class="-mx-3 border-y border-border/70 bg-card shadow-sm lg:mx-0 lg:rounded-2xl lg:border">
			{#each charts as def, i (def.key)}
				<div class="px-0 pt-1.5 pb-1 lg:px-4 lg:pb-3 {i > 0 ? 'border-t border-border/50' : ''}">
					<h4 class="mb-1 px-3 text-sm font-bold tracking-tight lg:px-0">{def.label()}</h4>
					<ChartContainer {loading} chartCount={1} chartHeight={300} minWidth={520} bleed={false}>
						<CanvasChart
							bind:this={chartComponents[i]}
							timestamps={timestampsSec}
							timezone={fetchedData.timezone}
							series={def.series}
							bands={fetchedData.daylightBands}
							unit={def.unit}
							showCredit={i === charts.length - 1}
							zeroBaseLeft={def.zeroBase}
							showLegend
							height={300}
							group={CHART_GROUP}
							sharedLegend
						/>
					</ChartContainer>
				</div>
			{/each}
		</div>
	{:else if !loadError}
		<!-- reserve the chart area height before data arrives (no layout shift) -->
		<div in:fade={{ duration: 200 }} out:skeletonOut>
			<ChartContainer loading chartCount={VARIABLES.length} chartHeight={340} bleed={false} />
		</div>
	{/if}
</div>

{#if charts.length > 0}
	<div class="mt-6 md:mt-10">
		<ChartToolbar charts={liveCharts} fileName="previous-runs" />
	</div>
{/if}
