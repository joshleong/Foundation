/**
 * The kinds that run along something: columns and lines over a month, an hour, a name. All of them stand in the one
 * frame (panels/chartLayout.ts: the value axis, where each row stands, which names fit), so two charts side by side
 * agree about where zero is and what a tick looks like.
 */

import { sayAmount, sayEach, sayShort, type ChartPoints } from "@foundation/protocol";
import { chartLayout, endName, fontIn, textWidth, wrapped, type ChartBox, type ChartLayout } from "../panels/chartLayout";
import { box, circle, curve, curveY, dice, dotsAt, f, lineOf, niceUp, POINT, pointRow, RAMP, seg, texture, toneOf, type Pt, type Scene, type Shape, type Stop, type Tone, type Wash, type Words } from "./scene";

type Box = ChartBox;
const foot = (at: ChartLayout) => at.plot.y + at.plot.h;

/** the frame: dotted guides at the round numbers, a ruler along the foot, and the names */
export function frame(at: ChartLayout, o: { guides?: "across" | "up" | "none"; rows?: boolean } = {}): { shapes: Shape[]; words: Words[] } {
  const { plot, font } = at;
  const base = foot(at);
  const shapes: Shape[] = [];
  const words: Words[] = [];
  if (at.axis) words.push({ x: 0, y: font, lines: [at.axis], as: "tick" });
  if (!at.said) for (const t of at.ticks) words.push({ x: plot.x - 8, y: t.y + font * 0.35, lines: [t.label], anchor: "end", as: "tick" });
  const across = at.ticks.filter((t) => !t.zero && Math.abs(t.y - base) > 1);
  if (o.guides !== "none" && o.guides !== "up" && !at.said) shapes.push({ d: across.map((t) => seg(plot.x, t.y, plot.x + plot.w, t.y)).join(""), as: "stroke", cls: "chart-guide" });
  if (o.guides === "up") {
    const every = Math.max(1, Math.ceil(28 / (at.band || 28)));
    const xs = at.xs.filter((_, i) => i % every === 0);
    shapes.push({ d: xs.map((x) => seg(x, plot.y, x, base)).join(""), as: "stroke", cls: "chart-guide" });
    shapes.push({ d: dotsAt(xs.flatMap((x): Pt[] => [[x, plot.y], [x, base]])), as: "dots", width: 3, cls: "chart-guide-end" });
  } else {
    const zero = at.ticks.find((t) => t.zero)?.y ?? base;
    const marks = at.band >= 5 ? at.xs.map((x) => seg(x, base, x, base + 4)).join("") : "";
    shapes.push({ d: `${seg(plot.x, zero, plot.x + plot.w, zero)}${marks}`, as: "stroke", cls: "chart-ruler" });
  }
  for (const l of at.xLabels) words.push({ x: l.x, y: base + font + 8, lines: l.lines, anchor: l.anchor, as: "tick" });
  return { shapes, words };
}

/** what is said at each row, whatever is drawn there */
export function rowStops(d: ChartPoints, at: ChartLayout, on: (i: number) => Shape[]): Stop[] {
  return d.x.labels.map((label, i) => ({
    x: at.xs[i]!,
    title: label || `Row ${i + 1}`,
    rows: [
      ...d.series.map((s, k) => ({ tone: toneOf(d, k), status: s.status, value: s.values[i] === null ? "—" : sayAmount(s.values[i]!, d.unit), name: endName(s) })),
      ...(d.type === "stacked" && d.series.length > 1 ? [{ value: sayAmount(d.series.reduce((n, s) => n + (s.values[i] ?? 0), 0), d.unit), name: "in all" }] : []),
      ...(d.pins ?? []).filter((p) => p.row === i).map((p) => ({ value: "", name: p.text })),
    ],
    on: on(i),
  }));
}
const crossed = (d: ChartPoints, at: ChartLayout) => (i: number): Shape[] => [
  { d: seg(at.xs[i]!, at.plot.y, at.xs[i]!, foot(at)), as: "stroke", cls: "chart-cross" },
  ...d.series.flatMap((s, k): Shape[] => (s.values[i] === null || s.values[i] === undefined ? [] : [{ d: circle(at.xs[i]!, at.y(s.values[i]!), at.font / 3), as: "fill", tone: toneOf(d, k), cls: "chart-dot" }])),
];
const banded = (at: ChartLayout) => (i: number): Shape[] => [{ d: box(at.xs[i]! - at.band / 2, at.plot.y, at.band, at.plot.h), as: "fill", cls: "chart-band" }];

const PIN_LINES = 2;
/** the room notes need over the plot */
export const pinHead = (d: ChartPoints, b: Box) => (d.pins?.length ? fontIn(b) * (PIN_LINES * 1.25) + 10 : 0);
/** the notes: words at the top, a dotted stem down to a ring on the point */
export function pins(d: ChartPoints, at: ChartLayout, y = (row: number, s: number): number | null => (d.series[s]!.values[row] === null ? null : at.y(d.series[s]!.values[row]!))): { shapes: Shape[]; words: Words[] } {
  const shapes: Shape[] = [];
  const words: Words[] = [];
  const { font } = at;
  const list = (d.pins ?? []).map((p) => ({ ...p, x: at.xs[p.row]!, y: y(p.row, p.series) })).sort((a, b) => a.x - b.x);
  const top = (at.axis ? font * 1.6 : 0) + font;
  let taken = -Infinity;
  list.forEach((p, i) => {
    if (p.y === null) return;
    const flip = p.x > at.w * 0.72;
    const room = flip ? p.x - Math.max(taken, 0) - 14 : (list[i + 1] ? (list[i + 1]!.x > at.w * 0.72 ? (list[i + 1]!.x + p.x) / 2 : list[i + 1]!.x) : at.w) - p.x - 14;
    const ring = Math.max(3.5, font / 3.2);
    if (room > font * 4.5 && p.x > taken) {
      const lines = wrapped(p.text, font, Math.min(room, font * 17)).slice(0, PIN_LINES);
      words.push({ x: p.x + (flip ? -8 : 8), y: top, lines, anchor: flip ? "end" : "start", as: "pin" });
      taken = flip ? p.x : p.x + 8 + Math.max(...lines.map((l) => textWidth(l, font)));
      shapes.push({ d: seg(p.x, top - font * 0.8, p.x, p.y - ring), as: "stroke", cls: "chart-stem" });
    }
    shapes.push({ d: circle(p.x, p.y, ring), as: "fill", tone: "card" }, { d: circle(p.x, p.y, ring), as: "stroke", width: 2, tone: d.series.length > 1 ? toneOf(d, p.series) : POINT });
  });
  return { shapes, words };
}

/** a layout of the same rows with other values: for a kind that draws something else on the one frame */
const framed = (d: ChartPoints, b: Box, as: "bar" | "line" | "stacked", values = d.series, says = false) => chartLayout({ ...d, type: as, series: values }, b, { head: pinHead(d, b), says: says && !d.pins?.length });
const endWords = (d: ChartPoints, at: ChartLayout): Words[] => (at.ends ?? []).map((e) => ({ x: at.plot.x + at.plot.w + 8, y: e.y + at.font * 0.35, lines: [endName(d.series[e.s]!)], as: "name", s: e.s }));
const valueWords = (at: ChartLayout): Words[] => at.marks.map((m) => ({ x: m.x, y: m.y, lines: [m.text], anchor: "middle", as: "mark" }));
const keyOf = (d: ChartPoints, always = false) => (always || d.series.length > 1 || d.series.some((s) => s.status) ? d.series.map((s, i) => ({ name: endName(s), tone: toneOf(d, i), status: s.status })) : undefined);
/** the points of a series in unbroken runs */
function runs(v: readonly (number | null)[], at: ChartLayout): { i: number; p: Pt }[][] {
  const out: { i: number; p: Pt }[][] = [];
  v.forEach((n, i) => {
    if (n === null) return;
    const q = { i, p: [at.xs[i]!, at.y(n)] as Pt };
    if (i > 0 && v[i - 1] !== null && out.length) out.at(-1)!.push(q);
    else out.push([q]);
  });
  return out;
}
/** the corners a stepped line turns at */
const stepped = (r: { p: Pt }[]): { p: Pt; hard: true }[] => r.flatMap((q, i) => { const x = i ? (r[i - 1]!.p[0] + q.p[0]) / 2 : 0; return [...(i ? [{ p: [x, r[i - 1]!.p[1]] as Pt, hard: true as const }, { p: [x + 0.01, q.p[1]] as Pt, hard: true as const }] : []), { p: q.p, hard: true as const }]; });
const eased = (r: { p: Pt; hard?: true }[]) => (r.length >= 4 && !r[0]!.hard ? curve(r.map((q) => q.p)) : lineOf(r.map((q) => q.p)));

// ---------- columns ----------

const Y2 = /(-?[\d.]+) (-?[\d.]+)/g;
/** the box a bar's path fills */
function bounds(d: string) {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const m of d.matchAll(Y2)) {
    const [x, y] = [Number(m[1]), Number(m[2])];
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function columns(d: ChartPoints, b: Box): Scene {
  const at = framed(d, b, d.type === "stacked" ? "stacked" : "bar", d.series, d.type === "bar");
  const fr = frame(at);
  const single = d.series.length === 1;
  const about = single ? pointRow(d) : -1;
  // on its own, a series is shaded by height: full at the top of the plot, thinning to the foot
  const shade = (tone: Tone) => ({ x1: 0, y1: at.plot.y, x2: 0, y2: foot(at), stops: [{ at: 0, tone, opacity: 1 }, { at: 1, tone, opacity: 0.42 }] });
  const fills = single ? [shade(1), shade(POINT)] : undefined;
  const shapes = at.bars.flatMap((m): Shape[] => {
    const status = d.series[m.s]!.status;
    // one series is about one row; several, about one series, or one row with the rest stepped back
    const tone = single ? (m.i === about ? POINT : 1) : toneOf(d, m.s);
    const quiet = !single && d.focus?.row !== undefined && m.i !== d.focus.row;
    const base = { cls: "chart-bar", s: m.s, i: m.i, v: m.v, order: m.i, ...(quiet ? { opacity: 0.45 } : {}) };
    if (!status) return [{ d: m.d, as: "fill", tone, ...base, ...(single ? { fill: m.i === about ? 1 : 0 } : {}) }];
    const r = bounds(m.d);
    return [{ d: m.d, as: "fill", tone, ...base, status }, ...texture(r.x, r.y, r.w, r.h, status, tone, { order: m.i, ...(quiet ? { opacity: 0.45 } : {}) })];
  });
  const p = pins(d, at, (row, s) => {
    const m = at.bars.filter((q) => q.i === row && (d.type === "stacked" || q.s === s)).map((q) => bounds(q.d).y);
    return m.length ? Math.min(...m) : null;
  });
  return { w: at.w, h: at.h, font: at.font, shapes: [...fr.shapes, ...shapes, ...p.shapes], words: [...fr.words, ...(d.pins?.length ? [] : valueWords(at)), ...p.words], fills, stops: rowStops(d, at, banded(at)), key: keyOf(d), enter: "rise", foot: at.ticks.find((t) => t.zero)?.y ?? foot(at) };
}

/** columns of dots: each dot the same amount, so a taller column is more dots, not a bigger shape */
export function dotColumns(d: ChartPoints, b: Box): Scene {
  const at = framed(d, b, d.series.length > 1 ? "stacked" : "bar");
  const n = d.x.labels.length;
  const pitch = Math.max(4.5, Math.min(at.font * 0.62, at.band * 0.8));
  const wide = Math.max(1, Math.min(5, Math.floor((at.band * 0.8) / pitch)));
  const top = Math.max(...at.ticks.map((t) => Math.abs(at.y(t.zero ? 0 : 0) - t.y)), 1);
  const most = Math.max(...d.x.labels.map((_, i) => d.series.reduce((m, s) => m + Math.abs(s.values[i] ?? 0), 0)));
  const tall = (at.y(0) - at.y(most)) || top;
  const per = niceUp(most / (Math.max(1, Math.floor(tall / pitch)) * wide));
  // the pitch the scale asks for, so a column of dots ends where the axis says
  const step = ((at.y(0) - at.y(per * wide)) || pitch) as number;
  const about = d.series.length === 1 ? pointRow(d) : -1;
  const groups = new Map<string, { at: Pt[]; tone: Tone; status: Shape["status"]; quiet: boolean }>();
  for (let i = 0; i < n; i++) {
    let k = 0;
    d.series.forEach((s, j) => {
      const v = s.values[i];
      if (!v || v < 0) return;
      const tone = i === about ? POINT : d.series.length === 1 ? 1 : toneOf(d, j);
      const key = `${tone}${s.status ?? ""}`;
      const g = groups.get(key) ?? { at: [], tone, status: s.status, quiet: false };
      groups.set(key, g);
      for (let c = 0; c < Math.max(1, Math.round(v / per)); c++, k++) {
        const [cx, cy] = [k % wide, Math.floor(k / wide)];
        g.at.push([at.xs[i]! + (cx - (wide - 1) / 2) * Math.min(pitch, step), at.y(0) - (cy + 0.5) * step]);
      }
    });
  }
  const size = Math.max(2.2, Math.min(step, pitch) * 0.56);
  const shapes = [...groups.values()].flatMap((g): Shape[] =>
    g.status === "projected"
      ? [{ d: g.at.map(([x, y]) => circle(x, y, size / 2 - 0.5)).join(""), as: "stroke", width: 1.1, tone: g.tone, cls: "chart-dots", status: g.status }]
      : [{ d: dotsAt(g.at), as: "dots", width: g.status ? size * 0.6 : size, tone: g.tone, cls: "chart-dots", status: g.status }],
  );
  const fr = frame(at);
  const p = pins(d, at, (row) => at.y(d.series.reduce((m, s) => m + (s.values[row] ?? 0), 0)));
  return { w: at.w, h: at.h, font: at.font, shapes: [...fr.shapes, ...shapes, ...p.shapes], words: [...fr.words, ...p.words], stops: rowStops({ ...d, type: d.series.length > 1 ? "stacked" : d.type }, at, banded(at)), key: keyOf(d), says: `1 dot is ${sayEach(per, d.unit)}`, enter: "uncover" };
}

export function lollipop(d: ChartPoints, b: Box): Scene {
  const at = framed(d, b, "bar", d.series, true);
  const beside = d.series.length;
  const gap = Math.min(at.band / (beside + 1), at.font * 1.6);
  const r = Math.max(3, Math.min(at.font * 0.42, at.band / (beside * 2.4)));
  const about = beside === 1 ? pointRow(d) : -1;
  const shapes = d.series.flatMap((s, k) =>
    s.values.flatMap((v, i): Shape[] => {
      if (v === null) return [];
      const x = at.xs[i]! + (k - (beside - 1) / 2) * gap;
      const tone = i === about ? POINT : beside === 1 ? 1 : toneOf(d, k);
      const [y0, y1] = [at.y(0), at.y(v)];
      return [
        { d: seg(x, y0, x, y1 + (y1 < y0 ? r : -r)), as: "stroke", width: 1.5, tone, order: i, ...(s.status === "projected" ? { dash: "3 3" } : s.status ? { dash: "1 3" } : {}) },
        { d: circle(x, y1, r), as: s.status ? "stroke" : "fill", width: 1.5, tone, cls: "chart-bead", status: s.status, s: k, i, v, order: i },
      ];
    }),
  );
  const fr = frame(at);
  const p = pins(d, at);
  return { w: at.w, h: at.h, font: at.font, shapes: [...fr.shapes, ...shapes, ...p.shapes], words: [...fr.words, ...(d.pins?.length ? [] : valueWords(at).map((m) => ({ ...m, y: m.y - r }))), ...p.words], stops: rowStops(d, at, banded(at)), key: keyOf(d), enter: "rise", foot: at.y(0) };
}

const WHOLE = /^(?:grand |sub)?total|^net\b|^left\b|^end\b|^sum\b/i;
/** each step stands on the last. A row called Total, Net or Left that comes to what is there is drawn from zero, whole */
export function waterfall(d: ChartPoints, b: Box): Scene {
  const v = d.series[0]!.values;
  let sum = 0;
  const steps = v.map((n, i) => {
    const whole = n !== null && i > 0 && WHOLE.test(d.x.labels[i]!) && Math.abs(n - sum) <= Math.max(1e-9, Math.abs(sum) * 0.011);
    const from = whole ? 0 : sum;
    if (!whole) sum += n ?? 0;
    return { from, to: whole ? n! : sum, whole, n };
  });
  const lo = Math.min(0, ...steps.map((s) => Math.min(s.from, s.to)));
  // every step says itself when there is room; then an axis would say it twice
  const told = steps.every((s) => s.n === null || textWidth(`+${sayShort(s.n, d.unit)}`, fontIn(b)) < b.w / d.x.labels.length - 2);
  const at = framed(d, b, "bar", [{ ...d.series[0]!, values: steps.map((s) => Math.max(s.from, s.to)) }, ...(lo < 0 ? [{ name: "", values: steps.map(() => lo) }] : [])], told);
  const wide = Math.min(at.font * 3.2, at.band * 0.62);
  const status = d.series[0]!.status;
  const about = d.focus?.row ?? steps.reduce((m, s, i) => (s.whole ? i : m), -1);
  const shapes: Shape[] = [];
  const words: Words[] = [];
  steps.forEach((s, i) => {
    if (s.n === null) return;
    const [ya, yb] = [at.y(s.from), at.y(s.to)];
    const [top, h] = [Math.min(ya, yb), Math.max(1.5, Math.abs(ya - yb))];
    const tone: Tone = i === about ? POINT : s.whole ? 1 : s.n >= 0 ? 1 : 3;
    shapes.push(...texture(at.xs[i]! - wide / 2, top, wide, h, status, tone, { cls: "chart-bar", s: 0, i, v: s.n, order: i, ...(status ? { status } : {}) }));
    if (i < steps.length - 1) shapes.push({ d: seg(at.xs[i]! + wide / 2 + 2, yb, at.xs[i + 1]! - wide / 2 - 2, yb), as: "stroke", cls: "chart-stem" });
    const say = `${!s.whole && s.n > 0 && i > 0 ? "+" : ""}${sayShort(s.n, d.unit)}`;
    if (textWidth(say, at.font) < at.band - 2) words.push({ x: at.xs[i]!, y: s.to >= s.from ? top - at.font * 0.5 : top + h + at.font * 1.15, lines: [say], anchor: "middle", as: "mark" });
  });
  const fr = frame(at);
  return { w: at.w, h: at.h, font: at.font, shapes: [...fr.shapes, ...shapes], words: [...fr.words, ...words], stops: rowStops(d, at, banded(at)).map((s, i) => ({ ...s, rows: [...s.rows, ...(steps[i]!.whole ? [] : [{ value: sayAmount(steps[i]!.to, d.unit), name: "so far" }])] })), key: keyOf(d), enter: "uncover" };
}

// ---------- lines ----------

/** a wash that is there at the line and gone at zero, on whichever side of zero the line is */
function fading(at: ChartLayout, base: number, tone: Tone, most: number): Wash {
  const [top, low] = [Math.min(at.plot.y, base), Math.max(foot(at), base)];
  const z = (base - top) / (low - top || 1);
  // it thins quickly at first, then slowly: a light under the line, not a block
  const above = [[0, most], [0.45, most * 0.42], [1, 0]].map(([k, o]) => ({ at: k! * z, tone, opacity: o! }));
  return { x1: 0, y1: top, x2: 0, y2: low, stops: z > 0.995 ? above : [...above, { at: z + (1 - z) * 0.55, tone, opacity: most * 0.42 }, { at: 1, tone, opacity: most }] };
}
/** the shade under a line, fading out before zero: a wash when it is measured, and in it fine lines when projected, dots when simulated */
function under(r: { p: Pt; hard?: true }[], at: ChartLayout, base: number, status: Shape["status"], tone: Tone, scene: { fills: NonNullable<Scene["fills"]> }): Shape[] {
  if (r.length < 2) return [];
  const pts = r.map((q) => q.p);
  const [x0, x1] = [pts[0]![0], pts.at(-1)![0]];
  const wash = (most: number) => scene.fills.push(fading(at, base, tone, most)) - 1;
  const area: Shape = { d: `${eased(r)}L${f(x1)} ${f(base)}L${f(x0)} ${f(base)}Z`, as: "fill", fill: wash(status ? 0.2 : 0.46), cls: "chart-fill" };
  if (!status) return [area];
  const y = r.length >= 4 && !r[0]!.hard ? curveY(pts) : straightY(pts);
  const n = Math.max(2, Math.round((x1 - x0) / (status === "projected" ? 6 : 7)));
  const xs = Array.from({ length: n + 1 }, (_, i) => x0 + ((x1 - x0) * i) / n);
  if (status === "projected") return [area, { d: xs.map((x) => seg(x, y(x), x, base)).join(""), as: "stroke", width: 1, fill: wash(0.8), cls: "chart-fill" }];
  const dots: Pt[] = [];
  for (const x of xs) {
    const [a, z] = [Math.min(y(x), base) + 4, Math.max(y(x), base) - 4];
    for (let q = base > y(x) ? z : a; q >= a && q <= z; q += base > y(x) ? -7 : 7) dots.push([x, q]);
  }
  return [area, { d: dotsAt(dots.slice(0, 6000)), as: "dots", width: 1.7, fill: wash(0.9), cls: "chart-fill" }];
}
/** a light round the one point a line is about */
function lit(x: number, y: number, r: number, scene: { fills: NonNullable<Scene["fills"]> }): Shape[] {
  scene.fills.push({ x1: x, y1: y, x2: x, y2: y, r: r * 4.5, stops: [{ at: 0, tone: POINT, opacity: 0.5 }, { at: 1, tone: POINT, opacity: 0 }] });
  return [{ d: circle(x, y, r * 4.5), as: "fill", fill: scene.fills.length - 1, cls: "chart-lit" }, { d: circle(x, y, r), as: "fill", tone: POINT, cls: "chart-dot" }];
}
const straightY = (pts: readonly Pt[]) => (x: number) => {
  let i = 0;
  while (i < pts.length - 2 && x > pts[i + 1]![0]) i++;
  const [[a, p], [c, q]] = [pts[i]!, pts[i + 1] ?? pts[i]!];
  return p + ((q - p) * (x - a)) / (c - a || 1);
};

export function lines(points: ChartPoints, b: Box): Scene {
  // a line on its own is what the chart is about
  const d = points.series.length > 1 ? points : { ...points, focus: { ...points.focus, series: 0 } };
  const at = chartLayout(d.type === "area" ? d : { ...d, type: d.type === "figure" ? "area" : "line" }, b, { head: pinHead(d, b), bare: d.type === "figure" });
  const scene = { fills: [] as NonNullable<Scene["fills"]> };
  const base = at.ticks.find((t) => t.zero)?.y ?? foot(at);
  const shapes: Shape[] = [];
  // the one it is about is drawn last, over the rest
  const order = d.series.map((_, i) => i).sort((a, c) => Number(d.focus?.series === a) - Number(d.focus?.series === c));
  for (const k of order) {
    const s = d.series[k]!;
    const tone = toneOf(d, k);
    const rs = runs(s.values, at);
    // the one it is about has the shade; in an area every series has
    if (d.type === "area" || d.focus?.series === k) for (const r of d.type === "step" ? rs.map(stepped) : rs) shapes.push(...under(r, at, base, s.status, tone, scene));
    const path = d.type === "step" ? rs.map((r) => r.reduce((o, q, i) => (i ? `${o}H${f((r[i - 1]!.p[0] + q.p[0]) / 2)}V${f(q.p[1])}H${f(q.p[0])}` : `M${f(q.p[0])} ${f(q.p[1])}`), "")).join("") : rs.map(eased).join("");
    shapes.push({ d: path, as: "stroke", width: d.focus?.series === k ? 2.5 : 1.75, tone, cls: "chart-stroke", status: s.status, s: k });
    const dots = at.lines[k]!.dots;
    if (d.type !== "step") shapes.push({ d: dots.map((p) => circle(p.x, p.y, at.font / 4)).join(""), as: "fill", tone, cls: "chart-dot" });
  }
  const fr = frame(at);
  const p = pins(d, at);
  // a line on its own is lit at its highest point, the one it says
  const high = points.series.length === 1 && d.type !== "step" && !d.pins?.length ? pointRow({ ...points, focus: undefined }) : -1;
  if (high >= 0) shapes.push(...lit(at.xs[high]!, at.y(points.series[0]!.values[high]!), at.font / 3, scene));
  return { w: at.w, h: at.h, font: at.font, shapes: [...fr.shapes, ...shapes, ...p.shapes], words: [...fr.words, ...endWords(d, at), ...(d.pins?.length || points.headline?.value === points.series[0]!.values[high] ? [] : valueWords(at)), ...p.words], ...scene, stops: rowStops(d, at, crossed(d, at)), key: at.ends ? undefined : keyOf(d), enter: "uncover" };
}

/** fine upright lines under one curve, and one of them picked out: a height you can almost touch */
export function needles(d: ChartPoints, b: Box): Scene {
  const at = framed(d, b, "line");
  const s = d.series[0]!;
  const about = pointRow(d);
  const base = at.ticks.find((t) => t.zero)?.y ?? foot(at);
  const shapes: Shape[] = [];
  const gap = at.font < 12 ? 5 : 6.5;
  for (const r of runs(s.values, at)) {
    const pts = r.map((q) => q.p);
    const [x0, x1] = [pts[0]![0], pts.at(-1)![0]];
    const y = pts.length >= 5 ? curveY(pts) : straightY(pts);
    const n = Math.max(r.length - 1, Math.round((x1 - x0) / gap));
    const xs = r.length === 1 ? [x0] : Array.from({ length: n + 1 }, (_, i) => x0 + ((x1 - x0) * i) / n);
    const near = about >= 0 ? at.xs[about]! : -99;
    const kept = xs.filter((x) => Math.abs(x - near) > gap * 0.7);
    if (s.status === "simulated") shapes.push({ d: dotsAt(kept.flatMap((x) => { const o: Pt[] = []; for (let q = base - 3; q > y(x); q -= 6) o.push([x, q]); return o; })), as: "dots", width: 1.7, tone: 3 });
    else shapes.push({ d: kept.map((x) => seg(x, y(x), x, base)).join(""), as: "stroke", width: 1.25, tone: 3, ...(s.status ? { dash: "4 3" } : {}), cls: "chart-needles" });
  }
  if (about >= 0 && s.values[about] !== null) {
    const [x, y] = [at.xs[about]!, at.y(s.values[about]!)];
    const r = Math.max(5, at.font * 0.6);
    shapes.push({ d: seg(x, y, x, base), as: "stroke", width: 3, tone: POINT }, { d: circle(x, y, r), as: "fill", tone: POINT, cls: "chart-bead", i: about, v: s.values[about]! });
  }
  const fr = frame(at);
  const p = pins(d, at);
  const say = about >= 0 && !d.pins?.length ? [{ x: at.xs[about]! + (at.xs[about]! > at.w * 0.8 ? -at.font : at.font), y: at.y(s.values[about]!) - at.font * 0.2, lines: [sayShort(s.values[about]!, d.unit)], anchor: at.xs[about]! > at.w * 0.8 ? ("end" as const) : ("start" as const), as: "mark" as const }] : [];
  return { w: at.w, h: at.h, font: at.font, shapes: [...fr.shapes, ...shapes, ...p.shapes], words: [...fr.words, ...say, ...p.words], stops: rowStops(d, at, crossed({ ...d, focus: { series: 0 } }, at)), key: keyOf(d), enter: "rise", foot: base };
}

const FIELD_DOTS = 2600;
/** one curve as a cloud: every dot the same amount, thickest along the top, so where there is more there is more of it */
export function field(d: ChartPoints, b: Box): Scene {
  const at = framed(d, b, "line");
  const s = d.series[0]!;
  const roll = dice(d.x.labels.length * 7919 + Math.round(at.w));
  const base = at.ticks.find((t) => t.zero)?.y ?? foot(at);
  const about = pointRow(d);
  const sum = s.values.reduce<number>((n, v) => n + Math.abs(v ?? 0), 0);
  const per = niceUp(sum / Math.min(FIELD_DOTS, (at.plot.w * at.plot.h) / 55));
  const sizes: [Pt[], Pt[], Pt[], Pt[]] = [[], [], [], []];
  const n = d.x.labels.length;
  for (const r of runs(s.values, at)) {
    const y = r.length > 1 ? (r.length >= 5 ? curveY : straightY)(r.map((q) => q.p)) : () => r[0]!.p[1];
    r.forEach((q, j) => {
      const [left, right] = [j ? (r[j - 1]!.p[0] + q.p[0]) / 2 : q.p[0] - (r[1] ? 0 : 8), j < r.length - 1 ? (r[j + 1]!.p[0] + q.p[0]) / 2 : q.p[0] + (r[1] ? 0 : 8)];
      for (let k = 0; k < Math.round(Math.abs(s.values[q.i]!) / per); k++) {
        const x = left + roll() * (right - left);
        // how far under the curve: most lie close to it, a few fall a long way
        const deep = roll() ** 3.2;
        const yy = y(x) + deep * (base - y(x));
        const near = about >= 0 && n > 1 && Math.abs(x - at.xs[about]!) < Math.max(at.band * 0.5, 10) && deep < 0.35;
        (near ? sizes[3] : deep < 0.05 ? sizes[0] : deep < 0.3 ? sizes[1] : sizes[2]).push([x, yy]);
      }
    });
  }
  const shapes: Shape[] = [
    { d: dotsAt(sizes[2]), as: "dots", width: 1.3, tone: 3, opacity: 0.7 },
    { d: dotsAt(sizes[1]), as: "dots", width: 2.1, tone: 1, opacity: 0.8 },
    { d: dotsAt(sizes[0]), as: "dots", width: 3.2, tone: 1 },
    { d: dotsAt(sizes[3]), as: "dots", width: 3, tone: POINT, cls: "chart-point" },
  ];
  const fr = frame(at, { guides: "up" });
  const p = pins(d, at);
  return { w: at.w, h: at.h, font: at.font, shapes: [...fr.shapes, ...shapes, ...p.shapes], words: [...fr.words, ...(d.pins?.length ? [] : valueWords(at)), ...p.words], stops: rowStops(d, at, crossed({ ...d, focus: { series: 0 } }, at)), key: keyOf(d), says: `1 dot is ${sayEach(per, d.unit)}, placed at random under the line`, enter: "uncover" };
}

/** the middle as a line, and what lies between the low and the high as a wash */
export function band(d: ChartPoints, b: Box): Scene {
  const at = framed(d, b, "line");
  const [lo, mid, hi] = d.series as [ChartPoints["series"][number], ChartPoints["series"][number], ChartPoints["series"][number]];
  const shapes: Shape[] = [];
  const whole = d.x.labels.map((_, i) => (lo.values[i] === null || hi.values[i] === null ? null : 1));
  let run: number[] = [];
  const flush = () => {
    if (run.length > 1) {
      const up = run.map((i): Pt => [at.xs[i]!, at.y(hi.values[i]!)]);
      const down = run.map((i): Pt => [at.xs[i]!, at.y(lo.values[i]!)]);
      const [yh, yl] = [curveY(up), curveY(down)];
      const n = Math.max(2, Math.round((up.at(-1)![0] - up[0]![0]) / 6));
      const xs = Array.from({ length: n + 1 }, (_, i) => up[0]![0] + ((up.at(-1)![0] - up[0]![0]) * i) / n);
      shapes.push({ d: `${curve(up)}${curve([...down].reverse()).replace("M", "L")}Z`, as: "fill", tone: 2, opacity: 0.12 }, { d: xs.map((x) => seg(x, yh(x), x, yl(x))).join(""), as: "stroke", width: 1, tone: 2, opacity: 0.55 });
    }
    run = [];
  };
  whole.forEach((w, i) => (w ? run.push(i) : flush()));
  flush();
  shapes.push({ d: runs(mid.values, at).map(eased).join(""), as: "stroke", width: 2.5, tone: POINT, cls: "chart-stroke", status: mid.status, s: 1 });
  const fr = frame(at);
  const p = pins({ ...d, pins: d.pins?.map((q) => ({ ...q, series: 1 })) }, at);
  const stops = rowStops(d, at, crossed({ ...d, series: [mid], focus: { series: 0 } }, at)).map((s) => ({ ...s, rows: s.rows.map((r, i) => ({ ...r, tone: i === 1 ? POINT : i < 3 ? (2 as Tone) : r.tone })) }));
  return { w: at.w, h: at.h, font: at.font, shapes: [...fr.shapes, ...shapes, ...p.shapes], words: [...fr.words, ...p.words], stops, key: [{ name: endName(mid), tone: POINT, status: mid.status }, { name: `${lo.name} to ${hi.name}`, tone: 2, status: "projected" }], enter: "uncover" };
}

/** many lines read as one shape, with one of them drawn over the rest */
export function contours(d: ChartPoints, b: Box): Scene {
  const at = framed(d, b, "line");
  const peak = (s: ChartPoints["series"][number]) => Math.max(...s.values.map((v) => v ?? -Infinity));
  const main = d.focus?.series ?? d.series.reduce((m, s, i) => (peak(s) > peak(d.series[m]!) ? i : m), 0);
  const rest = d.series.flatMap((s, i) => (i === main ? [] : runs(s.values, at).map((r) => curve(r.map((q) => q.p))))).join("");
  const r = runs(d.series[main]!.values, at);
  const scene = { fills: [] as NonNullable<Scene["fills"]> };
  const base = at.ticks.find((t) => t.zero)?.y ?? foot(at);
  const shapes: Shape[] = [
    ...r.flatMap((q) => under(q, at, base, undefined, POINT, scene)),
    { d: rest, as: "stroke", width: 1, tone: 3, dash: "3 3", opacity: 0.75, cls: "chart-family" },
    { d: r.map((q) => curve(q.map((p) => p.p))).join(""), as: "stroke", width: 2.5, tone: POINT, cls: "chart-stroke", s: main, status: d.series[main]!.status },
  ];
  const fr = frame(at);
  const p = pins({ ...d, focus: { series: main }, pins: d.pins?.map((q) => ({ ...q, series: q.series || main })) }, at);
  const stops: Stop[] = d.x.labels.map((l, i) => {
    const v = d.series.flatMap((s) => (s.values[i] === null ? [] : [s.values[i]!]));
    const at0 = d.series[main]!.values[i];
    return {
      x: at.xs[i]!,
      title: l,
      rows: [{ tone: POINT, value: at0 === null || at0 === undefined ? "—" : sayAmount(at0, d.unit), name: endName(d.series[main]!) }, ...(v.length ? [{ tone: 3 as Tone, value: `${sayAmount(Math.min(...v), d.unit)} to ${sayAmount(Math.max(...v), d.unit)}`, name: `all ${d.series.length}` }] : [])],
      on: crossed({ ...d, series: [d.series[main]!], focus: { series: 0 } }, at)(i),
    };
  });
  return { w: at.w, h: at.h, font: at.font, shapes: [...fr.shapes, ...shapes, ...p.shapes], words: [...fr.words, ...p.words], ...scene, stops, key: [{ name: endName(d.series[main]!), tone: POINT, status: d.series[main]!.status }, { name: `the other ${d.series.length - 1}`, tone: 3, mark: "line" }], enter: "uncover" };
}

/** many lines that cross, each number a small ring on its own: who overtook whom, and where they bunch */
export function streams(d: ChartPoints, b: Box): Scene {
  const at = framed(d, b, "line");
  const few = d.series.length <= 5;
  const tone = (k: number): Tone => (few ? toneOf(d, k) : k === d.focus?.series ? POINT : ([1, 3, 2, 4] as const)[k % 4]!);
  const shapes: Shape[] = [];
  const order = d.series.map((_, i) => i).sort((a, c) => Number(d.focus?.series === a) - Number(d.focus?.series === c));
  const r = Math.max(2, Math.min(4.5, at.band / 5, at.font / 3));
  for (const k of order) {
    const rs = runs(d.series[k]!.values, at);
    const main = d.focus?.series === k;
    shapes.push({ d: rs.map((q) => curve(q.map((p) => p.p))).join(""), as: "stroke", width: main ? 2.25 : 1, tone: tone(k), opacity: main || few ? 1 : 0.7, cls: "chart-stroke", s: k, status: d.series[k]!.status });
    const rings = rs.flat().map((q) => circle(q.p[0], q.p[1], main ? r * 1.25 : r)).join("");
    if (d.series.length * d.x.labels.length <= 1200) shapes.push({ d: rings, as: "fill", tone: "card" }, { d: rings, as: "stroke", width: main ? 2 : 1.25, tone: tone(k), cls: "chart-rings" });
  }
  const fr = frame(at);
  const p = pins(d, at);
  const stops = rowStops(d, at, crossed({ ...d, series: d.series.slice(0, 5) }, at)).map((s, i) => (few ? s : { ...s, rows: top(d, i, tone) }));
  return { w: at.w, h: at.h, font: at.font, shapes: [...fr.shapes, ...shapes, ...p.shapes], words: [...fr.words, ...endWords(d, at), ...p.words], stops, key: at.ends || !few ? undefined : keyOf(d), enter: "uncover" };
}
/** the highest few at a row, and the one picked out */
function top(d: ChartPoints, i: number, tone: (k: number) => Tone): Stop["rows"] {
  const list = d.series.map((s, k) => ({ k, v: s.values[i] ?? null })).filter((x): x is { k: number; v: number } => x.v !== null).sort((a, b) => b.v - a.v);
  const some = list.slice(0, 5);
  const main = d.focus?.series;
  if (main !== undefined && !some.some((x) => x.k === main)) some.push(...list.filter((x) => x.k === main));
  return some.map((x) => ({ tone: tone(x.k), value: sayAmount(x.v, d.unit), name: endName(d.series[x.k]!) }));
}

/** each series a curtain standing in depth, its colour climbing with its height, lit where it is about something */
export function surface(d: ChartPoints, b: Box): Scene {
  const flat = framed(d, b, "line");
  const { font } = flat;
  const n = d.x.labels.length;
  const deep = d.series.length;
  const left = flat.plot.x + 6;
  // the floor: x runs right and a little down, depth runs right and up
  const names = deep > 1 ? Math.min(flat.w * 0.2, Math.max(...d.series.map((s) => textWidth(endName(s), font))) + 14) : 10;
  const span = flat.w - left - names;
  const [ux, uy] = [span * (deep > 1 ? 0.72 : 0.86), flat.h * 0.1];
  const [vx, vy] = [span - ux, -flat.h * (deep > 1 ? 0.24 : 0.14)];
  const low = flat.h - font * 2.2 - uy;
  const tall = low + vy - font * (d.pins?.length ? 4 : 1.6);
  const [from, to] = [flat.ticks[0]!, flat.ticks.at(-1)!];
  const vals = flat.ticks.map((t) => (from.y - t.y) / (from.y - to.y || 1));
  const share = (v: number) => (from.y - flat.y(v)) / (from.y - to.y || 1);
  const at = (a: number, z: number, u: number): Pt => [left + a * ux + z * vx, low + a * uy + z * vy - u * tall];
  const line = (p: Pt, q: Pt) => seg(p[0], p[1], q[0], q[1]);
  const steps = [0, 0.25, 0.5, 0.75, 1];
  const shapes: Shape[] = [
    { d: [...steps.map((s) => line(at(s, 0, 0), at(s, 1, 0))), ...steps.map((s) => line(at(0, s, 0), at(1, s, 0))), ...vals.map((u) => line(at(0, 0, u), at(0, 1, u))), ...steps.map((s) => line(at(0, s, 0), at(0, s, 1)))].join(""), as: "stroke", cls: "chart-floor" },
    { d: `${line(at(0, 0, 0), at(0, 0, 1))}${line(at(0, 0, 0), at(1, 0, 0))}`, as: "stroke", cls: "chart-ruler" },
  ];
  const fills: NonNullable<Scene["fills"]> = [];
  const span01 = d.x.at ? d.x.at.map((q) => (q - d.x.at![0]!) / (d.x.at!.at(-1)! - d.x.at![0]! || 1)) : d.x.labels.map((_, i) => (n > 1 ? i / (n - 1) : 0.5));
  const words: Words[] = flat.ticks.map((t, i) => ({ x: left - 8, y: at(0, 0, vals[i]!)[1] + font * 0.35, lines: [t.label], anchor: "end", as: "tick" }));
  if (flat.axis) words.push({ x: 0, y: font, lines: [flat.axis], as: "tick" });
  const best = (k: number) => Math.max(...d.series[k]!.values.map((v) => v ?? -Infinity));
  const main = d.focus?.series ?? d.series.reduce((m, _, k) => (best(k) > best(m) ? k : m), 0);
  const about = pointRow(d, main);
  const highest = Math.max(0.01, share(best(main)));
  const zOf = (k: number) => (deep === 1 ? 0.5 : 1 - k / (deep - 1)) * 0.92 + 0.04;
  // the farthest first
  const spots: { [k: number]: Pt[] } = {};
  d.series.map((_, k) => k).sort((a, c) => zOf(c) - zOf(a)).forEach((k) => {
    const pts = d.series[k]!.values.flatMap((v, i) => (v === null ? [] : [{ i, u: share(v), p: at(span01[i]!, zOf(k), share(v)) }]));
    spots[k] = [];
    for (const q of pts) spots[k]![q.i] = q.p;
    if (pts.length < 2) return;
    const [a, z] = [at(span01[pts[0]!.i]!, zOf(k), 0), at(span01[pts.at(-1)!.i]!, zOf(k), 0)];
    const body = `${curve(pts.map((q) => q.p))}L${f(z[0])} ${f(z[1])}L${f(a[0])} ${f(a[1])}Z`;
    // its colour is its height, the same on every curtain: the ramp runs from its foot to the highest there is
    const floor = (a[1] + z[1]) / 2;
    const lift = Math.min(...pts.map((q) => q.p[1]));
    fills.push({ x1: 0, y1: floor, x2: 0, y2: floor - highest * tall, stops: RAMP.map((tone, i) => ({ at: i / 5, tone, opacity: 0.94 })) }, { x1: 0, y1: lift, x2: 0, y2: Math.max(a[1], z[1]), stops: [{ at: 0, tone: "card", opacity: 0 }, { at: 0.35, tone: "card", opacity: 0.16 }, { at: 1, tone: "card", opacity: 0.94 }] });
    shapes.push({ d: body, as: "fill", tone: "card" }, { d: body, as: "fill", fill: fills.length - 2 }, { d: body, as: "fill", fill: fills.length - 1 }, { d: curve(pts.map((q) => q.p)), as: "stroke", width: 1.5, fill: fills.length - 2, cls: "chart-crest", s: k });
    if (deep > 1) words.push({ x: z[0] + 6, y: z[1] + font * 0.35, lines: wrapped(endName(d.series[k]!), font, Math.max(20, flat.w - z[0] - 6)).slice(0, 1), as: "name", s: k });
  });
  const lit = about >= 0 ? spots[main]?.[about] : undefined;
  if (lit) {
    fills.push({ x1: lit[0], y1: lit[1], x2: lit[0], y2: lit[1], r: font * 3, stops: [{ at: 0, tone: "r5", opacity: 0.9 }, { at: 0.22, tone: "r5", opacity: 0.42 }, { at: 1, tone: "r5", opacity: 0 }] });
    shapes.push({ d: circle(lit[0], lit[1], font * 3), as: "fill", fill: fills.length - 1 }, { d: circle(lit[0], lit[1], font * 0.32), as: "fill", tone: "r5" });
    const right = lit[0] > flat.w * 0.75;
    words.push({ x: lit[0] + (right ? -font : font), y: lit[1] - font * 0.9, lines: [`${sayShort(d.series[main]!.values[about]!, d.unit)}  ${d.x.labels[about]}`], anchor: right ? "end" : "start", as: "mark" });
  }
  // the names along the front edge, thinned until none touches the next
  for (let every = 1; every <= n; every++) {
    const some = d.x.labels.map((l, i) => ({ l, p: at(span01[i]!, 0, 0), i })).filter((q) => q.i % every === 0);
    if (every < n && some.some((q, i) => i && q.p[0] - some[i - 1]!.p[0] < (textWidth(q.l, font) + textWidth(some[i - 1]!.l, font)) / 2 + font)) continue;
    for (const q of some) words.push({ x: Math.max(q.p[0], textWidth(q.l, font) / 2), y: q.p[1] + font * 1.5, lines: [q.l], anchor: "middle", as: "tick" });
    break;
  }
  const xs = d.x.labels.map((_, i) => spots[main]?.[i]?.[0] ?? at(span01[i]!, zOf(main), 0)[0]);
  const stops = rowStops(d, { ...flat, xs }, (i) => d.series.flatMap((_, k): Shape[] => { const p = spots[k]?.[i]; return p ? [{ d: line(p, at(span01[i]!, zOf(k), 0)), as: "stroke", cls: "chart-cross" }, { d: circle(p[0], p[1], font / 3.2), as: "fill", tone: "r5", cls: "chart-dot" }] : []; }));
  return { w: flat.w, h: flat.h, font, shapes, words, fills, stops: stops.map((s) => ({ ...s, rows: s.rows.map((r) => ({ ...r, tone: deep > 1 ? undefined : r.tone })) })), enter: "uncover" };
}

/** one number, and under it how it got there: a line with no axis, its first and last rows named */
export function figure(d: ChartPoints, b: Box): Scene {
  const all = lines(d, b);
  const base = b.h - all.font * 0.5;
  const ends = d.x.labels.length > 1 ? [d.x.labels[0]!, d.x.labels.at(-1)!] : d.x.labels;
  return { ...all, shapes: all.shapes.filter((s) => s.cls !== "chart-guide"), words: ends.map((l, i): Words => ({ x: i ? all.w : 0, y: base, lines: [l], anchor: i ? "end" : "start", as: "tick" })) };
}
