import { describe, expect, it } from 'vitest';

import { leadValues } from './previous-runs';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 22, 9);
// one value a day, from two days ago to four days ahead
const timestamps = [-2, -1, 0, 1, 2, 3, 4].map((day) => NOW + day * DAY);
const values = [1, 2, 3, 4, 5, 6, 7];

describe('leadValues', () => {
	it('keeps the whole current run', () => {
		expect(leadValues(values, timestamps, 0, NOW)).toEqual(values);
	});

	it('stops a lead time at the last hour it has a run for', () => {
		expect(leadValues(values, timestamps, 1, NOW)).toEqual([1, 2, 3, 4, null, null, null]);
		expect(leadValues(values, timestamps, 3, NOW)).toEqual([1, 2, 3, 4, 5, 6, null]);
	});

	it('breaks the line where the model has no data', () => {
		expect(leadValues([1, NaN, 3], timestamps.slice(0, 3), 1, NOW)).toEqual([1, null, 3]);
	});
});
