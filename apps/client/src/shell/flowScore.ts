/**
 * The energy on a data line, as a pure function of time (2026-12-31, Josh, of the shapes that rode the lines from
 * 2026-12-28: "they weren't as thoughtful as the animation, I'd prefer to go back to energy lines"). One thing moves:
 * a length of light, the line's own colour. It is let go by its source, gathers way, stretches because its head is
 * already quicker than its tail, closes up again as it slows, and is taken in by the far end, whose dot swells once and
 * settles. How it moves says all of it: which way, that it has left, that it has arrived.
 *
 * The head and the tail run the same curve, the tail a moment behind, so the length is never set: it is how fast it is
 * going. The curve is the one a hand makes between two points (the least jerk: no kick at either end). A long line
 * takes longer than a short one, though not in proportion, so both look like the same thing at the same weight.
 *
 * Nothing here touches the page: the same time always gives the same picture, so a specimen can be stopped at any
 * moment and a test can read it (test/flow-score.test.ts). shell/flowPlayer.ts draws it.
 */

/** how much a value is: rows, words or fields, counted in tens. More of it is a longer length of light */
export type Amount = 1 | 2 | 3;
export interface Score {
  /** null while nothing is known of how much there is: drawn as the least */
  amount: Amount | null;
}
export interface FlowFrame {
  /** px from the source: where the light ends, and where it leads */
  tail: number;
  head: number;
  /** 0 to 1: how much of it is out on the line rather than still in, or already gone into, an end */
  glow: number;
  /** 0 to 1: the far end's dot, up as the light goes in and down again after it */
  landing: number;
}

/** the head's time from end to end, seconds: `PASS_LEAST` on a short line, `PASS_MOST` on the longest */
export const PASS_LEAST = 0.85;
export const PASS_MOST = 1.9;
/** the tail sets off this share of a pass after the head */
const TRAIL: Record<Amount, number> = { 1: 0.16, 2: 0.24, 3: 0.34 };
/** seconds the far end takes to swell and settle, and the quiet before the next */
export const LAND_S = 0.55;
export const REST_S = 0.5;
/** px over which it comes up out of its source and goes down into its end */
const MOUTH = 18;

/** the way of a hand from one point to another: it starts and ends at rest, with no kick at either */
export function flowEase(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export const passOf = (length: number): number => Math.min(PASS_MOST, PASS_LEAST + Math.sqrt(Math.max(0, length)) / 45);

/** one whole turn of a line `length` px long: out, across, in, settled, and a rest */
export const loopOf = (score: Score, length: number): number => passOf(length) * (1 + TRAIL[score.amount ?? 1]) + LAND_S + REST_S;

export function amountOf(value: unknown): Amount | null {
  if (value === undefined || value === null) return null;
  const n = Array.isArray(value) ? value.length : typeof value === "string" ? value.split(/\s+/).filter(Boolean).length : typeof value === "object" ? Object.keys(value).length : 1;
  return n === 0 ? null : n < 10 ? 1 : n < 100 ? 2 : 3;
}

export const scoreOf = (value: unknown): Score => ({ amount: amountOf(value) });

/** a push and its settling: up quickly, down slowly, never past where it began */
const swell = (x: number): number => (x <= 0 || x >= 1 ? 0 : x * Math.exp(1 - x * 4) * 4 * (1 - x ** 4));

/** the picture `t` seconds after the light set off, on a line `length` px long */
export function flowAt(score: Score, t: number, length: number): FlowFrame {
  const loop = loopOf(score, length);
  const time = ((t % loop) + loop) % loop;
  const pass = passOf(length);
  const late = pass * TRAIL[score.amount ?? 1];
  const head = flowEase(time / pass) * length;
  const tail = flowEase((time - late) / pass) * length;
  const mouth = Math.min(MOUTH, length / 4) || 1;
  const glow = Math.min(1, head / mouth, (length - tail) / mouth);
  // the end takes it as the head comes home, and lets it go once the tail is in
  return { tail, head, glow, landing: swell((time - pass * 0.86) / (LAND_S + late)) };
}
