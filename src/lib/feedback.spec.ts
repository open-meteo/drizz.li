import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { feedbackLinks } from './feedback';

describe('feedback links', () => {
	it('point at issue templates that exist', () => {
		const templates = feedbackLinks
			.map((link) => new URL(link.href).searchParams.get('template'))
			.filter((template) => template !== null);
		expect(templates).toHaveLength(2);
		for (const template of templates) {
			expect(existsSync(`.github/ISSUE_TEMPLATE/${template}`), template).toBe(true);
		}
	});
});
