/**
 * The kinds that read down a list: a name, a mark that runs to the right, and its value. Names keep their own column, so
 * long ones read, and every kind here lines up with a table standing beside it.
 */

import { sayAmount, sayDay, sayShort, sayTicks, type ChartPoints } from "@foundation/protocol";
import { endName, fontFor, niceTicks, textWidth, wrapped } from "../panels/chartLayout";
import { box, circle, f, POINT, pointRow, seg, texture, toneOf, type Scene, type Shape, type Stop, type Tone, type Words } from "./scene";

type Box = { w: number; h: number };

/** the list: how wide the names are, how tall a row is, and which of them can be named */
function list(d: ChartPoints, b: Box, o: { head?: number; foot?: number; value?: number; names?: string[] } = {}) {
  const w = Math.max(120, b.w);
  const h = Math.max(80, b.h);
  const font = fontFor(w);
  const names = o.names ?? d.x.labels;
  const left = Math.min(w * 0.36, Math.max(...names.map((l) => textWidth(l, font)), 0) + font);
  const right = o.value ?? 0;
  const top = o.head ?? 0;
  const pitch = Math.min(font * 5, (h - top - (o.foot ?? 0)) / Math.max(1, names.length));
  const x0 = left + 4;
  const x1 = Math.max(x0 + 30, w - right);
  const y = (i: number) => top + pitch * (i + 0.5);
  const every = Math.max(1, Math.ceil((font * 1.25) / pitch));
  const words: Words[] = names.flatMap((l, i) => {
    if (i % every) return [];
    const lines = wrapped(l, font, left - font * 0.6).slice(0, pitch > font * 2.7 ? 2 : 1);
    return [{ x: 0, y: y(i) + font * 0.35 - ((lines.length - 1) * font * 1.2) / 2, lines, as: "name" as const }];
  });
  return { w, h, font, left, x0, x1, pitch, y, words, every, end: top + pitch * names.length };
}
type List = ReturnType<typeof list>;

/** an axis under the list: a ruler, dotted guides up from its round numbers */
function under(l: List, lo: number, hi: number, say: (t: number[]) => string[]) {
  const values = niceTicks(lo, hi, Math.max(2, Math.min(6, Math.round((l.x1 - l.x0) / (l.font * 7)))));
  const [a, z] = [values[0]!, values.at(-1)!];
  const x = (v: number) => l.x0 + ((v - a) / (z - a || 1)) * (l.x1 - l.x0);
  const base = l.end + 4;
  const labels = say(values);
  const shapes: Shape[] = [
    { d: values.map((v) => seg(x(v), 0, x(v), base)).join(""), as: "stroke", cls: "chart-guide" },
    { d: `${seg(l.x0, base, l.x1, base)}${values.map((v) => seg(x(v), base, x(v), base + 4)).join("")}`, as: "stroke", cls: "chart-ruler" },
  ];
  const words: Words[] = values.map((v, i) => ({ x: Math.min(x(v), l.w - textWidth(labels[i]!, l.font) / 2), y: base + l.font + 7, lines: [labels[i]!], anchor: "middle", as: "tick" }));
  return { x, shapes, words, base };
}
const rowBox = (l: List, i: number) => ({ x: 0, y: l.y(i) - l.pitch / 2, w: l.w, h: l.pitch });
const lit = (l: List, i: number): Shape[] => [{ d: box(-6, l.y(i) - l.pitch / 2, l.w + 12, l.pitch, 4), as: "fill", cls: "chart-band" }];
const notes = (d: ChartPoints, i: number) => (d.pins ?? []).filter((p) => p.row === i).map((p) => ({ value: "", name: p.text }));

const spanOf = (d: ChartPoints) => {
  const all = d.series.flatMap((s) => s.values.filter((v): v is number => v !== null)).concat(d.target?.values.filter((v): v is number => v !== null) ?? []);
  return [Math.min(0, ...all), Math.max(...all, 0)] as const;
};

/** a thin track and how far along it each is; percents run to a hundred, anything else to the most there is */
export function meters(d: ChartPoints, b: Box): Scene {
  const [, most] = spanOf(d);
  const full = d.unit === "%" && most <= 100 ? 100 : most || 1;
  const says = d.series.map((s) => s.values.map((v) => (v === null ? "—" : d.series.length > 1 ? sayShort(v, d.unit) : sayAmount(v, d.unit))));
  const probe = fontFor(Math.max(120, b.w));
  const l = list(d, b, { value: Math.max(...says.flat().map((t) => textWidth(t, probe))) + probe * 1.4 });
  const x = (v: number) => l.x0 + (Math.max(0, v) / full) * (l.x1 - l.x0);
  const about = d.series.length === 1 ? pointRow(d) : -1;
  const many = d.series.length;
  const gap = Math.min(l.pitch / (many + 0.6), l.font * 1.35);
  const thick = Math.max(2, Math.min(5, l.pitch * 0.14));
  const shapes: Shape[] = [];
  const words: Words[] = [...l.words];
  d.x.labels.forEach((_, i) =>
    d.series.forEach((s, k) => {
      const y = l.y(i) + (k - (many - 1) / 2) * gap;
      const v = s.values[i] ?? null;
      const tone: Tone = i === about ? POINT : many === 1 ? 1 : toneOf(d, k);
      shapes.push({ d: seg(l.x0, y, l.x1, y), as: "stroke", cls: "chart-track" });
      if (v !== null && v > 0) {
        if (s.status) shapes.push(...texture(l.x0, y - thick * 0.9, x(v) - l.x0, thick * 1.8, s.status, tone, { cls: "chart-meter", s: k, i, v }));
        else shapes.push({ d: seg(l.x0, y, x(v), y), as: "stroke", width: thick, tone, cls: "chart-meter", s: k, i, v });
        shapes.push({ d: circle(x(v), y, thick * 0.95), as: "fill", tone });
      }
      if (i % l.every === 0 || i === about) words.push({ x: l.x1 + l.font * 0.8, y: y + l.font * 0.35, lines: [says[k]![i]!], as: i === about || many > 1 ? "mark" : "mark" });
    }),
  );
  const stops: Stop[] = d.x.labels.map((t, i) => ({ x: l.x0, y: l.y(i), box: rowBox(l, i), title: t, rows: [...d.series.map((s, k) => ({ tone: i === about ? POINT : toneOf(d, k), status: s.status, value: s.values[i] === null ? "—" : sayAmount(s.values[i]!, d.unit), name: endName(s) })), ...notes(d, i)], on: lit(l, i) }));
  return { w: l.w, h: l.h, font: l.font, shapes, words, stops, key: many > 1 || d.series[0]!.status ? d.series.map((s, i) => ({ name: endName(s), tone: toneOf(d, i), status: s.status })) : undefined, enter: "uncover" };
}

/** what is there as a bar, what it should reach as a mark across the row */
export function bullet(d: ChartPoints, b: Box): Scene {
  const [lo, hi] = spanOf(d);
  const l = list(d, b, { foot: fontFor(Math.max(120, b.w)) * 2.2 + 6 });
  const ax = under(l, lo, hi, (t) => sayTicks(t, d.unit));
  const s = d.series[0]!;
  const aim = d.target!;
  const about = d.focus?.row ?? -1;
  const thick = Math.max(4, Math.min(l.font * 1.1, l.pitch * 0.36));
  const shapes: Shape[] = [...ax.shapes];
  s.values.forEach((v, i) => {
    const t = aim.values[i] ?? null;
    const y = l.y(i);
    if (t !== null) shapes.push({ d: box(ax.x(0), y - thick / 2, Math.max(0, ax.x(t) - ax.x(0)), thick), as: "fill", tone: 3, opacity: 0.22 });
    if (v !== null) shapes.push(...texture(ax.x(Math.min(0, v)), y - thick / 2, Math.abs(ax.x(v) - ax.x(0)), thick, s.status, i === about ? POINT : 1, { cls: "chart-bar", i, s: 0, v, order: i }));
    if (t !== null) shapes.push({ d: seg(ax.x(t), y - thick * 0.95, ax.x(t), y + thick * 0.95), as: "stroke", width: 2.5, tone: i === about ? POINT : 2 });
  });
  const stops: Stop[] = d.x.labels.map((t, i) => {
    const [v, g] = [s.values[i] ?? null, aim.values[i] ?? null];
    return { x: l.x0, y: l.y(i), box: rowBox(l, i), title: t, rows: [{ tone: 1 as Tone, status: s.status, value: v === null ? "—" : sayAmount(v, d.unit), name: endName(s) }, { tone: 2 as Tone, value: g === null ? "—" : sayAmount(g, d.unit), name: aim.name }, ...(v !== null && g ? [{ value: `${Math.round((v / g) * 100)}%`, name: "of it" }] : []), ...notes(d, i)], on: lit(l, i) };
  });
  return { w: l.w, h: l.h, font: l.font, shapes, words: [...l.words, ...ax.words], stops, key: [{ name: endName(s), tone: 1, status: s.status }, { name: aim.name, tone: 2 }], enter: "uncover" };
}

/** from one number to another on each row: the first an open ring, the second a full one */
export function range(d: ChartPoints, b: Box): Scene {
  const all = d.series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  let [lo, hi] = [Math.min(...all), Math.max(...all)];
  if (lo > 0 && lo < (hi - lo) * 0.6) lo = 0;
  if (lo === hi) hi = lo + 1;
  const l = list(d, b, { foot: fontFor(Math.max(120, b.w)) * 2.2 + 6 });
  const ax = under(l, lo, hi, (t) => sayTicks(t, d.unit));
  const [a, z] = d.series as [ChartPoints["series"][number], ChartPoints["series"][number]];
  const about = d.focus?.row ?? -1;
  const r = Math.max(3.5, Math.min(l.font * 0.42, l.pitch * 0.26));
  const shapes: Shape[] = [...ax.shapes];
  d.x.labels.forEach((_, i) => {
    const [p, q] = [a.values[i] ?? null, z.values[i] ?? null];
    const y = l.y(i);
    const tone: Tone = i === about ? POINT : 1;
    if (p !== null && q !== null && Math.abs(ax.x(p) - ax.x(q)) > r * 2) shapes.push({ d: seg(ax.x(p) + (q > p ? r : -r), y, ax.x(q), y), as: "stroke", width: 2, tone, ...(z.status ? { dash: z.status === "projected" ? "4 3" : "1 4" } : {}), opacity: 0.7 });
    if (p !== null) shapes.push({ d: circle(ax.x(p), y, r - 0.75), as: "stroke", width: 1.5, tone });
    if (q !== null) shapes.push({ d: circle(ax.x(q), y, r), as: "fill", tone, cls: "chart-bead", i, v: q });
  });
  const stops: Stop[] = d.x.labels.map((t, i) => ({ x: l.x0, y: l.y(i), box: rowBox(l, i), title: t, rows: [...d.series.map((s) => ({ value: s.values[i] === null ? "—" : sayAmount(s.values[i]!, d.unit), name: endName(s) })), ...notes(d, i)], on: lit(l, i) }));
  return { w: l.w, h: l.h, font: l.font, shapes, words: [...l.words, ...ax.words], stops, key: [{ name: endName(a), tone: 1, mark: "ring" }, { name: endName(z), tone: 1 }], enter: "uncover" };
}

/** what is left at each step, and the share that came through */
export function funnel(d: ChartPoints, b: Box): Scene {
  const v = d.series[0]!.values;
  const first = v.find((n) => n !== null && n > 0) ?? 1;
  const most = Math.max(...v.map((n) => n ?? 0), 1e-9);
  const font = fontFor(Math.max(120, b.w));
  const l = list(d, b, { value: font * 9 });
  const thick = Math.min(l.pitch * 0.62, font * 3.4);
  const about = d.focus?.row ?? v.length - 1;
  const w = (n: number | null) => ((n ?? 0) / most) * (l.x1 - l.x0);
  const shapes: Shape[] = [];
  const words: Words[] = [...l.words];
  v.forEach((n, i) => {
    const y = l.y(i);
    shapes.push(...texture(l.x0, y - thick / 2, Math.max(2, w(n)), thick, d.series[0]!.status, i === about ? POINT : 1, { cls: "chart-bar", s: 0, i, v: n ?? 0, order: i, opacity: i === about ? 1 : 0.9 - (0.5 * i) / v.length }));
    const next = v[i + 1];
    if (next !== undefined) shapes.push({ d: `M${f(l.x0)} ${f(y + thick / 2)}h${f(Math.max(2, w(n)))}L${f(l.x0 + Math.max(2, w(next)))} ${f(l.y(i + 1) - thick / 2)}H${f(l.x0)}Z`, as: "fill", tone: 3, opacity: 0.12 });
    if (n !== null) words.push({ x: l.x0 + w(n) + font * 0.7, y: y + font * 0.35, lines: [`${sayAmount(n, d.unit)}${i ? `  ${Math.round((n / first) * 100)}%` : ""}`], as: "mark" });
  });
  const stops: Stop[] = d.x.labels.map((t, i) => ({ x: l.x0, y: l.y(i), box: rowBox(l, i), title: t, rows: [{ tone: i === about ? POINT : 1, value: v[i] === null ? "—" : sayAmount(v[i]!, d.unit), name: endName(d.series[0]!) }, ...(i && v[i] !== null ? [{ value: `${Math.round((v[i]! / first) * 100)}%`, name: `of ${d.x.labels[0]}` }] : []), ...notes(d, i)], on: lit(l, i) }));
  return { w: l.w, h: l.h, font: l.font, shapes, words, stops, enter: "uncover" };
}

const DAY = 864e5;
/** the round days between two moments: years, quarters, months or weeks, whichever leaves room for their names */
export function dayTicks(lo: number, hi: number, room: number): { at: number; label: string }[] {
  const out = (every: number) => {
    const from = new Date(lo);
    const list: { at: number; label: string }[] = [];
    for (let k = Math.floor((from.getUTCFullYear() * 12 + from.getUTCMonth()) / every) * every; ; k += every) {
      const at = Date.UTC(Math.floor(k / 12), k % 12, 1);
      if (at > hi) return list;
      if (at >= lo) list.push({ at, label: every >= 12 || k % 12 === 0 ? String(Math.floor(k / 12)) : new Date(at).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }) });
    }
  };
  for (const every of [1, 2, 3, 6, 12, 24, 60, 120]) {
    const list = out(every);
    if (list.length <= Math.max(2, room)) return list.length > 1 ? list : [{ at: lo, label: sayDay(lo) }, { at: hi, label: sayDay(hi) }];
  }
  return [];
}

/**
 * Each row from when it starts to when it ends; one with no end is a moment, drawn as a ring. Rows with one name share a
 * lane, so a shift is a lane to a person. In days, or in whatever the chart says it is in.
 */
export function timeline(d: ChartPoints, b: Box): Scene {
  const [a, z] = d.series as [ChartPoints["series"][number], ChartPoints["series"][number]];
  const all = [...a.values, ...z.values].filter((v): v is number => v !== null);
  const least = d.dates ? DAY : 0;
  const font0 = fontFor(Math.max(120, b.w));
  const lanes = [...new Set(d.x.labels)];
  const lane = d.x.labels.map((l) => lanes.indexOf(l));
  const l = list(d, b, { foot: font0 * 2 + 8, names: lanes });
  const steps = d.dates ? [] : niceTicks(Math.min(0, ...all), Math.max(...all), Math.max(2, Math.min(8, Math.round((l.x1 - l.x0) / (l.font * 7)))));
  const [lo, hi0] = d.dates ? [Math.min(...all), Math.max(...all)] : [steps[0]!, steps.at(-1)!];
  const hi = Math.max(hi0, lo + (least || 1e-9));
  const x = (t: number) => l.x0 + ((t - lo) / (hi - lo)) * (l.x1 - l.x0 - 8) + 4;
  const said = d.dates ? [] : sayTicks(steps, d.unit);
  const ticks = d.dates ? dayTicks(lo, hi, (l.x1 - l.x0) / (l.font * 4.6)) : steps.map((at, i) => ({ at, label: i === steps.length - 1 && !/^[$€£¥₹%]/.test(d.unit) ? `${said[i]!} ${d.unit}` : said[i]! }));
  const say = (t: number) => (d.dates ? sayDay(t) : sayAmount(t, d.unit));
  const base = l.end + 4;
  const groups = [...new Set(d.group ?? [])];
  const few = groups.length > 1 && groups.length <= 5;
  const about = d.focus?.row !== undefined ? lane[d.focus.row]! : -1;
  const thick = Math.max(3, Math.min(l.font * 1.9, l.pitch * (d.x.labels.length > lanes.length ? 0.5 : 0.36)));
  const shapes: Shape[] = [
    { d: ticks.map((t) => seg(x(t.at), 0, x(t.at), base)).join(""), as: "stroke", cls: "chart-guide" },
    { d: `${seg(l.x0, base, l.x1, base)}${ticks.map((t) => seg(x(t.at), base, x(t.at), base + 4)).join("")}`, as: "stroke", cls: "chart-ruler" },
  ];
  // when a group is called projected or simulated, its rows are drawn as what they are
  const statusOf = (i: number) => (/^(projected|planned?|proposed|target)$/i.test(d.group?.[i] ?? "") ? ("projected" as const) : /^(simulated|illustrative|sample)$/i.test(d.group?.[i] ?? "") ? ("simulated" as const) : a.status);
  // a focus can name a group too: one unit followed through a shift
  const mine = (i: number) => lane[i] === about || (d.focusName !== undefined && (d.group?.[i] ?? "").trim().toLowerCase() === d.focusName.trim().toLowerCase());
  const tone = (i: number): Tone => (mine(i) ? POINT : few ? (([1, 2, 3, 4, 1] as const)[groups.indexOf(d.group![i]!)] ?? 1) : 1);
  const words: Words[] = [...l.words, ...ticks.map((t): Words => ({ x: Math.min(x(t.at), l.w - textWidth(t.label, l.font) / 2), y: base + l.font + 7, lines: [t.label], anchor: "middle", as: "tick" }))];
  const spots: { x0: number; x1: number; y: number }[] = [];
  // many small spans are one path to a tone; a hair between two that touch
  const many = d.x.labels.length > 60;
  const paths = new Map<string, { d: string; i: number }>();
  d.x.labels.forEach((_, i) => {
    const [s, e] = [a.values[i] ?? null, z.values[i] ?? null];
    const y = l.y(lane[i]!);
    if (s !== null && e !== null && e - s > least) {
      const [x0, x1] = [x(s), Math.max(x(s) + 1, x(e) - (d.x.labels.length > lanes.length ? 1.25 : 0))];
      spots[i] = { x0, x1, y };
      if (many) {
        const key = `${tone(i)}`;
        const p = paths.get(key) ?? { d: "", i };
        paths.set(key, { ...p, d: p.d + box(x0, y - thick / 2, x1 - x0, thick, 1) });
      } else shapes.push(...texture(x0, y - thick / 2, Math.max(2, x1 - x0), thick, statusOf(i), tone(i), { cls: "chart-bar", s: 0, i, order: i }));
    } else if (s !== null || e !== null) {
      const at = x((s ?? e)!);
      spots[i] = { x0: at - 4, x1: at + 4, y };
      shapes.push({ d: circle(at, y, Math.min(l.font * 0.5, thick * 0.62)), as: statusOf(i) ? "stroke" : "fill", width: 1.75, tone: tone(i), cls: "chart-bead", i });
    }
  });
  for (const [key, p] of [...paths].sort((p, q) => Number(p[0] === String(POINT)) - Number(q[0] === String(POINT)))) shapes.push({ d: p.d, as: "fill", tone: Number(key) as Tone, opacity: key === String(POINT) ? 1 : 0.42, cls: "chart-spans" });
  const shared = d.x.labels.length > lanes.length;
  const stops: Stop[] = d.x.labels.map((t, i) => {
    const [s, e] = [a.values[i] ?? null, z.values[i] ?? null];
    const at = spots[i];
    const held = shared && at ? { x: at.x0, y: at.y - l.pitch / 2, w: at.x1 - at.x0, h: l.pitch } : rowBox(l, lane[i]!);
    return { x: at?.x0 ?? l.x0, y: l.y(lane[i]!), box: held, title: t, rows: [{ tone: tone(i), status: statusOf(i), value: s === null ? "not said" : say(s), name: a.name }, ...(e !== null ? [{ value: say(d.dates ? e - 1 : e), name: z.name }] : []), ...(d.group?.[i] ? [{ value: "", name: d.group[i]! }] : []), ...notes(d, i)], on: shared && at ? [{ d: box(at.x0 - 1, at.y - thick / 2 - 2, at.x1 - at.x0 + 2, thick + 4, 2), as: "stroke", width: 1.5, tone: 1 }] : lit(l, lane[i]!) };
  });
  // what is measured is not in question; anything else says its word
  const status = a.status && !few ? [{ name: `${a.name} to ${z.name}, ${a.status}`, tone: 1 as Tone, status: many ? undefined : a.status }] : undefined;
  return { w: l.w, h: l.h, font: l.font, shapes, words, stops, key: few ? groups.map((g) => ({ name: g, tone: tone(d.group!.indexOf(g)), status: statusOf(d.group!.indexOf(g)) })) : status, enter: "uncover" };
}
