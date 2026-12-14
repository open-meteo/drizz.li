import { deLocalizeUrl } from '#lib/paraglide/runtime.js';

import type { Reroute } from '@sveltejs/kit/hooks';

/**
 * The locale lives in the URL (`/de/weather/week/`), but the routes on disk are
 * language-neutral. Stripping the prefix here lets one route tree serve every
 * language - on the server, during prerendering and on client-side navigation.
 *
 * SvelteKit's own files pass through here as well, and they are not pages:
 * Paraglide gives every path it handles a trailing slash (see
 * paraglide.config.js), which turns `/_app/env.js` into a path that does not
 * exist. The dev server then answers 404 and the app never starts.
 */
export const reroute: Reroute = (request) => {
	if (request.url.pathname.startsWith('/_app/')) return;
	return deLocalizeUrl(request.url).pathname;
};
