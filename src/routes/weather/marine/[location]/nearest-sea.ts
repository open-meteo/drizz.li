import { type NearbyCity, findCitiesByDistance } from '#lib/services/nearby-cities.js';
import { fetchWaveCoverage } from '#lib/services/weather.js';

/** Small enough to be close, large enough that the name means something. */
const MIN_POPULATION = 100_000;

/**
 * Cities asked per request, nearest first. Most places without waves are a
 * short way inland, so the first request is small; the later ones grow because
 * from the middle of a continent the coast is past every other city on the way.
 */
const BATCHES = [8, 24, 72];

/**
 * The nearest city of some size the marine API has waves for, or null when none
 * of the candidates has any. Nothing in the city list says which places lie on
 * a coast, and the API's own reach differs per wave model, so the API is asked.
 */
export function findNearestWaveForecast(
	latitude: number,
	longitude: number,
	model?: string
): Promise<NearbyCity | null> {
	const key = `${latitude},${longitude},${model ?? ''}`;
	let found = searches.get(key);
	if (!found) {
		found = search(latitude, longitude, model).catch((error) => {
			// a failed search must not be the answer for the rest of the visit
			searches.delete(key);
			throw error;
		});
		searches.set(key, found);
	}
	return found;
}

// A search from the middle of a continent asks about a hundred cities, and the
// page comes back to the same place every time the wave model is switched.
const searches = new Map<string, Promise<NearbyCity | null>>();

async function search(
	latitude: number,
	longitude: number,
	model?: string
): Promise<NearbyCity | null> {
	const cities = await findCitiesByDistance(latitude, longitude, MIN_POPULATION);
	let start = 0;
	for (const size of BATCHES) {
		const batch = cities.slice(start, start + size);
		if (batch.length === 0) break;
		const covered = await fetchWaveCoverage(batch, model);
		const nearest = batch.find((_, i) => covered[i]);
		if (nearest) return nearest;
		start += size;
	}
	return null;
}
