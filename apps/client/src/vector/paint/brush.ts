/**
 * The brushes (docs/drawings.md, Paint): where the hand went becomes marks laid one after another along a smooth line.
 * The same stroke makes the same marks each time, live and when it is drawn again, here and on someone else's screen:
 * what looks like chance in a brush comes from the stroke's own name.
 */
import { BRUSHES, readStroke, type Brush, type PaintPoint, type PaintStroke, type VectorBox, type VectorNode } from "@foundation/protocol";

type Ctx = CanvasRenderingContext2D;
export interface BrushKind {
  name: string;
  /** what it is for, in a few words */
  says: string;
  /** how much of the mark is its soft edge, 0..1 */
  soft: number;
  /** from one mark to the next, as a share of its width */
  gap: number;
  /** how much one mark lays down */
  flow: number;
  /** how much narrower it is pressed lightly, 0..1 */
  thin: number;
  /** it lays less pressed lightly */
  light?: true;
  /** it is made of hairs, or of crumbs, or has a flat edge */
  tip?: "hairs" | "crumbs" | "flat";
  /** how it starts: its width on the sheet as a share of the sheet's longer side, and how much shows */
  size: number;
  a: number;
}
export const BRUSH: Record<Brush, BrushKind> = {
  ink: { name: "Ink", says: "A clean line, thinner when quick", soft: 0, gap: 0.06, flow: 1, thin: 0.7, size: 0.008, a: 1 },
  bristle: { name: "Brush", says: "Hairs that show, as paint on paper", soft: 0.3, gap: 0.05, flow: 0.75, thin: 0.35, light: true, tip: "hairs", size: 0.04, a: 1 },
  marker: { name: "Marker", says: "A flat tip that lets what is under it through", soft: 0, gap: 0.04, flow: 1, thin: 0, tip: "flat", size: 0.03, a: 0.5 },
  air: { name: "Airbrush", says: "Soft, and darker the longer it stays", soft: 1, gap: 0.03, flow: 0.04, thin: 0, light: true, size: 0.12, a: 1 },
  pencil: { name: "Pencil", says: "Grain, and lighter when pressed lightly", soft: 0.2, gap: 0.16, flow: 0.55, thin: 0.3, light: true, tip: "crumbs", size: 0.006, a: 1 },
};
export const BRUSH_LIST = BRUSHES.map((id) => ({ id, ...BRUSH[id] }));

/** chance that is the same every time for the same name */
export function chance(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const marks = new Map<string, HTMLCanvasElement>();
/** a round mark, drawn once at about the size it is laid */
function mark(color: string, r: number, soft: number): HTMLCanvasElement {
  // sizes go up by halves of a doubling, so a stroke that swells shares a few marks
  const step = Math.min(1024, 2 ** (Math.ceil(Math.log2(Math.max(8, r * 2)) * 2) / 2));
  const key = `${color} ${Math.round(step)} ${Math.round(soft * 20)}`;
  let c = marks.get(key);
  if (!c) {
    if (marks.size > 80) marks.clear();
    c = document.createElement("canvas");
    c.width = c.height = Math.round(step);
    const g = c.getContext("2d")!;
    const half = c.width / 2;
    const fade = g.createRadialGradient(half, half, 0, half, half, half);
    // a hard mark still has an edge a pixel and a half wide, so a line isn't stepped
    const edge = Math.min(1, Math.max(soft, 1.5 / half));
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const a = Math.round((1 - t * t * (3 - 2 * t)) * 255).toString(16).padStart(2, "0");
      fade.addColorStop(Math.min(1, 1 - edge + edge * t), `${color}${a}`);
    }
    g.fillStyle = fade;
    g.fillRect(0, 0, c.width, c.height);
    marks.set(key, c);
  }
  return c;
}

/** lays a stroke's marks as its points come, a point behind the hand: the curve needs the one after */
export class Hand {
  private readonly kind: BrushKind;
  private readonly next: () => number;
  private readonly hairs: Array<[x: number, y: number, a: number]> = [];
  private readonly at: PaintPoint[] = [];
  private run = 0;
  /** what has been drawn on since it was last asked for */
  private touched: VectorBox | null = null;
  constructor(private readonly g: Ctx, private readonly ink: Omit<PaintStroke, "pts">, seed: string) {
    this.kind = BRUSH[ink.brush];
    this.next = chance(seed);
    if (this.kind.tip === "hairs")
      for (let i = 0; i < 26; i++) {
        const [turn, out] = [this.next() * Math.PI * 2, Math.sqrt(this.next())];
        this.hairs.push([Math.cos(turn) * out * 0.84, Math.sin(turn) * out * 0.84, 0.25 + this.next() * 0.75]);
      }
  }
  add(p: PaintPoint) {
    this.at.push(p);
    const n = this.at.length;
    if (n === 1) this.lay(p);
    else if (n > 2) this.leg(n - 3);
  }
  end() {
    if (this.at.length > 1) this.leg(this.at.length - 2);
  }
  take(): VectorBox | null {
    const t = this.touched;
    this.touched = null;
    return t;
  }
  /** from the `i`th point to the next, on a curve that goes through both */
  private leg(i: number) {
    const [b, c] = [this.at[i]!, this.at[i + 1]!];
    const [a, d] = [this.at[i - 1] ?? b, this.at[i + 2] ?? c];
    const long = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const steps = Math.max(1, Math.ceil(long / 1.5));
    const on = (k: 0 | 1, t: number) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
    let [x, y] = [b[0], b[1]];
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const [nx, ny, press] = [on(0, t), on(1, t), b[2] + (c[2] - b[2]) * t];
      const far = Math.hypot(nx - x, ny - y);
      const gap = Math.max(0.5, this.width(press) * this.kind.gap);
      let went = gap - this.run;
      for (; went <= far; went += gap) {
        const f = far ? went / far : 0;
        this.lay([x + (nx - x) * f, y + (ny - y) * f, press]);
      }
      this.run = far - (went - gap);
      [x, y] = [nx, ny];
    }
  }
  private width = (press: number) => Math.max(0.75, this.ink.size * (1 - this.kind.thin + this.kind.thin * press));
  private lay([x, y, press]: PaintPoint) {
    const { g, kind, ink } = this;
    const r = this.width(press) / 2;
    const flow = kind.flow * (kind.light ? 0.25 + 0.75 * press : 1);
    if (kind.tip === "flat") {
      g.globalAlpha = 1;
      g.fillStyle = ink.color;
      g.beginPath();
      g.ellipse(x, y, r, Math.max(0.5, r * 0.3), -Math.PI / 4, 0, Math.PI * 2);
      g.fill();
    } else if (kind.tip === "hairs") {
      const hair = Math.max(0.6, r * 0.2);
      const m = mark(ink.color, hair, kind.soft);
      for (const [hx, hy, a] of this.hairs) {
        g.globalAlpha = flow * a * (0.55 + this.next() * 0.45);
        g.drawImage(m, x + hx * r - hair, y + hy * r - hair, hair * 2, hair * 2);
      }
    } else if (kind.tip === "crumbs") {
      const many = Math.min(14, 3 + Math.round(r));
      for (let i = 0; i < many; i++) {
        const [turn, out, bit] = [this.next() * Math.PI * 2, Math.sqrt(this.next()) * r, Math.max(0.5, r * (0.1 + this.next() * 0.2))];
        g.globalAlpha = flow * (0.3 + this.next() * 0.7);
        g.drawImage(mark(ink.color, bit, kind.soft), x + Math.cos(turn) * out - bit, y + Math.sin(turn) * out - bit, bit * 2, bit * 2);
      }
    } else {
      g.globalAlpha = flow;
      g.drawImage(mark(ink.color, r, kind.soft), x - r, y - r, r * 2, r * 2);
    }
    g.globalAlpha = 1;
    const [out, t] = [r + 2, this.touched];
    const [x0, y0, x1, y1] = [Math.min(x - out, t?.x ?? Infinity), Math.min(y - out, t?.y ?? Infinity), Math.max(x + out, t ? t.x + t.w : -Infinity), Math.max(y + out, t ? t.y + t.h : -Infinity)];
    this.touched = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
}

export const canvas = (w: number, h: number): [HTMLCanvasElement, Ctx] => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
};
/** a box as whole pixels inside a canvas, or null when none of it is */
export function pixels(b: VectorBox, c: { width: number; height: number }): VectorBox | null {
  const [x, y] = [Math.max(0, Math.floor(b.x)), Math.max(0, Math.floor(b.y))];
  const [w, h] = [Math.min(c.width, Math.ceil(b.x + b.w)) - x, Math.min(c.height, Math.ceil(b.y + b.h)) - y];
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}
/** what a stroke's marks come to, laid on a layer as one: marks that cross don't show more, and rubbing out takes away */
export function settle(to: Ctx, marks: HTMLCanvasElement, where: VectorBox | null, ink: Pick<PaintStroke, "a" | "erase">) {
  const b = where && pixels(where, marks);
  if (!b) return;
  to.globalAlpha = ink.a ?? 1;
  to.globalCompositeOperation = ink.erase ? "destination-out" : "source-over";
  to.drawImage(marks, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h);
  to.globalCompositeOperation = "source-over";
  to.globalAlpha = 1;
}
/** kept strokes drawn onto a layer, in order; `spare` is a clear canvas of its size */
export function layStrokes(to: Ctx, strokes: readonly VectorNode[], spare: Ctx) {
  for (const s of strokes) {
    if (!s.ink) continue;
    const hand = new Hand(spare, s.ink, s.id);
    for (const p of readStroke(s.ink.pts)) hand.add(p);
    hand.end();
    const where = hand.take();
    settle(to, spare.canvas, where, s.ink);
    const b = where && pixels(where, spare.canvas);
    if (b) spare.clearRect(b.x, b.y, b.w, b.h);
  }
}

/** the points a stroke is kept by: none nearer the line between its neighbours than `off` pixels, none too far apart to bend with */
export function thinned(points: readonly PaintPoint[], off = 0.3, most = 24): PaintPoint[] {
  if (points.length < 3) return [...points];
  const keep = new Set([0, points.length - 1]);
  const walk: Array<[number, number]> = [[0, points.length - 1]];
  while (walk.length) {
    const [a, b] = walk.pop()!;
    if (b - a < 2) continue;
    const [p, q] = [points[a]!, points[b]!];
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    let [worst, at] = [0, -1];
    for (let i = a + 1; i < b; i++) {
      const r = points[i]!;
      const t = long ? Math.min(1, Math.max(0, ((r[0] - p[0]) * (q[0] - p[0]) + (r[1] - p[1]) * (q[1] - p[1])) / long ** 2)) : 0;
      // how hard it was pressed counts as a distance too: a line that swells keeps where it does
      const d = Math.hypot(r[0] - p[0] - t * (q[0] - p[0]), r[1] - p[1] - t * (q[1] - p[1])) + Math.abs(r[2] - p[2] - t * (q[2] - p[2])) * 4;
      if (d > worst) [worst, at] = [d, i];
    }
    if (worst <= off && long > most) at = (a + b) >> 1;
    if (at > 0 && (worst > off || long > most)) (keep.add(at), walk.push([a, at], [at, b]));
  }
  return [...keep].sort((a, b) => a - b).map((i) => points[i]!);
}
