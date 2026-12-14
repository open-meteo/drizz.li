import { beforeEach, describe, expect, it, vi } from 'vitest';

import { findNearestWaveForecast } from './nearest-sea';

import type { NearbyCity } from '#lib/services/nearby-cities.js';

const mocks = vi.hoisted(() => ({
	findCitiesByDistance: vi.fn<() => Promise<NearbyCity[]>>(),
	fetchWaveCoverage: vi.fn<(points: NearbyCity[], model?: string) => Promise<boolean[]>>()
}));
vi.mock('#lib/services/nearby-cities.js', () => ({
	findCitiesByDistance: mocks.findCitiesByDistance
}));
vi.mock('#lib/services/weather.js', () => ({ fetchWaveCoverage: mocks.fetchWaveCoverage }));

const cities = (count: number): NearbyCity[] =>
	Array.from({ length: count }, (_, i) => ({
		id: i + 1,
		name: `City ${i + 1}`,
		countryCode: 'XX',
		latitude: 50,
		longitude: 10 + i,
		population: 200_000,
		distanceKm: 10 * (i + 1)
	}));

// only the cities with these ids lie on a coast
const coast = (...ids: number[]) =>
	mocks.fetchWaveCoverage.mockImplementation(async (points) =>
		points.map((city) => ids.includes(city.id))
	);

describe('findNearestWaveForecast', () => {
	beforeEach(() => vi.clearAllMocks());

	it('returns the nearest covered city, not the first one the API lists', async () => {
		mocks.findCitiesByDistance.mockResolvedValue(cities(20));
		coast(7, 3);
		const city = await findNearestWaveForecast(50, 10, 'ewam');
		expect(city?.id).toBe(3);
		expect(mocks.fetchWaveCoverage).toHaveBeenCalledOnce();
		expect(mocks.fetchWaveCoverage.mock.calls[0][1]).toBe('ewam');
	});

	it('widens the search in larger steps until a coast turns up', async () => {
		mocks.findCitiesByDistance.mockResolvedValue(cities(150));
		coast(40);
		const city = await findNearestWaveForecast(51, 10);
		expect(city?.id).toBe(40);
		expect(mocks.fetchWaveCoverage.mock.calls.map(([points]) => points.length)).toEqual([
			8, 24, 72
		]);
	});

	it('gives up when no candidate has waves', async () => {
		mocks.findCitiesByDistance.mockResolvedValue(cities(12));
		coast();
		expect(await findNearestWaveForecast(52, 10)).toBeNull();
		expect(mocks.fetchWaveCoverage.mock.calls.map(([points]) => points.length)).toEqual([8, 4]);
	});

	it('searches a place once per wave model, and again after a failure', async () => {
		mocks.findCitiesByDistance.mockResolvedValue(cities(8));
		coast(2);
		await findNearestWaveForecast(47, 7, 'gwam');
		await findNearestWaveForecast(47, 7, 'gwam');
		expect(mocks.fetchWaveCoverage).toHaveBeenCalledOnce();
		await findNearestWaveForecast(47, 7, 'ewam');
		expect(mocks.fetchWaveCoverage).toHaveBeenCalledTimes(2);

		mocks.fetchWaveCoverage.mockRejectedValueOnce(new TypeError('fetch failed'));
		await expect(findNearestWaveForecast(48, 8)).rejects.toThrow('fetch failed');
		expect((await findNearestWaveForecast(48, 8))?.id).toBe(2);
	});

	it('asks nothing when there is no city around', async () => {
		mocks.findCitiesByDistance.mockResolvedValue([]);
		expect(await findNearestWaveForecast(-45, -120)).toBeNull();
		expect(mocks.fetchWaveCoverage).not.toHaveBeenCalled();
	});
});
