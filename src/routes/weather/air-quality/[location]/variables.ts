import { type AqiBand, EUROPEAN_AQI, US_AQI, aqiBand } from './aqi';

import type { PanelVariable } from '#lib/charts/panels.js';

// The band colours span pale cyan to dark purple, so an index line needs the
// halo to stay visible on either theme.
const banded = (scale: AqiBand[]): PanelVariable['style'] => ({
	segmentColor: (value) => aqiBand(scale, value).color,
	gradientFill: true,
	outline: true
});

/**
 * Everything an air quality chart can hold. Colours are fixed per variable and
 * chosen so the default charts stay apart for red-green colour-blind readers.
 */
export const AIR_QUALITY_VARIABLES: PanelVariable[] = [
	{
		key: 'european_aqi',
		label: 'European AQI',
		color: '#5470c6',
		unit: 'EAQI',
		style: banded(EUROPEAN_AQI)
	},
	{ key: 'us_aqi', label: 'US AQI', color: '#9a60b4', unit: 'USAQI', style: banded(US_AQI) },
	{ key: 'pm10', label: 'PM10', color: '#5470c6' },
	{ key: 'pm2_5', label: 'PM2.5', color: '#ee6666' },
	{ key: 'dust', label: 'Dust', color: '#fac858' },
	{ key: 'ozone', label: 'Ozone', short: 'O₃', color: '#73c0de' },
	{ key: 'nitrogen_dioxide', label: 'NO₂', color: '#fc8452' },
	{ key: 'sulphur_dioxide', label: 'SO₂', color: '#9a60b4' },
	{ key: 'carbon_monoxide', label: 'Carbon monoxide', short: 'CO', color: '#3ba272' },
	// pollen only has data in Europe during the season
	{ key: 'alder_pollen', label: 'Alder pollen', short: 'Alder', color: '#5470c6' },
	{ key: 'birch_pollen', label: 'Birch pollen', short: 'Birch', color: '#ee6666' },
	{ key: 'grass_pollen', label: 'Grass pollen', short: 'Grass', color: '#fac858' },
	{ key: 'mugwort_pollen', label: 'Mugwort pollen', short: 'Mugwort', color: '#9a60b4' },
	{ key: 'olive_pollen', label: 'Olive pollen', short: 'Olive', color: '#73c0de' },
	{ key: 'ragweed_pollen', label: 'Ragweed pollen', short: 'Ragweed', color: '#fc8452' }
];

export const AIR_QUALITY_VARIABLE_BY_KEY = new Map(AIR_QUALITY_VARIABLES.map((v) => [v.key, v]));
