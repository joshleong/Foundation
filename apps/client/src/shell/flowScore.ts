/**
 * What travels a data line, as a pure function of time (2026-12-28, Josh, of a film of shapes on thin curves: "a way of
 * showing information flowing through the grid, and to use more shapes and geometry and color to help tell the story of
 * data"). A thin line draws itself out of the source, runs to the far end and drains into it, and three marks ride it,
 * each saying one thing:
 *
 *   the lead   a triangle: which way it goes
 *   the body   a dash: how much there is (three lengths: under ten, under a hundred, more)
 *   the kind   its own shape in the wire's tone: rows, words, a record, a file, a number, a system's word
 *
 * The times and the curve are measured from the film: it comes again every 3 s, a mark crosses in 2.1 s, and its speed
 * is slow, quick, slow. Nothing here touches the page: the same time always gives the same picture, so a specimen can
 * be stopped at any moment and a test can read it (test/flow-score.test.ts). shell/flowPlayer.ts draws it.
 */

import { vehicleOf, type Vehicle } from "../neuron/vehicles";

/** seconds a mark takes from end to end, how long after the head the tail sets off, and the two together: one loop */
export const PASS_S = 2.1;
export const TAIL_S = 0.9;
export const LOOP_S = PASS_S + TAIL_S;
/** seconds the ring at the far end takes to open and go */
export const LAND_S = 0.4;

export type Amount = 1 | 2 | 3;
export interface Score {
  kind: Vehicle;
  /** null while nothing is known of how much there is: no dash is drawn for it */
  amount: Amount | null;
}
export type Rider = { part: "lead" | "body" | "kind"; at: number; /** the body's length, px */ span: number; /** 0 to 1: it grows out of one end and into the other */ grow: number };
export interface FlowFrame {
  /** the stretch of the line that is drawn, px from the source */
  line: [from: number, to: number];
  riders: Rider[];
  /** 0 to 1 through the ring opening at the far end; null when there is none */
  landing: number | null;
}

/** seconds each part follows the head of the line by */
const BEHIND = { lead: 0.08, body: 0.34, kind: 0.62 } as const;
const BODY_PX: Record<Amount, number> = { 1: 14, 2: 26, 3: 42 };
/** px over which a mark comes out of its source and goes into its end */
const MOUTH = 14;

/** cubic-bezier(0.35, 0.15, 0.7, 0.85): fitted to a mark's way along its curve in the film, within 1 % */
export function flowEase(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 18; i++) {
    const m = (lo + hi) / 2;
    if (3 * m * (1 - m) ** 2 * 0.35 + 3 * m * m * (1 - m) * 0.7 + m ** 3 < x) lo = m;
    else hi = m;
  }
  return 3 * lo * (1 - lo) ** 2 * 0.15 + 3 * lo * lo * (1 - lo) * 0.85 + lo ** 3;
}

/** how much a value is: rows, words or fields, counted in tens */
export function amountOf(value: unknown): Amount | null {
  if (value === undefined || value === null) return null;
  const n = Array.isArray(value) ? value.length : typeof value === "string" ? value.split(/\s+/).filter(Boolean).length : typeof value === "object" ? Object.keys(value).length : 1;
  return n === 0 ? null : n < 10 ? 1 : n < 100 ? 2 : 3;
}

export const scoreOf = (type: string | undefined, value: unknown): Score => ({ kind: vehicleOf(type), amount: amountOf(value) });

/** the picture `t` seconds after the line set off, on a line `length` px long */
export function flowAt({ amount }: Score, t: number, length: number): FlowFrame {
  const time = ((t % LOOP_S) + LOOP_S) % LOOP_S;
  const way = (behind: number) => flowEase((time - behind) / PASS_S) * length;
  const riders: Rider[] = [];
  const put = (part: Rider["part"], span = 0) => {
    const at = way(BEHIND[part]);
    const grow = Math.min(1, at / MOUTH, (length - at) / MOUTH);
    if (grow > 0) riders.push({ part, at, span: Math.min(span, at, length - at), grow });
  };
  // a short line has room for what it carries, then for which way, then for how much
  if (length >= 160 && amount) put("body", BODY_PX[amount]);
  put("kind");
  if (length >= 90) put("lead");
  // it lands with the kind: what was sent has arrived
  const landed = (time - BEHIND.kind - PASS_S + 0.12) / LAND_S;
  return { line: [way(TAIL_S), way(0)], riders, landing: landed > 0 && landed < 1 ? landed : null };
}
