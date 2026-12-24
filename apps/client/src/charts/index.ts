/** Every kind of chart and the function that draws it (docs/charts.md). A new kind is a row in protocol CHART_KINDS, a function and a line here. */

import type { ChartPoints, ChartType } from "@foundation/protocol";
import { band, columns, contours, dotColumns, field, figure, lines, lollipop, needles, streams, surface, waterfall } from "./along";
import { ring, treemap, waffle } from "./parts";
import { heat, radial, sankey, scatter, slope } from "./relate";
import { bullet, funnel, meters, range, timeline } from "./rows";
import type { Scene } from "./scene";

const DRAW: Record<ChartType, (d: ChartPoints, box: { w: number; h: number }) => Scene> = {
  bar: columns,
  stacked: columns,
  dots: dotColumns,
  lollipop,
  waterfall,
  meters,
  bullet,
  range,
  funnel,
  line: lines,
  area: lines,
  step: lines,
  needles,
  field,
  band,
  contours,
  streams,
  surface,
  timeline,
  scatter,
  slope,
  heat,
  radial,
  sankey,
  ring,
  waffle,
  treemap,
  figure,
};
export const chartScene = (d: ChartPoints, box: { w: number; h: number }): Scene => DRAW[d.type](d, box);
export type { Scene, Shape, Stop, Words } from "./scene";
