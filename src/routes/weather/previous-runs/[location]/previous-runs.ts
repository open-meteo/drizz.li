/** Lead times drawn next to the current forecast, in days before each hour. */
export const PREVIOUS_DAYS = [1, 3, 7];

const DAY_MS = 86_400_000;

/**
 * The values of one lead time, ready to plot (timestamps and `now` in
 * milliseconds). NaN marks hours the model's runs do not reach, and null
 * breaks the line there.
 *
 * So does every hour the lead time has no run for yet: the forecast made three
 * days before an hour that is five days away is only issued the day after
 * tomorrow. The API answers with the latest run for those hours, which would
 * draw the current forecast once more under another name.
 */
export function leadValues(
	values: number[],
	timestamps: number[],
	day: number,
	now: number
): (number | null)[] {
	const lastIssued = now + day * DAY_MS;
	return values.map((value, i) =>
		Number.isFinite(value) && (day === 0 || timestamps[i] <= lastIssued) ? value : null
	);
}
