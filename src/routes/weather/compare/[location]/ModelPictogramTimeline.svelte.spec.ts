import { flushSync, mount, unmount } from 'svelte';

import { expect, it, onTestFinished, vi } from 'vitest';

import { formatZoned } from '#lib/utils/date.js';

import { setGroupHover, setGroupRange } from '#lib/charts/index.js';
import * as m from '#lib/paraglide/messages.js';

import ModelPictogramTimeline from './ModelPictogramTimeline.svelte';
import { TIMELINE_EDGE_INSET } from './comparison';

function mountTimeline(
	start: number,
	length: number,
	width: number,
	stormHour: number,
	timezone = 'UTC'
) {
	const target = document.createElement('div');
	document.body.append(target);
	const group = 'timeline-test';
	const timestamps = Array.from({ length }, (_, i) => (start + i * 3600) * 1000);
	const component = mount(ModelPictogramTimeline, {
		target,
		props: {
			timestamps,
			timezone,
			group,
			modelOrder: ['test'],
			models: [
				{
					modelId: 'test',
					resolvedModelId: 'test',
					variables: {
						weather_code: timestamps.map((_, i) => (i === stormHour ? 95 : 0)),
						cloud_cover: timestamps.map((_, i) => (i === stormHour ? 90 : 0))
					}
				}
			],
			sunrise: [start + 2 * 3600],
			sunset: [start + 6 * 3600],
			plotInsetLeft: 34,
			plotInsetRight: TIMELINE_EDGE_INSET,
			showModelNames: false,
			onToggleModelNames: () => {}
		}
	});
	onTestFinished(async () => {
		vi.restoreAllMocks();
		await unmount(component);
		target.remove();
	});
	const region = target.querySelector<HTMLElement>('[role="region"]')!;
	region.style.width = width + 'px';
	flushSync();
	return { group, region };
}

it('keeps local hours anchored while panning and centres headings on visible day spans', async () => {
	const timezone = 'Europe/Zurich';
	const start = Date.UTC(2026, 0, 1, 11) / 1000; // local noon
	// 240px of plot over 24 hours gives exactly 30px per three-hour interval.
	const { group, region } = mountTimeline(start, 48, 288, 1, timezone);
	const requests = vi.spyOn(window, 'fetch');
	const images = vi.spyOn(CanvasRenderingContext2D.prototype, 'drawImage');
	const draw = vi.spyOn(CanvasRenderingContext2D.prototype, 'fillText');
	const hours = () =>
		draw.mock.calls.map(([label]) => label).filter((label) => /^\d\d$/.test(label));
	setGroupRange(group, { start, end: start + 24 * 3600 });
	await vi.waitFor(() => expect(hours()).toEqual(['15', '18', '21', '00', '03', '06', '09', '12']));
	expect(draw).toHaveBeenCalledWith(formatZoned(new Date(start * 1000), timezone, 'EEE d'), 94, 10);
	// The SVG must have a square intrinsic viewport before it reaches drawImage.
	await vi.waitFor(() => {
		const icon = images.mock.calls.find(([source]) => source instanceof HTMLImageElement);
		expect(icon?.[0]).toMatchObject({ naturalWidth: 26, naturalHeight: 26 });
		expect(icon?.slice(3)).toEqual([26, 26]);
	});
	// The 15:00 tile includes a 13:00 storm and its midpoint precedes sunrise.
	expect(requests).toHaveBeenCalledWith('/images/weather-icons/wi-night-thunderstorm.svg');
	setGroupHover(group, start + 3 * 3600);
	flushSync();
	expect(region.textContent).toContain('12:00 – 15:00');
	expect(region.textContent).toContain('30%');
	expect(region.textContent).toContain(m.cond_thunder());
	draw.mockClear();
	setGroupRange(group, { start: start + 3600, end: start + 25 * 3600 });
	await vi.waitFor(() => expect(hours()).toEqual(['15', '18', '21', '00', '03', '06', '09', '12']));
	expect(draw).toHaveBeenCalledWith(formatZoned(new Date(start * 1000), timezone, 'EEE d'), 89, 10);
});

it.each([
	{ label: 'last partial day', length: 168, end: 167, width: 348, from: '00:00', to: '23:00' },
	{
		label: 'mobile three-day preset',
		length: 168,
		end: 72,
		width: 348,
		from: '16:00',
		to: '00:00'
	},
	{ label: 'short final hour', length: 24, end: 23, width: 400, from: '22:00', to: '23:00' }
])('keeps the endpoint tile for $label', async ({ length, end, width, from, to }) => {
	const start = Date.UTC(2026, 0, 1) / 1000;
	const { group, region } = mountTimeline(start, length, width, end);
	const boxes = vi.spyOn(CanvasRenderingContext2D.prototype, 'roundRect');
	const time = start + end * 3600;
	setGroupRange(group, { start, end: time });
	setGroupHover(group, time);
	await vi.waitFor(() => expect(boxes.mock.calls.length).toBeGreaterThan(1));
	const [left, , size] = boxes.mock.calls.at(-1)!;
	const [previous, , previousSize] = boxes.mock.calls.at(-2)!;
	expect(left + size / 2).toBe(width - TIMELINE_EDGE_INSET);
	expect(left + size).toBeLessThan(width);
	expect(previous + previousSize).toBeLessThan(left);
	expect(region.textContent).toContain(from + ' – ');
	expect(region.textContent).toContain(to);
	expect(region.textContent).toContain(m.cond_thunder());
});
