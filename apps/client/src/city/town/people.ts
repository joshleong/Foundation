/** Who walks in a town, painted over its picture: figures drawn beforehand (studio.ts sprites), hidden where a wall is nearer, with the way they are going dotted ahead of them. */
import type { Pt } from "@foundation/protocol";
import type { Near } from "./shot";
import { DEPTH, SPRITE, type Sight, type Sprites } from "./studio";
import type { Where } from "./walk";

export interface Walker extends Where {
  id: string;
}
interface Over {
  w: number;
  h: number;
  /** pixels of this canvas a metre */
  k: number;
  near: Near;
  sight: Sight;
  people: Sprites;
  /** whose way is shown whole */
  picked?: string | null;
  ink: string;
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

export function paintPeople(c: CanvasRenderingContext2D, o: Over, all: readonly Walker[]) {
  c.clearRect(0, 0, o.w, o.h);
  for (const w of all) if (w.walking) trail(c, o, w);
  const s = o.k / o.people.k;
  const { wide, ways, steps } = SPRITE;
  // the far ones first
  const order = all.filter((w) => !w.indoors).map((w) => ({ w, q: o.sight(w.p[0], w.p[1], 0) })).sort((a, b) => b.q.d - a.q.d);
  const [cw, up, down] = [wide * o.people.k, 1.9 * o.people.k, 1.25 * o.people.k];
  for (const { w, q } of order) {
    const way = ((Math.round((w.a / (Math.PI * 2)) * ways) % ways) + ways) % ways;
    const row = w.walking ? Math.floor(((w.gone / 1.5) % 1) * steps) : steps;
    const f = o.people.feet[row * ways + way];
    const [x, y] = [q.x * o.w, q.y * o.h];
    // a figure behind a low wall shows from the waist up: in bands, each asked for itself
    const BANDS = 6;
    for (let i = 0; i <= BANDS; i++) {
      const foot = i === BANDS;
      const z = foot ? 0.05 : 1.8 * (1 - (i + 0.5) / BANDS);
      if (behind(o, o.sight(w.p[0], w.p[1], z), 0.7)) continue;
      const [t, b] = foot ? [0, down] : [-up + (up * i) / BANDS, -up + (up * (i + 1)) / BANDS];
      c.drawImage(o.people.art, f.x - cw / 2, f.y + t, cw, b - t, x - (cw / 2) * s, y + t * s, cw * s, (b - t) * s + 0.4);
    }
  }
}
