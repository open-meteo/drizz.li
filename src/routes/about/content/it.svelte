<script lang="ts">
	import ProsePage from '#lib/components/prose-page.svelte';

	import { feedbackLinks } from '#lib/feedback.js';
	import { href } from '#lib/i18n.js';
</script>

<ProsePage title="Informazioni su Drizz.li" subtitle="Un piccolo sito meteo open source.">
	<p>
		Drizz.li fa parte del progetto
		<a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a>. Offre previsioni
		multi-modello, confronti tra modelli, tendenze a 14 giorni, mappe meteo, prospettive stagionali
		e dati storici, senza account, senza pubblicità e senza tracciatori.
	</p>

	<h2>Come funziona</h2>
	<p>
		Tutti i dati provengono dalle API aperte di Open-Meteo, che aggregano i servizi meteorologici
		nazionali (DWD, NOAA, Météo-France, MeteoSwiss e altri). Drizz.li è un sito statico: le
		previsioni vengono scaricate direttamente dal tuo browser e disegnate sul tuo dispositivo.
	</p>
	<p>
		Il sito è open source. Chiunque può leggere il codice, segnalare problemi o contribuire con
		miglioramenti su
		<a href="https://github.com/open-meteo/drizz.li" target="_blank" rel="noopener">GitHub</a>.
	</p>

	<h2>Open-Meteo</h2>
	<p>
		<a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a> è un'API meteo open
		source. Raccoglie le previsioni che oltre 15 servizi meteorologici nazionali pubblicano come dati
		aperti e le offre tramite un'unica interfaccia, gratuita per uso non commerciale e senza chiave API.
		I suoi modelli raggiungono risoluzioni di un chilometro e l'archivio storico risale al 1940.
	</p>
	<p>
		I dati sono rilasciati con licenza <a
			href="https://open-meteo.com/en/licence"
			target="_blank"
			rel="noopener"
		>
			CC BY 4.0
		</a>
		e il codice sorgente dell'API è su
		<a href="https://github.com/open-meteo/open-meteo" target="_blank" rel="noopener">GitHub</a>.
		Drizz.li usa la stessa API pubblica: tutto ciò che vedi qui puoi integrarlo anche nei tuoi
		progetti.
	</p>

	<h2>Feedback</h2>
	<p>
		Hai trovato un bug o ti manca qualcosa? Il posto migliore è GitHub, dove anche altri possono
		seguire e partecipare:
	</p>
	<ul>
		{#each feedbackLinks as link (link.href)}
			<li><a href={link.href} target="_blank" rel="noopener">{link.label()}</a></li>
		{/each}
	</ul>
	<p>
		L'indirizzo per questioni legali e di privacy si trova nelle <a href={href('/legal/imprint')}>
			note legali
		</a>.
	</p>
</ProsePage>
