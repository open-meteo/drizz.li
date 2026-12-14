import { expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

import { setGroupHover, setGroupRange } from '#lib/charts/index.js';
import * as m from '#lib/paraglide/messages.js';

import ModelPictogramTimeline from './ModelPictogramTimeline.svelte';
import { TIMELINE_EDGE_INSET, TIMELINE_ICON_SIZE } from './comparison';

const group = 'timeline-test';
const start = Date.UTC(2026, 0, 1, 23) / 1000; // Midnight in Zurich
const at = (hour: number) => start + hour * 3600;

async function renderTimeline(width: number, stormHour: number) {
	const timestamps = Array.from({ length: 168 }, (_, i) => at(i) * 1000);
	const { container } = await render(ModelPictogramTimeline, {
		timestamps,
		timezone: 'Europe/Zurich',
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
		sunrise: [],
		sunset: [],
		plotInsetLeft: 34,
		plotInsetRight: TIMELINE_EDGE_INSET,
		showModelNames: false,
		onToggleModelNames: () => {}
	});
	const region = container.querySelector<HTMLElement>('[role="region"]')!;
	region.style.width = width + 'px';
	return region;
}

it('renders square icons and keeps the same storm summary after panning', async () => {
	const images = vi.spyOn(CanvasRenderingContext2D.prototype, 'drawImage');
	onTestFinished(() => {
		images.mockRestore();
	});
	const region = await renderTimeline(288, 1);
	setGroupHover(group, at(3));
	for (const offset of [0, 1]) {
		setGroupRange(group, { start: at(offset), end: at(offset + 24) });
		await expect.poll(() => region.textContent).toContain('00:00 – 03:00');
		expect(region.textContent).toContain(m.cond_thunder());
		expect(region.textContent).toContain('30%');
	}
	// A square canvas destination alone doesn't guarantee a square SVG viewport.
	await vi.waitFor(() => {
		const icon = images.mock.calls.find(([source]) => source instanceof HTMLImageElement);
		expect(icon?.[0]).toMatchObject({
			naturalWidth: TIMELINE_ICON_SIZE,
			naturalHeight: TIMELINE_ICON_SIZE
		});
		expect(icon?.slice(3)).toEqual([TIMELINE_ICON_SIZE, TIMELINE_ICON_SIZE]);
	});
});

it('includes a late storm in the midnight tile of the mobile three-day preset', async () => {
	const region = await renderTimeline(348, 71);
	setGroupRange(group, { start, end: at(72) });
	setGroupHover(group, at(72));
	await expect.poll(() => region.textContent).toMatch(/16:00 – .*00:00/);
	expect(region.textContent).toContain(m.cond_thunder());
});
