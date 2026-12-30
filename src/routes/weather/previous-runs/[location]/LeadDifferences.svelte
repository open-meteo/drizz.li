<!--
  LeadDifferences.svelte: how far each lead time was off, one small column
  chart per variable. The bars wear the colours of the lines above, so a tall
  bar and a line that strays are recognisably the same forecast.

  Usage:
    <LeadDifferences
      panels={[{ key: 'temperature_2m', label: 'Temperature', unit: '°C',
                 bars: [{ day: 1, name: '1 day before', value: 0.8 }] }]}
    />
-->
<script lang="ts">
	import * as m from '#lib/paraglide/messages.js';

	import { LEAD_COLORS } from './previous-runs';

	interface Panel {
		key: string;
		label: string;
		unit: string;
		/** One bar per lead time; null where there was nothing to compare. */
		bars: { day: number; name: string; value: number | null }[];
	}

	let { panels }: { panels: Panel[] } = $props();

	// Height of the tallest bar in px. Each panel scales to its own maximum:
	// the variables have different units and are not compared with each other.
	const PLOT_HEIGHT = 88;

	// Two significant digits keep a precipitation difference of a few
	// hundredths readable next to a wind difference of a dozen.
	const format = (value: number) => String(Number(value.toPrecision(2)));
</script>

<div class="grid gap-3 md:grid-cols-3">
	{#each panels as panel (panel.key)}
		{@const largest = Math.max(0, ...panel.bars.map((bar) => bar.value ?? 0))}
		<div class="rounded-2xl border border-border/70 bg-card px-3 pt-2.5 pb-2 shadow-sm">
			<h4 class="text-sm font-bold tracking-tight">
				{panel.label} <span class="font-normal text-muted-foreground">{panel.unit}</span>
			</h4>
			<div class="mt-2 flex items-end gap-1.5 border-b border-border">
				{#each panel.bars as bar (bar.day)}
					<div
						class="flex min-w-0 flex-1 flex-col items-center gap-0.5"
						title={bar.value != null ? `${bar.name}: ${format(bar.value)} ${panel.unit}` : bar.name}
					>
						{#if bar.value != null}
							<span class="text-[11px] tabular-nums">{format(bar.value)}</span>
							<div
								class="w-full max-w-9 rounded-t"
								style:height="{largest > 0 ? Math.round((bar.value / largest) * PLOT_HEIGHT) : 0}px"
								style:background-color={LEAD_COLORS[bar.day]}
							></div>
						{/if}
					</div>
				{/each}
			</div>
			<div class="flex gap-1.5 pt-0.5 text-center text-[11px] text-muted-foreground tabular-nums">
				{#each panel.bars as bar (bar.day)}
					<span class="flex-1">{bar.day}</span>
				{/each}
			</div>
			<p class="text-center text-[11px] text-muted-foreground">{m.previous_runs_days_label()}</p>
		</div>
	{/each}
</div>
