import type { PanelVariable } from '#lib/charts/panels.js';

// The total sea state leads its chart; its wind-wave and swell parts stay thin.
const lead: PanelVariable['style'] = { width: 2.5, fill: true, fillOpacity: 0.12 };
const part: PanelVariable['style'] = { width: 1.5 };

/**
 * Everything a marine chart can hold. Colours are fixed per variable and
 * chosen so the default charts stay apart for red-green colour-blind readers.
 */
export const MARINE_VARIABLES: PanelVariable[] = [
	{ key: 'wave_height', label: 'Wave height', short: 'Waves', color: '#5470c6', style: lead },
	{
		key: 'wind_wave_height',
		label: 'Wind wave height',
		short: 'Wind waves',
		color: '#3ba272',
		style: part
	},
	{
		key: 'swell_wave_height',
		label: 'Swell height',
		short: 'Swell',
		color: '#fac858',
		style: part
	},
	{ key: 'wave_period', label: 'Wave period', short: 'Period', color: '#9a60b4', style: lead },
	{
		key: 'wind_wave_period',
		label: 'Wind wave period',
		short: 'Wind waves',
		color: '#fc8452',
		style: part
	},
	{
		key: 'swell_wave_period',
		label: 'Swell period',
		short: 'Swell',
		color: '#73c0de',
		style: part
	},
	{
		key: 'sea_surface_temperature',
		label: 'Sea temperature',
		color: '#ee6666',
		floating: true,
		style: lead
	},
	{ key: 'ocean_current_velocity', label: 'Current', color: '#ea7ccc', style: lead }
];

export const MARINE_VARIABLE_BY_KEY = new Map(MARINE_VARIABLES.map((v) => [v.key, v]));
