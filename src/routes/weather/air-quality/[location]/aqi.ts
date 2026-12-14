import * as m from '#lib/paraglide/messages.js';

export interface AqiBand {
	/** Lower bound of the band, inclusive. */
	from: number;
	/** Upper bound; nominal for the open-ended top band, where it only sizes the meter. */
	to: number;
	color: string;
	label: () => string;
}

/**
 * The European index as the API reports it: 20 index points per class, with
 * everything above 100 extremely poor. Colours are the EEA's own.
 */
export const EUROPEAN_AQI: AqiBand[] = [
	{ from: 0, to: 20, color: '#50f0e6', label: m.aqi_eu_good },
	{ from: 20, to: 40, color: '#50ccaa', label: m.aqi_eu_fair },
	{ from: 40, to: 60, color: '#f0e641', label: m.aqi_eu_moderate },
	{ from: 60, to: 80, color: '#ff5050', label: m.aqi_eu_poor },
	{ from: 80, to: 100, color: '#960032', label: m.aqi_eu_very_poor },
	{ from: 100, to: 120, color: '#7d2181', label: m.aqi_eu_extremely_poor }
];

/** The US EPA index and its colours. */
export const US_AQI: AqiBand[] = [
	{ from: 0, to: 50, color: '#00e400', label: m.aqi_us_good },
	{ from: 50, to: 100, color: '#ffff00', label: m.aqi_us_moderate },
	{ from: 100, to: 150, color: '#ff7e00', label: m.aqi_us_sensitive },
	{ from: 150, to: 200, color: '#ff0000', label: m.aqi_us_unhealthy },
	{ from: 200, to: 300, color: '#8f3f97', label: m.aqi_us_very_unhealthy },
	{ from: 300, to: 500, color: '#7e0023', label: m.aqi_us_hazardous }
];

/** The band an index value falls in; values past either end take the nearest band. */
export function aqiBand(scale: AqiBand[], value: number): AqiBand {
	for (let i = scale.length - 1; i > 0; i--) {
		if (value >= scale[i].from) return scale[i];
	}
	return scale[0];
}

/**
 * Where a value sits on a meter that draws every band equally wide, as a 0-1
 * fraction. The bands differ in width (the US scale ends on a 200 point band),
 * so a linear axis would squeeze the classes most readings fall in.
 */
export function aqiPosition(scale: AqiBand[], value: number): number {
	const band = aqiBand(scale, value);
	const within = (value - band.from) / (band.to - band.from);
	return (scale.indexOf(band) + Math.min(Math.max(within, 0), 1)) / scale.length;
}
