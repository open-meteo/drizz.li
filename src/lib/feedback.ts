/**
 * Where visitors report problems and ask for features: the project's own
 * GitHub repository. The two forms are the issue templates in
 * .github/ISSUE_TEMPLATE, which label what comes in, so the file names here
 * have to match the ones there.
 */
import * as m from '#lib/paraglide/messages.js';

const REPOSITORY = 'https://github.com/open-meteo/drizz.li';

/** The chooser: both forms and the link to the discussions on one page. */
export const FEEDBACK_URL = `${REPOSITORY}/issues/new/choose`;

export const feedbackLinks = [
	{ href: `${REPOSITORY}/issues/new?template=bug_report.yml`, label: m.feedback_bug },
	{ href: `${REPOSITORY}/issues/new?template=feature_request.yml`, label: m.feedback_feature },
	{ href: `${REPOSITORY}/discussions`, label: m.feedback_discussions }
];
