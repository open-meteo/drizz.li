<!--
  MeteogramControls.svelte: the control row above a stack of meteograms.

  Range presets, the customise button, PNG export and "Reset zoom" for charts
  that share one group. It also opens the charts on the range the visitor
  picked as their default (storedChartRange), on every page that mounts it.

  Usage:
    <MeteogramControls
      charts={[{ chart, title: 'Temperature' }]}
      group="week-meteogram"
      timestamps={epochSeconds}
      timezone="Europe/Berlin"
      fileName="week-forecast"
      onCustomize={() => (customizerOpen = true)}
    />
-->
<script lang="ts">
	import { type ChartRangePref, storedChartRange } from '#lib/stores/settings.js';

	import { isSameDayInZone, localDaySpan } from '#lib/utils/date.js';

	import { downloadChartsPng } from '#lib/components/charts/index.js';

	import { type CanvasChart, groupRange } from '#lib/charts/index.js';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		/** The mounted charts, each with the title it takes in the PNG export. */
		charts: { chart: CanvasChart; title: string }[];
		/** The group the charts share their range through. */
		group: string;
		/** Time axis of the charts, in epoch seconds. */
		timestamps: number[];
		timezone: string;
		/** Adds a preset for this day while it is not today. */
		selectedDay?: Date;
		/** Base name of the exported PNG. */
		fileName: string;
		onCustomize: () => void;
		onResetZoom?: () => void;
	}

	let {
		charts,
		group,
		timestamps,
		timezone,
		selectedDay,
		fileName,
		onCustomize,
		onResetZoom
	}: Props = $props();

	let liveCharts = $derived(charts.map((item) => item.chart));

	let downloadingPng = $state(false);

	async function downloadPng(): Promise<void> {
		if (liveCharts.length === 0 || downloadingPng) return;
		downloadingPng = true;
		try {
			await downloadChartsPng(charts, fileName);
		} finally {
			setTimeout(() => (downloadingPng = false), 500);
		}
	}

	let hours = $derived(timestamps.map((t) => new Date(t * 1000)));

	// Local days on the time axis, in epoch seconds, read off the hours that fall
	// on them: a day the clocks change on runs 23 or 25 hours.
	function daySpanSec(from: Date, days: number): { start: number; end: number } | null {
		const span = localDaySpan(hours, from, days, timezone);
		return span && { start: span.start / 1000, end: span.end / 1000 };
	}

	function setRangeDays(from: Date, days: number): void {
		const span = daySpanSec(from, days);
		if (span == null || liveCharts.length === 0) return;
		// Charts share the group, so setting the range on one syncs all of them
		liveCharts[0].setRange(span.start, span.end);
	}

	/** Drop any zoom and show the whole forecast. */
	function showFullRange(): void {
		liveCharts[0]?.resetRange();
		onResetZoom?.();
	}

	/** Back to the range the meteograms are configured to open on. */
	function resetZoom(): void {
		applyDefaultRange();
		onResetZoom?.();
	}

	// ─── Default range ──────────────────────────────────────────────────────────

	/** Days the preference resolves to, or null for the full range. */
	function rangeDaysFor(pref: ChartRangePref): number | null {
		if (pref === 'today') return 1;
		if (pref === '3d') return 3;
		if (pref === '5d') return 5;
		if (pref === 'all') return null;
		// auto: a week of hourly data is unreadable on a phone-width plot
		const phone = typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;
		return phone ? 3 : null;
	}

	function applyDefaultRange(): void {
		const days = rangeDaysFor($storedChartRange);
		if (days == null) liveCharts[0]?.resetRange();
		else setRangeDays(new Date(), days);
	}

	// Applied once the charts exist, and again whenever the preference changes -
	// but never after that, so it can't fight a zoom the user just set by hand.
	let appliedPref: ChartRangePref | null = null;
	$effect(() => {
		const pref = $storedChartRange;
		if (liveCharts.length === 0 || timestamps.length === 0 || appliedPref === pref) return;
		appliedPref = pref;
		applyDefaultRange();
	});

	const now = new Date();
	// "Selected day" is redundant while today is the selected day, so hide it then
	let rangePresets = $derived.by(() => {
		const day = selectedDay;
		return [
			{ label: m.range_today(), apply: () => setRangeDays(new Date(), 1) },
			...(day == null || isSameDayInZone(now, day, timezone)
				? []
				: [{ label: m.range_selected_day(), apply: () => setRangeDays(day, 1) }]),
			{ label: m.range_3_days(), apply: () => setRangeDays(new Date(), 3) },
			{ label: m.range_5_days(), apply: () => setRangeDays(new Date(), 5) },
			{ label: m.range_all(), apply: () => showFullRange() }
		];
	});

	// The range the default preference resolves to right now (null = full
	// range), mirroring CanvasChart.applyRange's clamping so it matches what
	// setRangeDays actually stored in the group.
	let defaultRange = $derived.by((): { start: number; end: number } | null => {
		const days = rangeDaysFor($storedChartRange);
		if (days == null || timestamps.length === 0) return null;
		const range = daySpanSec(new Date(), days);
		if (range == null) return null;
		const tMin = timestamps[0];
		const tMax = timestamps[timestamps.length - 1];
		const span = Math.min(range.end - range.start, tMax - tMin);
		if (span >= tMax - tMin) return null;
		const s = Math.max(tMin, Math.min(range.start, tMax - span));
		return { start: s, end: s + span };
	});

	// True while the shared group shows anything OTHER than the configured
	// default range - so "Reset zoom" only appears when pressing it would
	// change something, and follows the preference when it is edited.
	let zoomActive = $derived.by((): boolean => {
		const range = groupRange(group);
		const def = defaultRange;
		if (range == null || def == null) return range != null || def != null;
		return Math.abs(range.start - def.start) > 1 || Math.abs(range.end - def.end) > 1;
	});
</script>

<!-- the controls sit in one row when they fit; once they wrap, the space
     between the rows only needs to separate them, not to match the gap
     that keeps the groups apart along the row -->
<div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
	<span class="hidden text-xs text-muted-foreground md:inline">
		{m.meteograms_zoom_hint()}
		<kbd class="rounded border border-border bg-muted px-1 py-0.5 font-sans text-[10px]">
			Ctrl
		</kbd>
		{m.meteograms_zoom_hint_end()}
	</span>
	<div
		class="inline-flex items-center rounded-lg bg-muted p-0.5 text-xs font-semibold"
		role="group"
		aria-label={m.range_group_aria()}
	>
		{#each rangePresets as preset (preset.label)}
			<button
				type="button"
				class="cursor-pointer rounded-md px-2.5 py-1 whitespace-nowrap text-muted-foreground transition-colors hover:bg-background hover:text-foreground hover:shadow-sm"
				onclick={preset.apply}
			>
				{preset.label}
			</button>
		{/each}
	</div>
	<!-- On phones the customise/PNG pair always starts its own row instead of
	     wrapping unpredictably next to the range presets. -->
	<div class="basis-full md:hidden"></div>
	<button
		type="button"
		class="flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
		onclick={onCustomize}
	>
		<svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
			<path stroke-linecap="round" d="M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4M6 16v4" />
		</svg>
		{m.meteograms_customize()}
	</button>
	<button
		type="button"
		class="flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
		disabled={liveCharts.length === 0 || downloadingPng}
		onclick={downloadPng}
		title={m.chart_download()}
	>
		{#if downloadingPng}
			<svg
				class="h-3.5 w-3.5 animate-spin"
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
				stroke-width="2"
			>
				<path d="M21 12a9 9 0 1 1-6.219-8.56" />
			</svg>
		{:else}
			<svg
				class="h-3.5 w-3.5"
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
				<polyline points="7 10 12 15 17 10" />
				<line x1="12" y1="15" x2="12" y2="3" />
			</svg>
		{/if}
		PNG
	</button>
	<!-- Always in the row, only disabled while there is no zoom to reset: a
	     button that comes and goes pushes the other controls aside, or the
	     charts down where it has to wrap. On phones it is the icon alone, so
	     it fits beside the PNG button in every language. -->
	<button
		type="button"
		class="flex cursor-pointer items-center gap-1.5 rounded-lg border border-primary/50 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 disabled:cursor-default disabled:border-border disabled:bg-transparent disabled:text-muted-foreground disabled:opacity-50 max-md:py-1.5"
		disabled={!zoomActive}
		title={m.reset_zoom()}
		onclick={resetZoom}
	>
		<svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2">
			<path stroke-linecap="round" stroke-linejoin="round" d="M4 4v6h6M20 20v-6h-6" />
			<path stroke-linecap="round" d="M20 10a8 8 0 0 0-14-4M4 14a8 8 0 0 0 14 4" />
		</svg>
		<span class="max-md:sr-only">{m.reset_zoom()}</span>
	</button>
</div>
