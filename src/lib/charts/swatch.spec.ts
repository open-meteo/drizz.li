import { describe, expect, it } from 'vitest';

import { seriesSwatch } from './swatch';

import type { ChartSeries } from './CanvasChart.svelte';

const line = (extra: Partial<ChartSeries>): ChartSeries => ({
	name: 'Series',
	type: 'line',
	color: '#123456',
	data: [3, null, -2, 9],
	...extra
});

describe('seriesSwatch', () => {
	it('keys a plain series by its colour', () => {
		expect(seriesSwatch(line({}))).toEqual({ kind: 'dot', color: '#123456' });
	});

	it('tells a dashed series apart from a solid one of the same colour', () => {
		expect(seriesSwatch(line({ dashed: true }))).toEqual({ kind: 'dash', color: '#123456' });
	});

	it('spans the colours of a value-coloured series from its lowest to its highest value', () => {
		const swatch = seriesSwatch(line({ segmentColor: (value) => `c${value}` }));
		expect(swatch).toEqual({ kind: 'scale', from: 'c-2', to: 'c9' });
	});

	it('falls back to the series colour while a value-coloured series has no data', () => {
		const swatch = seriesSwatch(line({ data: [null, NaN], segmentColor: () => 'unused' }));
		expect(swatch).toEqual({ kind: 'dot', color: '#123456' });
	});
});
