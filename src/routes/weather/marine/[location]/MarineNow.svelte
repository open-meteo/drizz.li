<!--
  MarineNow.svelte: the current hour as a sea state, a compass and its parts.

  The significant wave height leads, named by its sea state. The compass shows
  where those waves travel; wind waves and swell follow with their own heights,
  periods and headings, then the water temperature and the current.
-->
<script lang="ts">
	import * as m from '#lib/paraglide/messages.js';

	import { seaState } from './sea-state';

	export interface WaveReading {
		/** Height in metres. */
		height: number;
		/** Period in seconds. */
		period: number | null;
		/** Bearing the waves come from, in degrees. */
		direction: number | null;
	}

	interface Props {
		/** Local clock time of the hour the readings belong to. */
		time: string;
		waves: WaveReading;
		windWaves: WaveReading | null;
		swell: WaveReading | null;
		temperature: { value: number; unit: string } | null;
		/** `direction` is the bearing the current flows towards, in degrees. */
		current: { velocity: number; unit: string; direction: number | null } | null;
	}

	let { time, waves, windWaves, swell, temperature, current }: Props = $props();

	let sea = $derived(seaState(waves.height));

	// Waves are reported by where they come from; the arrows show where they go.
	const heading = (from: number): number => (from + 180) % 360;
</script>

<!-- an arrow pointing along `towards`, a compass bearing in degrees -->
{#snippet arrow(towards: number)}
	<svg class="h-3.5 w-3.5 shrink-0" viewBox="-8 -8 16 16" aria-hidden="true">
		<g
			transform="rotate({towards})"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<path d="M0 6V-6M-4 -2 0 -6 4 -2" />
		</g>
	</svg>
{/snippet}

{#snippet wavePart(label: string, part: WaveReading)}
	<div>
		<dt class="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</dt>
		<dd class="flex flex-wrap items-center gap-x-2 font-semibold tabular-nums">
			{part.height.toFixed(1)} m
			{#if part.period != null}
				<span class="font-medium text-muted-foreground">{part.period.toFixed(1)} s</span>
			{/if}
			{#if part.direction != null}
				<span class="flex items-center gap-1 font-medium text-muted-foreground">
					{@render arrow(heading(part.direction))}
					{part.direction.toFixed(0)}°
				</span>
			{/if}
		</dd>
	</div>
{/snippet}

<section
	class="-mx-3 overflow-hidden border-y border-border/70 bg-card shadow-sm md:mx-0 md:rounded-2xl md:border"
	aria-label={m.marine_now_heading()}
>
	<div class="border-b border-border/70 bg-muted/40 px-4 py-2.5">
		<h3 class="text-base font-bold">
			{m.marine_now_heading()}
			<span class="font-semibold text-muted-foreground tabular-nums">· {time}</span>
		</h3>
	</div>

	<div class="grid gap-5 px-4 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-8">
		<div class="flex items-center justify-between gap-4">
			<div>
				<div class="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
					{m.marine_wave_height()}
				</div>
				<div class="mt-1 flex items-baseline gap-1.5">
					<span class="text-5xl leading-none font-semibold">{waves.height.toFixed(1)}</span>
					<span class="text-xl font-semibold text-muted-foreground">m</span>
				</div>
				<div class="mt-2 flex items-center gap-1.5 text-lg font-semibold">
					<span class="swatch" style:background={sea.color}></span>
					{sea.label()}
				</div>
				{#if waves.period != null || waves.direction != null}
					<div class="mt-1 flex gap-2 text-sm text-muted-foreground tabular-nums">
						{#if waves.period != null}<span>{waves.period.toFixed(1)} s</span>{/if}
						{#if waves.direction != null}<span>{waves.direction.toFixed(0)}°</span>{/if}
					</div>
				{/if}
			</div>

			{#if waves.direction != null}
				<svg class="h-28 w-28 shrink-0" viewBox="-60 -60 120 120" aria-hidden="true">
					<circle r="42" fill="none" class="stroke-border" stroke-width="1.5" />
					{#each [0, 45, 90, 135, 180, 225, 270, 315] as bearing (bearing)}
						<line
							y1="-42"
							y2={bearing % 90 === 0 ? -35 : -38}
							transform="rotate({bearing})"
							class="stroke-muted-foreground/60"
							stroke-width="1.5"
							stroke-linecap="round"
						/>
					{/each}
					<text
						y="-48"
						text-anchor="middle"
						class="fill-muted-foreground text-[11px] font-semibold"
					>
						N
					</text>
					<g
						transform="rotate({heading(waves.direction)})"
						fill="none"
						class="stroke-foreground"
						stroke-width="3.5"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M0 26V-26M-10 -15 0 -26 10 -15" />
					</g>
				</svg>
			{/if}
		</div>

		<dl
			class="grid grid-cols-2 content-center gap-x-5 gap-y-3 text-sm lg:border-l lg:border-border/60 lg:pl-8"
		>
			{#if windWaves}{@render wavePart(m.marine_wind_waves(), windWaves)}{/if}
			{#if swell}{@render wavePart(m.marine_swell(), swell)}{/if}
			{#if temperature}
				<div>
					<dt class="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
						{m.marine_sea_temperature()}
					</dt>
					<dd class="font-semibold tabular-nums">
						{temperature.value.toFixed(1)}
						{temperature.unit}
					</dd>
				</div>
			{/if}
			{#if current}
				<div>
					<dt class="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
						{m.marine_current()}
					</dt>
					<dd class="flex items-center gap-2 font-semibold tabular-nums">
						{current.velocity.toFixed(1)}
						{current.unit}
						{#if current.direction != null}
							<span class="text-muted-foreground">{@render arrow(current.direction)}</span>
						{/if}
					</dd>
				</div>
			{/if}
		</dl>
	</div>
</section>

<style>
	.swatch {
		display: inline-block;
		width: 0.625rem;
		height: 0.625rem;
		flex-shrink: 0;
		border-radius: 2px;
	}
</style>
