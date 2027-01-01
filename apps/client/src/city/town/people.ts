/** Who walks and what drives in a town, painted over its picture: figures drawn beforehand (studio.ts `figures`), hidden where a wall is nearer. The way someone is going shows as a faint line once the pointer is by them. */
import type { Pt } from "@foundation/protocol";
import type { Near } from "./shot";
import { BENDS, CARS, DEPTH, SPRITE, TRAINS, type Figures, type Sight, type Sprites } from "./studio";
import type { Rolling } from "./traffic";
import type { Where } from "./walk";
import { POD, TRAIN } from "./wheels";

export interface Walker extends Where {
  id: string;
  /** the floor it is on, and that it sits: in a room with its roof off (rooms.ts) */
  z?: number;
  sit?: boolean;
}
interface Over {
  w: number;
  h: number;
  /** pixels of this canvas a metre */
  k: number;
  /** what hides whoever is behind it; a way between two towns has nothing that does */
  near?: Near;
  sight: Sight;
  figures: Figures;
  /** whose way is shown whole */
  picked?: string | null;
  /** where the pointer is, in this canvas's pixels: the ways of those near it are drawn */
  by?: { x: number; y: number } | null;
  ink: string;
  /** the colour of a lamp, by night */
  lamp?: string;
}
const behind = (o: Pick<Over, "near">, q: { x: number; y: number; d: number }, give: number) => {
  if (!o.near) return false;
  const x = Math.floor(q.x * o.near.w);
  const y = Math.floor(q.y * o.near.h);
  return x >= 0 && y >= 0 && x < o.near.w && y < o.near.h && o.near.d[y * o.near.w + x] < q.d - give / DEPTH;
};
/** how much of someone's way to show for where the pointer is, 0 to 1: all of it on them, none a dozen steps off */
const [ON, OFF] = [3, 15];
function nearness(o: Over, w: Walker): number {
  if (!o.by || w.indoors) return 0;
  const q = o.sight(w.p[0], w.p[1], 0.9);
  const d = Math.hypot(q.x * o.w - o.by.x, q.y * o.h - o.by.y) / o.k;
  const f = Math.max(0, Math.min(1, (OFF - d) / (OFF - ON)));
  return f * f * (3 - 2 * f);
}
/** a way as someone walks it: its corners taken in a curve, not on the spot */
function eased(l: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  l.forEach((p, i) => {
    const [a, b] = [l[i - 1], l[i + 1]];
    if (!a || !b) return void out.push(p);
    const [m, n] = [Math.hypot(a[0] - p[0], a[1] - p[1]), Math.hypot(b[0] - p[0], b[1] - p[1])];
    const [f, g] = [Math.min(0.5, 2.2 / (m || 1)), Math.min(0.5, 2.2 / (n || 1))];
    const [u, v]: Pt[] = [[p[0] + (a[0] - p[0]) * f, p[1] + (a[1] - p[1]) * f], [p[0] + (b[0] - p[0]) * g, p[1] + (b[1] - p[1]) * g]];
    for (const t of [0, 0.25, 0.5, 0.75, 1]) out.push([0, 1].map((k) => (1 - t) ** 2 * u[k] + 2 * t * (1 - t) * p[k] + t * t * v[k]) as Pt);
  });
  return out;
}
/** the way ahead, a soft line on the ground that fades as it goes, and a ring where it ends */
function trail(c: CanvasRenderingContext2D, o: Over, w: Walker, f: number) {
  const way = eased(w.ahead);
  const len = way.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - way[i - 1][0], p[1] - way[i - 1][1]) : 0), 0);
  const step = 1.2;
  c.strokeStyle = o.ink;
  c.lineWidth = Math.max(1, 0.15 * o.k);
  c.lineCap = "butt";
  let run = 0;
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [way[i - 1], way[i]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(l / step));
    for (let k = 0; k < n; k++) {
      const at = (t: number) => o.sight(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.1);
      const [p, q] = [at(k / n), at((k + 1) / n)];
      if (behind(o, p, 0.8)) continue;
      const s = run + (l * k) / n;
      c.globalAlpha = f * Math.min(1, s / 2) * (0.46 - 0.36 * (s / (len || 1)));
      c.beginPath();
      c.moveTo(p.x * o.w, p.y * o.h);
      c.lineTo(q.x * o.w, q.y * o.h);
      c.stroke();
    }
    run += l;
  }
  const e = w.ahead[w.ahead.length - 1];
  if (e) {
    const q = o.sight(e[0], e[1], 0.1);
    c.globalAlpha = 0.3 * f;
    c.lineWidth = Math.max(1, 0.1 * o.k);
    c.beginPath();
    c.ellipse(q.x * o.w, q.y * o.h, 0.9 * o.k, 0.6 * o.k, 0, 0, Math.PI * 2);
    c.stroke();
  }
  c.globalAlpha = 1;
}

/** a thing from its sheet, its foot at `p`, in strips: each is left out where a wall is nearer than what stands there */
function stamp(c: CanvasRenderingContext2D, o: Over, sheet: Sprites, n: number, p: Pt, z: number, ground: (dx: number) => Pt, strips: number) {
  const s = o.k / sheet.k;
  const f = sheet.feet[n];
  const { w, up, down } = sheet.cell;
  const q = o.sight(p[0], p[1], z);
  const [x, y] = [q.x * o.w, q.y * o.h];
  if (x + w * s < 0 || x - w * s > o.w || y + down * s < 0 || y - up * s > o.h) return;
  let from = 0;
  const flush = (to: number) => {
    if (to > from) c.drawImage(sheet.art, f.x - w / 2 + (w * from) / strips, f.y - up, (w * (to - from)) / strips, up + down, x + (-w / 2 + (w * from) / strips) * s, y - up * s, ((w * (to - from)) / strips) * s, (up + down) * s);
  };
  for (let i = 0; i < strips; i++) {
    const g = ground((((i + 0.5) / strips - 0.5) * w) / sheet.k);
    if (!behind(o, o.sight(g[0], g[1], 1), 1.1)) continue;
    flush(i);
    from = i + 1;
  }
  flush(strips);
}
const TURN = Math.PI * 2;
function wheelsOf(c: CanvasRenderingContext2D, o: Over, r: Rolling) {
  const train = r.kind === "end" || r.kind === "middle";
  const east = Math.cos(r.a) > 0;
  const off = ((((r.a - (east ? 0 : Math.PI)) * 180) / Math.PI + 540) % 360) - 180;
  const turns = train && Math.abs(off) > TRAINS.off + 1 && o.figures.bends;
  const of = turns ? BENDS : TRAINS;
  const sheet = turns || (train ? o.figures.trains : o.figures.cars);
  const n = train
    ? Math.max(0, Math.min(of.steps - 1, Math.round((off / of.off + 1) * 0.5 * (of.steps - 1)))) * 3 + (r.kind === "middle" ? 2 : east ? 0 : 1)
    : CARS.kinds.indexOf(r.kind) * CARS.ways + (((Math.round((r.a / TURN) * CARS.ways) % CARS.ways) + CARS.ways) % CARS.ways);
  // the ground under a strip of it: along its own length, as far as that goes across the picture
  const h: Pt = [Math.cos(r.a), Math.sin(r.a)];
  const [a, b] = [o.sight(r.p[0], r.p[1], 0), o.sight(r.p[0] + h[0], r.p[1] + h[1], 0)];
  const across = ((b.x - a.x) * o.w) / o.k;
  const half = (train ? TRAIN.long : POD.long) / 2;
  stamp(c, o, sheet, n, r.p, r.z ?? 0, (dx) => {
    const t = Math.abs(across) < 0.2 ? 0 : Math.max(-half, Math.min(half, dx / across));
    return [r.p[0] + h[0] * t, r.p[1] + h[1] * t];
  }, train ? 24 : 8);
}
/** by night what drives lights the ground before it */
export function paintLamps(c: CanvasRenderingContext2D, o: Pick<Over, "w" | "h" | "k" | "sight" | "lamp"> & { near?: Near }, all: readonly Rolling[]) {
  if (!o.lamp) return;
  c.globalCompositeOperation = "lighter";
  for (const r of all) {
    if (r.kind === "open" || r.kind === "ajar") {
      // a pod with its doors open lights the ground either side of it
      const q = o.sight(r.p[0], r.p[1], (r.z ?? 0) + 0.1);
      if (behind(o, o.sight(r.p[0], r.p[1], 2), 1.2)) continue;
      const [x, y, rad] = [q.x * o.w, q.y * o.h, 3.6 * o.k];
      const g = c.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, o.lamp);
      g.addColorStop(1, "transparent");
      c.globalAlpha = 0.3;
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(x, y, rad, rad * 0.66, 0, 0, TURN);
      c.fill();
      continue;
    }
    if (!r.going || r.kind === "middle") continue;
    const nose = r.kind === "end" ? TRAIN.long / 2 : POD.long / 2;
    const reach = r.kind === "end" ? 7 : 4.2;
    const at = (f: number) => o.sight(r.p[0] + Math.cos(r.a) * (nose + f), r.p[1] + Math.sin(r.a) * (nose + f), (r.z ?? 0) + 0.1);
    const q = at(reach * 0.42);
    if (behind(o, q, 0.8)) continue;
    const [x, y, rad] = [q.x * o.w, q.y * o.h, reach * 0.62 * o.k];
    if (x < -rad || y < -rad || x > o.w + rad || y > o.h + rad) continue;
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, o.lamp);
    g.addColorStop(1, "transparent");
    c.globalAlpha = 0.26;
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(x, y, rad, rad * 0.66, 0, 0, TURN);
    c.fill();
    // the lamps themselves
    c.globalAlpha = 0.9;
    c.fillStyle = o.lamp;
    for (const k of [-0.6, 0.6]) {
      const e = o.sight(r.p[0] + Math.cos(r.a) * nose - Math.sin(r.a) * k, r.p[1] + Math.sin(r.a) * nose + Math.cos(r.a) * k, (r.z ?? 0) + (r.kind === "end" ? 1.3 : 0.62));
      c.beginPath();
      c.arc(e.x * o.w, e.y * o.h, Math.max(0.6, 0.11 * o.k), 0, TURN);
      c.fill();
    }
  }
  c.globalAlpha = 1;
  c.globalCompositeOperation = "source-over";
}

export function paintLife(c: CanvasRenderingContext2D, o: Over, all: readonly Walker[], rolling: readonly Rolling[]) {
  for (const w of all) {
    if (!w.walking) continue;
    const f = o.picked === w.id ? 1 : nearness(o, w);
    if (f > 0.02) trail(c, o, w, f);
  }
  paintLamps(c, o, rolling);
  const { people } = o.figures;
  const s = o.k / people.k;
  const { ways, steps } = SPRITE;
  const { w: cw, down } = people.cell;
  const tall = 1.9 * people.k;
  const person = (w: Walker, q: { x: number; y: number }) => {
    const way = ((Math.round((w.a / TURN) * ways) % ways) + ways) % ways;
    const row = w.walking ? Math.floor(((w.gone / 1.5) % 1) * steps) : w.sit ? steps + 1 : steps;
    const f = people.feet[row * ways + way];
    const [x, y] = [q.x * o.w, q.y * o.h];
    // a figure behind a low wall shows from the waist up: in bands, each asked for itself
    const BANDS = 6;
    for (let i = 0; i <= BANDS; i++) {
      const foot = i === BANDS;
      const z = (w.z ?? 0) + (foot ? 0.05 : 1.8 * (1 - (i + 0.5) / BANDS));
      if (behind(o, o.sight(w.p[0], w.p[1], z), 0.7)) continue;
      const [t, b] = foot ? [0, down] : [-tall + (tall * i) / BANDS, -tall + (tall * (i + 1)) / BANDS];
      c.drawImage(people.art, f.x - cw / 2, f.y + t, cw, b - t, x - (cw / 2) * s, y + t * s, cw * s, (b - t) * s + 0.4);
    }
  };
  // the far ones first
  const order = [
    ...all.filter((w) => !w.indoors).map((w) => {
      const q = o.sight(w.p[0], w.p[1], w.z ?? 0);
      return { d: q.d, put: () => person(w, q) };
    }),
    ...rolling.map((r) => ({ d: o.sight(r.p[0], r.p[1], 0).d, put: () => wheelsOf(c, o, r) })),
  ].sort((a, b) => b.d - a.d);
  for (const x of order) x.put();
}
