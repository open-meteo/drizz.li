<script lang="ts">
	import ProsePage from '#lib/components/prose-page.svelte';

	import { feedbackLinks } from '#lib/feedback.js';
	import { href } from '#lib/i18n.js';
</script>

<ProsePage title="About Drizz.li" subtitle="A small, open-source weather site.">
	<p>
		Drizz.li is part of the
		<a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a> project. It shows multi-model
		forecasts, model comparisons, 14-day outlooks, weather maps, seasonal outlooks and historical weather
		- without accounts, ads or trackers.
	</p>

	<h2>How it works</h2>
	<p>
		All weather data comes from the open-data APIs of Open-Meteo, which aggregate national weather
		services (DWD, NOAA, Météo-France, MeteoSwiss and more). Drizz.li is a static site: forecasts
		are fetched directly by your browser and rendered on your device.
	</p>
	<p>
		The site is open source. Anyone can read the code, report issues or contribute improvements on
		<a href="https://github.com/open-meteo/drizz.li" target="_blank" rel="noopener">GitHub</a>.
	</p>

	<h2>Open-Meteo</h2>
	<p>
		<a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a> is an open-source weather
		API. It gathers the forecasts that more than 15 national weather services publish as open data and
		offers them through a single interface, free for non-commercial use and without an API key. Its weather
		models reach resolutions of one kilometre, and its historical archive goes back to 1940.
	</p>
	<p>
		The data is licensed under <a
			href="https://open-meteo.com/en/licence"
			target="_blank"
			rel="noopener"
		>
			CC BY 4.0
		</a>
		and the source code of the API is on
		<a href="https://github.com/open-meteo/open-meteo" target="_blank" rel="noopener">GitHub</a>.
		Drizz.li uses that same public API: everything you see here, you can also build into your own
		projects.
	</p>

	<h2>Feedback</h2>
	<p>
		Found a bug or missing something? GitHub is the best place for it, where others can follow along
		and join in:
	</p>
	<ul>
		{#each feedbackLinks as link (link.href)}
			<li><a href={link.href} target="_blank" rel="noopener">{link.label()}</a></li>
		{/each}
	</ul>
	<p>
		The address for legal and privacy matters is in the <a href={href('/legal/imprint')}>
			imprint
		</a>.
	</p>
</ProsePage>
