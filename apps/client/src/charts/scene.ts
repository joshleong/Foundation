/**
 * A chart as a drawing: what every kind of chart hands back, and all that ChartFace knows how to put on the page
 * (2026-12-23; docs/charts.md). A kind is a pure function from the chart's points and a box in px to a Scene, so the live
 * card, the grid as it was, the design page and the tests draw the same thing, and a new kind is one function.
 *
 * The language every kind keeps:
 *  - ink on the card, and one accent for the thing the chart is about (`tone: 5`, --chart-5);
 *  - solid is measured or booked, fine upright lines are projected, dots are simulated: `texture` draws all three;
 *  - guides are dotted, the foot of a plot is a ruler; nothing has a box round it;
 *  - many small marks are one path (`dots`), so a chart of two thousand dots is a few elements.
 */

import type { ChartPoints, ChartStatus } from "@foundation/protocol";
import type { LineArt } from "./process";

/** 1 to 4 are the inks a series is drawn in, 5 is the accent; `r0` to `r5` climb from little to much */
export type Tone = 1 | 2 | 3 | 4 | 5 | "r0" | "r1" | "r2" | "r3" | "r4" | "r5" | "card";
export const RAMP = ["r0", "r1", "r2", "r3", "r4", "r5"] as const;
export const POINT: Tone = 5;

export interface Shape {
  d: string;
  /** filled, stroked, or a dot at every `M x y` */
  as: "fill" | "stroke" | "dots";
  tone?: Tone;
  /** a gradient of the scene's, by its place in `fills` */
  fill?: number;
  width?: number;
  opacity?: number;
  dash?: string;
  /** the class it is known by (chart-bar, chart-stroke …) */
  cls?: string;
  status?: ChartStatus;
  s?: number;
  i?: number;
  v?: number;
  /** when it comes in: a place in the order, for marks that rise one after another */
  order?: number;
}
export interface Words {
  x: number;
  y: number;
  lines: string[];
  anchor?: "start" | "middle" | "end";
  /** tick: small and quiet. mark: a value. name: what a mark is. pin: a note standing on a point. big: the middle of a ring */
  as: "tick" | "mark" | "name" | "pin" | "big";
  /** on a filled mark */
  over?: boolean;
  /** on a flow: the card shows round the letters */
  halo?: boolean;
  s?: number;
}
/** a wash along a line from (x1,y1) to (x2,y2), or out from a middle (r) */
export interface Wash {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  r?: number;
  stops: { at: number; tone: Tone; opacity: number }[];
}
export interface StopRow {
  tone?: Tone;
  status?: ChartStatus;
  value: string;
  name: string;
}
/** a place the pointer or the arrow keys can rest on, and what is said there */
export interface Stop {
  x: number;
  y?: number;
  box?: { x: number; y: number; w: number; h: number };
  title: string;
  rows: StopRow[];
  /** drawn over the rest while it is rested on */
  on?: Shape[];
}
export interface KeyItem {
  name: string;
  tone: Tone;
  status?: ChartStatus;
  /** drawn as a ring or a dashed line where a block would say something else */
  mark?: "ring" | "line";
  opacity?: number;
}
export interface Scene {
  w: number;
  h: number;
  font: number;
  shapes: Shape[];
  words: Words[];
  fills?: Wash[];
  stops: Stop[];
  key?: KeyItem[];
  /** a line under the plot: what one dot stands for */
  says?: string;
  /** how it comes in: marks rise from `foot`, the drawing is uncovered from the left, or it fades up */
  enter: "rise" | "uncover" | "fade";
  foot?: number;
  /** a line that moves when a person presses Run (process.ts `lineAt`) */
  run?: LineArt;
}

export const f = (n: number) => Math.round(n * 100) / 100;
export type Pt = readonly [number, number];
export const dotsAt = (at: readonly Pt[]) => at.map(([x, y]) => `M${f(x)} ${f(y)}h.01`).join("");
export const lineOf = (at: readonly Pt[]) => at.map(([x, y], i) => `${i ? "L" : "M"}${f(x)} ${f(y)}`).join("");
export const seg = (x1: number, y1: number, x2: number, y2: number) => `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
export const circle = (x: number, y: number, r: number) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
export function box(x: number, y: number, w: number, h: number, r = 0) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  return k ? `M${f(x + k)} ${f(y)}h${f(w - 2 * k)}q${f(k)} 0 ${f(k)} ${f(k)}v${f(h - 2 * k)}q0 ${f(k)} ${f(-k)} ${f(k)}h${f(2 * k - w)}q${f(-k)} 0 ${f(-k)} ${f(-k)}v${f(2 * k - h)}q0 ${f(-k)} ${f(k)} ${f(-k)}Z` : `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`;
}
/** a part of a ring, angles clockwise from the top */
export function arc(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number) {
  const end = Math.min(a1, a0 + Math.PI * 2 - 1e-4);
  const p = (r: number, a: number) => `${f(cx + r * Math.sin(a))} ${f(cy - r * Math.cos(a))}`;
  const big = end - a0 > Math.PI ? 1 : 0;
  return `M${p(r1, a0)}A${f(r1)} ${f(r1)} 0 ${big} 1 ${p(r1, end)}L${p(r0, end)}A${f(r0)} ${f(r0)} 0 ${big} 0 ${p(r0, a0)}Z`;
}

/** the slopes of a curve through these points that never passes above or below the two it runs between */
function slopes(at: readonly Pt[]): number[] {
  const n = at.length;
  const d = at.slice(1).map((p, i) => (p[1] - at[i]![1]) / (p[0] - at[i]![0] || 1));
  const m = at.map((_, i) => (i === 0 ? d[0]! : i === n - 1 ? d[n - 2]! : d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2));
  d.forEach((k, i) => {
    if (k === 0) return void ((m[i] = 0), (m[i + 1] = 0));
    const [a, b] = [m[i]! / k, m[i + 1]! / k];
    const t = Math.hypot(a, b);
    if (t > 3) (m[i] = (3 * a * k) / t), (m[i + 1] = (3 * b * k) / t);
  });
  return m;
}
/** a line through every point, eased between them; it never shows a peak the numbers don't have */
export function curve(at: readonly Pt[]): string {
  if (at.length < 3) return lineOf(at);
  const m = slopes(at);
  return at.reduce((d, [x, y], i) => {
    if (!i) return `M${f(x)} ${f(y)}`;
    const [px, py] = at[i - 1]!;
    const h = (x - px) / 3;
    return `${d}C${f(px + h)} ${f(py + h * m[i - 1]!)} ${f(x - h)} ${f(y - h * m[i]!)} ${f(x)} ${f(y)}`;
  }, "");
}
/** how high that same curve stands at any x */
export function curveY(at: readonly Pt[]): (x: number) => number {
  if (at.length < 2) return () => at[0]?.[1] ?? 0;
  const m = at.length < 3 ? at.map(() => (at[1]![1] - at[0]![1]) / (at[1]![0] - at[0]![0] || 1)) : slopes(at);
  return (x) => {
    let i = 0;
    while (i < at.length - 2 && x > at[i + 1]![0]) i++;
    const [[x0, y0], [x1, y1]] = [at[i]!, at[i + 1]!];
    const h = x1 - x0 || 1;
    const t = Math.min(1, Math.max(0, (x - x0) / h));
    const [a, b] = [t * t, t * t * t];
    return (2 * b - 3 * a + 1) * y0 + (b - 2 * a + t) * h * m[i]! + (3 * a - 2 * b) * y1 + (b - a) * h * m[i + 1]!;
  };
}

/** a rectangle as what its numbers are: solid, fine upright lines (projected) or dots (simulated) */
export function texture(x: number, y: number, w: number, h: number, status: ChartStatus | undefined, tone: Tone, more: Partial<Shape> = {}): Shape[] {
  if (!status || w < 1 || h < 0.5) return [{ d: box(x, y, w, h), as: "fill", tone, ...more }];
  if (status === "projected") {
    const n = Math.max(1, Math.round(w / 4));
    return [{ d: Array.from({ length: n }, (_, k) => seg(x + ((k + 0.5) * w) / n, y, x + ((k + 0.5) * w) / n, y + h)).join(""), as: "stroke", width: 1.25, tone, ...more }];
  }
  const [nx, ny] = [Math.max(1, Math.round(w / 5)), Math.max(1, Math.round(h / 5))];
  const at: Pt[] = [];
  for (let a = 0; a < nx; a++) for (let b = 0; b < ny; b++) at.push([x + ((a + 0.5) * w) / nx, y + ((b + 0.5) * h) / ny]);
  return [{ d: dotsAt(at), as: "dots", width: 2.2, tone, ...more }];
}

/**
 * The tone of each series: ink, then the cool one, then the greys, in order. With one picked out it alone wears the
 * accent, and the rest keep their own.
 */
export function toneOf(d: ChartPoints, s: number): Tone {
  if (d.focus?.series === s) return POINT;
  return (((s % 5) + 1) as Tone) === POINT && d.focus ? 4 : (((s % 5) + 1) as Tone);
}
/** the row a single series is about: the one picked out, else its highest */
export function pointRow(d: ChartPoints, s = 0): number {
  if (d.focus?.row !== undefined) return d.focus.row;
  const v = d.series[s]!.values;
  return v.reduce<number>((m, n, i) => (n !== null && (m < 0 || n > v[m]!) ? i : m), -1);
}
/** the same numbers in the same order every time: where a dot falls is not chance from one drawing to the next */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** the least round number that is at least this */
export function niceUp(n: number): number {
  if (!(n > 0)) return 1;
  const mag = 10 ** Math.floor(Math.log10(n));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * mag >= n * (1 - 1e-9))! * mag;
}
