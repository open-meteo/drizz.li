<!--
  AirQualityNow.svelte: the current hour as two index meters and a pollutant list.

  The European index leads; each pollutant sits on that same scale through its
  own sub-index, so the bar that reaches furthest is the one driving the index.
-->
<script lang="ts">
	import * as m from '#lib/paraglide/messages.js';

	import { type AqiBand, EUROPEAN_AQI, US_AQI, aqiBand, aqiPosition } from './aqi';

	export interface PollutantReading {
		name: string;
		/** The pollutant's own European sub-index, null when the domain has none. */
		index: number | null;
		concentration: number;
		unit: string;
	}

	interface Props {
		/** Local clock time of the hour the readings belong to. */
		time: string;
		european: number | null;
		us: number | null;
		pollutants: PollutantReading[];
	}

	let { time, european, us, pollutants }: Props = $props();

	let mainPollutant = $derived(
		pollutants.reduce<PollutantReading | null>(
			(main, p) => (p.index != null && (main?.index == null || p.index > main.index) ? p : main),
			null
		)
	);
</script>

{#snippet meter(scale: AqiBand[], value: number)}
	<div class="relative mt-2.5">
		<div class="flex gap-0.5">
			{#each scale as band (band.from)}
				<span
					class="h-2 flex-1 first:rounded-l-full last:rounded-r-full"
					style:background={band.color}
				></span>
			{/each}
		</div>
		<span class="marker" style:left="{aqiPosition(scale, value) * 100}%"></span>
	</div>
	<div class="mt-1 flex text-[10px] leading-none text-muted-foreground tabular-nums">
		{#each scale as band (band.from)}
			<span class="flex-1">{band.from}</span>
		{/each}
	</div>
{/snippet}

{#snippet bandName(band: AqiBand)}
	<span class="flex items-center gap-1.5 font-semibold">
		<span class="swatch" style:background={band.color}></span>
		{band.label()}
	</span>
{/snippet}

<section
	class="-mx-3 overflow-hidden border-y border-border/70 bg-card shadow-sm md:mx-0 md:rounded-2xl md:border"
	aria-label={m.aq_now_heading()}
>
	<div class="border-b border-border/70 bg-muted/40 px-4 py-2.5">
		<h3 class="text-base font-bold">
			{m.aq_now_heading()}
			<span class="font-semibold text-muted-foreground tabular-nums">· {time}</span>
		</h3>
	</div>

	<div class="grid gap-6 px-4 py-4 lg:grid-cols-2 lg:gap-8">
		<div class="grid content-start gap-5">
			{#if european != null}
				<div>
					<div class="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
						European AQI
					</div>
					<div class="mt-1 flex items-end gap-3">
						<span class="text-5xl leading-none font-semibold">{european.toFixed(0)}</span>
						<span class="pb-0.5 text-lg">{@render bandName(aqiBand(EUROPEAN_AQI, european))}</span>
					</div>
					{@render meter(EUROPEAN_AQI, european)}
				</div>
			{/if}

			{#if us != null}
				<div>
					<div class="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
						US AQI
					</div>
					<div class="mt-1 flex items-end gap-2.5">
						<span class="text-2xl leading-none font-semibold">{us.toFixed(0)}</span>
						<span class="text-sm">{@render bandName(aqiBand(US_AQI, us))}</span>
					</div>
					{@render meter(US_AQI, us)}
				</div>
			{/if}
		</div>

		{#if pollutants.length > 0}
			<div class="lg:border-l lg:border-border/60 lg:pl-8">
				{#if mainPollutant}
					<div class="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
						{m.aq_main_pollutant()}: <span class="normal-case">{mainPollutant.name}</span>
					</div>
				{/if}
				<ul class="mt-2.5 grid gap-3">
					{#each pollutants as pollutant (pollutant.name)}
						{@const band = pollutant.index == null ? null : aqiBand(EUROPEAN_AQI, pollutant.index)}
						<li>
							<div class="flex items-baseline justify-between gap-3 text-sm">
								<span>
									<span class="font-semibold">{pollutant.name}</span>
									{#if band}
										<span class="text-muted-foreground">· {band.label()}</span>
									{/if}
								</span>
								<span class="tabular-nums">
									{pollutant.concentration.toFixed(1)}
									<span class="text-muted-foreground">{pollutant.unit}</span>
								</span>
							</div>
							{#if band && pollutant.index != null}
								<div class="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
									<div
										class="h-full min-w-2 rounded-full"
										style:width="{aqiPosition(EUROPEAN_AQI, pollutant.index) * 100}%"
										style:background={band.color}
									></div>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</div>
</section>

<style>
	/* the surface ring keeps the marker legible on every band colour */
	.marker {
		position: absolute;
		top: 50%;
		width: 0.875rem;
		height: 0.875rem;
		border-radius: 50%;
		translate: -50% -50%;
		background: var(--foreground);
		box-shadow: 0 0 0 2px var(--card);
	}

	.swatch {
		display: inline-block;
		width: 0.625rem;
		height: 0.625rem;
		flex-shrink: 0;
		border-radius: 2px;
	}
</style>
