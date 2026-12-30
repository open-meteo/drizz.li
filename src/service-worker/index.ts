import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';

const worker = globalThis as unknown as ServiceWorkerGlobalScope;
const SHELL_CACHE_PREFIX = 'drizzli-shell-';
const PAGE_CACHE_PREFIX = 'drizzli-pages-';
const SHELL_CACHE = `${SHELL_CACHE_PREFIX}${version}`;
const PAGE_CACHE = `${PAGE_CACHE_PREFIX}${version}`;
const PAGE_CACHE_LIMIT = 100;
const RUNTIME_CACHE = 'drizzli-runtime-v1';
const WEATHER_CACHE = 'drizzli-weather-v1';
// Shared by weather views, model selections, locations, and geocoding requests.
const WEATHER_CACHE_LIMIT = 100;
const HISTORY_CACHE = 'drizzli-history-v1';
const HISTORY_CACHE_LIMIT = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY_MAX_AGE = 30 * DAY_MS;
const CACHED_AT = 'x-drizzli-cached-at';

// Keep recent ranges network-first; fixed older ranges can be reused for a month.
function isHistoricalRange(url: URL): boolean {
	if (url.hostname !== 'archive-api.open-meteo.com' || url.pathname !== '/v1/archive') return false;
	const start = url.searchParams.get('start_date') ?? '';
	const end = url.searchParams.get('end_date') ?? '';
	const validDate = (value: string) => {
		const time = Date.parse(value);
		return (
			/^\d{4}-\d{2}-\d{2}$/.test(value) &&
			Number.isFinite(time) &&
			new Date(time).toISOString().slice(0, 10) === value
		);
	};
	return (
		validDate(start) &&
		validDate(end) &&
		start <= end &&
		Date.parse(end) + DAY_MS <= Date.now() - 7 * DAY_MS
	);
}

const SPA_FALLBACK = '/404.html';

const CRITICAL_FILES = new Set([
	'/app.webmanifest',
	'/favicon.svg',
	'/icons/icon-180.png',
	'/icons/icon-192.png',
	'/icons/icon-512.png',
	'/icons/icon-maskable-512.png'
]);
// Manifest paths are relative; cache keys and request pathnames are root-relative.
const normalizePath = ({ path }: { path: string }) => (path.startsWith('/') ? path : `/${path}`);
const SHELL = [
	...immutable.map(normalizePath),
	...assets.map(normalizePath).filter((file) => CRITICAL_FILES.has(file))
];
const SHELL_PATHS = new Set(SHELL);
const WEATHER_HOSTS = new Set([
	'api.open-meteo.com',
	'ensemble-api.open-meteo.com',
	'archive-api.open-meteo.com',
	'seasonal-api.open-meteo.com',
	'air-quality-api.open-meteo.com',
	'marine-api.open-meteo.com',
	'previous-runs-api.open-meteo.com',
	'geocoding-api.open-meteo.com'
]);

// The host answers /404.html with a redirect to /404, and a response that
// arrived through a redirect cannot answer a navigation: the browser refuses
// it. The fallback is therefore stored as a copy without that history.
async function fetchFallback(): Promise<Response> {
	const response = await fetch(SPA_FALLBACK);
	if (!response.ok) throw new Error(`Fallback request failed (${response.status})`);
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers: response.headers
	});
}

async function trimCache(name: string, maximum: number): Promise<void> {
	const cache = await caches.open(name);
	const keys = await cache.keys();
	await Promise.all(
		keys.slice(0, Math.max(0, keys.length - maximum)).map((key) => cache.delete(key))
	);
}

worker.addEventListener('install', (event) => {
	// Activate as soon as the shell is cached instead of waiting for every tab
	// to close. Shell files are matched by path, so a page still running the
	// previous build simply gets its remaining chunks from the network; if one
	// is gone after a deploy, SvelteKit already reloads the page. New builds
	// are announced through the version poll (see app-status.svelte),
	// so the worker has no update prompt of its own.
	void worker.skipWaiting();
	// The static adapter generates the fallback and app shell only at build time.
	if (import.meta.env.DEV) return;
	event.waitUntil(
		caches.open(SHELL_CACHE).then(async (cache) => {
			await cache.addAll(SHELL);
			// SvelteKit's generated 404 document boots the SPA without redirecting away
			// from the requested location route.
			await cache.put(SPA_FALLBACK, await fetchFallback());
		})
	);
});

worker.addEventListener('activate', (event) => {
	if (import.meta.env.DEV) {
		event.waitUntil(worker.clients.claim());
		return;
	}
	event.waitUntil(
		(async () => {
			const names = await caches.keys();
			await Promise.all(
				names
					.filter(
						(name) =>
							(name.startsWith(SHELL_CACHE_PREFIX) && name !== SHELL_CACHE) ||
							(name.startsWith(PAGE_CACHE_PREFIX) && name !== PAGE_CACHE)
					)
					.map((name) => caches.delete(name))
			);
			await worker.clients.claim();
		})()
	);
});

worker.addEventListener('fetch', (event) => {
	// Let Vite serve fresh modules and assets during development.
	if (import.meta.env.DEV) return;
	const request = event.request;
	if (request.method !== 'GET') return;

	const url = new URL(request.url);

	if (WEATHER_HOSTS.has(url.hostname)) {
		event.respondWith(
			(async () => {
				const historical = isHistoricalRange(url);
				const cacheName = historical ? HISTORY_CACHE : WEATHER_CACHE;
				const cache = await caches.open(cacheName);
				if (historical) {
					const cached = await cache.match(request);
					const cachedAt = Number(cached?.headers.get(CACHED_AT));
					const age = Date.now() - cachedAt;
					if (cached && cachedAt > 0 && age >= 0 && age < HISTORY_MAX_AGE) return cached;
				}
				try {
					const response = await fetch(request);
					if (response.ok) {
						const copy = response.clone();
						const headers = new Headers(copy.headers);
						if (historical) headers.set(CACHED_AT, String(Date.now()));
						const stored = historical
							? new Response(copy.body, {
									status: copy.status,
									statusText: copy.statusText,
									headers
								})
							: copy;
						event.waitUntil(
							cache
								.put(request, stored)
								.then(() =>
									trimCache(cacheName, historical ? HISTORY_CACHE_LIMIT : WEATHER_CACHE_LIMIT)
								)
								.catch(() => {})
						);
					}
					return response;
				} catch (error) {
					const cached = await cache.match(request);
					if (cached) return cached;
					throw error;
				}
			})()
		);
		return;
	}

	if (url.origin !== worker.location.origin) return;

	if (SHELL_PATHS.has(url.pathname)) {
		event.respondWith(
			caches.open(SHELL_CACHE).then(async (cache) => (await cache.match(request)) ?? fetch(request))
		);
		return;
	}

	if (request.mode === 'navigate') {
		event.respondWith(
			(async () => {
				const cache = await caches.open(PAGE_CACHE);
				try {
					const response = await fetch(request);
					if (response.ok) {
						event.waitUntil(
							cache
								.put(request, response.clone())
								.then(() => trimCache(PAGE_CACHE, PAGE_CACHE_LIMIT))
								.catch(() => {})
						);
					}
					return response;
				} catch (error) {
					const cached = await cache.match(request);
					if (cached) return cached;
					const fallback = await (await caches.open(SHELL_CACHE)).match(SPA_FALLBACK);
					if (fallback) return fallback;
					throw error;
				}
			})()
		);
		return;
	}

	if (url.pathname.startsWith('/images/') || url.pathname.startsWith('/data/')) {
		const cachePromise = caches.open(RUNTIME_CACHE);
		const refresh = cachePromise.then(async (cache) => {
			const response = await fetch(request);
			if (response.ok) {
				await cache
					.put(request, response.clone())
					.then(() => trimCache(RUNTIME_CACHE, 160))
					.catch(() => {});
			}
			return response;
		});
		// Keep the whole refresh alive even when a cached response is returned.
		// Offline refresh failures are harmless on a hit; a miss still rejects
		// the response promise so the browser reports the failed request.
		event.waitUntil(refresh.catch(() => {}));
		event.respondWith(cachePromise.then(async (cache) => (await cache.match(request)) ?? refresh));
	}
});
