/**
 * What the buildings of a town share (forms.ts, stack.ts, roofs.ts): what raising one answers, the skins they are made in,
 * and the small things that stand about them.
 */
import type { TownForm } from "@foundation/protocol";
import { block, curve, glaze, lerp, MAT, rod, slab, Solid, TAU, wall, type P2, type Path, type Site, type Skin } from "./kit";

export type TreeKind = "leaf" | "cloud" | "bare" | "shrub";
export interface Tree {
  x: number;
  y: number;
  z: number;
  /** how tall */
  h: number;
  kind: TreeKind;
}
/** where light spills onto the ground at night */
export interface Glow {
  x: number;
  y: number;
  z: number;
  r: number;
  k: number;
}
/** a room: its middle, its size inside its walls, the way its door faces (degrees, 0 is +y) and the floor it is on */
export interface Room {
  x: number;
  y: number;
  w: number;
  d: number;
  turn: number;
  z: number;
  /** its floor is there already, of another shape than its own */
  laid?: boolean;
  /** nothing between its back and the lobby of the lifts */
  open?: boolean;
}
export interface Raised {
  trees: Tree[];
  glows: Glow[];
  rooms?: Room[];
}
export type Roll = () => number;
export type Raise = (b: Site, f: TownForm, roll: Roll) => Raised;

export const ROOF: Skin = { mat: MAT.paper };
export const RIBBED = (rib: number): Skin => ({ mat: MAT.paper, rib });
export const STONE: Skin = { mat: MAT.stone };
export const PALE: Skin = { mat: MAT.stone, tone: 1.12 };
export const METAL: Skin = { mat: MAT.metal };
export const INSIDE: Skin = { mat: MAT.stone, tone: 0.72 };
export const PAVE: Skin = { mat: MAT.pave };
export const FRAME: Skin = { mat: MAT.frame };
/** boards, seen when the roof is off */
export const FLOOR: Skin = { mat: MAT.stone, tone: 1.16, rib: 0.34 };

export const pick = <T,>(roll: Roll, l: readonly T[]): T => l[Math.min(l.length - 1, Math.floor(roll() * l.length))];
export const between = (roll: Roll, a: number, b: number) => lerp(a, b, roll());
export const circle = (r: number, x = 0, y = 0): Path => curve((a) => [x + Math.cos(a) * r, y + Math.sin(a) * r], 0, TAU, 160, true);
/** a rounded square or a circle: how far out its edge is, for one that is 1 across the middle */
export const superR = (p: number) => (a: number) => (p === 2 ? 1 : 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)), p) + Math.pow(Math.abs(Math.sin(a)), p), 1 / p));
export const oval = (rx: number, ry: number, p = 2.6, x = 0, y = 0): Path => {
  const r = superR(p);
  return curve((a) => [x + Math.cos(a) * r(a) * rx, y + Math.sin(a) * r(a) * ry], 0, TAU, 200, true);
};
export const inOval = (x: number, y: number, rx: number, ry: number, p = 2.6) => {
  const q = Math.pow(Math.pow(Math.abs(x) / rx, p) + Math.pow(Math.abs(y) / ry, p), 1 / p);
  return (1 - q) * Math.min(rx, ry);
};
/** max(0, v), its corner eased over `s` metres */
export const soft = (v: number, s: number) => (v > 8 * s ? v : v < -8 * s ? 0 : Math.log1p(Math.exp(v / s)) * s);

/** a tree in its well: a low kerb round a dark bed */
export function well(b: Site, x: number, y: number, z: number, r: number, h: number, kind: TreeKind): Tree {
  wall(b, { path: circle(r, x, y), top: () => z + 0.42, base: () => z, thick: 0.28, step: 0.4, skin: PALE });
  slab(b.solid, circle(r - 0.27, x, y), [x, y], z + 0.22, 0, { mat: MAT.dark }, 0.5);
  return { x, y, z: z + 0.2, h, kind };
}
/** a small round table, four chairs about it, and a parasol over it or not */
export const CHAIR = 0.95;
export function parasol(m: Solid, x: number, y: number, shade: boolean) {
  rod(m, [x, y, 0], [x, y, 0.72], 0.05, FRAME, 6);
  slab(m, circle(0.45, x, y), [x, y], 0.75, 0.04, PALE, 0.3);
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4 + Math.PI / 4;
    const [cx, cy] = [x + Math.cos(a) * CHAIR, y + Math.sin(a) * CHAIR];
    block(m, cx, cy, 0.42, 0.42, 0.42, 0.05, PALE);
    for (const [u, v] of [[-1, -1], [1, 1]]) rod(m, [cx + u * 0.16, cy + v * 0.16, 0], [cx + u * 0.16, cy + v * 0.16, 0.42], 0.025, FRAME, 4);
  }
  if (!shade) return;
  rod(m, [x, y, 0.7], [x, y, 2.75], 0.035, FRAME, 6);
  // eight cloths from its point to its edge
  for (let i = 0; i < 8; i++) {
    const [a, b] = [(i / 8) * TAU, ((i + 1) / 8) * TAU];
    const at = (t: number): [number, number, number] => [x + Math.cos(t) * 1.35, y + Math.sin(t) * 1.35, 2.3];
    const mid = (a + b) / 2;
    const n: [number, number, number] = [Math.cos(mid) * 0.32, Math.sin(mid) * 0.32, 0.89];
    const top: [number, number, number] = [x, y, 2.78];
    m.tri({ p: top, n, u: 0, v: 0 }, { p: at(a), n, u: 0, v: 1 }, { p: at(b), n, u: 1, v: 1 }, { mat: MAT.paper, tone: i % 2 ? 0.9 : 1.03 });
  }
}
/** one figure's worth of bench, table or stall */
export const bench = (b: Site, x: number, y: number, w: number, d: number, z = 0) => block(b.solid, x, y, z, w, d, 0.45, PALE);

export const straight4 = (x0: number, y0: number, x1: number, y1: number): Path => {
  const [w, d] = [x1 - x0, y1 - y0];
  return { len: 2 * (w + d), closed: true, corners: [w, w + d, 2 * w + d], at: (q) => {
    const s = ((q % (2 * (w + d))) + 2 * (w + d)) % (2 * (w + d));
    return s < w ? [x0 + s, y0] : s < w + d ? [x1, y0 + s - w] : s < 2 * w + d ? [x1 - (s - w - d), y1] : [x0, y1 - (s - 2 * w - d)];
  } };
};

/** one storey: its floor's edge standing out, glass set back under it. It starts at z and is `tall` */
export function storey(b: Site, edge: Path, glass: Path, mid: P2, z: number, tall: number, every: number, step: number) {
  glaze(b, glass, () => z + tall - 0.18, { base: z + 0.02, every, step, bar: 0.045 });
  if (z + tall < b.solid.cut) slab(b.solid, edge, mid, z + tall, 0.34, PALE, step);
}

