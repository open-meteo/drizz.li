<script lang="ts">
	import { fade } from 'svelte/transition';

	import { type ChartPanel, defaultChartLayout, storedChartLayout } from '#lib/stores/settings.js';

	import { formatZoned, getRelativeDayLabel, localDaySpan } from '#lib/utils/date.js';

	import { ChartContainer, ChartSeriesTitle } from '#lib/components/charts/index.js';

	import { CanvasChart } from '#lib/charts/index.js';
	import * as m from '#lib/paraglide/messages.js';

	import { getWeatherIconName } from '../../utils/weather-codes';
	import ChartCustomizer from './ChartCustomizer.svelte';
	import MeteogramControls from './MeteogramControls.svelte';
	import { type FetchedHourly, type WeatherUnits } from './types';
	import { CHART_VARIABLES, VARIABLE_BY_KEY, buildPanelDef } from './variables';

	interface Props {
		data: FetchedHourly;
		selectedDay: Date;
		units: WeatherUnits;
		loading: boolean;
		/** Canvas height in px; the page shrinks it on phones. */
		chartHeight?: number;
		onResetZoom?: () => void;
	}

	let { data, selectedDay, units, loading, chartHeight = 300, onResetZoom }: Props = $props();

	const CHART_GROUP = 'week-meteogram';

	let customizerOpen = $state(false);

	// The selected day as the heading names it: the weekday, plus its relative
	// label ("Today", "Sat 19 Dec") when that says something more.
	let dayName = $derived(formatZoned(selectedDay, data.timezone, 'EEEE'));
	let dayLabel = $derived(getRelativeDayLabel(selectedDay, data.timezone));

	// Charts persist across data refetches; entries are null while unmounted.
	let chartComponents: (CanvasChart | null)[] = $state([]);

	// Only render panels that hold at least one known variable.
	let panels = $derived(
		$storedChartLayout.filter((p) => p.variables.some((k) => VARIABLE_BY_KEY.has(k)))
	);

	// When an extended range runs past the model's horizon the service pads with
	// zeros; trim the axis to the last hour that actually has data so the charts
	// cut off instead of flat-lining to zero.
	let validLength = $derived.by((): number => {
		const temp = data.hourly.temperature_2m ?? [];
		const n = data.timestamps.length;
		if (temp.length === 0) return n;
		let last = 0;
		for (let i = 0; i < n; i++) {
			if (temp[i] != null && !isNaN(temp[i]) && temp[i] !== 0) last = i + 1;
		}
		return last || n;
	});

	// Timestamps from the service are in milliseconds; CanvasChart uses seconds.
	let timestampsSec = $derived(data.timestamps.slice(0, validLength).map((t) => t / 1000));

	// Local days on the time axis, in epoch seconds, read off the hours that fall
	// on them: a day the clocks change on runs 23 or 25 hours.
	function daySpanSec(from: Date, days: number): { start: number; end: number } | null {
		const span = localDaySpan(data.hourlyDates, from, days, data.timezone);
		return span && { start: span.start / 1000, end: span.end / 1000 };
	}

	// Soft band drawn on every chart marking the currently selected day
	let selectedDayHighlight = $derived(daySpanSec(selectedDay, 1) ?? undefined);

	// ─── Pictograms (weather icons across the top) ──────────────────────────────

	function isDaytime(tSec: number): boolean {
		return data.daylightBands.some((b) => tSec >= b.start && tSec < b.end);
	}

	let pictograms = $derived.by((): { t: number; icon: string }[] => {
		const codes = data.hourly.weather_code ?? [];
		const out: { t: number; icon: string }[] = [];
		for (let i = 0; i < timestampsSec.length; i++) {
			const code = codes[i];
			if (code == null || !isFinite(code)) continue;
			const t = timestampsSec[i];
			out.push({ t, icon: getWeatherIconName(code, isDaytime(t)) });
		}
		return out;
	});

	// Wind-direction arrows for panels showing wind (deg = direction from North).
	let windArrowMarks = $derived.by((): { t: number; deg: number }[] => {
		const dirs = data.hourly.winddirection_10m ?? [];
		const out: { t: number; deg: number }[] = [];
		for (let i = 0; i < timestampsSec.length; i++) {
			const d = dirs[i];
			if (d == null || !isFinite(d)) continue;
			out.push({ t: timestampsSec[i], deg: d });
		}
		return out;
	});

	// ─── Panel definitions ──────────────────────────────────────────────────────

	interface RenderPanel extends ChartPanel {
		def: ReturnType<typeof buildPanelDef>;
		title: string;
	}

	let renderPanels = $derived.by((): RenderPanel[] =>
		panels.map((p) => {
			const def = buildPanelDef(p.variables, data.hourly, units);
			const title = def.series.map((s) => s.name).join(' · ');
			return { ...p, def, title };
		})
	);

	// each mounted chart paired with its panel title, so the export is labelled
	let liveCharts = $derived(
		renderPanels.flatMap((p, i) => {
			const chart = chartComponents[i];
			return chart ? [{ chart, title: p.title }] : [];
		})
	);

	// Uniform sizing across every panel: reserve the right-axis gutter and the
	// tallest icon-row count so all meteograms share one plot rectangle.
	let anyRightAxis = $derived(renderPanels.some((p) => p.def.unitRight != null));
	let maxTopRows = $derived(
		Math.max(
			0,
			...renderPanels.map((p) => (p.def.hasPictograms ? 1 : 0) + (p.def.hasWindArrows ? 1 : 0))
		)
	);
</script>

<section class="mt-8" transition:fade={{ duration: 200 }}>
	<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
		<!-- Always one line: the heading's length follows the weekday and its
		     label, and a second line on some days would move everything below
		     it. A part that does not fit wraps onto a row that is clipped away,
		     so the label goes first and goes whole instead of being cut off
		     mid-word; the day strip names the day either way. -->
		<h3
			class="flex h-7 min-w-0 flex-wrap gap-x-1 overflow-hidden text-lg font-bold whitespace-nowrap"
		>
			<span>{m.meteograms_heading()}</span>
			<span class="font-semibold text-muted-foreground">– {dayName}</span>
			{#if dayLabel !== dayName}
				<span class="font-semibold text-muted-foreground">({dayLabel})</span>
			{/if}
		</h3>
		<MeteogramControls
			charts={liveCharts}
			group={CHART_GROUP}
			timestamps={timestampsSec}
			timezone={data.timezone}
			{selectedDay}
			fileName="week-forecast"
			onCustomize={() => (customizerOpen = true)}
			{onResetZoom}
		/>
	</div>

	{#if renderPanels.length === 0}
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
	{:else}
		<!-- one full-bleed card until lg / contained card on lg+, graphs stacked
		     tightly so they read as one fluent meteogram -->
		<div class="-mx-3 border-y border-border/70 bg-card shadow-sm lg:mx-0 lg:rounded-2xl lg:border">
			{#each renderPanels as panel, i (panel.id)}
				<div
					class="px-0 pt-2 pb-1.5 lg:px-4 lg:pt-3 lg:pb-2 {i > 0
						? 'border-t border-border/50'
						: 'lg:pt-4'} {i === renderPanels.length - 1 ? 'lg:pb-4' : ''}"
				>
					<!-- same title treatment as the compare / 14-day pages -->
					<div class="px-3 lg:px-0">
						<ChartSeriesTitle series={panel.def.series} chart={chartComponents[i]} />
					</div>
					<ChartContainer {loading} chartCount={1} {chartHeight} minWidth={520} bleed={false}>
						<CanvasChart
							bind:this={chartComponents[i]}
							timestamps={timestampsSec}
							timezone={data.timezone}
							series={panel.def.series}
							bands={data.daylightBands}
							pictograms={panel.def.hasPictograms ? pictograms : []}
							windArrows={panel.def.hasWindArrows ? windArrowMarks : []}
							reserveRightAxis={anyRightAxis}
							reserveTopRows={maxTopRows}
							highlight={selectedDayHighlight}
							unit={panel.def.unit}
							unitRight={panel.def.unitRight}
							yMin={panel.def.yMin}
							yPadTop={panel.def.yPadTop}
							yPadBottom={panel.def.yPadBottom}
							zeroBaseLeft={panel.def.zeroBaseLeft}
							yMinRight={panel.def.yMinRight}
							yMaxRight={panel.def.yMaxRight}
							showCredit={i === renderPanels.length - 1}
							titleLegend
							height={chartHeight}
							group={CHART_GROUP}
						/>
					</ChartContainer>
				</div>
			{/each}
		</div>
	{/if}
</section>

<ChartCustomizer
	open={customizerOpen}
	onClose={() => (customizerOpen = false)}
	variables={CHART_VARIABLES}
	layout={storedChartLayout}
	defaultLayout={defaultChartLayout}
/>
