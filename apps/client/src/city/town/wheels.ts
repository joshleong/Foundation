/** What runs in a town, as solids in its own hand: a pod with its doors shut, ajar and open; a train's end and middle; and the barrier where the two cross. Each lies along +x, its middle at nought. */
import { block, lerp, MAT, rod, sheet, Solid, stops, surf, type Drawn, type P3, type Skin } from "./kit";

export const POD = { long: 4.2, wide: 1.76, high: 2.3 };
/** a train: how many cars, how far apart their middles are, and how wide and high they are, metres */
export const TRAIN = { cars: 3, long: 15, wide: 2.9, high: 3.7 };
export type Wheels = "pod" | "ajar" | "open" | "up" | "lifting" | "down" | "end" | "middle";
export const WHEELS: readonly Wheels[] = ["pod", "ajar", "open", "up", "lifting", "down", "end", "middle"];

const DARK: Skin = { mat: MAT.dark };
/** how far inside a rounded box a point is */
const round = (x: number, y: number, a: number, b: number, p: number) => (1 - (Math.abs(x / a) ** p + Math.abs(y / b) ** p) ** (1 / p)) * Math.min(a, b);
/** a pod: a small bus with no driver and neither front nor back, so it goes off the way it came. Its doors are on both sides, two leaves that slide apart */
function pod(ajar: number): Solid {
  const m = new Solid();
  const [a, b, h] = [POD.long / 2, POD.wide / 2, POD.high];
  const [lo, hi] = [0.62, h - 0.42];
  const door = 0.78;
  const body: Skin = { mat: MAT.paper, tone: 1.04 };
  // the sill it stands on, and the roof over it, both one pebble seen from above
  sheet(m, { xs: stops(-a, a, 0.14), ys: stops(-b, b, 0.14), top: () => lo, under: () => 0.2, inside: (x, y) => round(x, y, a, b, 5), skin: body });
  sheet(m, { xs: stops(-a, a, 0.14), ys: stops(-b, b, 0.14), top: (x, y) => h - 0.14 * (x / a) ** 4 - 0.1 * (y / b) ** 4, under: () => hi, inside: (x, y) => round(x, y, a * 0.99, b * 0.99, 5), skin: body });
  // glass between them, but for the doorway
  const wall = 0.05;
  const [ga, gb] = [a - wall, b - wall];
  const p = 5;
  const at = (x: number, k: number): number => k * gb * Math.max(0, 1 - Math.abs(x / ga) ** p) ** (1 / p);
  const open = door * ajar;
  for (const k of [-1, 1]) {
    const xs = stops(-ga, ga, 0.12, [-door - open, -open, open, door + open]);
    for (let i = 1; i < xs.length; i++) {
      const [x0, x1] = [xs[i - 1], xs[i]];
      const mid = (x0 + x1) / 2;
      if (Math.abs(mid) < open) continue;
      const leaf = Math.abs(mid) < door + open;
      // a leaf that is open stands a hand out from the side, as a bus's do
      const out = leaf && ajar ? k * 0.07 : 0;
      const [y0, y1] = [at(x0, k) + out, at(x1, k) + out];
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      m.flat([x0, y0, lo], [x1, y1, lo], [x1, y1, hi], [x0, y0, hi], [(-k * (y1 - y0) * k) / l, (k * (x1 - x0)) / l, 0], DARK);
    }
    // the leaves' edges
    for (const x of [-door - open, -open, open, door + open]) block(m, x, at(x, k) + (ajar ? k * 0.07 : 0), lo, 0.05, 0.05, hi - lo, body);
  }
  // inside: a floor, two benches that face each other, and a light over them
  if (ajar) {
    block(m, 0, 0, lo, 2 * ga * 0.94, 2 * gb * 0.9, 0.03, { mat: MAT.stone, tone: 1.2 });
    for (const k of [-1, 1]) {
      block(m, k * (ga - 0.42), 0, lo, 0.5, 2 * gb * 0.8, 0.42, { mat: MAT.metal });
      block(m, k * (ga - 0.2), 0, lo + 0.4, 0.1, 2 * gb * 0.8, 0.55, { mat: MAT.metal });
    }
  }
  for (const x of [-a + 0.75, a - 0.75]) for (const k of [-1, 1]) rod(m, [x, k * (b - 0.24), 0.3], [x, k * (b - 0.03), 0.3], 0.3, DARK, 14);
  return m;
}
/** a barrier: its post, and an arm that lies along +x when it is down */
function barrier(up: number): Solid {
  const m = new Solid();
  block(m, 0, 0, 0, 0.34, 0.34, 1.02, { mat: MAT.metal });
  const [c, s] = [Math.cos((up * 80 * Math.PI) / 180), Math.sin((up * 80 * Math.PI) / 180)];
  const at = (d: number): P3 => [d * c, 0, 0.92 + d * s];
  for (let i = 0; i < 6; i++) rod(m, at(-0.4 + i * 0.52), at(-0.4 + (i + 1) * 0.52), 0.065, i % 2 ? DARK : { mat: MAT.paper, tone: 1.06 }, 6);
  return m;
}

/** a train car; the end one comes down to a nose at +x */
function coach(end: boolean): Solid {
  const m = new Solid();
  const [a, b, h] = [TRAIN.long / 2 - 0.18, TRAIN.wide / 2, TRAIN.high];
  const nose = (x: number) => (end ? Math.max(0, (x - (a - 4.2)) / 4.2) : 0);
  const wide = (x: number) => b * Math.sqrt(1 - 0.55 * nose(x) ** 2.4);
  const tall = (x: number) => h - 1.75 * nose(x) ** 2;
  // round its section, from one skirt over the roof to the other
  const half = (v: number, x: number): P3 => {
    const [w, t] = [wide(x), tall(x)];
    const shape: Array<[number, number]> = [[-1, 0.5], [-1.0, 1.35], [-0.99, 2.45], [-0.93, 2.95], [-0.72, 3.4], [-0.36, 3.63], [0, 3.7], [0.36, 3.63], [0.72, 3.4], [0.93, 2.95], [0.99, 2.45], [1.0, 1.35], [1, 0.5]];
    const i = Math.min(shape.length - 2, Math.floor(v));
    const f = v - i;
    const y = lerp(shape[i][0], shape[i + 1][0], f);
    const z = lerp(shape[i][1], shape[i + 1][1], f);
    return [x, y * w, 0.5 + ((z - 0.5) * (t - 0.5)) / 3.2];
  };
  const xs = end ? [...stops(-a, a - 4.2, 2), ...stops(a - 4.2, a, 0.35).slice(1)] : stops(-a, a, 2);
  const strip = (v0: number, v1: number, skin: Skin) => surf(m, { us: xs, vs: v1 - v0 > 1.5 ? stops(v0, v1, 0.5) : [v0, v1], at: (x, v) => half(v, x), from: (x) => [x, 0, 1.4], skin, measure: (x, v) => [x, v] });
  const white: Skin = { mat: MAT.paper, tone: 1.02 };
  strip(0, 1, white);
  strip(1, 2, DARK);
  strip(2, 10, white);
  strip(10, 11, DARK);
  strip(11, 12, white);
  // its ends, and what is under it
  for (const x of end ? [-a] : [-a, a]) {
    const ring = stops(0, 12, 0.5).map((v) => half(v, x));
    for (let i = 1; i < ring.length; i++) m.tri({ p: [x, 0, 1.4], n: [Math.sign(x), 0, 0], u: 0, v: 0 }, { p: ring[i - 1], n: [Math.sign(x), 0, 0], u: 0, v: 0 }, { p: ring[i], n: [Math.sign(x), 0, 0], u: 0, v: 0 }, { mat: MAT.stone });
  }
  if (end) {
    const ring = stops(0, 12, 0.5).map((v) => half(v, a));
    for (let i = 1; i < ring.length; i++) m.tri({ p: [a, 0, 1.1], n: [1, 0, 0], u: 0, v: 0 }, { p: ring[i - 1], n: [1, 0, 0], u: 0, v: 0 }, { p: ring[i], n: [1, 0, 0], u: 0, v: 0 }, white);
  }
  block(m, 0, 0, 0.3, 2 * a - 2.4, 2.1, 0.5, DARK);
  // doors, a joint in the skin
  for (const x of [-a * 0.55, a * 0.3]) for (const k of [-1, 1]) for (const d of [-0.62, 0.62]) block(m, x + d, k * (b - 0.01), 0.6, 0.035, 0.05, 2.1, DARK);
  return m;
}

const MAKE: Record<Wheels, () => Solid> = { pod: () => pod(0), ajar: () => pod(0.45), open: () => pod(1), up: () => barrier(1), lifting: () => barrier(0.5), down: () => barrier(0), end: () => coach(true), middle: () => coach(false) };
const made = new Map<Wheels, Drawn>();
export function wheels(kind: Wheels): Drawn {
  let d = made.get(kind);
  if (!d) made.set(kind, (d = MAKE[kind]().drawn()));
  return d;
}
