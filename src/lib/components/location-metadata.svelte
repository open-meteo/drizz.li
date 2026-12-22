<script lang="ts">
	import { buildLocationRoute, hasLanguageNeutralRoute } from '#lib/utils/location.js';

	import * as m from '#lib/paraglide/messages.js';
	import { locales, localizeHref } from '#lib/paraglide/runtime.js';

	import type { GeoLocation } from '#lib/stores/settings.js';

	let {
		location,
		view
	}: {
		location: GeoLocation;
		view: 'week' | 'compare' | 'previous-runs' | '14-day' | 'seasonal' | 'historical';
	} = $props();

	let locationName = $derived([location.name, location.country_code].filter(Boolean).join(', '));
	let isCoordinateLocation = $derived(location.feature_code === 'COORD' || !location.id);
	let viewTitle = $derived(
		{
			week: m.page_week_subtitle,
			compare: m.page_compare_subtitle,
			'previous-runs': m.page_previous_runs_subtitle,
			'14-day': m.page_14day_subtitle,
			seasonal: m.page_seasonal_subtitle,
			historical: m.page_historical_subtitle
		}[view]()
	);
	let description = $derived(
		{
			week: m.seo_week_description,
			compare: m.seo_compare_description,
			'previous-runs': m.seo_previous_runs_description,
			'14-day': m.seo_14day_description,
			seasonal: m.seo_seasonal_description,
			historical: m.seo_historical_description
		}[view]({ location: locationName })
	);
	// Build from the resolved location so aliases, query options, and fragments
	// all point at the same location page, with its language and trailing slash.
	let locationPath = $derived(
		`/weather/${view}/${encodeURIComponent(buildLocationRoute(location))}/`
	);
	let canonical = $derived(new URL(localizeHref(locationPath), 'https://drizz.li').href);
	// Translations are only listed for a city whose URL is the same in every
	// language. Any other URL carries the city's name in the page's language, and
	// what it is called in the others is not known here; a guess would redirect.
	let alternates = $derived(
		hasLanguageNeutralRoute(location)
			? locales.map((locale) => ({
					locale,
					href: new URL(localizeHref(locationPath, { locale }), 'https://drizz.li').href
				}))
			: []
	);
</script>

<svelte:head>
	<title>{m.seo_location_title({ view: viewTitle, location: locationName })}</title>
	<meta name="description" content={description} />
	{#if isCoordinateLocation}
		<meta name="robots" content="noindex" />
	{:else}
		<link rel="canonical" href={canonical} />
		{#each alternates as { locale, href } (locale)}
			<link rel="alternate" hreflang={locale} {href} />
		{/each}
	{/if}
</svelte:head>
