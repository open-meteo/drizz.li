import { describe, expect, it } from 'vitest';

import {
	TIMELINE_EDGE_INSET,
	TIMELINE_ICON_SIZE,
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

describe('timeline day and night icons', () => {
	const hour = 3600;
	const winter = [{ start: 8 * hour + 900, end: 16 * hour + 900 }];

	it('uses the forecast timestamp at hourly resolution, including sunrise but excluding sunset', () => {
		expect(useDayIcon(8 * hour, 9 * hour, winter)).toBe(true);
		expect(useDayIcon(15 * hour + 900, 16 * hour + 900, winter)).toBe(false);
	});

	it('counts exact daylight overlap and favours day on a tie', () => {
		expect(useDayIcon(6 * hour, 10 * hour, winter)).toBe(false);
		expect(useDayIcon(14 * hour, 18 * hour, winter)).toBe(true);
		expect(useDayIcon(14 * hour + 900, 18 * hour + 900, winter)).toBe(true);
	});

	it('uses day for both winter half-days and a full day, but respects shorter night intervals', () => {
		expect(useDayIcon(0, 12 * hour, winter)).toBe(true);
		expect(useDayIcon(12 * hour, 24 * hour, winter)).toBe(true);
		expect(useDayIcon(0, 24 * hour, winter)).toBe(true);
		expect(useDayIcon(17 * hour, 23 * hour, winter)).toBe(false);
	});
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

	function zurichHours(start: number, count: number) {
		const clock = new Intl.DateTimeFormat('en-GB', {
			timeZone: 'Europe/Zurich',
			hour: '2-digit',
			hourCycle: 'h23'
		});
		return Array.from({ length: count }, (_, index) => {
			const time = start / 1000 + index * 3600;
			return { time, hour: clock.format(time * 1000) };
		});
	}

	it.each([3, 8, 24])('keeps the first %i-hour boundary on a 23-hour spring day', (step) => {
		const spring = zurichHours(Date.UTC(2026, 2, 28, 23), 48);
		const points = timelineIntervals(spring, step);
		expect(points[1]).toMatchObject({
			start: 0,
			index: step - 1,
			hour: String(step % 24).padStart(2, '0')
		});
		expect(points[2]).toMatchObject({ start: step - 1, index: 2 * step - 1 });
	});

	it('keeps both autumn readings but only repeats the 02:00 mark at hourly zoom', () => {
		const autumn = zurichHours(Date.UTC(2026, 9, 24, 22), 6);
		expect(timelineIntervals(autumn, 1).map((point) => point.hour)).toEqual([
			'00',
			'01',
			'02',
			'02',
			'03',
			'04'
		]);
		const points = timelineIntervals(autumn, 2);
		expect(points.map((point) => point.hour)).toEqual(['00', '02', '04']);
		expect(points[2]).toMatchObject({ start: 2, index: 5 });
	});

	it('leaves enough room for the full tile at the mobile right edge', () => {
		expect(TIMELINE_EDGE_INSET).toBeGreaterThanOrEqual(TIMELINE_ICON_SIZE / 2);
	});

	it('sizes each tile by its closest neighbour, including short interior intervals', () => {
		const points = [0, 40, 60, 100, 140, 155.5].map((x) => ({ x }));
		expect(points.map((_, i) => timelineTileSize(points, i))).toEqual([26, 18, 18, 26, 13, 13]);
		expect(timelineTileSize([{ x: 10 }], 0)).toBe(26);
	});
});
