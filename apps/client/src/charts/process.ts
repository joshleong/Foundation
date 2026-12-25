/**
 * A line of steps, running (2026-12-24, Josh: "we use too many tables instead of images, and simulations"): each row is a
 * step and how long it takes one unit, in the order the units go. The columns are the times; the dots under them are
 * units, one at each step and the rest waiting, so what holds the line up is where they pile. It is worked out from the
 * times alone (`runLine`): a step starts a unit when it is free, and holds it while the next step's queue is full.
 *
 * At rest the card shows the line once it has settled. A person's press of Run plays it from empty (panels/ChartRun.tsx).
 */

import { linePace, sayAmount, type ChartPoints } from "@foundation/protocol";
import { chartLayout, fontIn, type ChartBox } from "../panels/chartLayout";
import { frame, pinHead, pins, rowStops } from "./along";
import { box, dotsAt, f, POINT, type Pt, type Scene, type Shape } from "./scene";

/** when each unit joins a step's queue, starts there and leaves, step by unit, in the table's own time */
export interface LineRun {
  joins: Float64Array[];
  starts: Float64Array[];
  leaves: Float64Array[];
}

/** `units` through steps taking `times`, one let in every `every` (0: as fast as the first step takes them), `room` waiting before each */
export function runLine(times: readonly number[], units: number, room: number, every = 0): LineRun {
  const made = () => times.map(() => new Float64Array(units));
  const [joins, starts, leaves] = [made(), made(), made()];
  for (let k = 0; k < units; k++) {
    joins[0]![k] = Math.max(k * every, k >= room ? starts[0]![k - room]! : 0);
    for (let i = 0; i < times.length; i++) {
      const s = (starts[i]![k] = Math.max(joins[i]![k]!, k ? leaves[i]![k - 1]! : 0));
      const next = i + 1 < times.length && k >= room ? starts[i + 1]![k - room]! : 0;
      leaves[i]![k] = Math.max(s + times[i]!, next);
      if (i + 1 < times.length) joins[i + 1]![k] = leaves[i]![k]!;
    }
  }
  return { joins, starts, leaves };
}

/** one unit at the pace, on the screen, and how much of that a unit takes to move up a place */
const TURN_MS = 1500;
const MOVE = 0.22;
const ease = (p: number) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 3;

/** the line as it is drawn: plain data, so the same times are the same drawing; `lineAt` says where everything is at a moment */
export interface LineArt {
  run: LineRun;
  times: number[];
  xs: number[];
  /** the top of each step's column, the foot they stand on, and the belt under it the units ride on */
  tops: number[];
  base: number;
  belt: number;
  left: number;
  band: number;
  wide: number;
  gap: number;
  room: number;
  dot: number;
  /** the step picked out */
  about: number;
  /** how long a unit takes to move up a place */
  move: number;
  /** the moment shown at rest */
  settled: number;
  /** one turn of the line, in the table's own time, and on the screen, ms */
  every: number;
  turn: number;
}

/** what moves, at a moment: the time each step has spent on its unit, and the units, the picked-out step's own last. Always four shapes */
export function lineAt({ run, times, xs, tops, base, belt, left, band, wide, gap, room, dot, about, move }: LineArt, t: number): Shape[] {
  const n = times.length;
  const out = run.leaves[n - 1]!;
  const units = out.length;
  const spot = (i: number, slot: number) => xs[i]! - (slot < 0 ? 0 : gap * (1.35 + slot));
  /** where unit k stands at t, and the step it is at or waiting for; null when it is not on the line */
  const where = (k: number, t: number): { x: number; i: number } | null => {
    if (t < run.joins[0]![k]! || t >= out[k]! + move) return null;
    if (t >= out[k]!) return { x: xs[n - 1]! + (band / 2) * ease((t - out[k]!) / move), i: n };
    let i = n - 1;
    while (i > 0 && t < run.joins[i]![k]!) i--;
    const joined = run.joins[i]![k]!;
    const started = run.starts[i]![k]!;
    const from = i ? xs[i - 1]! : xs[0]! - band / 2;
    // the places ahead of it that were taken when it joined, and are now
    let ahead = 0;
    let moved = joined;
    for (let m = k - 1; m >= 0 && k - m <= room; m--) {
      const s = run.starts[i]![m]!;
      if (s > t) ahead++;
      else if (s > moved) moved = s;
    }
    const slot = t >= started ? -1 : ahead;
    const since = t >= started ? started : moved;
    const to = spot(i, slot);
    const was = since > joined ? spot(i, slot + 1) : from;
    return { x: was + (to - was) * ease((t - since) / move), i };
  };
  const dots: [Pt[], Pt[]] = [[], []];
  const fills = ["", ""];
  let lo = 0;
  for (let hi = units; lo < hi; ) {
    const mid = (lo + hi) >> 1;
    if (out[mid]! + move <= t) lo = mid + 1;
    else hi = mid;
  }
  for (let k = lo; k < units && run.joins[0]![k]! <= t; k++) {
    const p = where(k, t);
    if (!p) continue;
    if (p.x >= left - 1) dots[p.i === about ? 1 : 0].push([p.x, belt]);
    if (p.i >= n || t < run.starts[p.i]![k]! || !times[p.i]) continue;
    const done = Math.min(1, (t - run.starts[p.i]![k]!) / times[p.i]!);
    const h = (base - tops[p.i]!) * done;
    if (h > 0.5) fills[p.i === about ? 1 : 0] += box(xs[p.i]! - wide / 2, base - h, wide, h);
  }
  return [
    { d: fills[0]!, as: "fill", tone: 1, opacity: 0.72 },
    { d: fills[1]!, as: "fill", tone: POINT },
    { d: dotsAt(dots[0]), as: "dots", tone: 1, width: dot },
    { d: dotsAt(dots[1]), as: "dots", tone: POINT, width: dot },
  ];
}

export function process(d: ChartPoints, b: ChartBox): Scene {
  const font = fontIn(b);
  const belt = font * 2.1;
  const at = chartLayout({ ...d, type: "bar" }, { w: b.w, h: Math.max(b.h - belt, font * 6), font }, { head: pinHead(d, b), says: !d.pins?.length });
  const base = at.plot.y + at.plot.h;
  const fr = frame(at);
  const times = d.series[0]!.values.map((v) => Math.max(0, v ?? 0));
  const n = times.length;
  const pace = linePace(d);
  const about = d.focus?.row ?? pace.row;
  const gap = font * 0.66;
  const room = Math.max(1, Math.min(6, Math.floor((at.band - gap * 1.7) / gap)));
  const wide = Math.min(at.band * 0.56, font * 4);
  const y = base + belt * 0.5;

  // long enough for the queue before the slowest step to fill, then round and round
  const units = Math.min(1200, 60 + n * (room + 1) * 12);
  const run = runLine(times, units, room, pace.asked);
  const out = run.leaves[n - 1]!;
  const every = pace.every || 1;
  const settled = Math.max(0, out[units - 1]! - (n * (room + 1) + 4) * every);
  const line: LineArt = { run, times, xs: at.xs, tops: times.map((v) => at.y(v)), left: at.plot.x, base, belt: y, band: at.band, wide, gap, room, about, dot: Math.max(4, font * 0.46), move: every * MOVE, settled, every, turn: TURN_MS };

  const bars = times.map((v, i): Shape => ({ d: v ? box(at.xs[i]! - wide / 2, line.tops[i]!, wide, base - line.tops[i]!, 2) : `M${f(at.xs[i]!)} ${f(base)}h.01`, as: "fill", tone: i === about ? POINT : 1, opacity: i === about ? 0.24 : 0.16, cls: "chart-bar", s: 0, i, v, order: i }));
  const p = pins(d, at);
  // the names stand under the units, not on them
  const words = [...fr.words.map((w) => (w.y > base ? { ...w, y: w.y + belt } : w)), ...(d.pins?.length ? [] : at.marks.map((m) => ({ x: m.x, y: m.y, lines: [m.text], anchor: "middle" as const, as: "mark" as const }))), ...p.words];
  const slow = d.x.labels[pace.row] || `row ${pace.row + 1}`;
  return {
    w: at.w,
    h: Math.max(b.h, at.h + belt),
    font: at.font,
    shapes: [...fr.shapes, ...bars, ...p.shapes],
    words,
    stops: rowStops({ ...d, series: [d.series[0]!] }, at, (i) => [{ d: box(at.xs[i]! - at.band / 2, at.plot.y, at.band, at.plot.h + belt), as: "fill", cls: "chart-band" }]),
    says: pace.asked && pace.every <= pace.asked ? `It keeps up with one every ${sayAmount(pace.asked, d.unit)}. Worked out from these times alone.` : `One comes out every ${sayAmount(pace.every, d.unit)}: ${slow} sets the pace. Worked out from these times alone.`,
    enter: "rise",
    foot: base,
    run: line,
  };
}
