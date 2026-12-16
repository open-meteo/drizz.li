<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';

	import { formatZoned, getRelativeDayLabel, isSameDayInZone } from '#lib/utils/date.js';

	import * as Popover from '#lib/components/ui/popover/index.js';

	import { href } from '#lib/i18n.js';
	import * as m from '#lib/paraglide/messages.js';

	import { getTempStyle } from '../../utils/colors';
	import { getWeatherDescription, getWeatherIconName } from '../../utils/weather-codes';
	import {
		getDayWarning,
		getSunshineColor,
		getSunshinePercent,
		precipIsSignificant,
		sunIsSignificant,
		windIsSignificant
	} from './significance';
	import {
		type FetchedDaily,
		type WeatherUnits,
		getPrecipUnit,
		getWindArrowRotation,
		getWindUnit
	} from './types';

	interface Props {
		daily: FetchedDaily | null;
		selectedDay: Date;
		units: WeatherUnits;
		onSelectDay: (date: Date, index: number) => void;
		canExtend?: boolean;
		onExtend?: () => void;
		canExtendPast?: boolean;
		onExtendPast?: () => void;
		/**
		 * Location segment for the hand-off links that replace the side buttons
		 * once their range is exhausted. Omit to leave the slots empty.
		 */
		locationRoute?: string;
	}

	let {
		daily,
		selectedDay,
		units,
		onSelectDay,
		canExtend = false,
		onExtend,
		canExtendPast = false,
		onExtendPast,
		locationRoute
	}: Props = $props();

	// enough placeholder tiles to fill a wide viewport; the row scrolls, so a
	// couple too many costs nothing
	const SKELETON_CELLS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

	// ─── Scroll-driven collapse (full cards → compact strip) ────────────────────
	// All sizing derives from a single registered custom property `--strip-p`
	// (0 = full cards, 1 = compact strip). Mobile and desktop share the exact
	// same mechanics — desktop just uses larger "full" tunables and collapses
	// into a bar that matches the topbar height.
	//
	//  * Browsers with CSS scroll-driven animations (Chrome/Edge 115+, Safari 26+)
	//    keep `--strip-p` at 0 or 1 and scrub the way between the two layouts on
	//    the compositor: transforms and opacities only, from a view-timeline on
	//    the sentinel below, towards targets measured off the compact layout.
	//    The layout itself switches once, where the scrub ends. See the scrub
	//    path in the stylesheet for why.
	//  * Everything else (Firefox, older Safari) drives `--strip-p` from a scroll
	//    handler, one write per frame.
	let sentinelEl = $state<HTMLDivElement>();
	let stripEl = $state<HTMLDivElement>();
	let stripScrollEl = $state<HTMLDivElement>();
	let daysWrapEl = $state<HTMLDivElement>();
	let needsSnapFallback = $state(false);
	let compact = $state(false);
	let stuck = $state(false);
	// scrub path only: available at all / targets measured for this layout
	let flipOn = $state(false);
	let flipReady = $state(false);
	let scrub = $derived(flipOn && flipReady && !compact);
	// scrub path only: the collapse has begun (the sentinel has started to leave)
	let underWay = $state(false);
	// Which way the layout has just switched, for the moment the corners take
	// to settle (see the stylesheet).
	let settle = $state<'in' | 'out' | null>(null);
	let settleTimer: ReturnType<typeof setTimeout> | undefined;

	// a little longer than the corner animations in the stylesheet
	const SETTLE_MS = 260;

	// How far the compact row can scroll sideways; the full one can go further.
	let compactMaxLeft = Infinity;

	/** The row scrolled beyond the compact row's reach ends the scrub pulled
	 *  back by the excess, which is where the browser clamps it to on the
	 *  switch to the compact layout. */
	function updateClamp(): void {
		if (!stripEl || !stripScrollEl) return;
		const clamp = `${Math.max(0, stripScrollEl.scrollLeft - compactMaxLeft)}px`;
		if (stripEl.style.getPropertyValue('--clamp') !== clamp)
			stripEl.style.setProperty('--clamp', clamp);
	}

	/**
	 * Works out where every `.flip` box has to end up for the scrubbed strip to
	 * match the compact layout: lays the strip out both ways, reads the boxes,
	 * and leaves each one the move and scale that carry it from its full
	 * position to its compact one (relative to the nearest `.flip` box around
	 * it, which is moving too). Two forced layouts of the strip, run when its
	 * content or size changes, never while scrolling.
	 */
	function measureFlip(): void {
		const strip = stripEl;
		const row = stripScrollEl;
		if (!strip || !row) return;

		const boxes = Array.from(strip.querySelectorAll<HTMLElement>('.flip'));
		// A box of text keeps its type in proportion and its middle in place: its
		// padding does not shrink at the rate its type does, so neither its width
		// nor a corner says where the text ends up.
		const isText = boxes.map((box) => box.classList.contains('flip-text'));
		const read = () => {
			const origin = row.getBoundingClientRect();
			return {
				height: origin.height,
				rects: boxes.map((box, i) => {
					const rect = box.getBoundingClientRect();
					return {
						// in the row's own content, so the sideways scroll drops out
						x: rect.left - origin.left + row.scrollLeft,
						y: rect.top - origin.top,
						w: rect.width,
						h: rect.height,
						type: isText[i] ? parseFloat(getComputedStyle(box).fontSize) : 0
					};
				})
			};
		};
		type Rect = ReturnType<typeof read>['rects'][number];
		/** The point of a box that the move is worked out for. */
		const anchor = (rect: Rect, i: number) =>
			isText[i] ? { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 } : { x: rect.x, y: rect.y };

		// the compact row is shorter and clamps the scroll offset while it is up
		const left = row.scrollLeft;
		strip.classList.add('flip-measure', 'flip-still');
		strip.classList.remove('compact');
		const full = read();
		strip.classList.add('compact');
		const small = read();
		compactMaxLeft = row.scrollWidth - row.clientWidth;
		strip.classList.toggle('compact', compact);
		row.scrollLeft = left;

		// Total scale of each box, full to compact. For anything but text the
		// width decides, since a card also loses height that its clip takes
		// care of.
		const scales = full.rects.map((rect, i) => {
			const to = small.rects[i];
			if (isText[i]) return rect.type > 0 ? to.type / rect.type : 1;
			return rect.w > 0 ? to.w / rect.w : 1;
		});
		const origin = { x: 0, y: 0 };
		boxes.forEach((box, i) => {
			const around = box.parentElement?.closest<HTMLElement>('.flip');
			const j = around ? boxes.indexOf(around) : -1;
			const from = full.rects[i];
			const to = small.rects[i];
			const outer = j < 0 ? 1 : scales[j];
			const outerFrom = j < 0 ? origin : anchor(full.rects[j], j);
			const outerTo = j < 0 ? origin : anchor(small.rects[j], j);
			// The box scales about its own top left corner, inside the box around
			// it, which is scaling about its anchor. Solved for the move that
			// puts this box's anchor on its compact position.
			const inner = scales[i] / outer;
			const a = anchor(from, i);
			const b = anchor(to, i);
			const set = (name: string, value: string) => box.style.setProperty(name, value);
			set('--fx', `${(b.x - outerTo.x) / outer + outerFrom.x - from.x - (a.x - from.x) * inner}px`);
			set('--fy', `${(b.y - outerTo.y) / outer + outerFrom.y - from.y - (a.y - from.y) * inner}px`);
			set('--fk', String(inner));
			set('--ft', String(scales[i]));
			// only a featureless box may be squashed to its compact height
			const tall = box.classList.contains('flip-stretch') && from.h > 0 ? to.h / from.h : scales[i];
			set('--fky', String(tall / outer));
			set('--fcw', j < 0 ? '1' : '0');
			// what its clip has to cut off the bottom, in the box's own pixels
			set('--fd', `${from.h - to.h / scales[i]}px`);
			// how far its background is from the size the box really ends at
			set('--bx', String(from.w > 0 ? to.w / from.w / scales[i] : 1));
			set('--by', String(from.h > 0 ? to.h / from.h / scales[i] : 1));
		});
		// .bar-bg starts a pixel above the row, .bar-edge is the row's border
		strip.style.setProperty('--bar-k', String((small.height + 1) / (full.height + 1)));
		strip.style.setProperty('--bar-d', `${small.height - full.height}px`);

		strip.classList.remove('flip-measure');
		// one style pass with the lift back and transitions still off
		void strip.offsetWidth;
		strip.classList.remove('flip-still');
		updateClamp();
		flipReady = true;
	}

	let measureFrame = 0;
	function scheduleMeasure(): void {
		if (measureFrame) return;
		measureFrame = requestAnimationFrame(() => {
			measureFrame = 0;
			measureFlip();
		});
	}

	// The boxes move when the strip's content does.
	$effect(() => {
		void [
			daily,
			units.temperature_unit,
			units.precipitation_unit,
			units.wind_speed_unit,
			canExtend,
			canExtendPast,
			locationRoute,
			hintDismissed
		];
		if (flipOn) scheduleMeasure();
	});

	/** The scroll container the strip sticks in, or null for the viewport. */
	function scrollRoot(from: Element): Element | null {
		for (
			let el = from.parentElement;
			el && el !== document.documentElement;
			el = el.parentElement
		) {
			const { overflowY } = getComputedStyle(el);
			if (overflowY === 'auto' || overflowY === 'scroll') return el;
		}
		return null;
	}

	onMount(() => {
		if (!sentinelEl || !stripEl) return;
		const scrubSupported =
			CSS.supports('animation-timeline: view()') && CSS.supports('timeline-scope: none');
		if (scrubSupported) {
			flipOn = true;
			// The scrub is over once the sentinel has left through the top of the
			// scrollport: from there on the strip is laid out compact.
			const exited = new IntersectionObserver(
				([entry]) => {
					const rootTop = entry.rootBounds?.top ?? 0;
					// Not a comparison of edges: this fires once as the sentinel starts
					// to leave, a fraction of a pixel out, and not again until it is
					// gone. The ratio says "no longer whole" from that first moment.
					underWay = entry.intersectionRatio < 1;
					const exitedNow = entry.boundingClientRect.bottom <= rootTop + 0.5;
					if (exitedNow === compact) return;
					compact = exitedNow;
					if (!flipReady) return;
					settle = exitedNow ? 'in' : 'out';
					clearTimeout(settleTimer);
					settleTimer = setTimeout(() => (settle = null), SETTLE_MS);
				},
				{ root: scrollRoot(sentinelEl), threshold: [0, 1] }
			);
			exited.observe(sentinelEl);
			// width and breakpoint changes move every box
			const resized = new ResizeObserver(scheduleMeasure);
			resized.observe(stripEl);
			void document.fonts.ready.then(scheduleMeasure);
			return () => {
				exited.disconnect();
				resized.disconnect();
				clearTimeout(settleTimer);
				if (measureFrame) cancelAnimationFrame(measureFrame);
			};
		}

		// Without scroll-driven animations (Firefox, older Safari) the collapse used
		// to snap between the two states at a threshold, which reads as a jump next
		// to the smooth scrub everywhere else. Drive `--strip-p` from the scroll
		// position instead, so the cells shrink with the scroll exactly as they do
		// natively. One rAF-coalesced write per frame, no layout thrash.
		const sentinel = sentinelEl;
		const strip = stripEl;
		const scroller = sentinel.closest('main');

		let frame = 0;
		const update = () => {
			frame = 0;
			const band = sentinel.getBoundingClientRect();
			const top = scroller ? scroller.getBoundingClientRect().top : 0;
			const height = band.height || 1;
			const progress = Math.min(1, Math.max(0, (top - band.top) / height));
			strip.style.setProperty('--strip-p', String(progress));
			strip.style.setProperty('--stuck', progress > 0.02 ? '1' : '0');
		};
		const schedule = () => {
			if (!frame) frame = requestAnimationFrame(update);
		};

		update();
		const target: EventTarget = scroller ?? window;
		target.addEventListener('scroll', schedule, { passive: true });
		window.addEventListener('resize', schedule);
		return () => {
			if (frame) cancelAnimationFrame(frame);
			target.removeEventListener('scroll', schedule);
			window.removeEventListener('resize', schedule);
		};
	});

	// Start scrolled so the "Past" button sits just off the left edge (revealed by
	// scrolling left), with the first day flush to the content edge. The days
	// group has min-width:100%, so the row always overflows by exactly the past
	// button — this works at every viewport size. Runs once per dataset.
	let scrolledForRef: FetchedDaily | null = null;

	// Nudge users towards the parked past button: a small chevron on the first
	// day's left edge that goes away once they have moved the strip - panned
	// left past the first day (revealed at least half of the button) or
	// scrolled on to later days - and returns with each new dataset. `restLeft`
	// is the parked scroll offset; 0 is the button in view.
	let restLeft: number | null = null;
	let hintDismissed = $state(false);
	// Scrolling on only counts once it is clearly deliberate: the collapse can
	// nudge the parked offset by a few pixels on its own.
	const HINT_SCROLL_ON_PX = 16;
	function onRowScroll() {
		updateClamp();
		if (hintDismissed || restLeft === null || !stripScrollEl) return;
		const { scrollLeft } = stripScrollEl;
		if (scrollLeft < restLeft / 2 || scrollLeft > restLeft + HINT_SCROLL_ON_PX)
			hintDismissed = true;
	}

	// Mouse drag-to-scroll: touch and trackpads pan the row natively, but a
	// plain mouse can't, so horizontal mouse drags are translated into
	// scrollLeft. A small threshold separates a click from a drag. Pointer
	// capture is only taken once that threshold is crossed: capturing on
	// pointerdown would retarget the release click to the row and break plain
	// cell clicks. Once it is a drag, the click fired on release is swallowed so
	// the cell under the cursor isn't selected.
	let dragging = $state(false);
	let dragMoved = false;
	let dragStartX = 0;
	let dragStartLeft = 0;
	function onPointerDown(e: PointerEvent) {
		dragMoved = false;
		if (e.pointerType !== 'mouse' || e.button !== 0 || !stripScrollEl) return;
		dragging = true;
		dragStartX = e.clientX;
		dragStartLeft = stripScrollEl.scrollLeft;
	}
	function onPointerMove(e: PointerEvent) {
		if (!dragging || !stripScrollEl) return;
		const dx = e.clientX - dragStartX;
		if (!dragMoved) {
			if (Math.abs(dx) < 4) return;
			dragMoved = true;
			stripScrollEl.setPointerCapture(e.pointerId);
		}
		stripScrollEl.scrollLeft = dragStartLeft - dx;
	}
	function onPointerUp() {
		dragging = false;
	}
	function onClickCapture(e: MouseEvent) {
		if (!dragMoved) return;
		dragMoved = false;
		e.stopPropagation();
		e.preventDefault();
	}

	$effect(() => {
		const d = daily;
		if (!d || !stripScrollEl || !daysWrapEl || scrolledForRef === d) return;
		scrolledForRef = d;
		restLeft = null;
		hintDismissed = false;
		const scroll = stripScrollEl;
		const wrap = daysWrapEl;
		if (!canExtendPast) {
			// the past button has been replaced by the history link, which is a
			// destination rather than a control: it stays in view instead of parked
			scroll.scrollLeft = 0;
			return;
		}
		// the delta form is self-correcting (a no-op once right), so apply after
		// layout and once more after late-loading CSS/fonts settle — otherwise a
		// sliver of the past button can stay visible on first paint
		const apply = () => {
			const padLeft = parseFloat(getComputedStyle(scroll).paddingLeft) || 0;
			// the days group's content edge is where the first day is laid out;
			// the card's own box is no measure of it, since a transform can move
			// it (the selected day is lifted and scaled)
			const firstLeft =
				wrap.getBoundingClientRect().left + (parseFloat(getComputedStyle(wrap).paddingLeft) || 0);
			scroll.scrollLeft += firstLeft - scroll.getBoundingClientRect().left - padLeft;
			restLeft = scroll.scrollLeft;
			// nothing parked to the left → nothing to hint at
			if (restLeft <= 0) hintDismissed = true;
		};
		requestAnimationFrame(() => {
			apply();
			setTimeout(apply, 250);
		});
	});
</script>

<!-- progress sentinel: an invisible band (taking no layout space) just above
     the sticky strip. Its exit across the scrollport top drives the collapse:
     as a view-timeline where supported (an IntersectionObserver on it then
     tells when the exit is complete), read from a scroll handler otherwise. It
     sits above the strip so the strip shrinking never feeds back into the
     measurement. -->
<div bind:this={sentinelEl} class="sentinel" aria-hidden="true"></div>

<!-- the pointer handlers only add mouse drag-panning; the cells inside are
     the interactive elements, so the strip itself needs no role. They sit on
     the strip, not the row, because the bar behind the cards is a sibling of
     the row and stands in for it while the collapse is scrubbed. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	bind:this={stripEl}
	class="daystrip sticky -top-3 z-30 -mx-3 lg:-top-6 lg:-mx-8 mt-0.5"
	class:js-snap={needsSnapFallback}
	class:compact
	class:stuck
	class:flip-on={flipOn}
	class:scrub
	class:under-way={underWay}
	class:settle-in={settle === 'in'}
	class:settle-out={settle === 'out'}
	class:dragging
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={onPointerUp}
	onclickcapture={onClickCapture}
>
	<!-- the bar's background and bottom edge while the collapse is scrubbed -->
	<div class="bar-bg"></div>
	<div class="bar-edge"></div>
	<div
		class="strip-row flex cursor-grab overflow-x-auto px-3 lg:px-8"
		bind:this={stripScrollEl}
		onscroll={onRowScroll}
	>
		{#if daily}
			{#if canExtendPast && onExtendPast}
				<!-- starts scrolled out of view (revealed by scrolling left); styled to
				     match the 15-days button on the other end -->
				<button
					type="button"
					class="strip-side strip-park flip group relative block shrink-0 cursor-pointer rounded-xl border-dashed border-primary/50 text-primary transition-colors hover:border-primary"
					onclick={onExtendPast}
					aria-label={m.strip_past_aria()}
					title={m.strip_past_aria()}
				>
					<div class="cell-window">
						<div class="cell-clip">
							<div
								class="cell-face flex flex-col items-center justify-center bg-primary/5 transition-colors group-hover:bg-primary/10"
							>
								<div class="side-body flip flex flex-col items-center gap-0.5">
									<span class="inline-flex items-baseline gap-0.5">
										<svg
											class="h-3 w-3 translate-y-px"
											fill="none"
											stroke="currentColor"
											viewBox="0 0 24 24"
											stroke-width="2.5"
										>
											<path stroke-linecap="round" stroke-linejoin="round" d="M15 5l-7 7 7 7" />
										</svg>
										<span class="text-sm leading-none font-extrabold">3</span>
									</span>
									<span class="text-[9px] leading-tight font-semibold">{m.strip_past_label()}</span>
								</div>
							</div>
						</div>
						<div class="cell-rim-clip"><div class="cell-rim"></div></div>
						<div class="cell-foot"></div>
					</div>
				</button>
			{:else if locationRoute}
				<!-- the past days are already in the strip: the only way further back
				     is the archive, so the button hands over to it -->
				<a
					href={href('/weather/historical/[location]', { location: locationRoute })}
					class="strip-side flip group relative block shrink-0 cursor-pointer rounded-xl border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
					aria-label={m.strip_history_aria()}
					title={m.strip_history_title()}
				>
					<div class="cell-window">
						<div class="cell-clip">
							<div
								class="cell-face flex flex-col items-center justify-center bg-card transition-colors group-hover:bg-primary/5"
							>
								<!-- corner arrow: this is a link to another page, unlike the dashed
					     load buttons that extend the strip in place -->
								<svg
									class="absolute top-1 right-1 h-2.5 w-2.5 opacity-70"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
									stroke-width="2.5"
								>
									<path stroke-linecap="round" stroke-linejoin="round" d="M7 17 17 7M9 7h8v8" />
								</svg>
								<div class="side-body flip flex flex-col items-center gap-0.5">
									<svg
										class="h-4 w-4"
										fill="none"
										stroke="currentColor"
										viewBox="0 0 24 24"
										stroke-width="2"
									>
										<path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 2" />
										<path
											stroke-linecap="round"
											stroke-linejoin="round"
											d="M3.5 9a9 9 0 1 0 2.2-3.6L3 8m0-4.5V8h4.5"
										/>
									</svg>
									<span class="text-[9px] leading-tight font-semibold">
										{m.strip_history_label()}
									</span>
								</div>
							</div>
						</div>
						<div class="cell-rim-clip"><div class="cell-rim"></div></div>
						<div class="cell-foot"></div>
					</div>
				</a>
			{/if}

			<div class="strip-days flex" bind:this={daysWrapEl}>
				<!-- Pan-left hint: a small chevron on the first day's left edge, pointing
				     at the parked past button. It lives inside the scroller so it rides
				     along with that day while it fades: panning left carries it towards
				     the button, scrolling on to later days slides it away with the first
				     day, instead of leaving it pinned to the row's edge. Clicking it is
				     a shortcut for the button: it loads the past days straight away
				     (which also retires the hint, since the button is then gone). -->
				{#if canExtendPast && onExtendPast && !hintDismissed}
					<button
						type="button"
						transition:fade={{ duration: 200 }}
						class="pan-hint flip absolute z-20 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-border/70 bg-background/90 text-muted-foreground shadow-xs transition-colors hover:border-primary/50 hover:text-primary"
						onclick={onExtendPast}
						aria-label={m.strip_past_aria()}
						title={m.strip_past_aria()}
					>
						<svg
							class="h-3 w-3"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
							stroke-width="2.5"
						>
							<path stroke-linecap="round" stroke-linejoin="round" d="M15 5l-7 7 7 7" />
						</svg>
					</button>
				{/if}
				{#each daily.dailyDates as time, index (index)}
					{@const selected = isSameDayInZone(time, selectedDay, daily.timezone)}
					{@const tempMax = daily.daily.temperature_2m_max[index]}
					{@const tempMin = daily.daily.temperature_2m_min[index]}
					{@const wCode = daily.daily.weather_code[index]}
					{@const dayCode = daily.dayCodes?.[index] ?? wCode}
					{@const nightCode = daily.nightCodes?.[index] ?? wCode}
					{@const precipSum = daily.daily.precipitation_sum[index]}
					{@const windMax = daily.daily.windspeed_10m_max[index]}
					{@const gustMax = daily.daily.windgusts_10m_max[index]}
					{@const windDir = daily.daily.winddirection_10m_dominant[index]}
					{@const sunDuration = daily.daily.sunshine_duration[index]}
					{@const daylightSec = Math.max(
						0,
						(daily.daily.sunset[index] ?? 0) - (daily.daily.sunrise[index] ?? 0)
					)}
					{@const sunColor = getSunshineColor(sunDuration, daylightSec)}
					{@const sunPct = getSunshinePercent(sunDuration, daylightSec)}
					{@const lowSun = !sunIsSignificant(sunDuration, daylightSec)}
					{@const maxStyle = getTempStyle(tempMax, String(units.temperature_unit))}
					{@const lowPrecip = !precipIsSignificant(precipSum, String(units.precipitation_unit))}
					{@const lowWind = !windIsSignificant(windMax, gustMax, String(units.wind_speed_unit))}
					{@const relLabel = getRelativeDayLabel(time, daily.timezone)}
					{@const isToday = relLabel === m.day_today()}
					{@const warning = getDayWarning({
						tempMax,
						tempMin,
						precipSum,
						gust: gustMax,
						temperatureUnit: String(units.temperature_unit),
						precipitationUnit: String(units.precipitation_unit),
						windUnit: String(units.wind_speed_unit)
					})}
					{#if tempMax != null && !isNaN(tempMax) && !(tempMax === 0 && tempMin === 0)}
						<!-- the wrapper (not the button) carries the lift, so the warning
						     badge — a sibling, since a popover trigger can't nest inside a
						     button — rides along with the card -->
						<div class="strip-cellwrap">
							<!-- The button is only the box that moves. The card itself is the
							     face; around it is a window that slides up while the face
							     slides back down by as much, which shortens the card. Its
							     border is in two pieces for that: the rim stays with the face,
							     the foot (the bottom corners) with the window. Both sit beside
							     the clip, not in it (see the scrub CSS). -->
							<button
								type="button"
								class="strip-cell flip relative block shrink-0 cursor-pointer rounded-xl {selected
									? 'border-primary'
									: isToday
										? 'today-cell border-primary/35'
										: 'border-border/60'}"
								aria-pressed={selected}
								aria-current={isToday ? 'date' : undefined}
								onclick={() => onSelectDay(time, index)}
							>
								<div class="cell-window">
									<div class="cell-clip">
										<div
											class="cell-face flex flex-col items-center justify-start gap-0.5 px-1 {selected
												? 'bg-primary/10'
												: isToday
													? 'bg-primary/4'
													: 'bg-card'}"
										>
											<!-- weekday drifts to the left edge and the date fades in at the
							     right edge as the cards collapse (flex spacers driven by --rel) -->
											<span
												class="dow-row flex w-full items-baseline px-0.5 font-semibold tracking-wide whitespace-nowrap {selected
													? 'text-primary'
													: ''}"
											>
												<span class="dow-spacer"></span>
												<span class="dow-name flip flip-text">
													{formatZoned(time, daily.timezone, 'EEE').toUpperCase()}
												</span>
												<span class="dow-mid"></span>
												<span
													class="date-inline flip flip-text text-right font-medium tabular-nums text-muted-foreground"
												>
													{formatZoned(time, daily.timezone, 'd')}
												</span>
												<span class="dow-spacer"></span>
											</span>

											<span
												class="rel-label leading-[1.25] whitespace-nowrap {isToday
													? 'font-semibold text-primary/80'
													: 'text-muted-foreground'}"
											>
												{relLabel}
											</span>

											<!-- Two centered rows: day + night icons, then day + night temps.
							     Both stay perfectly centered when compact (the night icon melts
							     away and the day icon re-centers on its own); when full, small
							     k-driven nudges line each temp up under its icon. -->
											<div class="icon-row flex w-full items-center justify-center">
												<div class="icon-wrap flip">
													<svg class="day-icon fill-foreground">
														<title>{getWeatherDescription(dayCode)}</title>
														<use
															xlink:href="/images/weather-icons/{getWeatherIconName(
																dayCode,
																true
															)}.svg#Layer_1"
														></use>
													</svg>
												</div>
												<svg class="night-icon self-end fill-foreground/60">
													<title>{getWeatherDescription(nightCode)}</title>
													<use
														xlink:href="/images/weather-icons/{getWeatherIconName(
															nightCode,
															false
														)}.svg#Layer_1"
													></use>
												</svg>
											</div>

											<div class="flex w-full items-baseline justify-center gap-0.5 leading-none">
												<span
													class="temp-max flip flip-text rounded-md font-extrabold tabular-nums"
													style="--temp-bg:{maxStyle.bg};color:{maxStyle.fg}"
												>
													{tempMax.toFixed(0)}°
												</span>
												<span
													class="temp-min flip flip-text font-semibold tabular-nums text-muted-foreground"
												>
													{tempMin.toFixed(0)}°
												</span>
											</div>

											<div
												class="detail-row flex w-full flex-col items-center gap-px overflow-hidden text-[10px] tabular-nums text-muted-foreground md:gap-0.5 md:text-[11px]"
											>
												<!-- Sunshine bar. Below md the card has no height to spare for a
											     third line, so the three detail lines are held to 12px each
											     (max-md:h-3); their icons and line boxes are taller and simply
											     overlap, the glyphs in them are not. -->
												<div
													class="flex w-full items-center gap-1 px-0.5 max-md:h-3 md:my-0.5 {lowSun
														? 'opacity-45'
														: ''}"
												>
													<svg
														class="shrink-0 max-md:h-3 max-md:w-3"
														width="14"
														height="14"
														style="fill:{sunColor}"
													>
														<use xlink:href="/images/weather-icons/wi-day-sunny.svg#Layer_1"></use>
													</svg>
													<div class="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
														<div
															class="h-full rounded-full"
															style="width:{sunPct}%;background-color:{sunColor}"
														></div>
													</div>
													<span class="font-medium">
														{Number((sunDuration ?? 0) / 3600).toFixed(0)}h
													</span>
												</div>

												<!-- precip + wind: stacked on mobile, one row on md+ (old card style) -->
												<div class="flex w-full flex-col items-center gap-px md:gap-0.5">
													<span
														class="inline-flex items-center gap-1 max-md:h-3 {lowPrecip
															? 'opacity-40'
															: ''}"
													>
														<svg class="fill-sky-500" width="16" height="16">
															<use xlink:href="/images/weather-icons/wi-raindrop.svg#Layer_1"></use>
														</svg>
														<span class="whitespace-nowrap">
															{Number(precipSum ?? 0).toFixed(precipSum >= 10 ? 0 : 1)}<span
																class="detail-unit"
															>
																{getPrecipUnit(units)}
															</span>
														</span>
													</span>
													<span
														class="inline-flex items-center gap-1 max-md:h-3 {lowWind
															? 'opacity-40'
															: ''}"
													>
														{#if windDir != null && !isNaN(windDir)}
															<span
																class="hidden shrink-0 md:inline-flex md:-mr-1"
																style="transform: {getWindArrowRotation(windDir)}"
															>
																<svg class="fill-muted-foreground" width="25" height="25">
																	<use
																		xlink:href="/images/weather-icons/wi-direction-down.svg#Layer_1"
																	></use>
																</svg>
															</span>
															<svg class="fill-muted-foreground md:hidden" width="16" height="16">
																<use xlink:href="/images/weather-icons/wi-strong-wind.svg#Layer_1"
																></use>
															</svg>
														{:else}
															<svg class="fill-muted-foreground" width="16" height="16">
																<use xlink:href="/images/weather-icons/wi-strong-wind.svg#Layer_1"
																></use>
															</svg>
														{/if}
														<!-- "21 (44)": parenthesised gusts, the yr.no / METAR convention —
										     a hyphen here read as a range instead -->
														<span class="whitespace-nowrap">
															{windMax?.toFixed(0) ?? '-'}<span class="hidden opacity-70 md:inline">
																&nbsp;({gustMax?.toFixed(0) ?? '-'})
															</span><span class="detail-unit">{getWindUnit(units)}</span>
														</span>
													</span>
												</div>
											</div>
										</div>
									</div>
									<div class="cell-rim-clip"><div class="cell-rim"></div></div>
									<div class="cell-foot"></div>
								</div>
							</button>

							{#if warning.level !== 'none'}
								<!-- corner triangle: orange for notable, red for severe conditions;
							     opens a popover naming the offending variables -->
								<Popover.Root>
									<Popover.Trigger
										class="warn-badge flip absolute -top-1.75 -right-1.75 z-20 box-content h-3.75 w-3.75 cursor-pointer p-1 drop-shadow-sm {warning.level ===
										'severe'
											? 'text-red-600'
											: 'text-amber-500'}"
										aria-label={warning.level === 'severe'
											? m.strip_severe_title()
											: m.strip_warn_title()}
										openOnHover
										openDelay={150}
										closeDelay={150}
									>
										<svg
											class="h-full w-full"
											viewBox="0 0 24 24"
											fill="currentColor"
											aria-hidden="true"
										>
											<path
												fill-rule="evenodd"
												d="M9.401 3.003c1.155-2 4.043-2 5.197 0l7.355 12.748c1.154 2-.29 4.5-2.599 4.5H4.645c-2.309 0-3.752-2.5-2.598-4.5L9.4 3.003ZM12 8.25a.75.75 0 0 1 .75.75v3.75a.75.75 0 0 1-1.5 0V9a.75.75 0 0 1 .75-.75Zm0 8.25a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Z"
												clip-rule="evenodd"
											/>
										</svg>
									</Popover.Trigger>
									<Popover.Content
										side="bottom"
										align="center"
										class="w-auto min-w-44 border-border p-3 text-sm {warning.level === 'severe'
											? 'dark:border-red-500/60'
											: 'dark:border-amber-400/60'}"
										onOpenAutoFocus={(e) => e.preventDefault()}
									>
										<p
											class="font-semibold {warning.level === 'severe'
												? 'text-red-600'
												: 'text-amber-600'}"
										>
											{warning.level === 'severe' ? m.strip_severe_title() : m.strip_warn_title()}
										</p>
										<ul class="mt-1 space-y-0.5 text-muted-foreground">
											{#each warning.causes as cause (cause)}
												<li>
													{cause === 'gust'
														? m.strip_warn_gusts({
																value: `${gustMax?.toFixed(0)} ${getWindUnit(units)}`
															})
														: cause === 'precip'
															? m.strip_warn_precip({
																	value: `${Number(precipSum ?? 0).toFixed(precipSum >= 10 ? 0 : 1)} ${getPrecipUnit(units)}`
																})
															: cause === 'heat'
																? m.strip_warn_heat({ value: `${tempMax.toFixed(0)}°` })
																: m.strip_warn_cold({ value: `${tempMin?.toFixed(0)}°` })}
												</li>
											{/each}
										</ul>
									</Popover.Content>
								</Popover.Root>
							{/if}
						</div>
					{/if}
				{/each}

				{#if canExtend && onExtend}
					<!-- shows the RESULTING range, not an increment: tapping switches the
					     whole forecast from 7 to 15 days -->
					<button
						type="button"
						class="strip-side flip group relative block shrink-0 cursor-pointer rounded-xl border-dashed border-primary/50 text-primary transition-colors hover:border-primary"
						onclick={onExtend}
						aria-label={m.strip_extend_aria()}
						title={m.strip_extend_aria()}
					>
						<div class="cell-window">
							<div class="cell-clip">
								<div
									class="cell-face flex flex-col items-center justify-center bg-primary/5 transition-colors group-hover:bg-primary/10"
								>
									<div class="side-body flip flex flex-col items-center gap-0.5">
										<span class="inline-flex items-baseline gap-0.5">
											<span class="text-sm leading-none font-extrabold">15</span>
											<svg
												class="h-3 w-3 translate-y-px"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
												stroke-width="2.5"
											>
												<path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
											</svg>
										</span>
										<span class="text-[9px] leading-tight font-semibold">
											{m.strip_days_label()}
										</span>
									</div>
								</div>
							</div>
							<div class="cell-rim-clip"><div class="cell-rim"></div></div>
							<div class="cell-foot"></div>
						</div>
					</button>
				{:else if locationRoute}
					<!-- the strip is at the model's limit: anything further out is a
					     seasonal outlook, so the button hands over to it -->
					<a
						href={href('/weather/seasonal/[location]', { location: locationRoute })}
						class="strip-side flip group relative block shrink-0 cursor-pointer rounded-xl border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
						aria-label={m.strip_seasonal_aria()}
						title={m.strip_seasonal_title()}
					>
						<div class="cell-window">
							<div class="cell-clip">
								<div
									class="cell-face flex flex-col items-center justify-center bg-card transition-colors group-hover:bg-primary/5"
								>
									<!-- corner arrow: this is a link to another page, unlike the dashed
					     load buttons that extend the strip in place -->
									<svg
										class="absolute top-1 right-1 h-2.5 w-2.5 opacity-70"
										fill="none"
										stroke="currentColor"
										viewBox="0 0 24 24"
										stroke-width="2.5"
									>
										<path stroke-linecap="round" stroke-linejoin="round" d="M7 17 17 7M9 7h8v8" />
									</svg>
									<div class="side-body flip flex flex-col items-center gap-0.5">
										<svg
											class="h-4 w-4"
											fill="none"
											stroke="currentColor"
											viewBox="0 0 24 24"
											stroke-width="2"
										>
											<path stroke-linecap="round" stroke-linejoin="round" d="M3 17l6-6 4 4 7-7" />
											<path stroke-linecap="round" stroke-linejoin="round" d="M16 8h5v5" />
										</svg>
										<span class="text-[9px] leading-tight font-semibold">
											{m.strip_seasonal_label()}
										</span>
									</div>
								</div>
							</div>
							<div class="cell-rim-clip"><div class="cell-rim"></div></div>
							<div class="cell-foot"></div>
						</div>
					</a>
				{/if}
			</div>
		{:else}
			<!-- same cell metrics as the real strip, so the bar looks alive while
			     the forecast lands and nothing moves when it does -->
			<div class="strip-days flex">
				{#each SKELETON_CELLS as i (i)}
					<div
						class="strip-cell flip flip-stretch shrink-0 animate-pulse rounded-xl border border-border/60 bg-muted"
					></div>
				{/each}
			</div>
		{/if}
	</div>
</div>

<style>
	/* `--strip-p` is registered so it interpolates where it is still animated:
	   the scroll-handler fallback writes it every frame, and the snap
	   fallback's `transition` eases it 0 ↔ 1. Every size below derives from it
	   via calc(), so both layouts (0 and 1) come from one set of rules. Where
	   the collapse is scrubbed it only ever holds one of those two values. */
	@property --strip-p {
		syntax: '<number>';
		inherits: true;
		initial-value: 0;
	}

	/* 1 as soon as the strip pins — drives the bar chrome independently of the
	   collapse progress so nothing ever shows through a still-expanding bar. */
	@property --stuck {
		syntax: '<number>';
		inherits: true;
		initial-value: 0;
	}

	/* Tunables, shared by the strip and its sentinel: the collapse plays out
	   over exactly the bar-height difference (see .daystrip height below). */
	.sentinel,
	.daystrip {
		--cell-w-full: 76px;
		--cell-h-full: 142px;
		--cell-h-min: 64px;
		/* collapsed cells are square: the width follows the compact height, so the
		   docked bar reads as a row of tiles instead of narrow slivers */
		--cell-w-min: var(--cell-h-min);
		--icon-full: 40px;
		/* the compact icon carries the square tile: sized so the content fills it
		   and the leftover slack under the temps stays small */
		--icon-min: 31px;
		--pt-full: 7px;
		--pt-min: 2px;
		--gap-full: 8px;
		--gap-min: 4px;
		/* bar (strip-row) vertical padding: enough headroom for the selected
		   card's lift + scale PLUS the warning badge overhanging its corner,
		   so neither ever clips against the row's scroll box */
		--pad-full: 12px;
		--pad-min: 5px;
		/* fonts */
		--dow-font-full: 11px;
		--dow-font-min: 11px;
		--rel-font-full: 9px;
		--rel-font-min: 9px;
		--tmax-font-full: 12px;
		--tmax-font-min: 11px;
		--tmin-font-full: 11px;
		--tmin-font-min: 10px;
		--tmax-padx-full: 6px;
		--tmax-padx-min: 4px;
		/* full state only: nudge each temp to sit under "its" icon */
		--tmax-nudge: 0px;
		--tmin-nudge: 5px;
		/* full state only: gap above the icons, and the day / night icon offsets
		   that tighten the pair around the cell centre */
		--icon-gap-full: 2px;
		--day-icon-nudge: 3px;
		--night-icon-nudge: 0px;
		/* compact only: signed shift that lands the lone icon dead centre in the
		   square tile (measured against the tile's mid-line) */
		--icon-lift: 1px;
		/* cell bottom padding (roomy when full, a little breathing room under the
		   temps when compact so they don't sit on the tile edge). The compact
		   tile is taller than its content here, so the leftover slack already
		   supplies that gap and the padding stays at zero. */
		--pb-full: 3px;
		--pb-min: 0px;
		/* extra scrub distance beyond the height difference — slows the collapse
		   down; the surplus just slides content under the (opaque) bar */
		--collapse-extra: 0px;

		--collapse: calc(
			var(--cell-h-full) + 2 * var(--pad-full) - var(--cell-h-min) - 2 * var(--pad-min) +
				var(--collapse-extra)
		);
	}

	/* md+: same collapse, but the full state keeps the old desktop day-card
	   proportions, plays out over a longer scroll distance, and the compact
	   bar docks under the topbar (slightly taller than its 56px). */
	@media (min-width: 768px) {
		.sentinel,
		.daystrip {
			--cell-w-full: 120px;
			--cell-h-full: 224px;
			--cell-h-min: 56px;
			--icon-full: 80px;
			--icon-min: 24px;
			--pt-full: 8px;
			--gap-full: 10px;
			--gap-min: 6px;
			--pad-min: 3px;
			--dow-font-full: 13px;
			--dow-font-min: 10px;
			--rel-font-full: 11px;
			--tmax-font-full: 17px;
			--tmin-font-full: 15px;
			--tmax-padx-full: 12px;
			--tmax-nudge: 0px;
			--tmin-nudge: 8px;
			--icon-gap-full: 4px;
			--day-icon-nudge: 4px;
			--night-icon-nudge: 6px;
			--pb-full: 6px;
			--pb-min: 3px;
			--icon-lift: 0px;
			--collapse-extra: 0px;
		}
		.daystrip {
			/* breathing room between the full cards and the table */
			margin-bottom: 8px;
		}
	}

	/* Desktop only: the docked tiles get roughly 1.75x bigger, with the icon and
	   type scaled to match so they stay in proportion. Phones and tablets keep
	   the compact bar - there the screen width is the scarce resource. */
	@media (min-width: 1024px) {
		.sentinel,
		.daystrip {
			--cell-h-min: 86px;
			--icon-min: 47px;
			--dow-font-min: 11px;
			--tmax-font-min: 14px;
			--tmin-font-min: 12px;
			--tmax-padx-min: 6px;
			--pt-min: 5px;
			--pb-min: 6px;
			--icon-lift: 1px;
			/* the docked tiles are 1.75x here, so the 3px the bar keeps at md reads
			   as a tight seam around them - give the row a little more air (the
			   collapse distance follows from this, see --collapse) */
			--pad-min: 7px;
		}
	}

	/* Invisible collapse band: the scroll distance over which the collapse
	   plays. The negative margin removes it from layout so nothing shifts. */
	.sentinel {
		height: var(--collapse);
		margin-bottom: calc(-1 * var(--collapse));
		pointer-events: none;
	}

	.daystrip {
		--strip-p: 0;
		--stuck: 0;

		/* progress-derived (--k is the "fullness": 1 when full, 0 when compact) */
		--k: calc(1 - var(--strip-p));
		--cell-w: calc(var(--cell-w-min) + (var(--cell-w-full) - var(--cell-w-min)) * var(--k));
		--cell-h: calc(var(--cell-h-min) + (var(--cell-h-full) - var(--cell-h-min)) * var(--k));
		--icon: calc(var(--icon-min) + (var(--icon-full) - var(--icon-min)) * var(--k));
		--pt: calc(var(--pt-min) + (var(--pt-full) - var(--pt-min)) * var(--k));
		--gap: calc(var(--gap-min) + (var(--gap-full) - var(--gap-min)) * var(--k));
		--pad: calc(var(--pad-min) + (var(--pad-full) - var(--pad-min)) * var(--k));
		--rel: clamp(0, calc(1 - var(--strip-p) * 2), 1);
		--detail: clamp(0, calc(1 - var(--strip-p) * 1.6), 1);
		/* bar background turns opaque the moment the strip sticks (via --stuck),
		   so content never shows through it — even while the cells are still
		   large and the collapse has barely started */
		--chrome: clamp(0, calc(var(--strip-p) * 6 + var(--stuck)), 1);
		--bar-bg: color-mix(in oklab, var(--color-background) calc(var(--chrome) * 100%), transparent);

		/* The sticky box keeps a CONSTANT height — only its contents shrink.
		   The collapse therefore never resizes the document (the large table
		   below would otherwise reflow on every scroll frame: the main source
		   of scroll jank on mobile Chromium), and because the collapse distance
		   equals the height difference, the table slides up under the shrinking
		   bar in exact sync. The empty lower part is click-through. */
		height: calc(var(--cell-h-full) + 2 * var(--pad-full));
		pointer-events: none;
		contain: layout style;
		/* own compositor layer: per-frame repaints stay isolated to the strip */
		transform: translateZ(0);
	}

	/* Touch scrolling stops on fractional offsets, and at some of them the stuck
	   strip is rounded one device pixel below the topbar, leaving a hairline
	   the table shows through. This sliver of bar background straddles the top
	   edge (1px above it, 1px into the row's padding) so that pixel row is
	   always covered; the part above the edge is clipped by the scrollport. It
	   has to overlap rather than abut: two rectangles meeting on a fractional
	   pixel are antialiased separately and still leak. */
	.daystrip::before {
		content: '';
		position: absolute;
		inset: -1px 0 auto;
		z-index: -1;
		height: 2px;
		background: var(--bar-bg);
	}

	/* The visible bar: hugs the (shrinking) content and carries the chrome.
	   No backdrop-filter blur or animated box-shadow — both are very expensive
	   to repaint every scroll frame on mobile. */
	.strip-row {
		pointer-events: auto;
		gap: var(--gap);
		padding-block: var(--pad);
		background: var(--bar-bg);
		border-bottom: 1px solid
			color-mix(in oklab, var(--color-border) calc(var(--chrome) * 100%), transparent);
	}

	/* ── Scrub path ───────────────────────────────────────────────────────────
	   The sentinel's exit across the scrollport top is the collapse's progress
	   (the page wrapper hoists the timeline name via `timeline-scope` so this
	   sibling can reference it).

	   Nothing that needs layout is animated from it. A custom property cannot
	   be animated off the main thread, so scrubbing `--strip-p` meant restyling
	   and laying out the whole strip on every scroll frame, a frame or more
	   behind the compositor-driven scroll. Instead the strip stays in its full
	   layout for the whole scroll and only transforms and opacities play, which
	   the compositor runs in step with the scroll. Their end values are measured
	   from the real compact layout (measureFlip), so the last frame of the
	   scrub lands on it and switching the layout over there shows nothing. */
	@supports (animation-timeline: view()) and (timeline-scope: none) {
		.sentinel {
			view-timeline: --daystrip-sentinel block;
		}
	}

	/* Scroll past the collapse: the compact layout itself. */
	.daystrip.flip-on.compact {
		--strip-p: 1;
		--stuck: 1;
	}

	.daystrip :global(.flip) {
		transform-origin: 0 0;
	}
	.daystrip.scrub :global(.flip) {
		animation: strip-flip linear both;
		animation-timeline: --daystrip-sentinel;
		animation-range: exit 0% exit 100%;
	}
	/* --clamp: how far the row is scrolled beyond what the compact row can
	   scroll at all. Only the boxes placed in the row itself take it (--fcw). */
	@keyframes strip-flip {
		to {
			transform: translate(calc(var(--fx) + var(--clamp, 0px) * var(--fcw)), var(--fy))
				scale(var(--fk), var(--fky));
		}
	}

	/* The card's window moves up by what the card loses in height and the face
	   inside it moves back down, so the card is cut shorter from below while
	   its content stays put. The rim (top and side borders) stays with the
	   face; the foot (bottom corners) is carried by the window. */
	.daystrip.scrub .cell-window {
		animation: strip-clip linear both;
		animation-timeline: --daystrip-sentinel;
		animation-range: exit 0% exit 100%;
	}
	.daystrip.scrub .cell-face,
	.daystrip.scrub .cell-rim {
		animation: strip-unclip linear both;
		animation-timeline: --daystrip-sentinel;
		animation-range: exit 0% exit 100%;
	}
	@keyframes strip-clip {
		to {
			transform: translateY(calc(-1 * var(--fd)));
		}
	}
	@keyframes strip-unclip {
		to {
			transform: translateY(var(--fd));
		}
	}
	/* what the compact tile does not show goes early, as it did when these
	   followed --rel and --detail */
	.daystrip.scrub .rel-label,
	.daystrip.scrub .night-icon {
		animation: strip-fade-out linear both;
		animation-timeline: --daystrip-sentinel;
		animation-range: exit 0% exit 50%;
	}
	.daystrip.scrub .detail-row {
		animation: strip-fade-out linear both;
		animation-timeline: --daystrip-sentinel;
		animation-range: exit 0% exit 62%;
	}
	/* The lifted card's shadow: gone early, and until then squashed to the
	   height the card is cut to, or it would outline the part that is no
	   longer there. */
	.daystrip.scrub .strip-cell[aria-pressed='true']::after,
	.daystrip.scrub.under-way .strip-cell:hover::after {
		animation:
			strip-fade-out linear both,
			strip-stretch linear both;
		animation-timeline: --daystrip-sentinel, --daystrip-sentinel;
		animation-range:
			exit 0% exit 30%,
			exit 0% exit 100%;
	}
	.daystrip.scrub .date-inline {
		animation:
			strip-flip linear both,
			strip-fade-in linear both;
		animation-timeline: --daystrip-sentinel, --daystrip-sentinel;
		animation-range:
			exit 0% exit 100%,
			exit 0% exit 50%;
	}
	/* The lift melts away with the collapse. Only once that is under way: at
	   rest a card is lifted by a transition (hover, press), and an animation
	   on the same properties, even one that changes nothing yet, takes them
	   over and makes the lift jump or fail to show. The hover rules above and
	   here wait for the same reason: hovering must not start an animation on
	   a strip that is standing still. */
	.daystrip.scrub.under-way .strip-cellwrap:has(> .strip-cell:is([aria-pressed='true'], :hover)) {
		animation: strip-unlift linear both;
		animation-timeline: --daystrip-sentinel;
		animation-range: exit 0% exit 100%;
	}
	@keyframes strip-fade-in {
		to {
			opacity: 1;
		}
	}
	@keyframes strip-fade-out {
		to {
			opacity: 0;
		}
	}
	/* Both ends are spelled out. Left to start from "whatever the card has",
	   the animation takes that value once, when it begins, and on the way back
	   up from the compact bar it begins while the lift is still easing in from
	   nothing: the card then stays flat for the whole expansion and pops up
	   at the end. */
	@keyframes strip-unlift {
		from {
			translate: 0 var(--lift-y, 0px);
			scale: calc(1 + var(--lift-s, 0));
		}
		to {
			translate: 0 0;
			scale: 1;
		}
	}

	/* The bar: opaque the moment the strip sticks, then shortened to the compact
	   bar's height. Stand-ins for the row's own background and border, which
	   follow --strip-p and so stay clear until the compact layout takes over. */
	.bar-bg,
	.bar-edge {
		position: absolute;
		right: 0;
		left: 0;
		z-index: -1;
		opacity: 0;
		pointer-events: none;
	}
	.bar-bg {
		/* from the pixel row above the strip (see ::before) to the row's border */
		top: -1px;
		height: calc(100% + 2px);
		background: var(--color-background);
		transform-origin: 50% 0;
	}
	.bar-edge {
		top: 100%;
		height: 1px;
		background: var(--color-border);
	}
	.daystrip.scrub .bar-bg {
		animation:
			strip-fade-in linear both,
			strip-bar linear both;
		animation-timeline: --daystrip-sentinel, --daystrip-sentinel;
		animation-range:
			exit 0% exit 3%,
			exit 0% exit 100%;
	}
	.daystrip.scrub .bar-edge {
		animation:
			strip-fade-in linear both,
			strip-edge linear both;
		animation-timeline: --daystrip-sentinel, --daystrip-sentinel;
		animation-range:
			exit 0% exit 3%,
			exit 0% exit 100%;
	}
	@keyframes strip-bar {
		to {
			transform: scaleY(var(--bar-k));
		}
	}
	@keyframes strip-edge {
		to {
			transform: translateY(var(--bar-d));
		}
	}

	/* The row is laid out at its full height for the whole scrub, so as the bar
	   shortens it would lie, unseen, over whatever scrolls up to the bar and
	   take its taps. It hands the pointer to what is actually visible: the
	   cards' faces (cut off by their windows) and the bar's stand-in behind
	   them, which shrinks with the bar. */
	.daystrip.scrub .strip-row {
		pointer-events: none;
	}
	.daystrip.scrub .cell-face,
	.daystrip.scrub .pan-hint,
	.daystrip.scrub :global(.warn-badge) {
		pointer-events: auto;
	}
	.daystrip.scrub .bar-bg {
		pointer-events: auto;
		cursor: grab;
	}

	/* A scaled card has scaled corners: on the last frame of the scrub its radius
	   is short by the card's scale (--ft), which is a visible step on a tablet,
	   where the tiles end up under half size. The radius cannot be scrubbed
	   without repainting, so it is eased instead, for a moment after the layout
	   switches: in the compact layout from the scaled radius up to the real one,
	   and on the way back from an oversized radius (which the scale brings down
	   to the real one) to the plain one. The pieces inside the window inherit
	   its radius. */
	.daystrip.settle-in .cell-window {
		animation: strip-corners-in 0.2s ease-out;
	}
	.daystrip.scrub.settle-out .cell-window {
		animation:
			strip-clip linear both,
			strip-corners-out 0.2s ease-out;
		animation-timeline: --daystrip-sentinel, auto;
		animation-range:
			exit 0% exit 100%,
			normal;
	}
	@keyframes strip-corners-in {
		from {
			border-radius: calc(var(--radius-xl) * var(--ft, 1));
		}
	}
	@keyframes strip-corners-out {
		from {
			border-radius: calc(var(--radius-xl) / var(--ft, 1));
		}
	}
	/* The scrub ends with the shadow faded out, and the compact layout has
	   none: easing it there would flash it back in at full strength first. */
	.daystrip.settle-in .strip-cell::after {
		transition: none;
	}
	/* Nor does the lift ease across a switch of layout, either way: the scrub
	   already has it where it belongs. */
	.daystrip.settle-in .strip-cellwrap,
	.daystrip.settle-out .strip-cellwrap {
		transition: none;
	}

	/* measureFlip reads both layouts as they are laid out, without anything
	   that moves them: no scrub, no lift, no nudge of the box being measured.
	   Transitions stay off a moment longer so the lift does not animate back. */
	.daystrip:global(.flip-measure),
	.daystrip:global(.flip-measure) :global(*) {
		animation: none !important;
	}
	.daystrip:global(.flip-measure) .strip-cellwrap {
		translate: none !important;
		scale: none !important;
	}
	.daystrip:global(.flip-measure) :global(.flip) {
		transform: none !important;
	}
	.daystrip:global(.flip-still),
	.daystrip:global(.flip-still) :global(*) {
		transition: none !important;
	}

	/* Snap fallback: ease between the two end states instead of scrubbing.
	   (Browsers too old to register --strip-p simply switch instantly.) */
	.daystrip.js-snap {
		transition:
			--strip-p 0.32s ease,
			--stuck 0.15s ease;
	}
	.daystrip.js-snap.compact {
		--strip-p: 1;
	}
	.daystrip.js-snap.stuck {
		--stuck: 1;
	}
	@media (min-width: 768px) {
		/* larger cards need a touch longer to feel smooth */
		.daystrip.js-snap {
			transition:
				--strip-p 0.42s ease,
				--stuck 0.15s ease;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.daystrip.js-snap {
			transition: none;
		}
	}

	.strip-days {
		/* anchors the pan hint to the first day */
		position: relative;
		gap: var(--gap);
		/* fill the row so it overflows by exactly the past button, which starts
		   scrolled out of view and is revealed by scrolling left — even when the
		   day cells alone wouldn't overflow (wide desktop viewports). content-box
		   so the parking padding below ADDS to the 100% instead of being absorbed
		   into it. */
		box-sizing: content-box;
		min-width: 100%;
	}
	/* Scroll containers clip at the PADDING edge, so a parked past button would
	   always leak a sliver across the row's left padding. Extending the days
	   group's left edge (only while the parked past button exists) moves
	   max-scroll so the button parks fully beyond the clip edge: the row's
	   padding less the gap, plus 6px to spare, since the strip can be parked
	   while compact (tighter gaps) and offsets get rounded. The history link
	   that replaces it is never parked, so it keeps the normal gap. */
	.strip-park + .strip-days {
		--park-pad: calc(18px - var(--gap-min));
		padding-left: var(--park-pad);
	}
	@media (min-width: 1024px) {
		.strip-park + .strip-days {
			--park-pad: calc(38px - var(--gap-min));
		}
	}
	.strip-cell,
	.strip-side {
		height: var(--cell-h);
		/* keeps the shadow layer (::after) behind the card but inside the box */
		isolation: isolate;
	}
	/* The pieces of a card. Border colour, style and radius are set on the box
	   (so its hover and selected classes keep working) and handed down. */
	.cell-window,
	.cell-clip,
	.cell-face,
	.cell-rim-clip,
	.cell-rim,
	.cell-foot {
		position: absolute;
		border-style: inherit;
		border-color: inherit;
	}
	/* The window is what moves; the clip in it cuts the face only. The border
	   pieces sit beside the clip: its rounded corners have the very shape of
	   the border's, and an arc cut along its own outline is antialiased twice,
	   which leaves the corners looking thin. */
	.cell-window {
		/* Where the two pieces of the border meet, measured from the bottom.
		   Tall enough for the bottom corners at their roundest (while they
		   settle, see strip-corners-out), short enough to leave the top corners
		   to the rim in the lowest compact tile. */
		--foot: 1.75rem;
		/* How far the foot reaches up into the rim's part. Two edges cut along
		   the same line, each antialiased on its own, leave that line of the
		   border lighter whenever a scale puts it between two pixels: a break
		   in the border. Half a pixel of overlap closes it, even on a 1x
		   screen all but invisibly, without adding a visible knot of its own. */
		--lap: 0.5px;
		inset: 0;
		border-radius: inherit;
	}
	.cell-clip {
		inset: 0;
		overflow: hidden;
		border-radius: inherit;
	}
	.cell-face {
		inset: 0;
		/* the border itself is drawn by the rim and the foot, over the face */
		border: 1px solid transparent;
		border-radius: inherit;
		/* size tracks the collapse exactly; only the tap highlight eases */
		transition: background-color 0.15s;
	}
	/* The border comes in two pieces, since a window cutting the card shorter
	   would cut a border on the face off with it. They overlap by no more than
	   it takes to hide the seam (--lap): the colours are partly see-through, so
	   where both draw, the border is darker. The rim is the top and the
	   sides, seen through a window of its own that ends where the foot begins;
	   the foot is the bottom with its corners, fixed to the card's window. */
	.cell-rim-clip {
		inset: 0 0 var(--foot);
		/* a straight cut (overflow would follow the radius it only holds to
		   hand down to the rim, and cut the rim's corners a second time) */
		clip-path: inset(0);
		border-top-left-radius: inherit;
		border-top-right-radius: inherit;
		pointer-events: none;
	}
	/* Each piece is a border with one side left open, which the browser draws
	   as a hairline whenever a scale puts that edge between two pixels. Both
	   open edges therefore lie outside of what is shown: the rim's below its
	   window, the foot's in a strip that is clipped off. */
	.cell-rim {
		inset: 0 0 -2px;
		border-width: 1px 1px 0;
		border-top-left-radius: inherit;
		border-top-right-radius: inherit;
		transition: border-color 0.15s;
	}
	.cell-foot {
		inset: auto 0 0;
		height: calc(var(--foot) + 2px);
		clip-path: inset(calc(2px - var(--lap)) 0 0);
		border-width: 0 1px 1px;
		border-bottom-right-radius: inherit;
		border-bottom-left-radius: inherit;
		pointer-events: none;
		transition: border-color 0.15s;
	}
	.strip-cell::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		border-radius: inherit;
		pointer-events: none;
		transform-origin: 0 0;
		transition: box-shadow 0.2s ease-out;
	}
	/* The old day-card lift: hover raises the card slightly, the selected day a
	   touch more. Scaled by --k so the effect melts away as the strip compacts
	   (and never disturbs the slim bar); hover only where hover exists. The
	   lift lives on the WRAPPER so the warning badge rides along; the shadow
	   stays on the (rounded) card itself. */
	.strip-cellwrap {
		position: relative;
		flex-shrink: 0;
		transition:
			translate 0.2s ease-out,
			scale 0.2s ease-out;
	}
	.strip-cellwrap:has(> .strip-cell[aria-pressed='true']) {
		--lift-y: -4px;
		--lift-s: 0.04;
		z-index: 10;
		translate: 0 calc(var(--lift-y) * var(--k));
		scale: calc(1 + var(--lift-s) * var(--k));
	}
	/* A horizontal scroller cannot let its content overflow vertically: CSS
	   computes `overflow-y: visible` to `auto` as soon as the other axis
	   scrolls, so the row clips at its padding box no matter what. Everything
	   that leaves the card therefore has to fit inside the bar's own padding -
	   which shrinks as the strip collapses. Scaling the shadow's geometry by
	   --k (not just its alpha, as before) keeps it inside that shrinking
	   allowance the whole way down, instead of holding a fixed 14px blur that
	   the bar's bottom border sliced through. */
	.strip-cell[aria-pressed='true']::after {
		box-shadow: 0 calc(4px * var(--k)) calc(10px * var(--k)) calc(-4px * var(--k))
			rgba(0, 0, 0, calc(0.4 * var(--k)));
	}
	@media (hover: hover) {
		.strip-cellwrap:has(> .strip-cell:hover:not([aria-pressed='true'])) {
			--lift-y: -3px;
			--lift-s: 0.02;
			z-index: 10;
			translate: 0 calc(var(--lift-y) * var(--k));
			scale: calc(1 + var(--lift-s) * var(--k));
		}
		.strip-cell:hover:not([aria-pressed='true'])::after {
			box-shadow: 0 calc(3px * var(--k)) calc(8px * var(--k)) calc(-3px * var(--k))
				rgba(0, 0, 0, calc(0.3 * var(--k)));
		}
	}
	.strip-cell {
		width: var(--cell-w);
	}
	.strip-cell .cell-face {
		padding-top: var(--pt);
		padding-bottom: calc(var(--pb-min) + (var(--pb-full) - var(--pb-min)) * var(--k));
		/* The collapsed rows that shrink to zero height still paid for their flex
		   gap, which pushed the temps onto the tile's bottom edge. Fading the gap
		   out with the collapse gives that space back as real bottom padding. */
		row-gap: calc(2px * var(--k));
	}
	/* Side buttons keep the compact width in BOTH states, so almost nothing to
	   the left of the first day changes size during the collapse — the first
	   day stays put instead of drifting off-screen. */
	.strip-side {
		width: var(--cell-w-min);
	}
	.icon-row {
		/* full: keep the icons off the weekday / date block above them.
		   compact: the icon is the only thing between the two text rows, so lift
		   it to sit optically dead centre in the square tile. */
		margin-top: calc(var(--icon-gap-full) * var(--k));
		transform: translateY(calc(-1 * var(--icon-lift) * (1 - var(--k))));
		/* the compact icon overlaps the temperature badge below it, and reads far
		   better over that colour than under it */
		position: relative;
		z-index: 1;
	}
	.icon-wrap {
		/* tuck the icon into its line box: the glyphs carry generous built-in
		   padding, so pulling the neighbours in keeps the cells tight */
		margin-block: -2px -3px;
		/* full only: settle the pair a touch right of centre */
		transform: translateX(calc(var(--day-icon-nudge) * var(--k)));
	}
	.day-icon {
		display: block;
		width: var(--icon);
		height: var(--icon);
	}
	/* The night icon sits beside the day icon (slightly low, like a companion)
	   and melts away completely when compact so the day icon re-centers. */
	.night-icon {
		display: block;
		width: calc(var(--icon) * 0.55 * var(--rel));
		height: calc(var(--icon) * 0.55 * var(--rel));
		opacity: var(--rel);
		margin-left: calc(-4px * var(--rel));
		margin-bottom: calc(-4px * var(--rel));
		transform: translateX(calc(-1 * var(--night-icon-nudge) * var(--k)));
	}
	/* weekday centered when full, pushed to the edges when compact */
	.dow-row {
		position: relative;
		font-size: calc(var(--dow-font-min) + (var(--dow-font-full) - var(--dow-font-min)) * var(--k));
	}
	.dow-spacer {
		/* keep some outer share when compact so weekday + date sit near-centered
		   with a modest gap instead of being pushed to the cell edges */
		flex-grow: calc(0.6 + 0.4 * var(--rel));
	}
	.dow-mid {
		flex-grow: calc(1 - var(--rel));
	}
	.date-inline {
		overflow: hidden;
		/* width 0 while the cards are full so the weekday stays exactly centered */
		width: calc(14px * (1 - var(--rel)));
		opacity: calc(1 - var(--rel));
	}
	/* While the scrub may fade it in, the date needs its real size in the full
	   layout too. Out of flow it still leaves the weekday centred. */
	.daystrip.flip-on:not(.compact) .date-inline {
		position: absolute;
		right: 2px;
		width: 14px;
	}
	.rel-label {
		font-size: calc(var(--rel-font-min) + (var(--rel-font-full) - var(--rel-font-min)) * var(--k));
		opacity: var(--rel);
		max-height: calc(14px * var(--rel));
	}
	.detail-row {
		opacity: var(--detail);
		max-height: calc(76px * var(--detail));
		/* mobile: air between the temps and the detail lines; scaled by
		   --detail so it melts away with the rows during the collapse */
		margin-top: calc(1px * var(--detail));
	}
	@media (min-width: 768px) {
		.detail-row {
			margin-top: 0;
		}
	}
	/* units ride along at a smaller size so the values stay the focal point */
	.detail-unit {
		margin-left: 1px;
		font-size: 8px;
		opacity: 0.7;
	}
	@media (min-width: 768px) {
		.detail-unit {
			font-size: 9px;
		}
	}
	/* The pill's colour sits on a layer of its own: its padding shrinks faster
	   than its type, so the scrub stretches the two by different amounts. */
	.temp-max {
		position: relative;
		isolation: isolate;
	}
	.temp-max::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		border-radius: inherit;
		background: var(--temp-bg);
	}
	.daystrip.scrub .temp-max::before {
		animation: strip-stretch linear both;
		animation-timeline: --daystrip-sentinel;
		animation-range: exit 0% exit 100%;
	}
	@keyframes strip-stretch {
		to {
			transform: scale(var(--bx), var(--by));
		}
	}
	.temp-max {
		font-size: calc(
			var(--tmax-font-min) + (var(--tmax-font-full) - var(--tmax-font-min)) * var(--k)
		);
		padding-inline: calc(
			var(--tmax-padx-min) + (var(--tmax-padx-full) - var(--tmax-padx-min)) * var(--k)
		);
		padding-block: calc(2px + 1px * var(--k));
		/* full: line up under the day icon */
		transform: translateX(calc(var(--tmax-nudge) * var(--k)));
	}
	.temp-min {
		font-size: calc(
			var(--tmin-font-min) + (var(--tmin-font-full) - var(--tmin-font-min)) * var(--k)
		);
		/* full: line up under the night icon */
		transform: translateX(calc(var(--tmin-nudge) * var(--k)));
	}

	.daystrip :global(.overflow-x-auto) {
		scrollbar-width: none;
	}

	/* While a mouse drag pans the row, the whole strip (cells included, which
	   otherwise show a pointer) reads as grabbed. */
	.daystrip.dragging,
	.daystrip.dragging :global(*) {
		cursor: grabbing;
	}

	/* Pan-left hint: centred on the first day's left edge (the days group's
	   content edge, past its parking padding), halfway up the cells, so it
	   tracks them through the collapse. At rest its outer half sits in the
	   row's horizontal padding, inside the scroller's clip edge. */
	.pan-hint {
		left: var(--park-pad, 0px);
		top: calc(var(--cell-h) / 2);
		translate: -50% -50%;
	}
</style>
