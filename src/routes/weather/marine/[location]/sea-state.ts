import * as m from '#lib/paraglide/messages.js';

export interface SeaState {
	/** Lowest significant wave height of the class, in metres. */
	from: number;
	/** A `--sea-*` step; the page defines the ramp for either theme. */
	color: string;
	label: () => string;
}

/**
 * The WMO sea state code by significant wave height, with its two calm classes
 * merged and everything from 6 m up in the top one: seven steps is what one hue
 * can keep apart.
 */
export const SEA_STATES: SeaState[] = [
	{ from: 0, color: 'var(--sea-1)', label: m.sea_state_calm },
	{ from: 0.1, color: 'var(--sea-2)', label: m.sea_state_smooth },
	{ from: 0.5, color: 'var(--sea-3)', label: m.sea_state_slight },
	{ from: 1.25, color: 'var(--sea-4)', label: m.sea_state_moderate },
	{ from: 2.5, color: 'var(--sea-5)', label: m.sea_state_rough },
	{ from: 4, color: 'var(--sea-6)', label: m.sea_state_very_rough },
	{ from: 6, color: 'var(--sea-7)', label: m.sea_state_high }
];

/** The sea state a significant wave height (m) falls in. */
export function seaState(height: number): SeaState {
	for (let i = SEA_STATES.length - 1; i > 0; i--) {
		if (height >= SEA_STATES[i].from) return SEA_STATES[i];
	}
	return SEA_STATES[0];
}
