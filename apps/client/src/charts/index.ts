/** Every kind of chart and the function that draws it (docs/charts.md). A new kind is a row in protocol CHART_KINDS, a function and a line here. */

import { chartRoom, type ChartPoints, type ChartType } from "@foundation/protocol";
import { fontIn, type ChartBox } from "../panels/chartLayout";
import { band, columns, contours, dotColumns, field, figure, lines, lollipop, needles, streams, surface, waterfall } from "./along";
import { ring, treemap, waffle } from "./parts";
import { process } from "./process";
import { heat, radial, sankey, scatter, slope } from "./relate";
import { bullet, funnel, meters, range, timeline } from "./rows";
import type { Scene } from "./scene";

const DRAW: Record<ChartType, (d: ChartPoints, box: ChartBox) => Scene> = {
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
  process,
  ring,
  waffle,
  treemap,
  figure,
};
/** how far past the room its points deserve a drawing may still grow */
const STRETCH = 1.2;
/** the drawing, held to the room its points deserve: a few values in a wide card stand close together, not far apart */
export function chartScene(d: ChartPoints, box: { w: number; h: number }): Scene {
  const font = fontIn(box);
  const room = chartRoom(d);
  if (!room.holds) return DRAW[d.type](d, box);
  const held = { w: Math.min(box.w, room.w * font * STRETCH), h: Math.min(box.h, room.h * font * STRETCH), font };
  const s = DRAW[d.type](d, held);
  return { ...s, w: Math.max(s.w, box.w), h: Math.max(s.h, box.h) };
}
export type { Scene, Shape, Stop, Words } from "./scene";
