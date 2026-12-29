/**
 * One line round a card and the tools that hang over its corner (components/ResizeOutline.tsx, 2026-12-28, Josh: "bring
 * back the subtle stroke around the card … extend the stroke around it"): the outer edge of two rounded boxes that lie
 * over each other, as one closed path. Where one runs into the other the corner is eased, so it reads as one shape.
 */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}
type Pt = { x: number; y: number };

/** the box grown by `by` on every side, its corners with it */
export const grown = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + by * 2, h: b.h + by * 2, r: b.r + by });

const radius = (b: Box) => Math.max(0, Math.min(b.r, b.w / 2, b.h / 2));

/** whether a point lies in a rounded box */
export function inBox(p: Pt, b: Box): boolean {
  const r = radius(b);
  const dx = Math.abs(p.x - (b.x + b.w / 2)) - (b.w / 2 - r);
  const dy = Math.abs(p.y - (b.y + b.h / 2)) - (b.h / 2 - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) < r;
}

/** a rounded box's edge, clockwise from its top left, in short steps */
function edge(b: Box): Pt[] {
  const r = radius(b);
  const out: Pt[] = [];
  const arc = (cx: number, cy: number, from: number) => {
    const n = 16;
    for (let i = 0; i <= n; i++) {
      const a = from + (i / n) * (Math.PI / 2);
      out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
  };
  arc(b.x + r, b.y + r, Math.PI);
  arc(b.x + b.w - r, b.y + r, -Math.PI / 2);
  arc(b.x + b.w - r, b.y + b.h - r, 0);
  arc(b.x + r, b.y + b.h - r, Math.PI / 2);
  return out;
}

const mix = (a: Pt, b: Pt, k: number): Pt => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

/** where the line from `a` (one side of the box's edge) to `b` (the other) crosses it */
function crossing(a: Pt, b: Pt, box: Box): Pt {
  const inA = inBox(a, box);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (inBox(mix(a, b, mid), box) === inA) lo = mid;
    else hi = mid;
  }
  return mix(a, b, (lo + hi) / 2);
}

/** the run of `box`'s edge outside `other`, from where it leaves it to where it goes in again; null: it never crosses */
function outside(box: Box, other: Box): Pt[] | null {
  const pts = edge(box);
  const n = pts.length;
  const start = pts.findIndex((p, i) => inBox(p, other) && !inBox(pts[(i + 1) % n]!, other));
  if (start < 0) return null;
  const run: Pt[] = [crossing(pts[start]!, pts[(start + 1) % n]!, other)];
  for (let k = 1; k <= n; k++) {
    const p = pts[(start + k) % n]!;
    if (inBox(p, other)) {
      run.push(crossing(pts[(start + k - 1) % n]!, p, other));
      return run;
    }
    run.push(p);
  }
  return null;
}

/** a run shortened by `by` at both ends, so the corner between two runs can be eased */
function trimmed(run: Pt[], by: number): Pt[] {
  const cut = (pts: Pt[]) => {
    let left = by;
    for (let i = 0; i + 1 < pts.length; i++) {
      const d = Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.y - pts[i]!.y);
      if (d > left) return [mix(pts[i]!, pts[i + 1]!, left / d), ...pts.slice(i + 1)];
      left -= d;
    }
    return pts;
  };
  return cut(cut(run).reverse()).reverse();
}

const n2 = (v: number) => String(Math.round(v * 100) / 100);
const at = (p: Pt) => `${n2(p.x)} ${n2(p.y)}`;
const closed = (pts: Pt[]) => `M${pts.map(at).join("L")}Z`;

/** the outline of a card and, when it has them out, its tools: one closed path (two when they do not touch) */
export function unionOutline(card: Box, tools: Box | null, ease = 5): string {
  if (!tools) return closed(edge(card));
  const a = outside(card, tools);
  const b = outside(tools, card);
  if (!a || !b) return edge(tools).every((p) => inBox(p, card)) ? closed(edge(card)) : closed(edge(card)) + closed(edge(tools));
  const [ta, tb] = [trimmed(a, ease), trimmed(b, ease)];
  // card's run, eased into the tools' run, eased back into the card's
  return `M${ta.map(at).join("L")}Q${at(a[a.length - 1]!)} ${at(tb[0]!)}L${tb.slice(1).map(at).join("L")}Q${at(b[b.length - 1]!)} ${at(ta[0]!)}Z`;
}
