<!--
  HourGrid.svelte: one coloured cell per hour, one row per local day.

  Shows a classed hourly series (an index, a sea state) at a glance, so the
  whole forecast reads without following a line. Hovering a cell names its
  value in the header and moves the crosshair of the charts in `group`; the
  crosshair of those charts picks out its cell here.

  Usage:
    <HourGrid
      title="Hour by hour"
      timestamps={epochSeconds}
      timezone="Europe/Berlin"
      values={index}
      cell={(v) => ({ color: '#50ccaa', label: 'Fair' })}
      format={(v) => v.toFixed(0)}
      legend={[{ color: '#50ccaa', label: 'Fair' }]}
      group="air-quality"
    />
-->
<script lang="ts">
	import { formatZoned, getRelativeDayLabel, getZonedHour } from '#lib/utils/date.js';
	import { useNow } from '#lib/utils/now.svelte.js';

	import { groupHover, setGroupHover } from '#lib/charts/index.js';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		title: string;
		/** Hourly time axis in epoch seconds. */
		timestamps: number[];
		/** IANA timezone the days and hours are laid out in. */
		timezone: string;
		/** One value per timestamp; null and NaN leave the cell empty. */
		values: (number | null)[];
		/** Fill colour and class name of a value. */
		cell: (value: number) => { color: string; label: string };
		/** Formats a value for the readout. */
		format: (value: number) => string;
		/** The classes in scale order, listed as the key under the grid. */
		legend: { color: string; label: string }[];
		/** Chart group to share the hovered hour with. */
		group?: string;
	}

	let { title, timestamps, timezone, values, cell, format, legend, group }: Props = $props();

	const clock = useNow();

	const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

	interface Row {
		key: string;
		label: string;
		/** Index into `timestamps` per hour of the day, null where the day has no such hour. */
		hours: (number | null)[];
	}

	let rows = $derived.by((): Row[] => {
		const out: Row[] = [];
		let row: Row | undefined;
		for (let i = 0; i < timestamps.length; i++) {
			const date = new Date(timestamps[i] * 1000);
			const key = formatZoned(date, timezone, 'yyyy-MM-dd');
			if (!row || row.key !== key) {
				row = { key, label: getRelativeDayLabel(date, timezone), hours: HOURS.map(() => null) };
				out.push(row);
			}
			// the hour an autumn clock change repeats keeps its first reading
			row.hours[getZonedHour(date, timezone)] ??= i;
		}
		return out;
	});

	const valueAt = (i: number): number | null => {
		const value = values[i];
		return value != null && Number.isFinite(value) ? value : null;
	};

	let nowIndex = $derived.by((): number | null => {
		const now = clock.current.getTime() / 1000;
		const i = timestamps.findLastIndex((t) => t <= now);
		return i !== -1 && now < timestamps[i] + 3600 ? i : null;
	});

	let hovered = $state<number | null>(null);

	// the hour under the crosshair of a chart in the group
	let groupIndex = $derived.by((): number | null => {
		const time = group ? groupHover(group) : null;
		if (time == null || timestamps.length === 0) return null;
		const i = Math.round((time - timestamps[0]) / 3600);
		return i >= 0 && i < timestamps.length ? i : null;
	});

	let picked = $derived(hovered ?? groupIndex);

	// with nothing picked the header reads out the current hour
	let readout = $derived.by(() => {
		const i = picked ?? nowIndex;
		const value = i == null ? null : valueAt(i);
		if (i == null || value == null) return null;
		const time = formatZoned(new Date(timestamps[i] * 1000), timezone, 'EEE d MMM, HH:mm');
		return { ...cell(value), value: format(value), time: i === nowIndex ? m.table_now() : time };
	});

	function pick(event: PointerEvent): void {
		const index = (event.target as HTMLElement).dataset.index;
		hovered = index == null ? null : Number(index);
		if (group) setGroupHover(group, hovered == null ? null : timestamps[hovered]);
	}

	function release(): void {
		hovered = null;
		if (group) setGroupHover(group, null);
	}
</script>

<section
	class="-mx-3 overflow-hidden border-y border-border/70 bg-card shadow-sm md:mx-0 md:rounded-2xl md:border"
	aria-label={title}
>
	<div
		class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-border/70 bg-muted/40 px-4 py-2.5"
	>
		<h3 class="text-base font-bold">{title}</h3>
		{#if readout}
			<p class="flex items-center gap-1.5 text-sm text-muted-foreground">
				<span class="swatch" style:background={readout.color}></span>
				<span class="font-semibold text-foreground">{readout.label}</span>
				<span class="tabular-nums">{readout.value}</span>
				<span>· {readout.time}</span>
			</p>
		{/if}
	</div>

	<div class="px-4 py-3.5">
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="grid-hours" onpointerover={pick} onpointerleave={release}>
			<span></span>
			{#each HOURS as hour (hour)}
				<span class="text-[10px] leading-none text-muted-foreground tabular-nums">
					{hour % 6 === 0 ? String(hour).padStart(2, '0') : ''}
				</span>
			{/each}

			{#each rows as row (row.key)}
				<span class="pr-2 text-xs leading-none font-semibold whitespace-nowrap">{row.label}</span>
				{#each row.hours as index, hour (hour)}
					{@const value = index == null ? null : valueAt(index)}
					{#if index != null && value != null}
						<span
							class="hour"
							class:picked={index === picked}
							class:now={index === nowIndex}
							data-index={index}
							style:background={cell(value).color}
						></span>
					{:else}
						<span class="hour bg-muted/60"></span>
					{/if}
				{/each}
			{/each}
		</div>

		<ul class="mt-3 flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-muted-foreground">
			{#each legend as entry (entry.label)}
				<li class="flex items-center gap-1.5">
					<span class="swatch" style:background={entry.color}></span>
					{entry.label}
				</li>
			{/each}
		</ul>
	</div>
</section>

<style>
	.grid-hours {
		display: grid;
		grid-template-columns: max-content repeat(24, minmax(0, 1fr));
		align-items: center;
		gap: 2px;
	}

	.hour {
		position: relative;
		height: 1.125rem;
		border-radius: 3px;
	}

	/* a surface gap inside the ring keeps it legible on every fill, light or dark */
	.hour.picked {
		z-index: 1;
		box-shadow:
			0 0 0 2px var(--card),
			0 0 0 4px var(--foreground);
	}

	.hour.now::after {
		content: '';
		position: absolute;
		top: 50%;
		left: 50%;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		translate: -50% -50%;
		background: var(--foreground);
		box-shadow: 0 0 0 1.5px var(--card);
		pointer-events: none;
	}

	.swatch {
		display: inline-block;
		width: 0.625rem;
		height: 0.625rem;
		flex-shrink: 0;
		border-radius: 2px;
	}
</style>
