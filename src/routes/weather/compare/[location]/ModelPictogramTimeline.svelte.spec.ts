import { expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';

import { setGroupHover, setGroupRange } from '#lib/charts/index.js';
import * as m from '#lib/paraglide/messages.js';

import ModelPictogramTimeline from './ModelPictogramTimeline.svelte';
import { TIMELINE_EDGE_INSET } from './comparison';

const group = 'timeline-test';
const start = Date.UTC(2026, 0, 1, 23) / 1000; // Midnight in Zurich
const at = (hour: number) => start + hour * 3600;

it('keeps storms visible when panning and at the end of the mobile three-day range', async () => {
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
					weather_code: timestamps.map((_, i) => (i === 1 || i === 71 ? 95 : 0)),
					cloud_cover: timestamps.map((_, i) => (i === 1 ? 90 : 0))
				}
			}
		],
		daylightBands: [],
		plotInsetLeft: 34,
		plotInsetRight: TIMELINE_EDGE_INSET,
		showModelNames: false,
		onToggleModelNames: () => {}
	});
	const region = container.querySelector<HTMLElement>('[role="region"]')!;
	region.style.width = '348px';
	setGroupHover(group, at(3));
	for (const offset of [0, 1]) {
		setGroupRange(group, { start: at(offset), end: at(offset + 24) });
		await expect.poll(() => region.textContent).toContain('00:00 – 03:00');
		expect(region.textContent).toContain(m.cond_thunder());
		expect(region.textContent).toContain('30%');
	}

	setGroupRange(group, { start, end: at(72) });
	setGroupHover(group, at(72));
	await expect.poll(() => region.textContent).toMatch(/16:00 – .*00:00/);
	expect(region.textContent).toContain(m.cond_thunder());
});
