<!--
  ChartSeriesTitle.svelte — Panel title that is also the chart's legend

  Names the series of one chart, each behind the mark it is drawn with, so the
  title needs no separate legend row to explain it. Like a legend entry, a name
  hides and shows its series when clicked.

  Usage:
    <ChartSeriesTitle series={panel.def.series} chart={chartComponents[i]} />
    <CanvasChart bind:this={chartComponents[i]} series={panel.def.series} titleLegend />
-->
<script lang="ts">
	import { type CanvasChart, type ChartSeries, seriesSwatch } from '#lib/charts/index.js';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		series: ChartSeries[];
		/** The chart the title sits above; absent until it has mounted. */
		chart: CanvasChart | null | undefined;
		/** Typography of the names. */
		class?: string;
	}

	let { series, chart, class: className = 'text-sm font-bold tracking-tight' }: Props = $props();

	let entries = $derived(
		series
			.filter((s) => s.showInLegend !== false)
			.map((s) => ({ series: s, swatch: seriesSwatch(s) }))
	);
</script>

<h4 class="flex flex-wrap items-center gap-x-3 gap-y-0.5">
	{#each entries as { series: s, swatch } (s.name)}
		{@const hidden = chart?.isSeriesHidden(s.name) ?? false}
		<!-- the typography sits on the button: a button does not inherit
		     text-transform from the heading around it -->
		<button
			type="button"
			class="flex cursor-pointer items-center gap-1.5 transition-opacity {className} {hidden
				? 'opacity-40'
				: ''}"
			aria-pressed={!hidden}
			title={m.chart_toggle_series({ series: s.name })}
			onclick={() => chart?.toggleSeries(s.name)}
		>
			{#if swatch.kind === 'dash'}
				<span class="w-3.5 shrink-0 border-t-2 border-dashed" style:border-color={swatch.color}
				></span>
			{:else if swatch.kind === 'scale'}
				<span
					class="h-2.5 w-4 shrink-0 rounded-full"
					style:background="linear-gradient(90deg, {swatch.from}, {swatch.to})"
				></span>
			{:else}
				<span class="size-2.5 shrink-0 rounded-full" style:background-color={swatch.color}></span>
			{/if}
			{#if s.shortName}
				<span class="hidden lg:inline">{s.name}</span>
				<span class="lg:hidden">{s.shortName}</span>
			{:else}
				{s.name}
			{/if}
		</button>
	{/each}
</h4>
