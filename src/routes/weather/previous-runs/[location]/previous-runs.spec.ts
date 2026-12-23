import { describe, expect, it } from 'vitest';

import {
	DEFAULT_LEAD_DAYS,
	dailyValue,
	dayRanges,
	leadValues,
	meanPastDifference,
	parseLeadDays
} from './previous-runs';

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

describe('parseLeadDays', () => {
	it('falls back to the default selection without a parameter', () => {
		expect(parseLeadDays(null)).toEqual(DEFAULT_LEAD_DAYS);
	});

	it('keeps the lead times the API has, in order and once each', () => {
		expect(parseLeadDays('5,2,2,9,x')).toEqual([2, 5]);
	});

	it('falls back to the default selection when none is left', () => {
		expect(parseLeadDays('0,8')).toEqual(DEFAULT_LEAD_DAYS);
	});
});

describe('dayRanges', () => {
	it('splits the hours at local midnight', () => {
		// six-hourly from 18:00 UTC, which is 20:00 at UTC+2
		const hours = [0, 1, 2, 3, 4, 5].map((step) => Date.UTC(2026, 11, 22, 18) + step * 6 * HOUR);
		expect(dayRanges(hours, 2 * 3600)).toEqual([
			{ start: 0, end: 1 },
			{ start: 1, end: 5 },
			{ start: 5, end: 6 }
		]);
	});
});

describe('dailyValue', () => {
	const day = { start: 1, end: 4 };

	it('takes the highest value or the total of the day', () => {
		expect(dailyValue([9, 1, 3, 2, 9], day, 'max')).toBe(3);
		expect(dailyValue([9, 1, 3, 2, 9], day, 'sum')).toBe(6);
	});

	it('has no figure for a day with an hour missing', () => {
		expect(dailyValue([9, 1, null, 2, 9], day, 'max')).toBeNull();
		expect(dailyValue([9, 1, null, 2, 9], day, 'sum')).toBeNull();
	});
});

describe('meanPastDifference', () => {
	it('averages the absolute difference over the hours that have passed', () => {
		// the last four days lie ahead, and so does their difference of 10
		const lead = [3, 1, 4, 14, 15, 16, 17];
		expect(meanPastDifference(lead, values, timestamps, NOW)).toBeCloseTo(4 / 3);
	});

	it('skips hours either forecast is missing for', () => {
		expect(meanPastDifference([null, 4, 3], [1, 2, null], timestamps, NOW)).toBe(2);
	});

	it('has no answer without an hour to compare', () => {
		expect(meanPastDifference([null, null, null], values, timestamps, NOW)).toBeNull();
	});
});
