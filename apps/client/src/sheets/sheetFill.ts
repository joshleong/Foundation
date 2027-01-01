/**
 * What the fill handle writes (sheets/SheetGrid.tsx): a pulled corner carries a pattern on, as a spreadsheet's does.
 * Two or more numbers go on by their step, days by theirs (whole months when they are months apart), a word with a
 * number at its end counts, a weekday or a month goes to the next one, a formula moves its references, and anything
 * else repeats. Pure: test/sheet-grid.test.ts.
 */
import { shiftRaw, type Range } from "./sheetOps";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const LISTS = [DAYS, DAYS.map((d) => d.slice(0, 3)), MONTHS, MONTHS.map((m) => m.slice(0, 3)), ["Q1", "Q2", "Q3", "Q4"]];
const DAY_MS = 86_400_000;

const isNumber = (s: string) => /^-?(\d+\.?\d*|\.\d+)$/.test(s.trim());
const dayOf = (s: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
};
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const tidy = (n: number) => String(Number(n.toPrecision(12)));
/** every step between neighbours is the same one */
const even = (xs: number[]): number | null => {
  const by = xs[1] - xs[0];
  return xs.every((x, i) => i === 0 || Math.abs(x - xs[i - 1] - by) < 1e-9 * Math.max(1, Math.abs(by))) ? by : null;
};
const addMonths = (t: number, n: number) => {
  const d = new Date(t);
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d.getUTCDate(), last));
};
const mod = (n: number, m: number) => ((n % m) + m) % m;

/**
 * The value `i` places from the start of a run (`run` is what was picked along the pull, in order; `i` is at least its
 * length, or below 0 when it was pulled back past the start). Null: the run has no pattern of its own.
 */
export function seriesAt(run: readonly string[], i: number): string | null {
  if (!run.length || run.some((s) => s === "" || s.startsWith("="))) return null;
  if (run.every(isNumber)) {
    if (run.length === 1) return null; // one number repeats, as a spreadsheet's does
    const xs = run.map(Number);
    const by = even(xs);
    if (by !== null) return tidy(xs[0] + by * i);
    // a trend through them, when they don't step evenly
    const n = xs.length;
    const mx = (n - 1) / 2;
    const my = xs.reduce((a, b) => a + b, 0) / n;
    const slope = xs.reduce((s, y, x) => s + (x - mx) * (y - my), 0) / xs.reduce((s, _y, x) => s + (x - mx) ** 2, 0);
    return tidy(my + slope * (i - mx));
  }
  const days = run.map(dayOf);
  if (days.every((d): d is number => d !== null)) {
    if (days.length === 1) return iso(days[0] + i * DAY_MS);
    const months = days.map((d) => new Date(d).getUTCFullYear() * 12 + new Date(d).getUTCMonth());
    const monthly = even(months);
    if (monthly && days.every((d, k) => addMonths(days[0], monthly * k) === d)) return iso(addMonths(days[0], monthly * i));
    const by = even(days);
    return by === null ? null : iso(days[0] + by * i);
  }
  for (const list of LISTS) {
    const at = run.map((s) => list.findIndex((x) => x.toLowerCase() === s.trim().toLowerCase()));
    if (at.some((k) => k < 0)) continue;
    const by = at.length === 1 ? 1 : mod(at[1] - at[0], list.length);
    if (at.some((k, j) => j > 0 && mod(k - at[j - 1], list.length) !== by)) continue;
    const word = list[mod(at[0] + by * i, list.length)];
    return run[0] === run[0].toUpperCase() && !/^Q/.test(word) ? word.toUpperCase() : run[0] === run[0].toLowerCase() ? word.toLowerCase() : word;
  }
  const parts = run.map((s) => /^(.*?)(\d+)$/.exec(s));
  if (parts.every((m) => m && m[1] !== "" && m[1] === parts[0]![1])) {
    const xs = parts.map((m) => Number(m![2]));
    const by = xs.length === 1 ? 1 : even(xs);
    if (by === null) return null;
    const n = xs[0] + by * i;
    return n < 0 ? null : `${parts[0]![1]}${String(n).padStart(parts[0]![2].startsWith("0") ? parts[0]![2].length : 0, "0")}`;
  }
  return null;
}

/**
 * A selection pulled out to a larger one by its handle: what each new cell holds and which cell it took its look from.
 * It is pulled one way, down, up, right or left: `to` is the whole of it, the picked cells included.
 */
export function fillOut(from: Range, to: Range, rawAt: (c: number, r: number) => string): Array<{ c: number; r: number; raw: string; like: { c: number; r: number } }> {
  const out: Array<{ c: number; r: number; raw: string; like: { c: number; r: number } }> = [];
  const down = to.r0 !== from.r0 || to.r1 !== from.r1;
  const size = down ? from.r1 - from.r0 + 1 : from.c1 - from.c0 + 1;
  for (let line = down ? from.c0 : from.r0; line <= (down ? from.c1 : from.r1); line++) {
    const cell = (i: number) => (down ? { c: line, r: from.r0 + i } : { c: from.c0 + i, r: line });
    const run = Array.from({ length: size }, (_, i) => rawAt(cell(i).c, cell(i).r));
    for (let at = down ? to.r0 : to.c0; at <= (down ? to.r1 : to.c1); at++) {
      const i = at - (down ? from.r0 : from.c0);
      if (i >= 0 && i < size) continue;
      const like = cell(mod(i, size));
      const here = cell(i);
      const raw = run[mod(i, size)];
      out.push({ ...here, raw: seriesAt(run, i) ?? shiftRaw(raw, here.c - like.c, here.r - like.r), like });
    }
  }
  return out;
}
