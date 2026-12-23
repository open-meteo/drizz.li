/** Every lead time the API keeps, in days before each hour. */
export const LEAD_DAYS = [1, 2, 3, 4, 5, 6, 7];

/**
 * Lead times shown until the visitor picks their own: the day before, the far
 * end of the range and one in between, so the chart opens on three lines
 * rather than on all seven.
 */
export const DEFAULT_LEAD_DAYS = [1, 3, 7];

/**
 * One colour per lead time, which it keeps whatever else is selected. Seven
 * hues cannot all stay apart from each other, so the order is chosen for the
 * pairs most often seen together: lead times next to each other, and the three
 * of the default selection. Those hold up under red-green colour blindness on
 * both the light and the dark card.
 */
export const LEAD_COLORS: Record<number, string> = {
	1: '#338ced',
	2: '#0aac23',
	3: '#e24d8b',
	4: '#9887ef',
	5: '#e76624',
	6: '#00a888',
	7: '#d28e05'
};

/**
 * The lead times named in a `days` URL parameter, or the default selection
 * when it names none: the page always compares against at least one.
 */
export function parseLeadDays(param: string | null): number[] {
	const requested = new Set((param ?? '').split(',').map(Number));
	const days = LEAD_DAYS.filter((day) => requested.has(day));
	return days.length > 0 ? days : DEFAULT_LEAD_DAYS;
}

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

/**
 * Index ranges `[start, end)` of the hours of each calendar day, by the offset
 * the API laid its days out with.
 */
export function dayRanges(
	timestamps: number[],
	utcOffsetSeconds: number
): { start: number; end: number }[] {
	const ranges: { start: number; end: number }[] = [];
	let current = NaN;
	timestamps.forEach((timestamp, i) => {
		const day = Math.floor((timestamp + utcOffsetSeconds * 1000) / DAY_MS);
		if (day !== current) {
			ranges.push({ start: i, end: i });
			current = day;
		}
		ranges[ranges.length - 1].end = i + 1;
	});
	return ranges;
}

/**
 * One figure for a day: its highest value or its total. Null as soon as one
 * hour is missing, because the maximum or the sum of half a day would stand
 * next to those of whole days as if it were comparable.
 */
export function dailyValue(
	values: (number | null)[],
	range: { start: number; end: number },
	aggregate: 'max' | 'sum'
): number | null {
	let result = aggregate === 'max' ? -Infinity : 0;
	for (let i = range.start; i < range.end; i++) {
		const value = values[i];
		if (value == null) return null;
		result = aggregate === 'max' ? Math.max(result, value) : result + value;
	}
	return range.end > range.start ? result : null;
}

/**
 * How far a lead time was off on average: the mean absolute difference from
 * the latest run over the hours that have passed (timestamps and `now` in
 * milliseconds). Only for those hours is the latest run close to what really
 * happened; further ahead it is itself a forecast that will still change.
 */
export function meanPastDifference(
	lead: (number | null)[],
	latest: (number | null)[],
	timestamps: number[],
	now: number
): number | null {
	let total = 0;
	let count = 0;
	for (let i = 0; i < timestamps.length && timestamps[i] <= now; i++) {
		const a = lead[i];
		const b = latest[i];
		if (a == null || b == null) continue;
		total += Math.abs(a - b);
		count++;
	}
	return count > 0 ? total / count : null;
}
