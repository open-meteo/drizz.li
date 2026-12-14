/**
 * Legend Swatches
 *
 * The mark that stands for a series in a legend. It follows what the series
 * looks like in the plot: two series sharing a colour (wind speed and its
 * dashed gusts) stay apart, and a line coloured by its values is not reduced
 * to one colour that appears nowhere in the chart.
 */
import type { ChartSeries } from './CanvasChart.svelte';

export type SeriesSwatch =
	| { kind: 'dot'; color: string }
	| { kind: 'dash'; color: string }
	/** The colours a value-coloured series spans, lowest value first. */
	| { kind: 'scale'; from: string; to: string };

export function seriesSwatch(series: ChartSeries): SeriesSwatch {
	if (series.segmentColor) {
		let low = -1;
		let high = -1;
		for (let i = 0; i < series.data.length; i++) {
			const value = series.data[i];
			if (value == null || !Number.isFinite(value)) continue;
			if (low < 0 || value < series.data[low]!) low = i;
			if (high < 0 || value > series.data[high]!) high = i;
		}
		if (low >= 0) {
			return {
				kind: 'scale',
				from: series.segmentColor(series.data[low]!, low),
				to: series.segmentColor(series.data[high]!, high)
			};
		}
	}
	return { kind: series.dashed ? 'dash' : 'dot', color: series.color };
}
