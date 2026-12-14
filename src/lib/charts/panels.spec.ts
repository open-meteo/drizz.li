import { describe, expect, it } from 'vitest';

import { type PanelVariable, buildPanel } from './panels';

const variables = new Map<string, PanelVariable>(
	[
		{ key: 'pm10', label: 'PM10', color: '#111' },
		{ key: 'ozone', label: 'Ozone', short: 'O₃', color: '#222' },
		{ key: 'birch_pollen', label: 'Birch pollen', color: '#333' },
		{ key: 'sst', label: 'Sea temperature', color: '#444', floating: true }
	].map((variable) => [variable.key, variable])
);

const series = (values: number[], unit: string) => ({ values, unit });

describe('buildPanel', () => {
	it('titles the chart after its variables and breaks lines at missing hours', () => {
		const panel = buildPanel(['pm10', 'ozone'], variables, {
			pm10: series([1, NaN, 3], 'μg/m³'),
			ozone: series([4, 5, 6], 'μg/m³')
		});
		expect(panel?.title).toBe('PM10 · Ozone');
		expect(panel?.series[1].shortName).toBe('O₃');
		expect(panel?.series[0].data).toEqual([1, null, 3]);
		expect(panel?.unitRight).toBeUndefined();
	});

	it('leaves out variables without data, and the chart when none has any', () => {
		const data = { pm10: series([1, 2], 'μg/m³'), birch_pollen: series([NaN, NaN], 'grains/m³') };
		expect(buildPanel(['birch_pollen', 'pm10', 'unknown'], variables, data)?.keys).toEqual([
			'pm10'
		]);
		expect(buildPanel(['birch_pollen'], variables, data)).toBeNull();
	});

	it('gives the first differing unit the right axis', () => {
		const panel = buildPanel(['pm10', 'birch_pollen', 'ozone'], variables, {
			pm10: series([1], 'μg/m³'),
			birch_pollen: series([2], 'grains/m³'),
			ozone: series([3], 'μg/m³')
		});
		expect(panel?.unit).toBe('μg/m³');
		expect(panel?.unitRight).toBe('grains/m³');
		expect(panel?.series.map((s) => s.axis)).toEqual(['left', 'right', 'left']);
	});

	it('starts an axis at zero unless its first variable floats', () => {
		const data = { pm10: series([1], 'μg/m³'), sst: series([12], '°C') };
		expect(buildPanel(['pm10', 'sst'], variables, data)).toMatchObject({
			zeroBaseLeft: true,
			zeroBaseRight: false
		});
		expect(buildPanel(['sst', 'pm10'], variables, data)).toMatchObject({
			zeroBaseLeft: false,
			zeroBaseRight: true
		});
	});
});
