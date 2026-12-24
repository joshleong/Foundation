/** The kinds that split one whole: a thin ring, a count in dots, and a field of tiles. */

import { sayAmount, sayBrief, sayEach, type ChartPoints } from "@foundation/protocol";
import { endName, fontFor, textWidth, wrapped } from "../panels/chartLayout";
import { arc, box, circle, dotsAt, niceUp, POINT, type Pt, type Scene, type Shape, type Stop, type Tone, type Words } from "./scene";

type Box = { w: number; h: number };
interface Part {
  name: string;
  v: number;
  /** the rows it stands for */
  rows: number[];
}
const least = (b: Box) => ({ w: Math.max(120, b.w), h: Math.max(80, b.h) });

/** the parts, largest first; past `most` the small ones are one part, and it says how many */
function partsOf(d: ChartPoints, most: number, sorted = true): Part[] {
  const all = d.series[0]!.values.flatMap((v, i): Part[] => (v !== null && v > 0 ? [{ name: d.x.labels[i]!, v, rows: [i] }] : []));
  const list = sorted ? all.sort((a, b) => b.v - a.v) : all;
  if (list.length <= most) return list;
  const rest = list.slice(most - 1);
  return [...list.slice(0, most - 1), { name: `${rest.length} others`, v: rest.reduce((n, p) => n + p.v, 0), rows: rest.flatMap((p) => p.rows) }];
}
/** the accent for the one it is about (else `first`), then ink giving way to grey */
const inks = (d: ChartPoints, parts: Part[], first = 0) => {
  const main = d.focus?.row !== undefined ? parts.findIndex((p) => p.rows.includes(d.focus!.row!)) : first;
  let k = 0;
  return parts.map((_, i): { tone: Tone; opacity?: number } => (i === main ? { tone: POINT } : (([{ tone: 1 }, { tone: 2 }, { tone: 3 }, { tone: 4 }, { tone: 3, opacity: 0.6 }, { tone: 4, opacity: 0.6 }, { tone: 3, opacity: 0.4 }] as const)[k++ % 7]!)));
};
const percent = (v: number, all: number) => `${((v / all) * 100).toFixed(v / all >= 0.1 || v === 0 ? 0 : 1)}%`;
const saysOf = (d: ChartPoints, p: Part) => (d.unit === "%" ? sayAmount(p.v, "%") : sayBrief(p.v, d.unit));
const stopRows = (d: ChartPoints, p: Part, all: number, tone: Tone) => [{ tone, status: d.series[0]!.status, value: sayAmount(p.v, d.unit), name: endName(d.series[0]!) }, ...(d.unit === "%" ? [] : [{ value: percent(p.v, all), name: "of it all" }]), ...(d.pins ?? []).filter((n) => p.rows.includes(n.row)).map((n) => ({ value: "", name: n.text }))];

/** the names and amounts beside the drawing, one to a line */
function legend(d: ChartPoints, parts: Part[], all: number, tones: { tone: Tone; opacity?: number }[], x: number, w: number, y: number, h: number, font: number) {
  const pitch = Math.min(font * 2.6, h / parts.length);
  const top = y + (h - pitch * parts.length) / 2;
  const shapes: Shape[] = [];
  const words: Words[] = [];
  if (pitch < font * 1.2 || w < font * 7) return { shapes, words, at: () => null };
  parts.forEach((p, i) => {
    const cy = top + pitch * (i + 0.5);
    // the share goes beside the amount when the name still fits
    const [short, long] = [saysOf(d, p), d.unit === "%" ? saysOf(d, p) : `${saysOf(d, p)} · ${percent(p.v, all)}`];
    const say = textWidth(p.name, font) + textWidth(long, font) < w - font * 2.6 ? long : short;
    shapes.push({ d: circle(x + font * 0.35, cy, font * 0.3), as: "fill", ...tones[i]! });
    const lines = wrapped(p.name, font, w - font * 2.2 - textWidth(say, font)).slice(0, pitch > font * 2.3 ? 2 : 1);
    words.push({ x: x + font * 1.2, y: cy + font * 0.35 - (lines.length - 1) * font * 0.6, lines, as: "name" }, { x: x + w, y: cy + font * 0.35, lines: [say], anchor: "end", as: "mark" });
  });
  return { shapes, words, at: (i: number) => ({ x, y: top + pitch * i, w, h: pitch }) };
}

export function ring(d: ChartPoints, b: Box): Scene {
  const { w, h } = least(b);
  const font = fontFor(w);
  const parts = partsOf(d, 7);
  const all = parts.reduce((n, p) => n + p.v, 0) || 1;
  const tones = inks(d, parts);
  const beside = w > h * 1.35;
  const R = beside ? Math.min(h / 2 - 4, w * 0.24) : Math.min(w / 2 - 4, h * 0.3);
  const [cx, cy] = beside ? [R + 4, h / 2] : [w / 2, R + 4];
  const r0 = R * 0.86;
  const status = d.series[0]!.status;
  const main = tones.findIndex((t) => t.tone === POINT);
  let a = 0;
  const gap = Math.min(0.03, 3 / R);
  const shapes: Shape[] = [];
  const stops: Stop[] = [];
  const key = beside ? legend(d, parts, all, tones, cx + R + font * 2.2, Math.min(w - cx - R - font * 2.6, font * 26), 0, h, font) : legend(d, parts, all, tones, 0, w, cy + R + font, h - cy - R - font, font);
  parts.forEach((p, i) => {
    const turn = (p.v / all) * Math.PI * 2;
    const [a0, a1] = [a + (parts.length > 1 ? gap / 2 : 0), a + turn - (parts.length > 1 ? gap / 2 : 0)];
    const out = i === main ? R + 3 : R;
    if (a1 > a0) {
      if (!status) shapes.push({ d: arc(cx, cy, i === main ? r0 - 3 : r0, out, a0, a1), as: "fill", ...tones[i]!, cls: "chart-part", i });
      else {
        const n = Math.max(1, Math.round((turn * R) / (status === "projected" ? 4 : 5)));
        const on = Array.from({ length: n }, (_, k) => a0 + ((k + 0.5) / n) * (a1 - a0));
        shapes.push(status === "projected" ? { d: on.map((t) => `M${cx + r0 * Math.sin(t)} ${cy - r0 * Math.cos(t)}L${cx + out * Math.sin(t)} ${cy - out * Math.cos(t)}`).join(""), as: "stroke", width: 1.4, ...tones[i]!, cls: "chart-part", i } : { d: dotsAt(on.flatMap((t): Pt[] => [0.2, 0.5, 0.8].map((q) => [cx + (r0 + (out - r0) * q) * Math.sin(t), cy - (r0 + (out - r0) * q) * Math.cos(t)]))), as: "dots", width: 2, ...tones[i]!, cls: "chart-part", i });
      }
    }
    const mid = a + turn / 2;
    stops.push({ x: cx + R * Math.sin(mid), y: cy - R * Math.cos(mid), box: key.at(i) ?? undefined, title: p.name, rows: stopRows(d, p, all, tones[i]!.tone), on: [{ d: arc(cx, cy, r0 - 5, R + 5, a0, Math.max(a1, a0 + 0.01)), as: "fill", ...tones[i]! }] });
    a += turn;
  });
  const words: Words[] = [...key.words];
  if (main >= 0 && R > font * 3) words.push({ x: cx, y: cy + font * 0.4, lines: [percent(parts[main]!.v, all)], anchor: "middle", as: "big" }, { x: cx, y: cy + font * 2, lines: wrapped(parts[main]!.name, font, r0 * 1.5).slice(0, 1), anchor: "middle", as: "tick" });
  return { w, h, font, shapes: [...shapes, ...key.shapes], words, stops, enter: "fade" };
}

const COUNTED = 400;
/** the whole as dots: one each when it is a count you could make by hand, else one for a hundredth */
export function waffle(d: ChartPoints, b: Box): Scene {
  const { w, h } = least(b);
  const font = fontFor(w);
  const parts = partsOf(d, 5, false);
  const all = parts.reduce((n, p) => n + p.v, 0) || 1;
  const counted = d.unit !== "%" && all <= COUNTED && parts.every((p) => Number.isInteger(p.v));
  const per = counted ? 1 : d.unit === "%" && Math.abs(all - 100) < 0.6 ? 1 : niceUp(all / 100);
  // a field of dots in the accent would shout: it is worn only by a part that was picked out
  const tones = inks(d, parts, -1);
  const beside = w > h * 1.5;
  const keyH = beside ? 0 : Math.min(h * 0.45, parts.length * font * 2.1 + font);
  const [bw, bh] = [beside ? w * 0.56 : w, h - keyH - font * 0.4];
  const total = parts.reduce((n, p) => n + Math.max(1, Math.round(p.v / per)), 0);
  // the largest dot at which they all fit
  let cols = 1;
  let step = 0;
  for (let c = 1; c <= total; c++) {
    const s = Math.min(bw / c, bh / Math.ceil(total / c), font * 3.4);
    if (s > step + 0.01) [cols, step] = [c, s];
  }
  const shapes: Shape[] = [];
  const stops: Stop[] = [];
  const key = beside ? legend(d, parts, all, tones, bw + font * 2, w - bw - font * 2, 0, h, font) : legend(d, parts, all, tones, 0, w, h - keyH, keyH, font);
  let k = 0;
  const status = d.series[0]!.status;
  parts.forEach((p, i) => {
    const at: Pt[] = [];
    for (let n = Math.max(1, Math.round(p.v / per)); n > 0; n--, k++) at.push([(k % cols + 0.5) * step, (Math.floor(k / cols) + 0.5) * step]);
    const size = step * (tones[i]!.tone === POINT ? 0.66 : 0.56);
    shapes.push(status === "projected" ? { d: at.map(([x, y]) => circle(x, y, size / 2 - 0.75)).join(""), as: "stroke", width: 1.5, ...tones[i]!, cls: "chart-dots", i } : { d: dotsAt(at), as: "dots", width: status ? size * 0.55 : size, ...tones[i]!, cls: "chart-dots", i });
    const mid = at[Math.floor(at.length / 2)]!;
    stops.push({ x: mid[0], y: mid[1], box: key.at(i) ?? undefined, title: p.name, rows: stopRows(d, p, all, tones[i]!.tone), on: [{ d: dotsAt(at), as: "dots", width: step * 0.78, ...tones[i]! }] });
  });
  return { w, h, font, shapes: [...shapes, ...key.shapes], words: key.words, stops, says: per === 1 && d.unit === "%" ? "1 dot is 1%" : `1 dot is ${sayEach(per, d.unit)}`, enter: "uncover" };
}

/** tiles whose areas are the amounts, each as near square as it can be (Bruls, Huizing and van Wijk 1999) */
export function tiles(v: number[], x: number, y: number, w: number, h: number): { x: number; y: number; w: number; h: number }[] {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  const all = v.reduce((a, b) => a + b, 0) || 1;
  const areas = v.map((n) => (n / all) * w * h);
  const worst = (row: number[], side: number) => {
    const s = row.reduce((a, b) => a + b, 0);
    return Math.max((side * side * Math.max(...row)) / (s * s), (s * s) / (side * side * Math.min(...row)));
  };
  for (let i = 0; i < areas.length; ) {
    const side = Math.min(w, h);
    let n = 1;
    while (i + n < areas.length && worst(areas.slice(i, i + n + 1), side) <= worst(areas.slice(i, i + n), side)) n++;
    const row = areas.slice(i, i + n);
    const thick = row.reduce((a, b) => a + b, 0) / side;
    let q = 0;
    for (const a of row) {
      const len = a / thick;
      out.push(w >= h ? { x, y: y + q, w: thick, h: len } : { x: x + q, y, w: len, h: thick });
      q += len;
    }
    if (w >= h) (x += thick), (w -= thick);
    else (y += thick), (h -= thick);
    i += n;
  }
  return out;
}

export function treemap(d: ChartPoints, b: Box): Scene {
  const { w, h } = least(b);
  const font = fontFor(w);
  const parts = partsOf(d, 40);
  const all = parts.reduce((n, p) => n + p.v, 0) || 1;
  const main = Math.max(0, d.focus?.row !== undefined ? parts.findIndex((p) => p.rows.includes(d.focus!.row!)) : 0);
  const at = tiles(parts.map((p) => p.v), 0, 0, w, h);
  const shapes: Shape[] = [];
  const words: Words[] = [];
  const stops: Stop[] = [];
  const status = d.series[0]!.status;
  parts.forEach((p, i) => {
    const t = at[i]!;
    const [x, y, tw, th] = [t.x + 1.5, t.y + 1.5, t.w - 3, t.h - 3];
    if (tw < 1 || th < 1) return;
    // the ink steps down with the rank, so the eye goes from the large to the small
    const tone: Tone = i === main ? POINT : 1;
    shapes.push({ d: box(x, y, tw, th, 3), as: "fill", tone, opacity: i === main ? 0.3 : Math.max(0.07, 0.24 - (0.17 * i) / Math.max(4, parts.length - 1)), cls: "chart-tile", i, v: p.v });
    if (i === main) shapes.push({ d: box(x, y, tw, 3, 1.5), as: "fill", tone });
    if (status) shapes.push({ d: box(x, y, tw, th, 3), as: "stroke", width: 1, tone, opacity: 0.6, dash: status === "projected" ? "4 3" : "1 3" });
    const say = d.unit === "%" ? saysOf(d, p) : `${saysOf(d, p)} · ${percent(p.v, all)}`;
    if (tw > font * 4 && th > font * 1.9) {
      const lines = wrapped(p.name, font, tw - font * 1.1).slice(0, th > font * 4.4 ? 2 : 1);
      words.push({ x: x + font * 0.6, y: y + font * 1.45, lines, as: "name" });
      if (th > font * (lines.length * 1.25 + 2.6) && textWidth(say, font) < tw - font) words.push({ x: x + font * 0.6, y: y + th - font * 0.7, lines: [say], as: "mark" });
    }
    stops.push({ x: x + tw / 2, y: y + th / 2, box: { x: t.x, y: t.y, w: t.w, h: t.h }, title: p.name, rows: stopRows(d, p, all, tone), on: [{ d: box(x, y, tw, th, 3), as: "stroke", width: 2, tone }] });
  });
  return { w, h, font, shapes, words, stops, enter: "fade" };
}
