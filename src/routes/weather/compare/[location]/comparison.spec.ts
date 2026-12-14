import { describe, expect, it } from 'vitest';

import {
	cardinalDirection,
	isWindDirection,
	modelColor,
	modelMean,
	sanitizeList,
	timelineConditions,
	timelineIntervals,
	timelineTileSize,
	useDayIcon,
	validDirectionValues
} from './comparison';

import type { ModelSeriesData } from '#lib/services/weather.js';

const models: ModelSeriesData[] = [
	{
		modelId: 'model-a',
		resolvedModelId: 'model-a',
		variables: {
			precipitation: [1, Number.NaN, 3],
			precipitation_probability: [80, 90, 100]
		}
	},
	{
		modelId: 'model-b',
		resolvedModelId: 'model-b',
		variables: { precipitation: [3, Number.NaN, 5] }
	}
];

describe('multimodel comparison helpers', () => {
	it('averages only the exact scalar variable and preserves missing values', () => {
		expect(modelMean(models, 'precipitation', 3)).toEqual([2, null, 4]);
	});

	it('validates and deduplicates shared URL selections', () => {
		const allowed = new Set(['a', 'b']);
		expect(sanitizeList(['a', 'unknown', 'a', 'b'], allowed)).toEqual(['a', 'b']);
		expect(sanitizeList(['unknown'], allowed)).toBeNull();
	});

	it('treats every wind direction height as a direction series', () => {
		expect(isWindDirection('wind_direction_10m')).toBe(true);
		expect(isWindDirection('wind_direction_180m')).toBe(true);
		expect(isWindDirection('wind_speed_10m')).toBe(false);
	});

	it('drops direction values outside the fixed 0–360 degree domain', () => {
		expect(validDirectionValues([-1, 0, 90, 360, 361, Number.NaN])).toEqual([
			null,
			0,
			90,
			360,
			null,
			null
		]);
		expect(cardinalDirection(0)).toBe('N');
		expect(cardinalDirection(270)).toBe('W');
	});

	it('assigns deterministic model colors', () => {
		expect(modelColor('ecmwf_ifs')).toBe(modelColor('ecmwf_ifs'));
		expect(modelColor('ecmwf_ifs')).not.toBe(modelColor('gfs_global'));
	});
});

describe('timelineConditions', () => {
	const forecast = {
		modelId: 'test',
		resolvedModelId: 'test',
		variables: {
			weather_code: [99, 0, 0, 95, 0, 0, 0, 0, 61, 45, 0],
			cloud_cover: [100, 0, 20, 40, 60, 80, 100, NaN, 50, NaN, NaN]
		}
	};

	it('includes hazards between marks and averages available cover over the same eight hours', () => {
		expect(timelineConditions(forecast, 0, 8)).toEqual({ code: 95, cloudCover: 50 });
		expect(timelineConditions(forecast, 8, 10)).toEqual({ code: 2, cloudCover: null });
	});

	it('preserves the raw hourly fog code even when the fog is brief', () => {
		expect(timelineConditions(forecast, 8, 9)).toEqual({ code: 45, cloudCover: null });
	});

	it('leaves missing intervals empty', () => {
		expect(timelineConditions(forecast, 10, 16)).toBeNull();
	});
});

it.each([
	[7.25, 8.25, true], // hourly timestamp at sunrise
	[15.25, 16.25, false], // sunset
	[6, 10, false], // less than half daylight
	[14.25, 18.25, true], // tie
	[0, 12, true] // long winter summary
] as const)('useDayIcon(%s–%s) returns %s', (from, to, expected) => {
	const winter = [{ start: 8.25 * 3600, end: 16.25 * 3600 }];
	expect(useDayIcon(from * 3600, to * 3600, winter)).toBe(expected);
});

describe('timeline geometry', () => {
	const hours = Array.from({ length: 168 }, (_, i) => ({
		time: i * 3600,
		hour: String(i % 24).padStart(2, '0')
	}));

	it('anchors local marks even when the forecast starts between them', () => {
		const points = timelineIntervals(hours.slice(5, 17), 8);
		expect(points.map(({ hour }) => hour)).toEqual(['08', '16']);
		expect(points[1]).toMatchObject({ startTime: 8 * 3600, time: 16 * 3600 });
	});

	it('closes the final partial day once', () => {
		const points = timelineIntervals(hours, 24);
		expect(points.at(-1)).toMatchObject({ start: 144, index: 167 });
		expect(timelineIntervals(hours.slice(0, 145), 24)).toHaveLength(7);
	});

	it('keeps local boundaries when the clock skips 02:00', () => {
		const spring = hours
			.slice(0, 48)
			.map((point, i) => (i < 2 ? point : { ...point, hour: hours[i + 1].hour }));
		for (const step of [3, 8, 24]) {
			const points = timelineIntervals(spring, step);
			expect(points[2]).toMatchObject({ start: step - 1, index: 2 * step - 1 });
		}
	});

	it('keeps both autumn readings but only repeats the mark at hourly zoom', () => {
		const autumn = ['00', '01', '02', '02', '03', '04'].map((hour, i) => ({
			hour,
			time: i * 3600
		}));
		expect(timelineIntervals(autumn, 1)).toHaveLength(6);
		expect(timelineIntervals(autumn, 2).map((point) => point.index)).toEqual([0, 2, 5]);
	});

	it('sizes each tile by its closest neighbour, including short interior intervals', () => {
		const points = [0, 40, 60, 100, 140, 155.5].map((x) => ({ x }));
		expect(points.map((_, i) => timelineTileSize(points, i))).toEqual([26, 18, 18, 26, 13, 13]);
		expect(timelineTileSize([{ x: 10 }], 0)).toBe(26);
	});
});
