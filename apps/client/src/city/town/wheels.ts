/** What runs in a town, as solids in its own hand: three small cars, and a train's end and middle. Each lies along +x, its middle at nought. */
import { block, lerp, MAT, rod, sheet, Solid, stops, surf, type Drawn, type P3, type Skin } from "./kit";

export const CAR = { long: 4.1, wide: 1.8 };
/** a train: how many cars, how far apart their middles are, and how wide and high they are, metres */
export const TRAIN = { cars: 3, long: 15, wide: 2.9, high: 3.7 };
export type Wheels = "pale" | "grey" | "dark" | "end" | "middle";
export const WHEELS: readonly Wheels[] = ["pale", "grey", "dark", "end", "middle"];

const DARK: Skin = { mat: MAT.dark };
/** how far inside a rounded box a point is */
const round = (x: number, y: number, a: number, b: number, p: number) => (1 - (Math.abs(x / a) ** p + Math.abs(y / b) ** p) ** (1 / p)) * Math.min(a, b);
/** a tapering ring from one rounded box up to a smaller one: a car's glass */
function band(m: Solid, lo: [number, number, number, number], hi: [number, number, number, number], p: number, skin: Skin) {
  const at = (a: number, v: number): P3 => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const r = 1 / (Math.abs(c) ** p + Math.abs(s) ** p) ** (1 / p);
    const [x0, a0, b0, z] = lo.map((q, i) => lerp(q, hi[i], v));
    return [x0 + c * r * a0, s * r * b0, z];
  };
  surf(m, { us: stops(0, Math.PI * 2, 0.16), vs: [0, 1], at, from: () => [0, 0, -2], skin });
}

function car(body: Skin): Solid {
  const m = new Solid();
  const [a, b] = [CAR.long / 2, CAR.wide / 2];
  // the body, a pebble pressed flat, and the cabin set back on it
  const low = (x: number, y: number) => 0.62 + 0.2 * (1 - (x / a) ** 4) * (1 - 0.35 * (y / b) ** 4) - 0.05 * Math.max(0, x / a);
  sheet(m, { xs: stops(-a, a, 0.14), ys: stops(-b, b, 0.14), top: low, under: () => 0.24, inside: (x, y) => round(x, y, a, b, 4.5), skin: body });
  band(m, [-0.22, 1.42, 0.8, 0.74], [-0.38, 0.92, 0.66, 1.3], 4, DARK);
  sheet(m, { xs: stops(-1.32, 0.56, 0.12), ys: stops(-0.67, 0.67, 0.12), top: (x, y) => 1.4 - 0.05 * ((x + 0.38) / 0.92) ** 2 - 0.04 * (y / 0.66) ** 2, thick: 0.1, inside: (x, y) => round(x + 0.38, y, 0.94, 0.68, 4), skin: body });
  for (const x of [-1.25, 1.27]) for (const k of [-1, 1]) rod(m, [x, k * (b - 0.2), 0.33], [x, k * (b + 0.015), 0.33], 0.33, DARK, 14);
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

const made = new Map<Wheels, Drawn>();
export function wheels(kind: Wheels): Drawn {
  let d = made.get(kind);
  if (!d) made.set(kind, (d = (kind === "end" || kind === "middle" ? coach(kind === "end") : car(kind === "pale" ? { mat: MAT.paper, tone: 1.04 } : kind === "grey" ? { mat: MAT.metal, tone: 0.95 } : { mat: MAT.frame, tone: 1.3 })).drawn()));
  return d;
}
