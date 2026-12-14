<script lang="ts">
	import ProsePage from '#lib/components/prose-page.svelte';

	import { feedbackLinks } from '#lib/feedback.js';
	import { href } from '#lib/i18n.js';
</script>

<ProsePage title="À propos de Drizz.li" subtitle="Un petit site météo open source.">
	<p>
		Drizz.li fait partie du projet
		<a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a>. Il propose des
		prévisions multi-modèles, des comparaisons de modèles, des tendances à 14 jours, des cartes
		météo, un aperçu saisonnier et des données historiques, sans compte, sans publicité et sans
		traceurs.
	</p>

	<h2>Comment ça marche</h2>
	<p>
		Toutes les données proviennent des API ouvertes d'Open-Meteo, qui agrègent les services
		météorologiques nationaux (DWD, NOAA, Météo-France, MeteoSwiss et d'autres). Drizz.li est un
		site statique : les prévisions sont récupérées directement par votre navigateur et affichées sur
		votre appareil.
	</p>
	<p>
		Le site est open source. Chacun peut lire le code, signaler un problème ou proposer des
		améliorations sur
		<a href="https://github.com/open-meteo/drizz.li" target="_blank" rel="noopener">GitHub</a>.
	</p>

	<h2>Open-Meteo</h2>
	<p>
		<a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a> est une API météo open
		source. Elle rassemble les prévisions que plus de 15 services météorologiques nationaux publient en
		données ouvertes et les propose via une interface unique, gratuite pour un usage non commercial et
		sans clé d'API. Ses modèles atteignent une résolution d'un kilomètre et ses archives remontent à 1940.
	</p>
	<p>
		Les données sont sous licence <a
			href="https://open-meteo.com/en/licence"
			target="_blank"
			rel="noopener"
		>
			CC BY 4.0
		</a>
		et le code source de l'API est sur
		<a href="https://github.com/open-meteo/open-meteo" target="_blank" rel="noopener">GitHub</a>.
		Drizz.li utilise cette même API publique : tout ce que vous voyez ici, vous pouvez aussi
		l'intégrer à vos propres projets.
	</p>

	<h2>Vos retours</h2>
	<p>
		Un bug à signaler ou une idée à proposer ? Le mieux est de passer par GitHub, où d'autres
		peuvent suivre et participer :
	</p>
	<ul>
		{#each feedbackLinks as link (link.href)}
			<li><a href={link.href} target="_blank" rel="noopener">{link.label()}</a></li>
		{/each}
	</ul>
	<p>
		L'adresse pour les questions juridiques et de protection des données figure dans les <a
			href={href('/legal/imprint')}
		>
			mentions légales
		</a>.
	</p>
</ProsePage>
