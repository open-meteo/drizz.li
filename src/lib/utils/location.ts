import { error, redirect } from '@sveltejs/kit';

import {
	deLocalizeHref,
	extractLocaleFromUrl,
	getLocale,
	localizeHref
} from '#lib/paraglide/runtime.js';

import pinnedLocations from './location-aliases.json';

import type { GeoLocation } from '#lib/stores/settings.js';

// A name can hold characters that end the path segment ("Biel/Bienne") or start
// a query or fragment. They turn into hyphens like spaces do: the ID carries the
// identity, so nothing depends on the name surviving intact.
export const geoLocationNameToRoute = (name: string) => {
	const lowerCase = name.toLowerCase().replace(/[\s/\\?#%]+/g, '-');
	return lowerCase.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
};

// coordinate routes look like "52.52N13.41E" (negative values for S/W); GPS
// selections navigate here directly, no geocoding id involved
const COORD_ROUTE = /^(-?\d+(?:\.\d+)?)N(-?\d+(?:\.\d+)?)E$/i;

/** Only the fields the route is built from, so callers holding a partial record
 * (the nearby-cities list, for one) don't have to fake a whole GeoLocation. */
export type RoutableLocation = Pick<
	GeoLocation,
	'id' | 'name' | 'latitude' | 'longitude' | 'feature_code' | 'population'
>;

export function buildLocationRoute(location: RoutableLocation): string {
	// coordinate-only locations (GPS) have no real geocoding id
	if (location.feature_code === 'COORD' || !location.id) {
		return `${location.latitude.toFixed(4)}N${location.longitude.toFixed(4)}E`;
	}
	// a pinned city keeps its bare name, whatever language its name arrives in
	return pinnedSlugs.get(location.id) ?? `${geoLocationNameToRoute(location.name)}_${location.id}`;
}

/**
 * The GeoNames ID behind a bare city name. The popular cities keep a URL without
 * an ID, the same one in every language, and a name alone does not say which
 * city is meant (two Chinese cities of over a million people are called Suzhou),
 * so each of those names is pinned to one ID.
 */
export function pinnedLocationId(slug: string): number | undefined {
	return Object.hasOwn(pinnedLocations, slug)
		? pinnedLocations[slug as keyof typeof pinnedLocations]
		: undefined;
}

// Where two names share an ID ("new-york", "new-york-city"), the one listed
// first is the city's URL and the other redirects to it.
const pinnedSlugs = new Map<number, string>();
for (const [slug, id] of Object.entries(pinnedLocations)) {
	if (!pinnedSlugs.has(id)) pinnedSlugs.set(id, slug);
}

/**
 * Whether a location has the same URL in every language. Only pinned cities do:
 * any other URL carries the city's name in the language of the page.
 */
export const hasLanguageNeutralRoute = (location: Pick<GeoLocation, 'id'>): boolean =>
	pinnedSlugs.has(location.id);

export const coordinateLocation = (latitude: number, longitude: number): GeoLocation => ({
	id: 0,
	name: `${latitude.toFixed(2)}°N ${longitude.toFixed(2)}°E`,
	latitude,
	longitude,
	elevation: 0,
	feature_code: 'COORD',
	country_code: undefined,
	admin1_id: undefined,
	admin3_id: undefined,
	admin4_id: undefined,
	timezone: 'UTC',
	population: undefined,
	postcodes: undefined,
	country_id: undefined,
	country: undefined,
	admin1: undefined,
	admin3: undefined,
	admin4: undefined
});

// the geocoding API response is untrusted input: it can be an error object or
// (with a crafted URL) something else entirely, so the shape is checked before
// anything downstream dereferences it
const isGeoLocation = (value: unknown): value is GeoLocation => {
	if (typeof value !== 'object' || value === null) return false;
	const candidate = value as Record<string, unknown>;
	return (
		typeof candidate.name === 'string' &&
		typeof candidate.id === 'number' &&
		Number.isFinite(candidate.latitude) &&
		Number.isFinite(candidate.longitude)
	);
};

interface ResolveLocationOptions {
	urlLocation: string;
	routePrefix: string;
	event: {
		fetch: typeof fetch;
		url: URL;
	};
}

/**
 * Geocoding results by locale and ID, kept for the life of the process.
 *
 * A city's coordinates do not change, and the same segment is resolved over and
 * over: once per per-location route during the prerender (five builds of the
 * same lookup for every city), and again on every client-side hop from a city's
 * week page to its comparison or archive.
 */
const resolvedLocations = new Map<string, GeoLocation>();

export async function resolveLocationFromRoute({
	urlLocation,
	routePrefix,
	event
}: ResolveLocationOptions): Promise<GeoLocation> {
	const coordMatch = urlLocation.match(COORD_ROUTE);
	if (coordMatch) {
		return coordinateLocation(parseFloat(coordMatch[1]), parseFloat(coordMatch[2]));
	}

	// The canonical-path check below still has to run per call (the same city is
	// reached under different route prefixes), so only the lookup is cached.
	// Read the destination URL on both server and client. getLocaleForUrl skips
	// the URL strategy during SSR and would fall back to English.
	const language = extractLocaleFromUrl(event.url) ?? getLocale();

	let urlLocationName: string;
	let urlLocationId: string | undefined;

	if (urlLocation.includes('_')) {
		const splitAt = urlLocation.lastIndexOf('_');
		urlLocationName = urlLocation.slice(0, splitAt);
		urlLocationId = urlLocation.slice(splitAt + 1);
		if (!/^\d+$/.test(urlLocationId)) error(404, 'Location not found');
	} else if (/^\d+$/.test(urlLocation)) {
		urlLocationName = '';
		urlLocationId = urlLocation;
	} else {
		urlLocationName = urlLocation.includes('-') ? urlLocation.replace(/-/g, ' ') : urlLocation;
		urlLocationId = pinnedLocationId(urlLocation)?.toString();
	}

	if (urlLocationId) {
		const cached = resolvedLocations.get(`${language}:${Number(urlLocationId)}`);
		if (cached) return finishResolve(cached, routePrefix, event);
	}

	let location: GeoLocation;

	// route params are attacker-controlled: ids must be numeric and names are
	// URL-encoded so nothing can be injected into the API query string
	if (urlLocationId && /^\d+$/.test(urlLocationId)) {
		const response = await event.fetch(
			`https://geocoding-api.open-meteo.com/v1/get?id=${encodeURIComponent(urlLocationId)}&language=${encodeURIComponent(language)}`
		);
		if (!response.ok) geocodingError(response.status);
		const candidate: unknown = await response.json();
		if (!isGeoLocation(candidate) || candidate.id !== Number(urlLocationId)) {
			error(404, 'Location not found');
		}
		location = candidate;
	} else {
		const response = await event.fetch(
			`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(urlLocationName)}&count=1&language=${encodeURIComponent(language)}&format=json`
		);
		if (!response.ok) geocodingError(response.status);
		const geocodingResponse: unknown = await response.json();
		const results = (geocodingResponse as { results?: unknown[] } | null)?.results;
		const candidate = Array.isArray(results) ? results[0] : undefined;
		if (!isGeoLocation(candidate)) error(404, 'Location not found');
		location = candidate;
	}

	resolvedLocations.set(`${language}:${location.id}`, location);
	return finishResolve(location, routePrefix, event);
}

// The geocoder answers an ID it does not know with 400, which is a missing page
// to the visitor. Rate limits and outages keep their status, so a failed lookup
// is not mistaken for a city that does not exist.
function geocodingError(status: number): never {
	if (status === 400 || status === 404) error(404, 'Location not found');
	error(status, `Geocoding request failed (${status})`);
}

function finishResolve(
	location: GeoLocation,
	routePrefix: string,
	event: ResolveLocationOptions['event']
): GeoLocation {
	// trailingSlash is 'always' (see routes/+layout.ts), so the router serves
	// every path with a trailing slash. Match that here or the equality check
	// never holds and the redirect loops forever. The comparison also has to
	// ignore the locale prefix the URL carries, while the redirect keeps it -
	// otherwise every localized URL would bounce back to English.
	// URL.pathname is percent-encoded, including characters in localized names.
	const canonicalPath = new URL(
		`${routePrefix}${encodeURIComponent(buildLocationRoute(location))}/`,
		event.url
	).pathname;
	if (deLocalizeHref(event.url.pathname) !== canonicalPath) {
		// SvelteKit restricts search during prerendering and hash in universal
		// loads. Read the serialized URL and preserve its suffix on a plain URL;
		// prerender requests naturally have no visitor query or fragment.
		const redirectUrl = new URL(event.url.href);
		throw redirect(
			303,
			localizeHref(canonicalPath, { locale: extractLocaleFromUrl(event.url) ?? getLocale() }) +
				redirectUrl.search +
				redirectUrl.hash
		);
	}

	return location;
}
