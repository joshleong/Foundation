/** What grows in a town and who walks in it, each built once and stood many times over: three kinds of tree, a low bush, and a figure 1.75 m high. */
import { dice } from "../plan";
import { MAT, norm, rod, Solid, TAU, type Drawn, type P3, type Skin } from "./kit";
import type { TreeKind } from "./pieces";

const BARK: Skin = { mat: MAT.bark };
const LEAF: Skin = { mat: MAT.leaf };
const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** branches, each finer than the last; `tip` hears where they end */
function branch(m: Solid, roll: () => number, from: P3, dir: P3, len: number, r: number, left: number, tip: (p: P3, d: P3, len: number) => void, o: { split: number; open: number; up: number; sides?: number }) {
  // a slight bend part of the way along
  const mid = add(from, dir, len * 0.5);
  const d2 = norm(add(add(dir, [roll() - 0.5, roll() - 0.5, (roll() - 0.3) * 0.6], 0.35), [0, 0, o.up], 0.3));
  const end = add(mid, d2, len * 0.5);
  const sides = Math.max(3, (o.sides ?? 6) - (6 - left > 3 ? 3 : 6 - left));
  rod(m, from, mid, r, BARK, sides, r * 0.84);
  rod(m, mid, end, r * 0.84, BARK, sides, r * 0.62);
  if (left <= 2) tip(mid, d2, len * 0.5);
  if (!left) return tip(end, d2, len);
  const n = o.split + (roll() > 0.6 ? 1 : 0);
  const spin = roll() * TAU;
  for (let i = 0; i < n; i++) {
    const a = spin + (i / n) * TAU + (roll() - 0.5) * 0.8;
    const lean = o.open * (0.6 + roll() * 0.7);
    const side = norm(Math.abs(d2[2]) > 0.95 ? [Math.cos(a), Math.sin(a), 0] : [Math.cos(a) * 0.9, Math.sin(a) * 0.9, 0.2 * Math.sin(a * 2)]);
    const d = norm(add([d2[0] * Math.cos(lean), d2[1] * Math.cos(lean), d2[2] * Math.cos(lean)], side, Math.sin(lean)));
    branch(m, roll, i === 0 && left > 2 ? end : add(mid, d2, len * (0.2 + 0.3 * roll())), norm(add(d, [0, 0, o.up], 0.25)), len * (0.62 + roll() * 0.22), r * 0.56, left - 1, tip, o);
  }
}

/** a tree one metre high, its foot at nought */
function leafy(): Solid {
  const m = new Solid();
  const roll = dice(41);
  const tips: P3[] = [];
  branch(m, roll, [0, 0, 0], [0.02, 0.03, 1], 0.36, 0.021, 4, (p) => void tips.push(p), { split: 3, open: 0.86, up: 0.3 });
  const c: P3 = [0, 0, 0.62];
  for (const t of tips) {
    if (t[2] < 0.24) continue;
    const n = 17;
    for (let i = 0; i < n; i++) {
      // leaves hang in small sprays under each tip
      const a = roll() * TAU;
      const q = Math.sqrt(roll()) * 0.058;
      const p: P3 = [t[0] + Math.cos(a) * q, t[1] + Math.sin(a) * q, t[2] + 0.03 - roll() * 0.075];
      const out = norm([p[0] - c[0], p[1] - c[1], (p[2] - c[2]) * 0.9 + 0.12]);
      const dir = norm([Math.cos(a) * 0.7 + out[0] * 0.5, Math.sin(a) * 0.7 + out[1] * 0.5, -0.75]);
      const wide = norm([-Math.sin(a), Math.cos(a), roll() * 0.5 - 0.25]);
      const l = 0.019 + roll() * 0.014;
      const w = l * 0.42;
      const nn = norm([out[0] + (roll() - 0.5) * 0.7, out[1] + (roll() - 0.5) * 0.7, out[2] + 0.25]);
      const tip = add(p, dir, l);
      m.tri({ p: add(p, wide, w), n: nn, u: 0, v: 0 }, { p: tip, n: nn, u: 0, v: 1 }, { p: add(p, wide, -w), n: nn, u: 1, v: 0 }, LEAF);
    }
  }
  return m;
}
/** a tree of a few folded clouds, as a model maker cuts one */
function cloudy(): Solid {
  const m = new Solid();
  const roll = dice(77);
  rod(m, [0, 0, 0], [0.01, 0, 0.62], 0.02, BARK, 8, 0.012);
  const n = 11;
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1);
    const z = 0.27 + f * 0.68;
    const R = 0.3 * Math.pow(Math.sin(Math.PI * (0.16 + 0.8 * f)), 0.8) * (0.82 + 0.3 * roll());
    const off: P3 = [(roll() - 0.5) * 0.1, (roll() - 0.5) * 0.1, z];
    const [p1, p2, tilt, tw] = [roll() * TAU, roll() * TAU, (roll() - 0.5) * 0.3, roll() * TAU];
    const at = (a: number, q: number, low: number): P3 => {
      const r = R * q * (1 + 0.16 * Math.sin(3 * a + p1) + 0.09 * Math.sin(5 * a + p2));
      const wave = 0.022 * Math.sin(4 * a + p2) * q * q;
      return [off[0] + Math.cos(a) * r, off[1] + Math.sin(a) * r, off[2] + wave + tilt * r * Math.cos(a - tw) - 0.045 * q * q - low];
    };
    const N = 26;
    for (let k = 0; k < N; k++) {
      const [a, b] = [(k / N) * TAU, ((k + 1) / N) * TAU];
      const nn = (x: number, q: number, down: number): P3 => norm([Math.cos(x) * q * 0.6, Math.sin(x) * q * 0.6, down]);
      for (const [q0, q1] of [[0, 0.55], [0.55, 1]]) {
        m.quad({ p: at(a, q0, 0), n: nn(a, q0, 1), u: 0, v: 0 }, { p: at(b, q0, 0), n: nn(b, q0, 1), u: 0, v: 0 }, { p: at(b, q1, 0), n: nn(b, q1, 1), u: 0, v: 0 }, { p: at(a, q1, 0), n: nn(a, q1, 1), u: 0, v: 0 }, { mat: MAT.leaf, tone: 1.1 });
        m.quad({ p: at(a, q0, 0.012), n: nn(a, q0, -1), u: 0, v: 0 }, { p: at(b, q0, 0.012), n: nn(b, q0, -1), u: 0, v: 0 }, { p: at(b, q1, 0.012), n: nn(b, q1, -1), u: 0, v: 0 }, { p: at(a, q1, 0.012), n: nn(a, q1, -1), u: 0, v: 0 }, { mat: MAT.leaf, tone: 1.1 });
      }
    }
  }
  return m;
}
function bare(): Solid {
  const m = new Solid();
  branch(m, dice(9), [0, 0, 0], [0.03, -0.02, 1], 0.36, 0.026, 6, () => {}, { split: 2, open: 0.62, up: 0.26, sides: 6 });
  return m;
}
/** a low bush: a mound of leaves */
function shrub(): Solid {
  const m = new Solid();
  const roll = dice(23);
  for (let i = 0; i < 230; i++) {
    const a = roll() * TAU;
    const e = Math.asin(roll());
    const r = 0.5 + roll() * 0.14;
    const out: P3 = [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];
    const p: P3 = [out[0] * r, out[1] * r, out[2] * r * 0.95];
    const s = norm([-Math.sin(a), Math.cos(a), roll() - 0.5]);
    const up = norm([out[0] * 0.5, out[1] * 0.5, 0.8]);
    const l = 0.13 + roll() * 0.09;
    m.tri({ p: add(p, s, l * 0.34), n: out, u: 0, v: 0 }, { p: add(p, up, l), n: out, u: 0, v: 1 }, { p: add(p, s, -l * 0.34), n: out, u: 1, v: 0 }, LEAF);
  }
  return m;
}
const MAKE: Record<TreeKind, () => Solid> = { leaf: leafy, cloud: cloudy, bare, shrub };
const made = new Map<TreeKind, Drawn>();
export function plant(kind: TreeKind): Drawn {
  let d = made.get(kind);
  if (!d) made.set(kind, (d = MAKE[kind]().drawn()));
  return d;
}

const CLOTH: Skin = { mat: MAT.person };
const CLOTH2: Skin = { mat: MAT.person, tone: 0.72 };
const SKIN: Skin = { mat: MAT.person, tone: 1.5 };
/** a ball drawn out along z */
export function ball(m: Solid, c: P3, rx: number, ry: number, rz: number, k: Skin) {
  const at = (a: number, e: number): { p: P3; n: P3; u: number; v: number } => {
    const n: P3 = [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];
    return { p: [c[0] + n[0] * rx, c[1] + n[1] * ry, c[2] + n[2] * rz], n, u: 0, v: 0 };
  };
  for (let i = 0; i < 10; i++)
    for (let j = 0; j < 6; j++) {
      const [a, b, e, f] = [(i / 10) * TAU, ((i + 1) / 10) * TAU, (j / 6 - 0.5) * Math.PI, ((j + 1) / 6 - 0.5) * Math.PI];
      m.quad(at(a, e), at(b, e), at(b, f), at(a, f), k);
    }
}
/** the same one, sitting: a chair's seat is at 0.46 m */
function seated(): Drawn {
  const m = new Solid();
  const hip = 0.58;
  for (const k of [-1, 1]) {
    rod(m, [k * 0.09, 0, hip], [k * 0.11, 0.42, 0.54], 0.085, CLOTH2, 8, 0.065);
    rod(m, [k * 0.11, 0.42, 0.54], [k * 0.11, 0.4, 0.06], 0.062, CLOTH2, 8, 0.045);
    ball(m, [k * 0.11, 0.47, 0.05], 0.05, 0.12, 0.045, CLOTH2);
    rod(m, [k * 0.19, 0, 1.1], [k * 0.23, 0.14, 0.84], 0.055, CLOTH, 7, 0.046);
    rod(m, [k * 0.23, 0.14, 0.84], [k * 0.15, 0.4, 0.82], 0.046, CLOTH, 7, 0.034);
    ball(m, [k * 0.14, 0.43, 0.83], 0.038, 0.06, 0.04, SKIN);
  }
  ball(m, [0, 0, hip + 0.02], 0.16, 0.15, 0.13, CLOTH2);
  ball(m, [0, 0.005, 0.89], 0.185, 0.115, 0.3, CLOTH);
  ball(m, [0, 0, 1.07], 0.215, 0.1, 0.1, CLOTH);
  rod(m, [0, 0, 1.11], [0, 0.02, 1.25], 0.052, SKIN, 7);
  ball(m, [0, 0.03, 1.33], 0.083, 0.098, 0.118, SKIN);
  ball(m, [0, 0.003, 1.365], 0.09, 0.1, 0.1, CLOTH2);
  return m.drawn();
}
/** someone 1.75 m high facing +y, `step` through a stride from 0 to 1; a stride of nought stands still, one below it sits */
export function figure(step: number, stride = 0.3): Drawn {
  if (stride < 0) return seated();
  const m = new Solid();
  const s = Math.sin(step * TAU) * stride;
  const c = Math.cos(step * TAU);
  const bob = 0.02 * Math.abs(c) * (stride > 0 ? 1 : 0);
  const hip = 0.88 + bob;
  for (const k of [-1, 1]) {
    const f = k * s;
    // the leg that comes forward bends
    const lift = stride > 0 ? Math.max(0, k * c) * 0.1 : 0;
    const foot: P3 = [k * 0.085, f, 0.05 + lift];
    const knee: P3 = [k * 0.092, f * 0.5 + 0.05 + lift * 0.9, 0.48 + lift * 0.4];
    rod(m, [k * 0.09, 0, hip], knee, 0.082, CLOTH2, 8, 0.062);
    rod(m, knee, foot, 0.062, CLOTH2, 8, 0.045);
    ball(m, [foot[0], foot[1] + 0.06, foot[2]], 0.05, 0.12, 0.045, CLOTH2);
    const hand: P3 = [k * 0.24, -f * 0.75 + 0.05, 0.86 + bob];
    const elbow: P3 = [k * 0.235, -f * 0.35 - 0.03, 1.12 + bob];
    rod(m, [k * 0.19, 0, 1.4 + bob], elbow, 0.055, CLOTH, 7, 0.046);
    rod(m, elbow, hand, 0.046, CLOTH, 7, 0.034);
    ball(m, hand, 0.038, 0.045, 0.06, SKIN);
  }
  ball(m, [0, 0, hip + 0.03], 0.155, 0.115, 0.14, CLOTH2);
  ball(m, [0, 0.005, 1.2 + bob], 0.185, 0.115, 0.3, CLOTH);
  ball(m, [0, 0, 1.38 + bob], 0.215, 0.1, 0.1, CLOTH);
  rod(m, [0, 0, 1.42 + bob], [0, 0.01, 1.56 + bob], 0.052, SKIN, 7);
  ball(m, [0, 0.015, 1.64 + bob], 0.083, 0.098, 0.118, SKIN);
  ball(m, [0, -0.012, 1.675 + bob], 0.09, 0.1, 0.1, CLOTH2);
  return m.drawn();
}
