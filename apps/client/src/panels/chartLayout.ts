/**
 * Where a chart's marks stand (2026-12-22): a chart's points (protocol charts.ts) and a box in px, as paths and labels.
 * Pure, so the live card, the grid as it was and the tests draw the same thing. ChartView.tsx puts it on the page.
 *
 * The rules it keeps: bars and areas stand on zero, always; a line does too, unless the values sit so close together
 * that zero would flatten them. The axis is a few round numbers. A label that doesn't fit is left out, never cut into its
 * neighbour: every value is still in the readout and in the table under the chart.
 */

import { sayAxis, sayShort, sayTicks, type ChartPoints, type ChartStatus } from "@foundation/protocol";

export interface ChartBar {
  s: number;
  i: number;
  /** what it stands for */
  v: number;
  d: string;
}
export interface ChartLine {
  s: number;
  d: string;
  /** the wash under it (an area) */
  fill?: string;
  /** its points worth a dot: the last, and any that stands alone */
  dots: { i: number; x: number; y: number }[];
  /** how high it stands at each row; null at a gap */
  ys: (number | null)[];
}
export interface ChartText {
  text: string;
  x: number;
  y: number;
}

export interface ChartLayout {
  w: number;
  h: number;
  /** the type size, by the card's width: one step up as it grows, so it reads small and on a wall */
  font: number;
  plot: { x: number; y: number; w: number; h: number };
  /** the round numbers and their hairlines */
  ticks: { y: number; label: string; zero: boolean }[];
  /** over the axis: its title and its measure */
  axis: string;
  /** the marks say every value, so there is no axis up the side */
  said: boolean;
  xLabels: { x: number; anchor: "start" | "middle" | "end"; lines: string[] }[];
  bars: ChartBar[];
  lines: ChartLine[];
  /** values standing on the marks: each bar when they fit, else the highest */
  marks: ChartText[];
  /** series named at the end of their lines, when the ends stand apart; null: the key names them */
  ends: { s: number; y: number }[] | null;
  /** each row's centre, and its width under the pointer */
  xs: number[];
  band: number;
  /** how high a value stands */
  y: (v: number) => number;
}

const NARROW = /[\s.,:;'!|ijlIftr()\-−/]/;
/** about how wide words are in the card's face (Hanken Grotesk), for what fits; never for where it is drawn */
export function textWidth(s: string, px: number): number {
  let n = 0;
  for (const c of s) n += NARROW.test(c) ? 0.34 : /[MWmw%@]/.test(c) ? 0.86 : /[A-Z]/.test(c) ? 0.68 : 0.57;
  return n * px;
}

export const fontFor = (w: number) => (w < 360 ? 11 : w < 720 ? 12 : w < 1000 ? 13 : w < 1400 ? 14 : 16);
/** a place to draw in. `font`: the card's type size, when the drawing is held smaller than the card (charts/index.ts) */
export interface ChartBox {
  w: number;
  h: number;
  font?: number;
}
export const fontIn = (b: ChartBox) => b.font ?? fontFor(Math.max(120, b.w));

/** round numbers spanning lo to hi, about `count` steps */
export function niceTicks(lo: number, hi: number, count: number): number[] {
  const span = hi - lo || Math.abs(hi) || 1;
  const rough = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * mag >= rough * (1 - 1e-9))! * mag;
  const a = Math.floor(lo / step + 1e-9);
  const b = Math.max(a + 1, Math.ceil(hi / step - 1e-9));
  return Array.from({ length: b - a + 1 }, (_, i) => Number(((a + i) * step).toPrecision(12)));
}

const f1 = (n: number) => Math.round(n * 100) / 100;

/** a bar from y0 (its foot, square) to y1 (its data end, rounded); the same commands whatever its size, so it can move */
export function barPath(x: number, w: number, y0: number, y1: number, round: boolean): string {
  const up = y1 <= y0 ? 1 : -1;
  const r = round ? Math.min(3, w / 2, Math.abs(y1 - y0)) : 0;
  const y = y1 + r * up;
  return `M${f1(x)} ${f1(y0)}L${f1(x)} ${f1(y)}Q${f1(x)} ${f1(y1)} ${f1(x + r)} ${f1(y1)}L${f1(x + w - r)} ${f1(y1)}Q${f1(x + w)} ${f1(y1)} ${f1(x + w)} ${f1(y)}L${f1(x + w)} ${f1(y0)}Z`;
}

/** a name in at most two lines of `max` px, the last one cut with … when it must be */
export function wrapped(s: string, px: number, max: number): string[] {
  const cut = (t: string) => {
    if (textWidth(t, px) <= max) return t;
    let k = t.length;
    while (k > 1 && textWidth(`${t.slice(0, k)}…`, px) > max) k--;
    return `${t.slice(0, k).trimEnd()}…`;
  };
  if (textWidth(s, px) <= max) return [s];
  const parts = s.split(/\s+/);
  let first = parts[0] ?? "";
  let n = 1;
  while (n < parts.length && textWidth(`${first} ${parts[n]}`, px) <= max) first += ` ${parts[n++]}`;
  return n < parts.length ? [cut(first), cut(parts.slice(n).join(" "))] : [cut(first)];
}

const HOUR = /^\d{1,2}:\d{2}$/;

/**
 * `head`: room kept over the plot, for words that stand on it. `bare`: no axis up the side, the drawing takes its room.
 * `says`: every mark will say its value; when they all fit, the axis would say it twice and is left out.
 */
export function chartLayout(d: ChartPoints, box: ChartBox, more: { head?: number; bare?: boolean; says?: boolean } = {}): ChartLayout {
  const w = Math.max(120, box.w);
  const h = Math.max(80, box.h);
  const font = fontIn(box);
  const n = d.x.labels.length;
  const isBars = d.type === "bar" || d.type === "stacked";
  const axis = sayAxis(d);

  // ---------- the values' span ----------
  const all: number[] = [];
  if (d.type === "stacked")
    for (let i = 0; i < n; i++) {
      let up = 0;
      let down = 0;
      for (const s of d.series) (s.values[i] ?? 0) >= 0 ? (up += s.values[i] ?? 0) : (down += s.values[i]!);
      all.push(up, down);
    }
  else for (const s of d.series) for (const v of s.values) if (v !== null) all.push(v);
  let lo = all.reduce((a, b) => Math.min(a, b), Infinity);
  let hi = all.reduce((a, b) => Math.max(a, b), -Infinity);
  const close = d.type === "line" && hi !== lo && hi - lo < 0.25 * Math.max(Math.abs(lo), Math.abs(hi)) && lo * hi > 0;
  if (!close) {
    lo = Math.min(0, lo);
    hi = Math.max(0, hi);
  }
  if (lo === hi) hi = lo + 1;

  // ---------- the frame round the plot ----------
  const single = d.series.length === 1;
  const top = (axis ? font * 2 + 6 : font * 0.6 + 2) + (more.head ?? 0);
  // room for a value over the tallest mark
  const head = single ? font * 1.3 : 0;
  const slotGuess = (w - 48) / Math.max(1, n);
  const widest = d.x.labels.reduce((m, l) => Math.max(m, textWidth(l, font)), 0);
  const ordered = d.x.at !== null;
  // names that don't fit side by side take two lines while a slot can hold a word; past that they are thinned
  const wraps = isBars && !ordered && widest > slotGuess - 6 && slotGuess >= font * 4.6;
  const foot = font * (wraps ? 2.4 : 1.2) + 8;
  const plotH = Math.max(24, h - top - foot);
  const values = niceTicks(lo, hi, Math.max(2, Math.min(4, Math.round(plotH / (font * 5)))));
  const from = values[0]!;
  const labels = sayTicks(values, d.unit);
  const said = Boolean(more.says) && d.series[0]!.values.every((v) => v === null || textWidth(sayShort(v, d.unit), font) <= (w - 2) / n - 4);
  // with no axis to round to, the drawing ends at its highest mark
  const to = said ? hi : values.at(-1)!;
  const left = more.bare || said ? 0 : Math.ceil(Math.max(...labels.map((l) => textWidth(l, font)))) + 8;

  // the ends of lines, named there when they stand apart
  const lastAt = (s: number) => {
    const v = d.series[s]!.values;
    for (let i = n - 1; i >= 0; i--) if (v[i] !== null) return i;
    return -1;
  };
  const y0 = top + Math.max(0, head - ((to - hi) / (to - from)) * plotH);
  const hh = h - foot - y0;
  const y = (v: number) => y0 + hh - ((v - from) / (to - from)) * hh;
  let ends: ChartLayout["ends"] = null;
  let right = isBars ? 2 : 8;
  if (!isBars && !single && w >= 440 && d.series.length <= 4 && d.series.every((_, s) => lastAt(s) === n - 1)) {
    const at = d.series.map((s, i) => ({ s: i, y: y(s.values[n - 1]!) })).sort((a, b) => a.y - b.y);
    const room = Math.max(...d.series.map((s) => textWidth(endName(s), font))) + 14;
    if (at.every((e, i) => i === 0 || e.y - at[i - 1]!.y >= font * 1.35) && room <= w * 0.3) {
      ends = at;
      right = room;
    }
  }
  const plot = { x: left, y: y0, w: Math.max(40, w - left - right), h: hh };

  // ---------- where each row stands ----------
  let xs: number[];
  let band: number;
  if (isBars) {
    band = plot.w / n;
    xs = Array.from({ length: n }, (_, i) => plot.x + band * (i + 0.5));
  } else {
    const inset = Math.min(8, plot.w / 20);
    const at = d.x.at ?? Array.from({ length: n }, (_, i) => i);
    const span = at[n - 1]! - at[0]! || 1;
    xs = n === 1 ? [plot.x + plot.w / 2] : at.map((a) => plot.x + inset + ((a - at[0]!) / span) * (plot.w - 2 * inset));
    band = plot.w / n;
  }

  // ---------- the marks ----------
  const bars: ChartBar[] = [];
  const lines: ChartLine[] = [];
  const marks: ChartText[] = [];
  const zero = y(Math.min(Math.max(0, from), to));
  if (isBars) {
    const beside = d.type === "bar" ? d.series.length : 1;
    const gap = band / beside >= 6 ? 2 : 0;
    const bw = Math.max(1, Math.min(font * 2.4, (band * 0.74 - gap * (beside - 1)) / beside));
    const group = bw * beside + gap * (beside - 1);
    for (let i = 0; i < n; i++) {
      const x0 = xs[i]! - group / 2;
      if (d.type === "bar") {
        d.series.forEach((s, k) => {
          const v = s.values[i];
          if (v === null || v === undefined) return;
          bars.push({ s: k, i, v, d: barPath(x0 + k * (bw + gap), bw, zero, y(v), true) });
        });
      } else {
        let up = 0;
        let down = 0;
        const tops = [1, -1].map((sign) => d.series.reduce((last, s, k) => ((s.values[i] ?? 0) * sign > 0 ? k : last), -1));
        d.series.forEach((s, k) => {
          const v = s.values[i];
          if (v === null || v === undefined) return;
          const base = v >= 0 ? up : down;
          const end = base + v;
          if (v >= 0) up = end;
          else down = end;
          // a hair of the card between two parts, taken from the upper one's foot
          const a = y(base);
          const b = y(end);
          const part = base !== 0 && Math.abs(a - b) > 3 ? 2 * Math.sign(b - a) : 0;
          bars.push({ s: k, i, v, d: barPath(x0, bw, a + part, b, tops[v >= 0 ? 0 : 1] === k) });
        });
      }
    }
    if (single) {
      const v = d.series[0]!.values;
      const short = v.map((n) => (n === null ? "" : sayShort(n, d.unit)));
      const fits = short.every((t) => textWidth(t, font) <= band - 4);
      const peak = v.reduce<number>((m, n, i) => (n !== null && (m < 0 || n > v[m]!) ? i : m), -1);
      short.forEach((t, i) => {
        if (!t || (!fits && i !== peak)) return;
        marks.push({ text: t, x: clampX(xs[i]!, textWidth(t, font), 0, w), y: v[i]! < 0 ? Math.min(y(v[i]!) + font * 1.15, h - foot + font * 0.2) : y(v[i]!) - font * 0.45 });
      });
    }
  } else {
    d.series.forEach((s, k) => {
      const runs: number[][] = [];
      s.values.forEach((v, i) => {
        if (v === null) return;
        if (i > 0 && s.values[i - 1] !== null) runs.at(-1)!.push(i);
        else runs.push([i]);
      });
      const pt = (i: number) => `${f1(xs[i]!)} ${f1(y(s.values[i]!))}`;
      const path = runs.map((r) => `M${r.map(pt).join("L")}`).join("");
      const fill = d.type === "area" ? runs.filter((r) => r.length > 1).map((r) => `M${f1(xs[r[0]!]!)} ${f1(zero)}L${r.map(pt).join("L")}L${f1(xs[r.at(-1)!]!)} ${f1(zero)}Z`).join("") : undefined;
      const last = lastAt(k);
      const alone = new Set(runs.filter((r) => r.length === 1).map((r) => r[0]!));
      const dots = s.values.flatMap((v, i) => (v !== null && (i === last || alone.has(i)) ? [{ i, x: xs[i]!, y: y(v) }] : []));
      lines.push({ s: k, d: path, ...(fill !== undefined ? { fill } : {}), dots, ys: s.values.map((v) => (v === null ? null : y(v))) });
    });
    if (single) {
      // one line's highest point says what it is
      const v = d.series[0]!.values;
      const peak = v.reduce<number>((m, n, i) => (n !== null && (m < 0 || n > v[m]!) ? i : m), -1);
      if (peak >= 0) {
        const t = sayShort(v[peak]!, d.unit);
        marks.push({ text: t, x: clampX(xs[peak]!, textWidth(t, font), plot.x, w), y: y(v[peak]!) - font * 0.75 });
      }
    }
  }

  // ---------- the names along the bottom ----------
  const names = d.x.labels;
  const xLabels: ChartLayout["xLabels"] = [];
  const place = (i: number, text: string[]) => {
    const half = Math.max(...text.map((t) => textWidth(t, font))) / 2;
    const c = xs[i]!;
    if (c - half < 0) xLabels.push({ x: 0, anchor: "start", lines: text });
    else if (c + half > w) xLabels.push({ x: w, anchor: "end", lines: text });
    else xLabels.push({ x: c, anchor: "middle", lines: text });
  };
  if (wraps) names.forEach((l, i) => l && place(i, wrapped(l, font, band - 6)));
  else {
    // every k-th name, the smallest k at which none touches the next; hours step by a part of the day
    const hours = ordered && names.every((l) => HOUR.test(l)) && n > 2 ? d.x.at![1]! - d.x.at![0]! : 0;
    for (let k = 1; k <= n; k++) {
      if (hours && k > 1 && 1440 % (k * hours) !== 0 && k * hours < 720) continue;
      const at = names.map((_, i) => i).filter((i) => i % k === 0 && names[i]);
      const clear = at.every((i, j) => j === 0 || xs[i]! - xs[at[j - 1]!]! >= (textWidth(names[i]!, font) + textWidth(names[at[j - 1]!]!, font)) / 2 + font * (hours ? 1.6 : 0.8));
      if (!clear && k < n) continue;
      for (const i of at) place(i, wrapped(names[i]!, font, at.length === 1 ? w : Infinity).slice(0, 1));
      break;
    }
  }

  return {
    w,
    h,
    font,
    plot,
    ticks: values.map((v, i) => ({ y: y(v), label: labels[i]!, zero: v === 0 })),
    axis,
    said,
    xLabels,
    bars,
    lines,
    marks,
    ends,
    xs,
    band,
    y,
  };
}

const clampX = (x: number, width: number, lo: number, hi: number) => Math.min(Math.max(x, lo + width / 2), hi - width / 2);

export const STATUS_WORD: Record<ChartStatus, string> = { projected: "projected", simulated: "simulated" };
/** a series' name where it stands alone: what it is, when it isn't measured */
export const endName = (s: { name: string; status?: ChartStatus }) => (s.status ? `${s.name}, ${STATUS_WORD[s.status]}` : s.name);

/** the row nearest a place across the chart */
export function nearestRow(xs: readonly number[], x: number): number {
  let best = 0;
  for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i]! - x) < Math.abs(xs[best]! - x)) best = i;
  return best;
}
