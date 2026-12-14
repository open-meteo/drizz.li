<script lang="ts">
	import ProsePage from '#lib/components/prose-page.svelte';

	import { feedbackLinks } from '#lib/feedback.js';
	import { href } from '#lib/i18n.js';
</script>

<ProsePage title="Sobre Drizz.li" subtitle="Un pequeño sitio meteorológico de código abierto.">
	<p>
		Drizz.li forma parte del proyecto
		<a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a>. Muestra
		pronósticos de varios modelos, comparaciones entre modelos, previsiones a 14 días, mapas
		meteorológicos, perspectivas estacionales y datos históricos, sin cuentas, sin anuncios y sin
		rastreadores.
	</p>

	<h2>Cómo funciona</h2>
	<p>
		Todos los datos proceden de las API de datos abiertos de Open-Meteo, que agregan los servicios
		meteorológicos nacionales (DWD, NOAA, Météo-France, MeteoSwiss y más). Drizz.li es un sitio
		estático: tu navegador descarga los pronósticos directamente y los representa en tu dispositivo.
	</p>
	<p>
		El sitio es de código abierto. Cualquiera puede leer el código, informar de errores o contribuir
		con mejoras en
		<a href="https://github.com/open-meteo/drizz.li" target="_blank" rel="noopener">GitHub</a>.
	</p>

	<h2>Open-Meteo</h2>
	<p>
		<a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a> es una API meteorológica
		de código abierto. Reúne los pronósticos que más de 15 servicios meteorológicos nacionales publican
		como datos abiertos y los ofrece a través de una única interfaz, gratuita para uso no comercial y
		sin clave de API. Sus modelos alcanzan resoluciones de un kilómetro y su archivo histórico se remonta
		a 1940.
	</p>
	<p>
		Los datos se publican con licencia <a
			href="https://open-meteo.com/en/licence"
			target="_blank"
			rel="noopener"
		>
			CC BY 4.0
		</a>
		y el código fuente de la API está en
		<a href="https://github.com/open-meteo/open-meteo" target="_blank" rel="noopener">GitHub</a>.
		Drizz.li usa esa misma API pública: todo lo que ves aquí también puedes integrarlo en tus
		propios proyectos.
	</p>

	<h2>Comentarios</h2>
	<p>
		¿Has encontrado un error o echas algo en falta? Lo mejor es GitHub, donde otras personas pueden
		seguirlo y participar:
	</p>
	<ul>
		{#each feedbackLinks as link (link.href)}
			<li><a href={link.href} target="_blank" rel="noopener">{link.label()}</a></li>
		{/each}
	</ul>
	<p>
		La dirección para asuntos legales y de privacidad está en el <a href={href('/legal/imprint')}>
			aviso legal
		</a>.
	</p>
</ProsePage>
