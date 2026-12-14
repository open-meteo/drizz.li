import { describe, expect, it } from 'vitest';

import { reroute } from './hooks';

const route = (path: string) =>
	reroute({ url: new URL(path, 'https://drizz.li'), fetch: globalThis.fetch });

describe('reroute', () => {
	it('strips the locale from a page and keeps its trailing slash', () => {
		expect(route('/de/weather/week/berlin/')).toBe('/weather/week/berlin/');
		expect(route('/en/')).toBe('/');
	});

	it("leaves SvelteKit's own files where they are", () => {
		expect(route('/_app/env.js')).toBeUndefined();
		expect(route('/_app/version.json')).toBeUndefined();
	});
});
