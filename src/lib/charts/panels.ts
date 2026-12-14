/**
 * Chart Panels
 *
 * Turns the variable keys of one customisable chart into its series and axes,
 * for pages whose data arrives as plain hourly series keyed by API variable.
 */
import type { ChartSeries } from './CanvasChart.svelte';

/** A variable a customisable chart can hold. */
export interface PanelVariable {
	/** API variable name, which is also the key a chart layout stores. */
	key: string;
	label: string;
	/** Shorter name for titles on narrow screens. */
	short?: string;
	color: string;
	/** Axis unit, where the API's own is not one to print. */
	unit?: string;
	/** Scale the axis from the data instead of from zero (temperatures). */
	floating?: boolean;
	/** Whatever else the series should carry: fills, widths, value colouring. */
	style?: Partial<ChartSeries>;
}

export interface PanelDef {
	title: string;
	titleShort: string;
	/** Keys of the variables that made it into the chart, in series order. */
	keys: string[];
	series: ChartSeries[];
	unit: string;
	unitRight?: string;
	/** Whether the left axis starts at zero. */
	zeroBaseLeft: boolean;
	/** The same for the right axis, when there is one. */
	zeroBaseRight: boolean;
}

/**
 * Builds the chart of one panel, or null when none of its variables has data
 * (pollen outside Europe, a wave model without currents). The first variable's
 * unit owns the left axis; the first differing unit gets the right one.
 */
export function buildPanel(
	keys: string[],
	variables: Map<string, PanelVariable>,
	data: Record<string, { values: number[]; unit: string } | undefined>
): PanelDef | null {
	const used: { def: PanelVariable; unit: string; values: (number | null)[] }[] = [];
	for (const key of keys) {
		const def = variables.get(key);
		const hourly = data[key];
		if (!def || !hourly) continue;
		// NaN marks hours the source does not cover; null breaks the line there
		// instead of plotting a bogus zero
		const values = hourly.values.map((v) => (Number.isFinite(v) ? v : null));
		if (!values.some((v) => v != null)) continue;
		used.push({ def, unit: def.unit ?? hourly.unit, values });
	}
	if (used.length === 0) return null;

	const unit = used[0].unit;
	const right = used.find((entry) => entry.unit !== unit);
	return {
		title: used.map(({ def }) => def.label).join(' · '),
		titleShort: used.map(({ def }) => def.short ?? def.label).join(' · '),
		keys: used.map(({ def }) => def.key),
		series: used.map(({ def, unit: own, values }) => ({
			name: def.label,
			shortName: def.short,
			type: 'line',
			color: def.color,
			data: values,
			axis: own === unit ? 'left' : 'right',
			format: (v) => `${v.toFixed(1)} ${own}`.trim(),
			...def.style
		})),
		unit,
		unitRight: right?.unit,
		zeroBaseLeft: !used[0].def.floating,
		zeroBaseRight: !right?.def.floating
	};
}
