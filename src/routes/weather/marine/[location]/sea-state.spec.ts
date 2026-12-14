import { describe, expect, it } from 'vitest';

import { SEA_STATES, seaState } from './sea-state';

describe('seaState', () => {
	it('puts a shared boundary in the upper class', () => {
		expect(seaState(0.09)).toBe(SEA_STATES[0]);
		expect(seaState(0.1)).toBe(SEA_STATES[1]);
		expect(seaState(1.25)).toBe(SEA_STATES[3]);
		expect(seaState(2.49)).toBe(SEA_STATES[3]);
	});

	it('keeps every height from 6 m up in the top class', () => {
		expect(seaState(6)).toBe(SEA_STATES[6]);
		expect(seaState(15)).toBe(SEA_STATES[6]);
	});
});
