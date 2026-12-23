import { resolveLocationFromRoute } from '#lib/utils/location.js';

import type { PageLoad } from './$types';

export const load: PageLoad = async (event) => {
	const location = await resolveLocationFromRoute({
		urlLocation: event.params.location,
		routePrefix: '/weather/previous-runs/',
		event
	});

	return { location };
};
