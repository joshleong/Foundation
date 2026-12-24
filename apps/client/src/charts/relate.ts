/** The kinds that show how things relate: a point for two numbers, a line between two states, a grid, a clock, a flow. */

import { sayAmount, sayAxis, sayBrief, sayShort, sayTicks, type ChartPoints } from "@foundation/protocol";
import { endName, fontIn, niceTicks, textWidth, wrapped, type ChartBox } from "../panels/chartLayout";
import { arc, box, circle, f, lineOf, POINT, seg, toneOf, type Pt, type Scene, type Shape, type Stop, type Tone, type Wash, type Words } from "./scene";

type Box = ChartBox;
const least = (b: Box) => ({ w: Math.max(120, b.w), h: Math.max(80, b.h) });
const real = (v: readonly (number | null)[]) => v.filter((n): n is number => n !== null);
/** an axis from its numbers: it leaves zero when zero would flatten what is there */
function reach(v: number[]) {
  let [lo, hi] = [Math.min(...v), Math.max(...v)];
  if (lo > 0 && lo < (hi - lo) * 1.2) lo = 0;
  if (hi < 0 && -hi < (hi - lo) * 1.2) hi = 0;
  if (lo === hi) hi = lo + 1;
  return [lo, hi] as const;
}
const notes = (d: ChartPoints, i: number) => (d.pins ?? []).filter((p) => p.row === i).map((p) => ({ value: "", name: p.text }));

export function scatter(d: ChartPoints, b: Box): Scene {
  const { w, h } = least(b);
  const font = fontIn(b);
  const nx = d.x.num!;
  const vals = d.series.flatMap((s) => real(s.values));
  const [ylo, yhi] = reach(vals);
  const [xlo, xhi] = reach(real(nx));
  const head = font * 2 + 6;
  const foot = font * 2.6 + 8;
  const ys = niceTicks(ylo, yhi, Math.max(2, Math.min(6, Math.round((h - head - foot) / (font * 3.6)))));
  const yl = sayTicks(ys, d.unit);
  const left = Math.max(...yl.map((t) => textWidth(t, font))) + 8;
  const xs = niceTicks(xlo, xhi, Math.max(2, Math.min(8, Math.round((w - left) / (font * 7)))));
  const xl = sayTicks(xs, d.x.unit ?? "");
  const [px, py, pw, ph] = [left + 6, head, w - left - 6 - textWidth(xl.at(-1)!, font) / 2, h - head - foot];
  const X = (v: number) => px + ((v - xs[0]!) / (xs.at(-1)! - xs[0]! || 1)) * pw;
  const Y = (v: number) => py + ph - ((v - ys[0]!) / (ys.at(-1)! - ys[0]! || 1)) * ph;
  const shapes: Shape[] = [
    { d: ys.slice(1).map((v) => seg(px, Y(v), px + pw, Y(v))).join("") + xs.slice(1).map((v) => seg(X(v), py, X(v), py + ph)).join(""), as: "stroke", cls: "chart-guide" },
    { d: `${seg(px, py + ph, px + pw, py + ph)}${xs.map((v) => seg(X(v), py + ph, X(v), py + ph + 4)).join("")}`, as: "stroke", cls: "chart-ruler" },
  ];
  const words: Words[] = [
    { x: 0, y: font, lines: [sayAxis(d) || d.series.map((s) => s.name).join(", ")], as: "tick" },
    ...ys.map((v, i): Words => ({ x: px - 14, y: Y(v) + font * 0.35, lines: [yl[i]!], anchor: "end", as: "tick" })),
    ...xs.map((v, i): Words => ({ x: X(v), y: py + ph + font + 7, lines: [xl[i]!], anchor: "middle", as: "tick" })),
    { x: px + pw, y: h - 2, lines: [`${d.x.name}${d.x.unit && !/^[$€£¥₹%]/.test(d.x.unit) && !d.x.name.includes(d.x.unit) ? `, ${d.x.unit}` : ""}`], anchor: "end", as: "tick" },
  ];
  const most = Math.max(...real(d.size?.values ?? []), 0);
  const small = Math.max(2.5, font * 0.3);
  const groups = [...new Set(d.group ?? [])];
  const tone = (i: number, k: number): Tone => (d.focus?.row === i ? POINT : groups.length > 1 ? (d.focus ? ([1, 2, 3, 4] as const)[groups.indexOf(d.group![i]!) % 4]! : (((groups.indexOf(d.group![i]!) % 5) + 1) as Tone)) : toneOf(d, k));
  const stops: Stop[] = [];
  const named: { x0: number; x1: number; y: number }[] = [];
  const order = d.x.labels.map((_, i) => i).sort((a, c) => (d.size?.values[c] ?? 0) - (d.size?.values[a] ?? 0));
  d.series.forEach((s, k) =>
    order.forEach((i) => {
      const [x, y] = [nx[i], s.values[i]];
      if (x === null || x === undefined || y === null || y === undefined) return;
      const r = d.size ? small + Math.sqrt(Math.max(0, d.size.values[i] ?? 0) / (most || 1)) * font * 1.15 : small;
      const t = tone(i, k);
      const [cx, cy] = [X(x), Y(y)];
      shapes.push({ d: circle(cx, cy, r), as: "fill", tone: t, opacity: s.status ? 0.12 : d.size ? 0.32 : 0.9, cls: "chart-bead", s: k, i, v: y }, ...(d.size || s.status ? [{ d: circle(cx, cy, r), as: "stroke" as const, width: 1.25, tone: t, ...(s.status === "simulated" ? { dash: "1 2.5" } : {}) }] : []));
      const name = d.label?.[i];
      if (name || d.pins?.some((p) => p.row === i)) {
        const say = d.pins?.find((p) => p.row === i)?.text ?? name!;
        const line = wrapped(say, font, font * 14).slice(0, 1);
        const wide = textWidth(line[0]!, font);
        const flip = cx + r + 6 + wide > w;
        const at = { x0: flip ? cx - r - 6 - wide : cx + r + 6, x1: flip ? cx - r - 6 : cx + r + 6 + wide, y: cy };
        if (at.x0 > px && !named.some((n) => Math.abs(n.y - at.y) < font * 1.1 && n.x0 < at.x1 && at.x0 < n.x1)) {
          named.push(at);
          words.push({ x: flip ? at.x1 : at.x0, y: cy + font * 0.35, lines: line, anchor: flip ? "end" : "start", as: d.focus?.row === i ? "mark" : "name" });
        }
      }
      stops.push({ x: cx, y: cy, title: name || d.group?.[i] || d.x.labels[i]!, rows: [{ tone: t, status: s.status, value: sayAmount(y, d.unit), name: endName(s) }, { value: sayAmount(x, d.x.unit ?? ""), name: d.x.name }, ...(d.size?.values[i] !== undefined && d.size?.values[i] !== null ? [{ value: sayAmount(d.size.values[i]!, ""), name: d.size.name }] : []), ...notes(d, i)], on: [{ d: circle(cx, cy, r + 3), as: "stroke", width: 2, tone: t }] });
    }),
  );
  return { w, h, font, shapes, words, stops, key: groups.length > 1 ? groups.slice(0, 5).map((g) => ({ name: g, tone: tone(d.group!.findIndex((q, i) => q === g && i !== d.focus?.row) < 0 ? d.group!.indexOf(g) : d.group!.findIndex((q, i) => q === g && i !== d.focus?.row), 0) })) : d.series.length > 1 ? d.series.map((s, i) => ({ name: endName(s), tone: toneOf(d, i), status: s.status })) : undefined, says: d.size ? `A larger point is more of ${d.size.name}` : undefined, enter: "fade" };
}

/** each row a line from one state to the next: what rose, what fell, and which crossed */
export function slope(d: ChartPoints, b: Box): Scene {
  const { w, h } = least(b);
  const font = fontIn(b);
  const [lo, hi] = [Math.min(...d.series.flatMap((s) => real(s.values))), Math.max(...d.series.flatMap((s) => real(s.values)))];
  const say = (i: number, k: number) => `${sayShort(d.series[k]!.values[i]!, d.unit)}`;
  const last = d.series.length - 1;
  const right = Math.min(w * 0.42, Math.max(...d.x.labels.map((l, i) => textWidth(`${l}  ${d.series[last]!.values[i] === null ? "" : say(i, last)}`, font))) + font);
  const left = Math.max(...d.x.labels.map((_, i) => (d.series[0]!.values[i] === null ? 0 : textWidth(say(i, 0), font)))) + font;
  const [top, bottom] = [font * 2.4, h - font];
  const X = (k: number) => left + (k / Math.max(1, last)) * (w - left - right);
  const Y = (v: number) => bottom - ((v - lo) / (hi - lo || 1)) * (bottom - top - font) - font / 2;
  const about = d.focus?.row ?? d.x.labels.reduce((m, _, i) => { const g = (j: number) => Math.abs((d.series[last]!.values[j] ?? 0) - (d.series[0]!.values[j] ?? 0)); return g(i) > g(m) ? i : m; }, 0);
  const shapes: Shape[] = [{ d: d.series.map((_, k) => seg(X(k), top - font * 0.6, X(k), bottom)).join(""), as: "stroke", cls: "chart-guide" }];
  const words: Words[] = d.series.map((s, k) => ({ x: X(k), y: font, lines: [endName(s)], anchor: k === 0 ? "start" : k === last ? "end" : "middle", as: "tick" }));
  const stops: Stop[] = [];
  const free = (list: number[], y: number) => list.every((q) => Math.abs(q - y) >= font * 1.15);
  const [ly, ry]: [number[], number[]] = [[], []];
  const order = d.x.labels.map((_, i) => i).sort((a, c) => Number(c === about) - Number(a === about));
  for (const i of order) {
    const at = d.series.flatMap((s, k): Pt[] => (s.values[i] === null || s.values[i] === undefined ? [] : [[X(k), Y(s.values[i]!)]]));
    if (!at.length) continue;
    const tone: Tone = i === about ? POINT : 3;
    shapes.push({ d: lineOf(at), as: "stroke", width: i === about ? 2.5 : 1.25, tone, cls: "chart-stroke", s: i, status: d.series[last]!.status }, { d: at.map((p) => circle(p[0], p[1], i === about ? font * 0.32 : font * 0.22)).join(""), as: "fill", tone, cls: "chart-dot" });
    const [a, z] = [d.series[0]!.values[i], d.series[last]!.values[i]];
    if (a !== null && a !== undefined && free(ly, Y(a))) (ly.push(Y(a)), words.push({ x: X(0) - font * 0.6, y: Y(a) + font * 0.35, lines: [say(i, 0)], anchor: "end", as: "tick" }));
    if (z !== null && z !== undefined && free(ry, Y(z))) (ry.push(Y(z)), words.push({ x: X(last) + font * 0.6, y: Y(z) + font * 0.35, lines: wrapped(`${say(i, last)}  ${d.x.labels[i]}`, font, right - font * 0.6).slice(0, 1), as: i === about ? "mark" : "name" }));
    const mid = at[at.length - 1]!;
    stops.push({ x: mid[0], y: mid[1], title: d.x.labels[i]!, rows: [...d.series.map((s) => ({ value: s.values[i] === null ? "—" : sayAmount(s.values[i]!, d.unit), name: endName(s) })), ...notes(d, i)], on: [{ d: lineOf(at), as: "stroke", width: 3, tone: i === about ? POINT : 1 }] });
  }
  return { w, h, font, shapes: [shapes[0]!, ...shapes.slice(1).reverse()], words, stops: stops.sort((a, c) => a.y! - c.y!), enter: "uncover" };
}

/** six steps from little to much: ink filling in, and the accent for the most */
const INKS: { tone: Tone; opacity: number }[] = [0.28, 0.4, 0.55, 0.75, 1].map((opacity): { tone: Tone; opacity: number } => ({ tone: 1, opacity })).concat({ tone: POINT, opacity: 1 });
/** a grid of dots, each as large and as dark as its number, with a print's corner marks round it */
export function heat(d: ChartPoints, b: Box): Scene {
  const { w, h } = least(b);
  const font = fontIn(b);
  const [cols, rows] = [d.x.labels.length, d.series.length];
  const left = Math.min(w * 0.3, Math.max(...d.series.map((s) => textWidth(s.name, font))) + font * 1.4);
  const [top, foot] = [font * 0.9, font * 2.6];
  const [cw, ch] = [(w - left - font * 0.9) / cols, (h - top - foot) / rows];
  const all = d.series.flatMap((s) => real(s.values));
  const [lo, hi] = [Math.min(...all), Math.max(...all)];
  const step = Math.min(cw, ch, font * 3.2);
  const r = step * 0.46;
  const at: Record<number, string[]> = {};
  const shapes: Shape[] = [];
  const words: Words[] = [];
  const stops: Stop[] = [];
  const every = Math.max(1, Math.ceil((font * 1.2) / ch));
  d.series.forEach((s, k) => {
    const y = top + ch * (k + 0.5);
    if (k % every === 0) words.push({ x: left - font, y: y + font * 0.35, lines: wrapped(s.name, font, left - font * 1.2).slice(0, 1), anchor: "end", as: d.focus?.series === k ? "mark" : "name" });
    s.values.forEach((v, i) => {
      const x = left + cw * (i + 0.5);
      const u = v === null ? 0 : (v - lo) / (hi - lo || 1);
      if (v !== null) (at[Math.min(5, Math.floor(u * 6))] ??= []).push(circle(x, y, Math.max(0.9, r * (0.22 + 0.78 * Math.sqrt(u)))));
      stops.push({ x, y, box: { x: left + cw * i, y: top + ch * k, w: cw, h: ch }, title: `${s.name}, ${d.x.labels[i]}`, rows: [{ value: v === null ? "—" : sayAmount(v, d.unit), name: s.status ?? "" }], on: [{ d: box(x - step / 2, y - step / 2, step, step, 2), as: "stroke", width: 1.5, tone: 1 }] });
    });
  });
  INKS.forEach((ink, i) => at[i] && shapes.push({ d: at[i]!.join(""), as: "fill", ...ink, cls: "chart-cells" }));
  // the corner marks of a printed sheet
  const [x0, x1, y0, y1, c] = [left - font * 0.4, w - font * 0.5, top - font * 0.4, top + ch * rows + font * 0.4, font * 0.42];
  shapes.push({ d: [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => seg(x! - c, y!, x! + c, y!) + seg(x!, y! - c, x!, y! + c)).join(""), as: "stroke", cls: "chart-ruler" });
  // every k-th name, the fewest left out at which none touches the next
  const widest = Math.max(...d.x.labels.map((l) => textWidth(l, font)));
  const nth = Math.max(1, Math.ceil((widest + font * 0.8) / cw));
  d.x.labels.forEach((l, i) => {
    const x = left + cw * (i + 0.5);
    if (i % nth || x + textWidth(l, font) / 2 > w + 2) return;
    words.push({ x, y: h - font * 0.8, lines: [l], anchor: "middle", as: "tick" });
  });
  const mid = (lo + hi) / 2;
  return { w, h, font, shapes, words, stops, key: ([[0, lo], [3, mid], [5, hi]] as const).map(([i, v]) => ({ ...INKS[i]!, name: sayAmount(Number(v.toPrecision(3)), d.unit) })), enter: "fade" };
}

/** the rows once round a clock from the top, each a spoke as long as its number */
export function radial(d: ChartPoints, b: Box): Scene {
  const { w, h } = least(b);
  const font = fontIn(b);
  const n = d.x.labels.length;
  const R = Math.max(font * 3, Math.min(w / 2 - Math.max(...d.x.labels.map((l) => textWidth(l, font))) - font, h / 2 - font * 1.8));
  const r0 = R * 0.36;
  const [cx, cy] = [w / 2, h / 2];
  const hi = Math.max(...d.series.flatMap((s) => real(s.values)), 1e-9);
  const lo = Math.min(0, ...d.series.flatMap((s) => real(s.values)));
  const rad = (v: number) => r0 + ((v - lo) / (hi - lo)) * (R - r0);
  const ang = (i: number) => (i / n) * Math.PI * 2;
  const p = (r: number, a: number): Pt => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const spoke = (i: number, a: number, z: number) => { const [q, t] = [p(a, ang(i)), p(z, ang(i))]; return seg(q[0], q[1], t[0], t[1]); };
  const wide = Math.min(((Math.PI * 2 * r0) / n) * 0.46, 6);
  const s = d.series[0]!;
  const about = d.focus?.row ?? s.values.reduce<number>((m, v, i) => (v !== null && (m < 0 || v > s.values[m]!) ? i : m), -1);
  const shapes: Shape[] = [{ d: [r0, (r0 + R) / 2, R].map((r) => circle(cx, cy, r)).join(""), as: "stroke", cls: "chart-guide" }];
  const from = rad(Math.max(0, lo));
  shapes.push({ d: s.values.map((v, i) => (v === null || i === about ? "" : spoke(i, from, rad(v)))).join(""), as: "stroke", width: Math.max(1.5, s.status ? 1.5 : wide), tone: 1, cls: "chart-spokes", ...(s.status === "simulated" ? { dash: "1 4" } : s.status ? { dash: "4 2" } : {}) });
  if (about >= 0 && s.values[about] !== null) shapes.push({ d: spoke(about, from, rad(s.values[about]!)), as: "stroke", width: Math.max(2.5, wide), tone: POINT });
  const second = d.series[1];
  if (second) {
    const at = second.values.flatMap((v, i): Pt[] => (v === null ? [] : [p(rad(v), ang(i))]));
    shapes.push({ d: `${lineOf(at)}Z`, as: "stroke", width: 2, tone: 2, cls: "chart-stroke", status: second.status, s: 1 });
  }
  const every = Math.max(1, [1, 2, 3, 4, 6, 8, 12].find((k) => (Math.PI * 2 * R) / (n / k) > font * 5 && n % k === 0) ?? Math.ceil(n / 8));
  const words: Words[] = d.x.labels.flatMap((l, i): Words[] => {
    if (i % every) return [];
    const [x, y] = p(R + font * 0.8, ang(i));
    const c = Math.sin(ang(i));
    return [{ x, y: y + font * 0.35, lines: [l], anchor: Math.abs(c) < 0.2 ? "middle" : c > 0 ? "start" : "end", as: "tick" }];
  });
  if (about >= 0 && r0 > font * 1.9) words.push({ x: cx, y: cy + font * 0.2, lines: [sayShort(s.values[about]!, d.unit)], anchor: "middle", as: "big" }, { x: cx, y: cy + font * 1.6, lines: [d.x.labels[about]!], anchor: "middle", as: "tick" });
  const stops: Stop[] = d.x.labels.map((l, i) => { const [x, y] = p((r0 + R) / 2, ang(i)); return { x, y, title: l, rows: [...d.series.map((q, k) => ({ tone: (k ? 2 : i === about ? POINT : 1) as Tone, status: q.status, value: q.values[i] === null ? "—" : sayAmount(q.values[i]!, d.unit), name: endName(q) })), ...notes(d, i)], on: [{ d: arc(cx, cy, r0, R, ang(i - 0.5) + 0.0001, ang(i + 0.5)), as: "fill", cls: "chart-band" }] }; });
  return { w, h, font, shapes, words, stops, key: d.series.length > 1 || s.status ? d.series.map((q, k) => ({ name: endName(q), tone: (k ? 2 : 1) as Tone, status: q.status })) : undefined, enter: "fade" };
}

interface Node { name: string; layer: number; v: number; y: number; h: number; ins: Flow[]; outs: Flow[] }
interface Flow { a: Node; b: Node; v: number; i: number; ya: number; yb: number; h: number }
/** what goes where: the width of a stream is how much of it there is */
export function sankey(d: ChartPoints, b: Box): Scene {
  const { w, h } = least(b);
  const font = fontIn(b);
  const nodes = new Map<string, Node>();
  const node = (name: string) => nodes.get(name) ?? (nodes.set(name, { name, layer: 0, v: 0, y: 0, h: 0, ins: [], outs: [] }), nodes.get(name)!);
  const flows: Flow[] = [];
  let back = 0;
  const reaches = (from: Node, to: Node, seen = new Set<Node>()): boolean => from === to || (!seen.has(from) && (seen.add(from), from.outs.some((q) => reaches(q.b, to, seen))));
  d.x.labels.forEach((from, i) => {
    const v = d.series[0]!.values[i];
    const to = d.to![i];
    if (!from || !to || !v || v <= 0) return;
    const [a, z] = [node(from), node(to)];
    // one that would run in a circle has no place in a picture that reads left to right
    if (reaches(z, a)) return void back++;
    const flow = { a, b: z, v, i, ya: 0, yb: 0, h: 0 };
    flows.push(flow);
    a.outs.push(flow);
    z.ins.push(flow);
  });
  const all = [...nodes.values()].filter((n) => n.ins.length || n.outs.length);
  for (let k = 0; k < all.length; k++) for (const q of flows) q.b.layer = Math.max(q.b.layer, q.a.layer + 1);
  const depth = Math.max(1, ...all.map((n) => n.layer));
  for (const n of all) {
    n.v = Math.max(n.ins.reduce((s, q) => s + q.v, 0), n.outs.reduce((s, q) => s + q.v, 0));
    if (!n.ins.length && n.outs.length) n.layer = Math.max(0, Math.min(...n.outs.map((q) => q.b.layer)) - 1);
  }
  const layers = Array.from({ length: depth + 1 }, (_, k) => all.filter((n) => n.layer === k));
  const pad = Math.max(font * 0.8, Math.min(font * 2.2, (h * 0.4) / Math.max(1, ...layers.map((l) => l.length))));
  const [top, room] = [font * 0.4, h - font * 0.8];
  const scale = Math.max(1e-12, Math.min(...layers.filter((l) => l.length).map((l) => (room - pad * (l.length - 1)) / l.reduce((s, n) => s + n.v, 0))));
  for (const n of all) n.h = Math.max(1.5, n.v * scale);
  const place = (l: Node[]) => {
    let y = top + (room - l.reduce((s, n) => s + n.h, 0) - pad * (l.length - 1)) / 2;
    for (const n of l) (n.y = y), (y += n.h + pad);
  };
  layers.forEach((l) => (l.sort((a, c) => c.v - a.v), place(l)));
  const mid = (list: Flow[], side: "a" | "b") => { const s = list.reduce((x, q) => x + q.v, 0); return s ? list.reduce((x, q) => x + (q[side].y + q[side].h / 2) * q.v, 0) / s : null; };
  for (let k = 0; k < 8; k++)
    for (const l of k % 2 ? [...layers].reverse() : layers) {
      const want = new Map(l.map((n) => [n, mid(k % 2 ? n.outs : n.ins, k % 2 ? "b" : "a") ?? n.y + n.h / 2]));
      l.sort((a, c) => want.get(a)! - want.get(c)!);
      place(l);
    }
  const say = (n: Node) => sayBrief(n.v, d.unit);
  // a thin end says its name and its amount on one line
  const two = (n: Node) => n.h + pad > font * 2.5;
  const line = (n: Node) => (two(n) ? n.name : `${n.name}  ${say(n)}`);
  const wide = (l: Node[]) => Math.min(w * 0.26, Math.max(0, ...l.map((n) => Math.max(textWidth(line(n), font), textWidth(say(n), font)))) + font);
  const [left, right] = [wide(layers[0]!), wide(layers.at(-1)!)];
  const bar = 5;
  const X = (k: number) => left + (k / depth) * (w - left - right - bar);
  for (const n of all) {
    let [ya, yb] = [n.y, n.y];
    for (const q of n.outs.sort((p, r) => p.b.y - r.b.y)) (q.h = q.v * scale), (q.ya = ya), (ya += q.h);
    for (const q of n.ins.sort((p, r) => p.a.y - r.a.y)) (q.yb = yb), (yb += q.v * scale);
  }
  const names = d.focus?.row !== undefined ? d.focus.row : undefined;
  const main = names === undefined ? undefined : [nodes.get(d.x.labels[names]!), nodes.get(d.to![names]!)];
  // a focus found in the “to” column is that end; one in the first column is that end
  const lit = main?.find((n) => n && n.name.trim().toLowerCase() === focusName(d, n.name)) ?? main?.[0];
  const status = d.series[0]!.status;
  const ribbon = (q: Flow) => { const [x0, x1] = [X(q.a.layer) + bar + 1, X(q.b.layer) - 1]; const m = (x0 + x1) / 2; return `M${f(x0)} ${f(q.ya)}C${f(m)} ${f(q.ya)} ${f(m)} ${f(q.yb)} ${f(x1)} ${f(q.yb)}V${f(q.yb + q.h)}C${f(m)} ${f(q.yb + q.h)} ${f(m)} ${f(q.ya + q.h)} ${f(x0)} ${f(q.ya + q.h)}Z`; };
  // a flow is strongest where it leaves and arrives, and thins between
  const fills: Wash[] = [];
  const washes = new Map<string, number>();
  const washed = (q: Flow, on: boolean) => {
    const key = `${q.a.layer}:${q.b.layer}:${on}`;
    const tone: Tone = on ? POINT : 1;
    const most = on ? 0.6 : status ? 0.16 : 0.26;
    if (!washes.has(key)) washes.set(key, fills.push({ x1: X(q.a.layer), y1: 0, x2: X(q.b.layer), y2: 0, stops: [{ at: 0, tone, opacity: most }, { at: 0.55, tone, opacity: most * 0.35 }, { at: 1, tone, opacity: most * 0.8 }] }) - 1);
    return washes.get(key)!;
  };
  const shapes: Shape[] = flows.map((q): Shape => ({ d: ribbon(q), as: "fill", fill: washed(q, Boolean(lit && (q.a === lit || q.b === lit))), cls: "chart-flow", i: q.i, v: q.v }));
  if (status) shapes.push({ d: flows.map((q) => { const n = Math.max(1, Math.round(q.h / 5)); const [x0, x1] = [X(q.a.layer) + bar + 1, X(q.b.layer) - 1]; const m = (x0 + x1) / 2; return Array.from({ length: n }, (_, k) => { const o = ((k + 0.5) / n) * q.h; return `M${f(x0)} ${f(q.ya + o)}C${f(m)} ${f(q.ya + o)} ${f(m)} ${f(q.yb + o)} ${f(x1)} ${f(q.yb + o)}`; }).join(""); }).join(""), as: "stroke", width: 1, tone: 3, dash: status === "projected" ? "5 4" : "1 4", opacity: 0.7 });
  shapes.push({ d: all.filter((n) => n !== lit).map((n) => box(X(n.layer), n.y, bar, n.h, 1)).join(""), as: "fill", tone: 1, cls: "chart-node" });
  if (lit) shapes.push({ d: box(X(lit.layer), lit.y, bar, lit.h, 1), as: "fill", tone: POINT });
  const words: Words[] = all.flatMap((n): Words[] => {
    const first = n.layer === 0;
    const x = first ? X(0) - font * 0.6 : X(n.layer) + bar + font * 0.6;
    const max = first ? left - font * 0.8 : n.layer === depth ? right - font * 0.8 : (X(1) - X(0)) * 0.6;
    const y = n.y + n.h / 2;
    const halo = !first && n.layer !== depth;
    const words = two(n) || textWidth(line(n), font) > max ? n.name : line(n);
    return [{ x, y: y + (two(n) ? -font * 0.15 : font * 0.35), lines: wrapped(words, font, max).slice(0, 1), anchor: first ? "end" : "start", as: n === lit ? "mark" : "name", halo }, ...(two(n) ? [{ x, y: y + font * 1.1, lines: [say(n)], anchor: (first ? "end" : "start") as "end" | "start", as: "tick" as const, halo }] : [])];
  });
  const stops: Stop[] = all.sort((a, c) => a.layer - c.layer || a.y - c.y).map((n) => ({
    x: X(n.layer) + bar / 2,
    y: n.y + n.h / 2,
    title: n.name,
    rows: [{ tone: n === lit ? POINT : (1 as Tone), status, value: sayAmount(n.v, d.unit), name: endName(d.series[0]!) }, ...[...n.ins.map((q) => ({ q, o: q.a, dir: "from" })), ...n.outs.map((q) => ({ q, o: q.b, dir: "to" }))].sort((p, r) => r.q.v - p.q.v).slice(0, 5).map((x) => ({ value: sayAmount(x.q.v, d.unit), name: `${x.dir} ${x.o.name}` }))],
    on: [{ d: [...n.ins, ...n.outs].map(ribbon).join(""), as: "fill", tone: n === lit ? POINT : 1, opacity: 0.35 }],
  }));
  return { w, h, font, shapes, words, fills, stops, says: back ? `${back} ${back === 1 ? "flow runs" : "flows run"} back on ${back === 1 ? "itself" : "themselves"} and ${back === 1 ? "is" : "are"} left out` : undefined, enter: "uncover" };
}
const focusName = (d: ChartPoints, name: string) => (d.focusName ?? name).trim().toLowerCase();
