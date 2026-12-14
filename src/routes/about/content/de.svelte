<script lang="ts">
	import ProsePage from '#lib/components/prose-page.svelte';

	import { feedbackLinks } from '#lib/feedback.js';
	import { href } from '#lib/i18n.js';
</script>

<ProsePage title="Über Drizz.li" subtitle="Eine kleine, quelloffene Wetterseite.">
	<p>
		Drizz.li ist Teil des Projekts
		<a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a>. Die Seite zeigt
		Vorhersagen mehrerer Modelle, Modellvergleiche, 14-Tage-Aussichten, Wetterkarten, saisonale
		Aussichten und historisches Wetter - ohne Konten, Werbung oder Tracker.
	</p>

	<h2>So funktioniert es</h2>
	<p>
		Alle Wetterdaten stammen aus den Open-Data-Schnittstellen von Open-Meteo, die nationale
		Wetterdienste bündeln (DWD, NOAA, Météo-France, MeteoSchweiz und weitere). Drizz.li ist eine
		statische Seite: Die Vorhersagen werden direkt von Ihrem Browser abgerufen und auf Ihrem Gerät
		dargestellt.
	</p>
	<p>
		Die Seite ist quelloffen. Jede und jeder kann den Code lesen, Fehler melden oder Verbesserungen
		auf
		<a href="https://github.com/open-meteo/drizz.li" target="_blank" rel="noopener">GitHub</a>
		beitragen.
	</p>

	<h2>Open-Meteo</h2>
	<p>
		<a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a> ist eine quelloffene
		Wetter-API. Sie sammelt die Vorhersagen, die mehr als 15 nationale Wetterdienste als offene Daten
		veröffentlichen, und stellt sie über eine einzige Schnittstelle bereit: kostenlos für nicht kommerzielle
		Nutzung und ohne API-Schlüssel. Die Wettermodelle erreichen Auflösungen von einem Kilometer, das historische
		Archiv reicht bis 1940 zurück.
	</p>
	<p>
		Die Daten stehen unter der Lizenz <a
			href="https://open-meteo.com/en/licence"
			target="_blank"
			rel="noopener"
		>
			CC BY 4.0
		</a>, der Quellcode der API liegt auf
		<a href="https://github.com/open-meteo/open-meteo" target="_blank" rel="noopener">GitHub</a>.
		Drizz.li nutzt genau diese öffentliche API: Alles, was Sie hier sehen, können Sie auch in eigene
		Projekte einbauen.
	</p>

	<h2>Feedback</h2>
	<p>
		Einen Fehler gefunden oder fehlt etwas? Am besten eignet sich GitHub, dort können andere
		mitlesen und mitdiskutieren:
	</p>
	<ul>
		{#each feedbackLinks as link (link.href)}
			<li><a href={link.href} target="_blank" rel="noopener">{link.label()}</a></li>
		{/each}
	</ul>
	<p>
		Die Anschrift für rechtliche Anliegen und Fragen zum Datenschutz steht im <a
			href={href('/legal/imprint')}
		>
			Impressum
		</a>.
	</p>
</ProsePage>
