/**
 * The subject in small (2026-12-30): a section's cards where they stand on its grid, the wires between them, and the
 * gates in its edge where the roads from outside come in and go out, each at the height of the card it belongs to.
 * A city's ways leave a place by its own gate (city/routes.ts); so do these.
 *
 * Pure: NeuronPlan.tsx draws it, the tests read it without a browser.
 */

import type { Rect } from "./model";

export interface PlanIn {
  id: string;
  rect?: Rect;
}
export interface PlanWire {
  from: string;
  to: string;
}
export interface PlanGate {
  /** the road's id ("in:<wire>") */
  id: string;
  side: "in" | "out";
  /** the card it belongs to */
  item: string;
}

const n1 = (v: number) => Math.round(v * 10) / 10;
/** clear between the plan and its edge, where a gate's line runs */
export const PLAN_EDGE = 28;
/** gates stand at least this far apart */
const GATE_GAP = 14;

/**
 * Where each card is drawn, in a box `w` wide and at most `maxH` tall. As they stand on the grid when every one of
 * them has a place there; otherwise in columns by the way the data runs, sources first.
 */
export function planLayout(items: PlanIn[], wires: PlanWire[], box: { w: number; maxH: number }): { h: number; at: Map<string, Rect> } {
  const at = new Map<string, Rect>();
  const w = Math.max(40, box.w - 2 * PLAN_EDGE);
  if (!items.length) return { h: 0, at };
  if (items.every((i) => i.rect && i.rect.w > 0 && i.rect.h > 0)) {
    const rs = items.map((i) => i.rect!);
    const x0 = Math.min(...rs.map((r) => r.x));
    const y0 = Math.min(...rs.map((r) => r.y));
    const bw = Math.max(...rs.map((r) => r.x + r.w)) - x0;
    const bh = Math.max(...rs.map((r) => r.y + r.h)) - y0;
    const k = Math.min(w / bw, box.maxH / bh);
    const left = PLAN_EDGE + (w - bw * k) / 2;
    // wired cards that stand edge to edge step back from each other a little, so the wire between them can be seen
    const back = (size: number) => (wires.length ? Math.min(11, size * 0.12) : 0);
    for (const i of items) {
      const [cw, ch] = [i.rect!.w * k, i.rect!.h * k];
      const [dx, dy] = [back(cw), back(ch) / 2];
      at.set(i.id, { x: n1(left + (i.rect!.x - x0) * k + dx), y: n1((i.rect!.y - y0) * k + dy), w: n1(cw - 2 * dx), h: n1(ch - 2 * dy) });
    }
    return { h: Math.ceil(bh * k), at };
  }
  // how many wires deep each one is; a loop stops counting at the number of cards
  const depth = new Map(items.map((i) => [i.id, 0]));
  for (let pass = 0, moved = true; moved && pass < items.length; pass++) {
    moved = false;
    for (const l of wires) {
      const a = depth.get(l.from);
      const b = depth.get(l.to);
      if (a === undefined || b === undefined || l.from === l.to || b > a || a + 1 >= items.length) continue;
      depth.set(l.to, a + 1);
      moved = true;
    }
  }
  const used = [...new Set(depth.values())].sort((a, b) => a - b);
  // unwired cards would stand in one tall column: wrap to a square-ish block
  const cols: string[][] = used.map((d) => items.filter((i) => depth.get(i.id) === d).map((i) => i.id));
  if (cols.length === 1 && items.length > 2) {
    const n = Math.ceil(Math.sqrt(items.length));
    cols.splice(0, 1, ...Array.from({ length: n }, (_, c) => items.filter((_, i) => i % n === c).map((i) => i.id)));
  }
  const gapX = Math.min(44, w / (cols.length * 3));
  const gapY = 14;
  const cw = Math.min(220, (w - gapX * (cols.length - 1)) / cols.length);
  const rows = Math.max(...cols.map((c) => c.length));
  const ch = Math.max(24, Math.min(116, cw * 0.62, (box.maxH - gapY * (rows - 1)) / rows));
  const h = rows * ch + (rows - 1) * gapY;
  const left = PLAN_EDGE + (w - cols.length * cw - (cols.length - 1) * gapX) / 2;
  cols.forEach((c, ci) => {
    const top = (h - c.length * ch - (c.length - 1) * gapY) / 2;
    c.forEach((id, ri) => at.set(id, { x: n1(left + ci * (cw + gapX)), y: n1(top + ri * (ch + gapY)), w: n1(cw), h: n1(ch) }));
  });
  return { h: Math.ceil(h), at };
}

/** a wire between two cards of the plan: out of the side that faces the other, one curve, square into it */
export function planWire(a: Rect, b: Rect): string {
  const am = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const bm = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const across = b.x >= a.x + a.w || a.x >= b.x + b.w;
  if (across) {
    const right = bm.x > am.x;
    const p = { x: right ? a.x + a.w : a.x, y: am.y };
    const q = { x: right ? b.x : b.x + b.w, y: bm.y };
    const k = (q.x - p.x) / 2;
    return `M${n1(p.x)} ${n1(p.y)} C${n1(p.x + k)} ${n1(p.y)} ${n1(q.x - k)} ${n1(q.y)} ${n1(q.x)} ${n1(q.y)}`;
  }
  const down = bm.y > am.y;
  const p = { x: am.x, y: down ? a.y + a.h : a.y };
  const q = { x: bm.x, y: down ? b.y : b.y + b.h };
  const k = (q.y - p.y) / 2;
  return `M${n1(p.x)} ${n1(p.y)} C${n1(p.x)} ${n1(p.y + k)} ${n1(q.x)} ${n1(q.y - k)} ${n1(q.x)} ${n1(q.y)}`;
}

/** where each gate stands in the plan's edge, and its line on to its card: level with the card, apart from each other */
export function planGates(gates: PlanGate[], at: Map<string, Rect>, box: { w: number; h: number }): Map<string, { y: number; d: string }> {
  const out = new Map<string, { y: number; d: string }>();
  for (const side of ["in", "out"] as const) {
    const mine = gates.filter((g) => g.side === side);
    const of = new Map<string, number>();
    for (const g of mine) of.set(g.item, (of.get(g.item) ?? 0) + 1);
    const nth = new Map<string, number>();
    const want = mine
      .map((g) => {
        const r = at.get(g.item);
        const i = nth.get(g.item) ?? 0;
        nth.set(g.item, i + 1);
        return { g, r, y: r ? r.y + (r.h * (i + 1)) / (of.get(g.item)! + 1) : box.h / 2 };
      })
      .sort((a, b) => a.y - b.y);
    let last = -Infinity;
    // pushed apart downwards, then lifted as one when the last falls past the foot
    const ys = want.map((x) => (last = Math.max(x.y, last + GATE_GAP)));
    const over = Math.max(0, (ys.at(-1) ?? 0) - box.h);
    want.forEach(({ g, r, y }, i) => {
      const gy = n1(ys[i] - over);
      const edge = side === "in" ? 0 : box.w;
      const to = r ? (side === "in" ? r.x : r.x + r.w) : edge;
      const [a, b] = side === "in" ? [{ x: edge, y: gy }, { x: to, y: n1(y) }] : [{ x: to, y: n1(y) }, { x: edge, y: gy }];
      const k = (b.x - a.x) / 2;
      out.set(g.id, { y: gy, d: r ? `M${n1(a.x)} ${a.y} C${n1(a.x + k)} ${a.y} ${n1(b.x - k)} ${b.y} ${n1(b.x)} ${b.y}` : "" });
    });
  }
  return out;
}
