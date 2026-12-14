import { describe, expect, it } from 'vitest';

import { EUROPEAN_AQI, US_AQI, aqiBand, aqiPosition } from './aqi';

describe('aqiBand', () => {
	it('puts a shared boundary in the upper band', () => {
		expect(aqiBand(EUROPEAN_AQI, 19.9).from).toBe(0);
		expect(aqiBand(EUROPEAN_AQI, 20).from).toBe(20);
		expect(aqiBand(US_AQI, 150).from).toBe(150);
	});

	it('keeps values past either end in the outer bands', () => {
		expect(aqiBand(EUROPEAN_AQI, -3).from).toBe(0);
		expect(aqiBand(EUROPEAN_AQI, 340).from).toBe(100);
		expect(aqiBand(US_AQI, 900).from).toBe(300);
	});
});

describe('aqiPosition', () => {
	it('gives every band the same share of the meter', () => {
		expect(aqiPosition(EUROPEAN_AQI, 0)).toBe(0);
		expect(aqiPosition(EUROPEAN_AQI, 30)).toBeCloseTo(1.5 / 6);
		expect(aqiPosition(US_AQI, 250)).toBeCloseTo(4.5 / 6);
		expect(aqiPosition(US_AQI, 400)).toBeCloseTo(5.5 / 6);
	});

	it('stops at the end of the meter', () => {
		expect(aqiPosition(EUROPEAN_AQI, 500)).toBe(1);
		expect(aqiPosition(US_AQI, 501)).toBe(1);
	});
});
