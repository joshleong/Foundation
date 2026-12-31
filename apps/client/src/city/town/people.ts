/** Who walks and what drives in a town, painted over its picture: figures drawn beforehand (studio.ts `figures`), hidden where a wall is nearer, with the way they are going dotted ahead of them. */
import type { Pt } from "@foundation/protocol";
import type { Near } from "./shot";
import { CARS, DEPTH, SPRITE, TRAINS, type Figures, type Sight, type Sprites } from "./studio";
import type { Rolling } from "./traffic";
import type { Where } from "./walk";
import { CAR, TRAIN } from "./wheels";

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
  near: Near;
  sight: Sight;
  figures: Figures;
  /** whose way is shown whole */
  picked?: string | null;
  ink: string;
  /** the colour of a lamp, by night */
  lamp?: string;
}
const behind = (o: Over, q: { x: number; y: number; d: number }, give: number) => {
  const x = Math.floor(q.x * o.near.w);
  const y = Math.floor(q.y * o.near.h);
  return x >= 0 && y >= 0 && x < o.near.w && y < o.near.h && o.near.d[y * o.near.w + x] < q.d - give / DEPTH;
};
/** the way ahead, a dot every so often, laid on the ground */
function trail(c: CanvasRenderingContext2D, o: Over, w: Walker) {
  const whole = o.picked === w.id;
  const every = 1.7;
  const reach = whole ? Infinity : 30;
  c.fillStyle = o.ink;
  let run = 0;
  let next = 1.6;
  const r = Math.max(1, 0.16 * o.k);
  const dot = (p: Pt, far: number) => {
    const q = o.sight(p[0], p[1], 0.1);
    if (behind(o, q, 0.8)) return;
    c.globalAlpha = whole ? 0.8 : 0.62 * Math.max(0, 1 - far / reach);
    c.beginPath();
    c.ellipse(q.x * o.w, q.y * o.h, r, r * 0.7, 0, 0, Math.PI * 2);
    c.fill();
  };
  for (let i = 1; i < w.ahead.length && run < reach; i++) {
    const [a, b] = [w.ahead[i - 1], w.ahead[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (; next < run + len && next < reach; next += every) {
      const f = (next - run) / len;
      dot([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], next);
    }
    run += len;
  }
  if (whole && w.ahead.length > 1) {
    const e = w.ahead[w.ahead.length - 1];
    const q = o.sight(e[0], e[1], 0.1);
    c.globalAlpha = 0.8;
    c.strokeStyle = o.ink;
    c.lineWidth = Math.max(1, 0.12 * o.k);
    c.beginPath();
    c.ellipse(q.x * o.w, q.y * o.h, 0.9 * o.k, 0.6 * o.k, 0, 0, Math.PI * 2);
    c.stroke();
  }
  c.globalAlpha = 1;
}

/** a thing from its sheet, its foot at `p`, in strips: each is left out where a wall is nearer than what stands there */
function stamp(c: CanvasRenderingContext2D, o: Over, sheet: Sprites, n: number, p: Pt, ground: (dx: number) => Pt, strips: number) {
  const s = o.k / sheet.k;
  const f = sheet.feet[n];
  const { w, up, down } = sheet.cell;
  const q = o.sight(p[0], p[1], 0);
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
  const sheet = train ? o.figures.trains : o.figures.cars;
  const east = Math.cos(r.a) > 0;
  const off = ((((r.a - (east ? 0 : Math.PI)) * 180) / Math.PI + 540) % 360) - 180;
  const n = train
    ? Math.max(0, Math.min(TRAINS.steps - 1, Math.round((off / TRAINS.off + 1) * 0.5 * (TRAINS.steps - 1)))) * 3 + (r.kind === "middle" ? 2 : east ? 0 : 1)
    : CARS.kinds.indexOf(r.kind) * CARS.ways + (((Math.round((r.a / TURN) * CARS.ways) % CARS.ways) + CARS.ways) % CARS.ways);
  // the ground under a strip of it: along its own length, as far as that goes across the picture
  const h: Pt = [Math.cos(r.a), Math.sin(r.a)];
  const [a, b] = [o.sight(r.p[0], r.p[1], 0), o.sight(r.p[0] + h[0], r.p[1] + h[1], 0)];
  const across = ((b.x - a.x) * o.w) / o.k;
  const half = (train ? TRAIN.long : CAR.long) / 2;
  stamp(c, o, sheet, n, r.p, (dx) => {
    const t = Math.abs(across) < 0.2 ? 0 : Math.max(-half, Math.min(half, dx / across));
    return [r.p[0] + h[0] * t, r.p[1] + h[1] * t];
  }, train ? 24 : 8);
}
/** by night what drives lights the ground before it */
export function paintLamps(c: CanvasRenderingContext2D, o: Pick<Over, "w" | "h" | "k" | "sight" | "lamp"> & { near?: Near }, all: readonly Rolling[]) {
  if (!o.lamp) return;
  c.globalCompositeOperation = "lighter";
  for (const r of all) {
    if (!r.going || r.kind === "middle") continue;
    const nose = r.kind === "end" ? TRAIN.long / 2 : CAR.long / 2;
    const reach = r.kind === "end" ? 7 : 4.2;
    const at = (f: number) => o.sight(r.p[0] + Math.cos(r.a) * (nose + f), r.p[1] + Math.sin(r.a) * (nose + f), 0.1);
    const q = at(reach * 0.42);
    if (o.near && behind(o as Over, q, 0.8)) continue;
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
      const e = o.sight(r.p[0] + Math.cos(r.a) * nose - Math.sin(r.a) * k, r.p[1] + Math.sin(r.a) * nose + Math.cos(r.a) * k, r.kind === "end" ? 1.3 : 0.62);
      c.beginPath();
      c.arc(e.x * o.w, e.y * o.h, Math.max(0.6, 0.11 * o.k), 0, TURN);
      c.fill();
    }
  }
  c.globalAlpha = 1;
  c.globalCompositeOperation = "source-over";
}

export function paintLife(c: CanvasRenderingContext2D, o: Over, all: readonly Walker[], rolling: readonly Rolling[]) {
  for (const w of all) if (w.walking) trail(c, o, w);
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
