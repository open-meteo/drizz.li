<!--
  DailyLeadGrid.svelte: how the forecast for each day changed as it came closer.

  One column per day and one row per lead time, the current forecast at the
  bottom, so reading down a column follows that day's forecast up to today.
  The number is the value; the tint is how far it lies from the current
  forecast, which is what the eye is meant to find.

  Usage:
    <DailyLeadGrid
      timestamps={epochMs}
      utcOffsetSeconds={3600}
      timezone="Europe/Zurich"
      leads={[{ name: '7 days before', color: '#d28e05', values }]}
      current={{ name: 'Current forecast', color: '#5e5e5e', values }}
      aggregate="max"
      title="Daily maximum"
      unit="°C"
      higherColor="#eb6263"
      lowerColor="#338ced"
    />
-->
<script lang="ts">
	import { formatZoned, isSameDayInZone, localDayDates } from '#lib/utils/date.js';

	import * as m from '#lib/paraglide/messages.js';

	import { dailyValue, dayRanges } from './previous-runs';

	interface Row {
		name: string;
		color: string;
		/** One value per timestamp; null where this forecast has none. */
		values: (number | null)[];
	}

	interface Props {
		/** Time axis in epoch milliseconds. */
		timestamps: number[];
		utcOffsetSeconds: number;
		timezone: string;
		/** The earlier forecasts, oldest first. */
		leads: Row[];
		current: Row;
		/** How the hours of a day become one figure. */
		aggregate: 'max' | 'sum';
		title: string;
		unit: string;
		/** Tint of a figure above the current forecast, and of one below it. */
		higherColor: string;
		lowerColor: string;
	}

	let {
		timestamps,
		utcOffsetSeconds,
		timezone,
		leads,
		current,
		aggregate,
		title,
		unit,
		higherColor,
		lowerColor
	}: Props = $props();

	// The strongest tint a cell takes, in percent: the figure on top of it has
	// to stay readable in the text colour of either theme.
	const FULL_TINT = 50;

	let ranges = $derived(dayRanges(timestamps, utcOffsetSeconds));
	let days = $derived(
		localDayDates(
			ranges.map((range) => timestamps[range.start]),
			utcOffsetSeconds,
			timezone
		)
	);

	const daily = (values: (number | null)[]) =>
		ranges.map((range) => dailyValue(values, range, aggregate));

	let currentDaily = $derived(daily(current.values));
	let rows = $derived(
		leads.map((lead) => ({
			...lead,
			cells: daily(lead.values).map((value, i) => {
				const now = currentDaily[i];
				return { value, difference: value != null && now != null ? value - now : null };
			})
		}))
	);

	// The difference that takes the full tint. Half the spread between the days
	// is the least it can be: otherwise a forecast that barely moved would be
	// painted as loudly as one that swung by ten degrees.
	let fullScale = $derived.by(() => {
		const known = currentDaily.filter((value) => value != null);
		const spread = known.length > 0 ? Math.max(...known) - Math.min(...known) : 0;
		const largest = Math.max(
			0,
			...rows.flatMap((row) => row.cells.map((cell) => Math.abs(cell.difference ?? 0)))
		);
		return Math.max(largest, spread / 2);
	});

	function tint(difference: number | null): string | undefined {
		if (difference == null || fullScale === 0) return undefined;
		const share = Math.round(Math.min(1, Math.abs(difference) / fullScale) * FULL_TINT);
		if (share === 0) return undefined;
		return `color-mix(in oklab, ${difference > 0 ? higherColor : lowerColor} ${share}%, transparent)`;
	}

	const format = (value: number) => value.toFixed(1);
	const signed = (value: number) => `${value > 0 ? '+' : ''}${format(value)}`;
</script>

<div class="px-3 pt-2 lg:px-0">
	<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
		<span class="font-semibold">{title} <span class="text-muted-foreground">{unit}</span></span>
		<span class="flex items-center gap-1.5 text-muted-foreground">
			{m.previous_runs_below_current()}
			<span
				class="h-2 w-16 shrink-0 rounded-full"
				style:background="linear-gradient(90deg, color-mix(in oklab, {lowerColor}
				{FULL_TINT}%, transparent), transparent, color-mix(in oklab, {higherColor}
				{FULL_TINT}%, transparent))"
			></span>
			{m.previous_runs_above_current()}
		</span>
	</div>

	<div class="mt-1.5 overflow-x-auto">
		<table class="w-full min-w-[36rem] border-separate border-spacing-0.5 text-xs tabular-nums">
			<thead>
				<tr>
					<td></td>
					{#each days as day (day.getTime())}
						<th
							scope="col"
							class="px-1 pb-0.5 font-normal whitespace-nowrap {isSameDayInZone(
								day,
								new Date(),
								timezone
							)
								? 'font-semibold text-foreground'
								: 'text-muted-foreground'}"
						>
							{formatZoned(day, timezone, 'EEE d')}
						</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each rows as row (row.name)}
					<tr>
						<th
							scope="row"
							class="sticky left-0 bg-card pr-2 text-left font-normal whitespace-nowrap text-muted-foreground"
						>
							<span
								class="mr-1.5 inline-block size-2 rounded-full"
								style:background-color={row.color}
							></span>{row.name}
						</th>
						{#each row.cells as cell, i (i)}
							<td
								class="h-6 rounded-sm text-center"
								style:background-color={tint(cell.difference)}
								title={cell.value != null
									? `${row.name}: ${format(cell.value)} ${unit}${
											cell.difference != null ? ` (${signed(cell.difference)})` : ''
										}`
									: undefined}
							>
								{cell.value != null ? format(cell.value) : ''}
							</td>
						{/each}
					</tr>
				{/each}
				<tr>
					<th scope="row" class="sticky left-0 bg-card pr-2 text-left whitespace-nowrap">
						<span
							class="mr-1.5 inline-block size-2 rounded-full"
							style:background-color={current.color}
						></span>{current.name}
					</th>
					{#each currentDaily as value, i (i)}
						<td class="h-6 rounded-sm bg-muted text-center font-semibold">
							{value != null ? format(value) : ''}
						</td>
					{/each}
				</tr>
			</tbody>
		</table>
	</div>
</div>
