/**
 * The arithmetic under the Stepper (components/Stepper.tsx): stepping on a grid, clamping, reading what was typed.
 * Pure, so it is tested without a DOM (test/stepper.test.ts).
 *
 * From Creation's src/ui/Stepper.tsx (2026-12-04), itself from Vision's packages/ui/src/stepper.tsx (ADR-165).
 * Changed for Foundation: a range may be open at either end (a tool's value often has no bounds), and a typed
 * value is kept as typed inside the range (a tool's 0.45 must not become 0.5); only the − and + buttons and the
 * arrow keys walk the step's grid.
 */

export interface StepRange {
  min?: number;
  max?: number;
  step: number;
}

const decimals = (x: number): number => {
  const s = String(x);
  if (s.includes("e-")) return Number(s.split("e-")[1]);
  return s.includes(".") ? s.length - s.indexOf(".") - 1 : 0;
};

const lo = (r: StepRange) => (Number.isFinite(r.min) ? (r.min as number) : -Infinity);
const hi = (r: StepRange) => (Number.isFinite(r.max) ? (r.max as number) : Infinity);
/** where the step's grid starts: the range's low end, or zero when it has none */
const origin = (r: StepRange) => (Number.isFinite(r.min) ? (r.min as number) : 0);

/** a value inside its range, free of floating-point dust (kept to the digits its step and its own writing have) */
export function clampTo(v: number, r: StepRange): number {
  const d = Math.min(10, Math.max(decimals(r.step), decimals(origin(r)), decimals(v)));
  return Number(Math.min(hi(r), Math.max(lo(r), v)).toFixed(d));
}

/** a sensible step for a value written like `sample`: 120 steps by 1, 0.4 by 0.1, 1.25 by 0.01 */
export function stepFor(sample: number | string | undefined): number {
  const n = Number(sample);
  if (!Number.isFinite(n)) return 1;
  return Number((10 ** -Math.min(4, decimals(n))).toFixed(4));
}

/** the value `n` steps on (or back). From off the grid, the first step goes to the next line that way. */
export function stepValue(v: number, n: number, r: StepRange): number {
  const o = origin(r);
  const k = (v - o) / r.step;
  const near = Math.round(k);
  const on = Math.abs(k - near) < 1e-9;
  const next = on ? near + n : n > 0 ? Math.floor(k) + n : Math.ceil(k) + n;
  const d = Math.min(10, Math.max(decimals(r.step), decimals(o)));
  return Math.min(hi(r), Math.max(lo(r), Number((o + next * r.step).toFixed(d))));
}

/** what a person typed, as a number: a comma for a decimal point and a typographic minus are both read */
export function parseEntry(text: string): number | null {
  const t = text.trim().replace("−", "-").replace(",", ".");
  if (t === "" || t === "-" || t === ".") return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}
