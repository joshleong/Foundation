/**
 * The buildings of a town (2026-12-30, Josh, with thirteen pictures: "buildings emerging from the background, textured,
 * shaded geometric"; "particularly fond of the circular buildings that remind me of my people's home the tulou, but I
 * really love the tree wells … the pitched curved sloping roofs, the subtle glass windows on the side").
 *
 * Each form is one idea held by its roof: a ring that rises to a point over its gates, a roof hung between two houses
 * with a tree through it, a funnel that pours into a court. It is worked out from its width, depth, height and seed, so
 * two of a kind are cousins and one is the same every time it is drawn. Its front faces +y. What it is called, how large
 * it may be and where its door is are `TOWN_FORMS` (packages/protocol/src/towns.ts), which the server reads too.
 */
import { TOWN_FORMS, type TownFormKind } from "@foundation/protocol";
import { dice } from "../plan";
import { block, clamp, curve, ease, glaze, lerp, MAT, outward, rod, sheet, slab, stops, straight, surf, TAU, wall, windows, type Opening, type P2, type Path, type Site, type Skin, type Solid } from "./kit";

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
}
export interface Raised {
  trees: Tree[];
  glows: Glow[];
  rooms?: Room[];
}
interface Size {
  w: number;
  d: number;
  h: number;
}
type Roll = () => number;
type Raise = (b: Site, s: Size, roll: Roll) => Raised;

const ROOF: Skin = { mat: MAT.paper };
const RIBBED = (rib: number): Skin => ({ mat: MAT.paper, rib });
const STONE: Skin = { mat: MAT.stone };
const PALE: Skin = { mat: MAT.stone, tone: 1.12 };
const METAL: Skin = { mat: MAT.metal };
const INSIDE: Skin = { mat: MAT.stone, tone: 0.72 };
const PAVE: Skin = { mat: MAT.pave };
const FRAME: Skin = { mat: MAT.frame };
/** boards, seen when the roof is off */
export const FLOOR: Skin = { mat: MAT.stone, tone: 1.16, rib: 0.34 };

const pick = <T,>(roll: Roll, l: readonly T[]): T => l[Math.min(l.length - 1, Math.floor(roll() * l.length))];
const between = (roll: Roll, a: number, b: number) => lerp(a, b, roll());
const circle = (r: number, x = 0, y = 0): Path => curve((a) => [x + Math.cos(a) * r, y + Math.sin(a) * r], 0, TAU, 160, true);
/** a rounded square or a circle: how far out its edge is, for one that is 1 across the middle */
const superR = (p: number) => (a: number) => (p === 2 ? 1 : 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)), p) + Math.pow(Math.abs(Math.sin(a)), p), 1 / p));
const oval = (rx: number, ry: number, p = 2.6, x = 0, y = 0): Path => {
  const r = superR(p);
  return curve((a) => [x + Math.cos(a) * r(a) * rx, y + Math.sin(a) * r(a) * ry], 0, TAU, 200, true);
};
const inOval = (x: number, y: number, rx: number, ry: number, p = 2.6) => {
  const q = Math.pow(Math.pow(Math.abs(x) / rx, p) + Math.pow(Math.abs(y) / ry, p), 1 / p);
  return (1 - q) * Math.min(rx, ry);
};
/** max(0, v), its corner eased over `s` metres */
const soft = (v: number, s: number) => (v > 8 * s ? v : v < -8 * s ? 0 : Math.log1p(Math.exp(v / s)) * s);

/** a tree in its well: a low kerb round a dark bed */
function well(b: Site, x: number, y: number, z: number, r: number, h: number, kind: TreeKind): Tree {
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
const bench = (b: Site, x: number, y: number, w: number, d: number, z = 0) => block(b.solid, x, y, z, w, d, 0.45, PALE);

// ---------- the ring house: a tulou ----------

const ringHouse =
  (square: boolean): Raise =>
  (b, { w, h }, roll) => {
    const m = b.solid;
    const p = square ? 7 : 2;
    const of = superR(p);
    const out = w / 2 - 0.9;
    const T = clamp(out * 0.36, 4.2, 6.4);
    const mid = out - T / 2;
    const at = (a: number, r: number): P2 => [Math.cos(a) * of(a) * r, Math.sin(a) * of(a) * r];
    const line = (r: number, a0 = 0, a1 = TAU): Path => ({ ...curve((a) => at(a, r), a0, a1, 260, a1 - a0 > TAU - 1e-6), corners: [] });
    // the roof rises to a point over its gate, and again over the far side or a little off it
    const peaks: Array<[number, number, number]> = [[Math.PI / 2, 1, 0.17], [-Math.PI / 2 + between(roll, -0.5, 0.5), between(roll, 0.35, 0.8), 0.24]];
    const lift = (a: number) => Math.max(...peaks.map(([c, k, s]) => k * Math.exp(-Math.abs(Math.atan2(Math.sin(a - c), Math.cos(a - c))) / s)));
    const ridge = (a: number) => h * (0.8 + 0.2 * lift(a));
    const eave = h * 0.56;
    const roof = (a: number, t: number) => {
      const top = ridge(a);
      const e = eave + 0.32 * (top - h * 0.8);
      return e + (top - e) * Math.pow(1 - Math.abs(t), 1.18);
    };
    const reach = T / 2 + 0.85;
    const us = stops(0, TAU, 0.05, peaks.map(([c]) => (c + TAU) % TAU));
    surf(m, {
      us,
      vs: [-1, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 1],
      at: (a, t) => [...at(a, mid + t * reach), roof(a, t)],
      from: (a, t) => [...at(a, mid + t * reach), -50],
      thick: 0.26,
      skin: RIBBED(0.62),
      measure: (a, t) => [a * out, t * reach],
      ends: { v: true },
    });
    const under = (x: number, y: number) => {
      const a = Math.atan2(y, x);
      return roof(a, clamp((Math.hypot(x, y) / of(a) - mid) / reach, -1, 1)) - 0.2;
    };
    // the earth wall: thick, shut below, small windows high up, and one gate
    const outer = line(out);
    const gate = outer.len * 0.25;
    const g = 2.7;
    const open: Opening[] = [{ s: gate, w: g, z: 0, h: Math.min(3.6, eave * 0.62), bare: true }];
    for (const [z, k] of h > 10 ? ([[0.46, 0.62], [0.72, 0.8]] as const) : ([[0.62, 0.8]] as const)) open.push(...windows(outer.len, 2.5, 0.62 * k + 0.12, eave * z, 0.95 * k, { clear: [[gate, 2.6]], edge: 0.2 }));
    wall(b, { path: outer, top: under, thick: 0.75, step: 0.7, open, skin: STONE, inner: INSIDE });
    for (const k of [-1, 1]) wall(b, { path: straight([k * (g / 2 + (k > 0 ? 0 : 0.3)), out - 0.6], [k * (g / 2 + (k > 0 ? 0 : 0.3)), out - T + 1.4]), top: () => eave * 0.7, thick: 0.3, skin: INSIDE });
    // inside, two galleries on posts look onto the court
    const inR = out - T;
    const back = line(inR + 1.5);
    const doors = (z: number): Opening[] => windows(back.len, 2.6, 1.05, z, 2.05, { clear: [[back.len * 0.25, 1.7]], edge: 0.2 });
    const floor = Math.min(3.1, eave * 0.5);
    wall(b, { path: { len: back.len, closed: true, at: (s) => back.at(back.len - s) }, top: under, thick: 0.2, step: 0.8, open: [...doors(0.02), ...doors(floor + 0.05)].map((o) => ({ ...o, s: back.len - o.s })).concat([{ s: back.len * 0.75, w: g, z: 0, h: 3, bare: true }]), skin: INSIDE });
    const ring = (r0: number, r1: number, z: number, thick: number, skin: Skin) => surf(m, { us, vs: [r0, r1], at: (a, r) => [...at(a, r), z], from: (a, r) => [...at(a, r), z - 9], thick, skin, ends: { v: true }, measure: (a, r) => [a * r, r] });
    ring(inR - 0.05, inR + 1.6, floor, 0.16, PALE);
    ring(inR - 0.03, inR + 0.05, floor + 0.98, 0.07, FRAME);
    const inner = line(inR + 0.1);
    const n = Math.max(12, Math.round(inner.len / 2.5));
    for (let i = 0; i < n; i++) {
      const [x, y] = inner.at(((i + 0.5) * inner.len) / n);
      rod(m, [x, y, 0], [x, y, under(x, y)], 0.1, PALE, 6);
    }
    const rails = Math.round(inner.len / 0.42);
    for (let i = 0; i < rails; i++) {
      const [x, y] = inner.at((i * inner.len) / rails);
      rod(m, [x, y, floor], [x, y, floor + 0.96], 0.022, FRAME, 3);
    }
    slab(m, line(inR + 1.5), [0, 0], 0.05, 0, { mat: MAT.pave, tone: 1.02 }, 0.8, 0.5);
    const trees: Tree[] = [];
    const glows: Glow[] = [{ x: 0, y: 0, z: 0.1, r: inR + 1.2, k: 0.8 }, { x: 0, y: out + 1.2, z: 0.05, r: 4.2, k: 0.7 }];
    if (inR > 9.4 && !square) {
      // the elders' hall, a small ring round the oldest tree
      const [r0, r1] = [inR * 0.3, inR * 0.54];
      const small = (a: number, t: number) => 2.7 + (1 - t) * 1.25 + 0.5 * Math.exp(-Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) / 0.2);
      surf(m, { us, vs: stops(0, 1, 0.2), at: (a, t) => [...at(a, lerp(r0, r1 + 0.5, t)), small(a, t)], from: (a, t) => [...at(a, lerp(r0, r1, t)), -50], thick: 0.18, skin: RIBBED(0.5), measure: (a, t) => [a * r1, t * (r1 - r0)], ends: { v: true } });
      wall(b, { path: circle(r1), top: (x, y) => small(Math.atan2(y, x), 0.86) - 0.16, thick: 0.25, step: 0.5, open: [{ s: (TAU * r1) / 4, w: 1.8, z: 0, h: 2.3, bare: true }, ...windows(TAU * r1, 1.9, 0.9, 0.9, 1.1, { clear: [[(TAU * r1) / 4, 1.5]], edge: 0.2 })], skin: PALE, inner: INSIDE });
      for (let i = 0; i < 12; i++) rod(m, [Math.cos((i / 12) * TAU) * (r0 + 0.2), Math.sin((i / 12) * TAU) * (r0 + 0.2), 0], [Math.cos((i / 12) * TAU) * (r0 + 0.2), Math.sin((i / 12) * TAU) * (r0 + 0.2), 3.7], 0.07, PALE, 5);
      trees.push(well(b, 0, 0, 0.05, Math.min(1.3, r0 * 0.6), h * between(roll, 0.85, 1.05), "leaf"));
    } else {
      const off: P2 = [between(roll, -0.2, 0.2) * inR, between(roll, -0.3, 0) * inR];
      trees.push(well(b, off[0], off[1], 0.05, clamp(inR * 0.2, 1, 1.9), h * between(roll, 0.85, 1.1), pick(roll, ["leaf", "cloud", "leaf"])));
      bench(b, off[0] + inR * 0.42, off[1] + inR * 0.2, 0.5, 2.2, 0.05);
    }
    // its rooms stand side by side round the court, all but where the gate is
    const [r0, r1] = [inR + 1.7, out - 0.75];
    const rooms: Room[] = [];
    if (m.cut < Infinity) ring(r0 - 0.2, r1 + 0.1, 0.075, 0, FLOOR);
    if (square)
      for (let q = 0; q < 4; q++) {
        const c = (q * Math.PI) / 2;
        const many = Math.max(2, Math.round((2 * r0) / 6));
        for (let i = 0; i < many; i++) {
          const v = ((i + 0.5) / many - 0.5) * 2 * r0;
          const p: P2 = [Math.cos(c) * ((r0 + r1) / 2) - Math.sin(c) * v, Math.sin(c) * ((r0 + r1) / 2) + Math.cos(c) * v];
          if (q === 1 && Math.abs(p[0]) < g / 2 + r0 / many - 0.5) continue;
          rooms.push({ x: p[0], y: p[1], w: (2 * r0) / many - 0.3, d: r1 - r0, turn: q * 90 + 90, z: 0.06, laid: true });
        }
      }
    else {
      const many = Math.max(6, Math.round((TAU * r0) / 6));
      for (let i = 1; i < many; i++) {
        const a = Math.PI / 2 + (i / many) * TAU;
        const [c, e] = [Math.cos(a), Math.sin(a)];
        // the arc's own hollow is lost to a square room
        const wide = Math.min((TAU * r0) / many - 0.35, 2 * Math.sqrt(r1 * r1 - (r1 - 0.35) ** 2));
        const sag = r1 - Math.sqrt(r1 * r1 - (wide / 2) ** 2);
        const far = r1 - sag;
        rooms.push({ x: (c * (r0 + far)) / 2, y: (e * (r0 + far)) / 2, w: wide, d: far - r0, turn: (a * 180) / Math.PI + 90, z: 0.06, laid: true });
        const wall2 = a + Math.PI / many;
        if (m.cut < Infinity && i < many - 1) wall(b, { path: straight([Math.cos(wall2) * (r0 - 0.1), Math.sin(wall2) * (r0 - 0.1)], [Math.cos(wall2) * (r1 + 0.1), Math.sin(wall2) * (r1 + 0.1)]), top: () => eave, thick: 0.16, step: 4, skin: PALE });
      }
    }
    return { trees, glows, rooms };
  };

// ---------- a roof hung between two houses, a tree through it ----------

const swale: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const side = roll() > 0.5 ? 1 : -1;
  const bw = clamp(w * 0.2, 3.6, 6);
  const he = h * 0.5;
  const xr = w / 2 - bw / 2;
  const low = 0.45;
  const c = -side * w * 0.05;
  const hang = (x: number) => low + (h - low) * Math.pow(clamp(x > c ? (x - c) / (xr - c) : (c - x) / (xr + c)), 1.9);
  // one house is longer than the other, and what hangs between them ends on a slant
  const front = (k: number) => (k === side ? d / 2 : d * between(() => 0.5, 0.2, 0.36));
  const rear = (k: number) => (k === side ? -d / 2 : -d * 0.4);
  const span = w / 2 - bw;
  const across = (x: number) => clamp((x + span) / (2 * span));
  const yf = (x: number) => lerp(front(-1), front(1), across(x)) - Math.sin(across(x) * Math.PI) * d * 0.05;
  const yb = (x: number) => lerp(rear(-1), rear(1), across(x)) + Math.sin(across(x) * Math.PI) * d * 0.09;
  const hole: P2 = [c + side * w * 0.03, -d * 0.1];
  const r = clamp(w * 0.115, 1.7, 3.1);
  sheet(m, { xs: stops(-xr, xr, 0.5), ys: stops(-d / 2, d / 2, 0.55), top: (x) => hang(x), thick: 0.22, inside: (x, y) => Math.min(yf(x) - y, y - yb(x), Math.hypot(x - hole[0], y - hole[1]) - r), skin: ROOF });
  wall(b, { path: { ...circle(r + 0.02, hole[0], hole[1]) }, top: (x) => hang(x) - 0.2, thick: 0.18, step: 0.4, skin: INSIDE });
  const glows: Glow[] = [];
  const rooms: Room[] = [];
  for (const k of [-1, 1]) {
    const [y0, y1] = [rear(k), front(k)];
    const xo = k * (w / 2);
    const xi = k * (w / 2 - bw);
    const top = (x: number) => (Math.abs(x) > xr ? he + ((h - he) * (w / 2 - Math.abs(x))) / (bw / 2) : hang(x)) - 0.08;
    sheet(m, { xs: stops(Math.min(k * xr, xo), Math.max(k * xr, xo), 1), ys: stops(y0, y1, 2), top: (x) => he + ((h - he) * (w / 2 - Math.abs(x))) / (bw / 2), thick: 0.2, skin: ROOF });
    const long = y1 - y0;
    const win = windows(long, 3.1, 1.05, 1.1, Math.min(1.25, he - 1.7), { edge: 1.4 });
    const line = (x: number, up: boolean) => (up ? straight([x, y1], [x, y0]) : straight([x, y0], [x, y1]));
    wall(b, { path: line(xo, k < 0), top, thick: 0.35, open: win, skin: STONE });
    wall(b, { path: line(xi, k > 0), top, thick: 0.3, step: 2, skin: STONE });
    const [a, z] = [Math.min(xo, xi), Math.max(xo, xi)];
    wall(b, { path: straight([z, y1], [a, y1]), top, thick: 0.35, step: 0.5, open: k === side ? [{ s: bw / 2, w: bw * 0.52, z: 0, h: he * 0.86 }] : [{ s: bw / 2, w: 1.2, z: 0, h: 2.3 }], skin: STONE });
    wall(b, { path: straight([a, y0], [z, y0]), top, thick: 0.35, step: 0.5, skin: STONE });
    glows.push({ x: (a + z) / 2, y: y1 + 0.8, z: 0.05, r: 3.6, k: 0.8 });
    rooms.push({ x: (a + z) / 2, y: (y0 + y1) / 2, w: bw - 0.7, d: long - 0.7, turn: 0, z: 0 });
  }
  return { rooms, trees: [{ x: hole[0], y: hole[1], z: 0, h: h * between(roll, 1.25, 1.5), kind: pick(roll, ["leaf", "leaf", "cloud"]) }], glows };
};

// ---------- a long house whose roof sinks to a round court ----------

const saddle: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const c = between(roll, -0.12, 0.12) * w;
  const he = h * 0.42;
  const [rx, ry] = [Math.min(w * 0.17, 6.5), d * 0.37];
  const rise = (x: number) => {
    const t = clamp((Math.abs(x - c) - rx * 0.75) / (w / 2 - rx * 0.75 - Math.abs(c) * 0.6));
    return Math.pow(t, 1.55);
  };
  const top = (x: number, y: number) => he + 0.12 + (h - he) * rise(x) * (1 - Math.abs(y) / (d / 2));
  const hole = (x: number, y: number) => inOval(x - c, y, rx, ry, 2.7);
  sheet(m, { xs: stops(-w / 2, w / 2, 0.42), ys: stops(-d / 2, d / 2, 0.42, [0]), top, thick: 0.24, inside: (x, y) => -hole(x, y), skin: RIBBED(0.5), seams: "x" });
  const under = (x: number, y: number) => top(x, clamp(y, -d / 2 + 0.01, d / 2 - 0.01)) - 0.2;
  const sq = Math.min(1.15, he - 1.6);
  const row = windows(w, 2.9, sq, 1.05, sq, { edge: 1.6 });
  wall(b, { path: straight([-w / 2, -d / 2], [w / 2, -d / 2]), top: under, open: row, skin: PALE, step: 2 });
  wall(b, { path: straight([w / 2, d / 2], [-w / 2, d / 2]), top: under, open: [...row.filter((o) => Math.abs(o.s - w / 2) > 1.2), { s: w / 2, w: 1.4, z: 0, h: Math.min(2.3, he - 0.4) }], skin: PALE, step: 2 });
  for (const k of [-1, 1]) {
    const x = (k * w) / 2;
    wall(b, { path: k > 0 ? straight([x, -d / 2], [x, d / 2]) : straight([x, d / 2], [x, -d / 2]), top: under, step: 0.6, open: [{ s: d / 2, w: 1.2, z: 0.02, h: 2.2 }, { s: d / 2, w: sq, z: he + 0.2, h: sq }, { s: d * 0.2, w: sq, z: 1.05, h: sq }, { s: d * 0.8, w: sq, z: 1.05, h: sq }], skin: PALE });
  }
  const court = oval(rx, ry, 2.7, c, 0);
  glaze(b, { ...court, at: (s) => court.at(court.len - s) }, () => he, { every: 1.35 });
  slab(m, oval(rx, ry, 2.7, c, 0), [c, 0], 0.05, 0, PAVE, 0.6, 0.4);
  const t = well(b, c + rx * between(roll, -0.35, 0.35), 0, 0.05, 1, h * between(roll, 0.85, 1.05), pick(roll, ["cloud", "cloud", "leaf"]));
  if (m.cut < Infinity) sheet(m, { xs: stops(-w / 2 + 0.3, w / 2 - 0.3, 0.42), ys: stops(-d / 2 + 0.3, d / 2 - 0.3, 0.42), top: () => 0.02, inside: (x, y) => -hole(x, y), skin: FLOOR });
  const ends: P2[] = [[-w / 2 + 0.4, c - rx - 0.3], [c + rx + 0.3, w / 2 - 0.4]];
  return { rooms: ends.map(([p, q]) => ({ x: (p + q) / 2, y: 0, w: q - p, d: d - 0.8, turn: 0, z: 0, laid: true })), trees: [t], glows: [{ x: c, y: 0, z: 0.1, r: rx, k: 1 }, { x: 0, y: d / 2 + 1, z: 0.05, r: 3, k: 0.6 }] };
};

// ---------- a square block that pours into its court ----------

const basin: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const [a0, b0] = [w / 2, d / 2];
  const phase = roll() * TAU;
  const lobes = pick(roll, [3, 4, 3, 5]);
  const r0 = Math.min(a0, b0) * 0.46;
  const edge = (t: number) => r0 * (1 + 0.24 * Math.sin(lobes * t + phase) + 0.13 * Math.sin(2 * t - phase * 1.7));
  const zc = Math.min(3.1, h * 0.42);
  const top = (x: number, y: number) => {
    const q = Math.max(Math.abs(x) / a0, Math.abs(y) / b0);
    return zc + (h - zc) * Math.pow(clamp((q - 0.26) / 0.74), 1.35);
  };
  const inside = (x: number, y: number) => Math.hypot(x, y) - edge(Math.atan2(y, x));
  const nx = Math.round(w / 0.5 / 2) * 2;
  const grid = (r: number) => Array.from({ length: nx + 1 }, (_, i) => lerp(-r, r, i / nx));
  sheet(m, { xs: grid(a0), ys: grid(b0), top, thick: 0.3, inside, skin: ROOF, flip: (x, y) => x * y < 0 });
  const under = (x: number, y: number) => top(clamp(x, -a0 + 0.01, a0 - 0.01), clamp(y, -b0 + 0.01, b0 - 0.01)) - 0.05;
  // the corner by the door is cut away under the roof: one walks in there
  const cx = roll() > 0.5 ? 1 : -1;
  const gate = Math.min(6, w * 0.22);
  const high = Math.min(3.6, h * 0.5);
  const s = (x: number) => a0 - x;
  const slits = windows(w, 4.2, 0.5, 1.4, Math.max(1, h - 3.4), { edge: 2, clear: [[s(cx * (a0 - gate / 2 - 0.4)), gate / 2 + 1]] });
  wall(b, { path: straight([a0, b0], [-a0, b0]), top: under, open: [{ s: s(cx * (a0 - gate / 2 - 0.4)), w: gate, z: 0, h: high, bare: true }, ...slits.filter((_, i) => i % 2 === 0)], thick: 0.45, skin: STONE, step: 2 });
  wall(b, { path: straight([-a0, -b0], [a0, -b0]), top: under, open: windows(w, 4.2, 0.5, 1.4, Math.max(1, h - 3.4), { edge: 2 }), thick: 0.45, skin: STONE, step: 2 });
  wall(b, { path: straight([a0, -b0], [a0, b0]), top: under, thick: 0.45, skin: STONE, step: 2 });
  wall(b, { path: straight([-a0, b0], [-a0, -b0]), top: under, thick: 0.45, skin: STONE, step: 2 });
  const court = curve((t) => [Math.cos(t) * edge(t), Math.sin(t) * edge(t)], 0, TAU, 260, true);
  glaze(b, { ...court, at: (q) => court.at(court.len - q) }, (x, y) => Math.min(zc + 0.3, top(x, y)) - 0.25, { every: 1.3 });
  slab(m, court, [0, 0], 0.05, 0, { mat: MAT.pave, tone: 1.04 }, 0.5, 0.6);
  // a way in from the cut corner, between two walls
  wall(b, { path: straight([cx * (a0 - gate - 0.4), b0 - 0.4], [cx * r0 * 0.5, r0 * 0.75]), top: () => high, thick: 0.3, skin: PALE });
  if (m.cut < Infinity) sheet(m, { xs: grid(a0 - 0.3), ys: grid(b0 - 0.3), top: () => 0.02, inside, skin: FLOOR });
  const ta = phase + 0.9;
  const far = r0 * 1.38;
  const rooms: Room[] = [
    { x: 0, y: -(b0 + far) / 2 + 0.2, w: w - 1.2, d: b0 - far - 0.6, turn: 0, z: 0, laid: true },
    ...[-1, 1].map((k) => ({ x: (k * (a0 + far)) / 2 - k * 0.2, y: 0, w: 2 * far - 1, d: a0 - far - 0.6, turn: k * 90, z: 0, laid: true })),
    { x: -cx * a0 * 0.4, y: (b0 + far) / 2 - 0.2, w: a0 * 0.95, d: b0 - far - 0.6, turn: 180, z: 0, laid: true },
  ];
  return { rooms, trees: [well(b, Math.cos(ta) * edge(ta) * 0.45, Math.sin(ta) * edge(ta) * 0.45, 0.05, 0.9, h * between(roll, 0.95, 1.15), pick(roll, ["bare", "leaf", "bare"]))], glows: [{ x: 0, y: 0, z: 0.1, r: r0 * 1.1, k: 1.1 }, { x: cx * (a0 - gate / 2), y: b0 + 1, z: 0.05, r: 4, k: 0.9 }] };
};

// ---------- a glass-fronted house the ground has drawn itself over ----------

const emerge: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const gw = Math.min(w * 0.52, 8.4);
  const he = h * 0.5;
  const y1 = d / 2;
  const long = d * 0.34;
  const y0 = y1 - long;
  const k = (h - he) / (gw / 2);
  const gable = (x: number) => h - Math.abs(x) * k;
  // the cloth of the ground, drawn up to the ridge and falling away behind to nothing
  const lean = between(roll, -0.12, 0.12) * w;
  const cloth = (x: number, y: number) => {
    const t = clamp((y0 + 0.4 - y) / (y0 + 0.4 + d / 2));
    const peak = (h + 0.24) * Math.pow(1 - t, 1.12);
    const v = Math.abs(x - lean * t);
    const fall = lerp(k, k * 0.62, t);
    return soft(peak - fall * v - Math.max(0, v - gw / 2) * fall * 0.35, 0.16) + 0.012;
  };
  sheet(m, { xs: stops(-w / 2, w / 2, 0.36), ys: stops(-d / 2, y0 + 0.4, 0.5), top: cloth, under: (x, y) => Math.max(0, cloth(x, y) - 0.26), skin: ROOF, ground: (_x, _y, z) => 1 - ease(0.02, 1.5, z) });
  sheet(m, { xs: stops(-gw / 2 - 0.15, gw / 2 + 0.15, 1.2, [0]), ys: stops(y0 - 1, y1 + 0.35, 1.6), top: gable, thick: 0.3, skin: STONE, edge: STONE });
  const under = (x: number) => gable(x) - 0.25;
  wall(b, { path: straight([gw / 2, y0 - 1], [gw / 2, y1]), top: under, thick: 0.3, open: [{ s: long * 0.6, w: long * 0.4, z: 0.9, h: 1.3 }], skin: STONE });
  wall(b, { path: straight([-gw / 2, y1], [-gw / 2, y0 - 1]), top: under, thick: 0.3, open: [{ s: long * 0.4, w: long * 0.4, z: 0.9, h: 1.3 }], skin: STONE });
  wall(b, { path: straight([gw / 2, y0 - 1.2], [-gw / 2, y0 - 1.2]), top: under, thick: 0.2, step: 0.6, skin: INSIDE });
  glaze(b, straight([gw / 2 - 0.3, y1 - 0.25], [-gw / 2 + 0.3, y1 - 0.25]), under, { every: gw / 4.4, bar: 0.06, step: 0.5 });
  slab(m, straight4(-gw / 2, y0, gw / 2, y1), [0, (y0 + y1) / 2], 0.04, 0, { mat: MAT.stone, tone: 0.95 }, 3);
  bench(b, -gw * 0.18, y0 + long * 0.5, 1.6, 0.8);
  return { rooms: [{ x: 0, y: (y0 - 1.1 + y1) / 2 - 0.2, w: gw - 0.7, d: long + 0.5, turn: 0, z: 0.05 }], trees: roll() > 0.45 ? [{ x: w * 0.36 * (roll() > 0.5 ? 1 : -1), y: -d * 0.3, z: 0, h: h * 1.2, kind: pick(roll, ["bare", "leaf", "cloud"]) }] : [], glows: [{ x: 0, y: y1 + 1.5, z: 0.05, r: gw * 0.8, k: 1.3 }] };
};
/** a rectangle's edge as a line */
const straight4 = (x0: number, y0: number, x1: number, y1: number): Path => {
  const [w, d] = [x1 - x0, y1 - y0];
  return { len: 2 * (w + d), closed: true, corners: [w, w + d, 2 * w + d], at: (q) => {
    const s = ((q % (2 * (w + d))) + 2 * (w + d)) % (2 * (w + d));
    return s < w ? [x0 + s, y0] : s < w + d ? [x1, y0 + s - w] : s < 2 * w + d ? [x1 - (s - w - d), y1] : [x0, y1 - (s - 2 * w - d)];
  } };
};

// ---------- tents of thin plate over glass ----------

const tent: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const n = Math.max(1, Math.round(w / 10.5));
  const mw = w / n;
  const glows: Glow[] = [];
  const rooms: Room[] = [];
  const shift = Array.from({ length: n }, (_, i) => (n > 1 ? ((i % 2 ? -1 : 1) * d * 0.09 * between(roll, 0.7, 1.3)) : 0));
  for (let i = 0; i < n; i++) {
    const x0 = -w / 2 + mw * (i + 0.5);
    const a = mw / 2 - 0.08;
    const len = d * 0.8;
    const y0 = shift[i];
    const kick = between(roll, 0.75, 1);
    const f = (y: number) => clamp((y - y0) / (len / 2), -1, 1);
    const zr = (y: number) => h * (0.76 + 0.24 * (f(y) > 0 ? kick : 1) * f(y) * f(y));
    const ze = (y: number) => h * (0.36 + 0.1 * f(y) * f(y));
    const top = (x: number, y: number) => ze(y) + (zr(y) - ze(y)) * Math.pow(1 - Math.min(1, Math.abs(x - x0) / a), 1.55);
    sheet(m, { xs: stops(x0 - a, x0 + a, 0.4, [x0]), ys: stops(y0 - len / 2, y0 + len / 2, 0.6), top, thick: 0.16, skin: RIBBED(0.85), seams: "y" });
    const under = (x: number, y: number) => top(clamp(x, x0 - a, x0 + a), clamp(y, y0 - len / 2, y0 + len / 2)) - 0.12;
    const [gx, gy] = [a - 0.35, len / 2 - 0.7];
    glaze(b, straight([x0 + gx, y0 + gy], [x0 - gx, y0 + gy]), under, { every: 1.9, step: 0.45 });
    glaze(b, straight([x0 - gx, y0 - gy], [x0 + gx, y0 - gy]), under, { every: 1.9, step: 0.45 });
    glaze(b, straight([x0 + gx, y0 - gy], [x0 + gx, y0 + gy]), under, { every: 1.5, step: 1.5 });
    glaze(b, straight([x0 - gx, y0 + gy], [x0 - gx, y0 - gy]), under, { every: 1.5, step: 1.5 });
    slab(m, straight4(x0 - gx, y0 - gy, x0 + gx, y0 + gy), [x0, y0], 0.08, 0.08, { mat: MAT.stone, tone: 1.02 }, 4);
    // a brace, and the long tables one works at
    rod(m, [x0 + gx, y0 + gy, 0.1], [x0 + gx - 1.9, y0 + gy, under(x0 + gx - 1.9, y0 + gy)], 0.045, FRAME, 4);
    if (m.cut === Infinity) for (const y of [-0.24, 0.04, 0.3]) block(m, x0, y0 + y * len, 0.62, gx * 1.1, 1, 0.12, PALE);
    rooms.push({ x: x0, y: y0, w: 2 * gx - 0.3, d: 2 * gy - 0.3, turn: 0, z: 0.08 });
    glows.push({ x: x0, y: y0 + gy + 1.2, z: 0.05, r: mw * 0.55, k: 1 }, { x: x0, y: y0, z: 0.12, r: mw * 0.5, k: 0.9 });
  }
  return { trees: [], glows, rooms };
};

// ---------- the ground lifted, with rooms under its edge ----------

const lift: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const k = roll() > 0.5 ? 1 : -1;
  const [xa, xb] = [-w * 0.1, w * 0.18];
  const yn = -d * 0.02;
  const tilt = between(roll, 0.45, 0.6);
  // the front edge runs on a slant, the back lies down into the ground
  const yf = (x: number) => d / 2 - (0.5 + (k * x) / w) * d * 0.22;
  const top = (x: number, y: number) => {
    const t = clamp((y + d / 2) / (yf(x) + d / 2));
    return 0.02 + (h - 0.02) * Math.pow(t, 1.8) * lerp(1, tilt, clamp(0.5 - (k * x) / w)) * ease(0, 0.16, Math.min(x + w / 2, w / 2 - x) / w + 0.09);
  };
  const court = (x: number, y: number) => Math.min(k * x - xa, xb - k * x, y - yn);
  sheet(m, { xs: stops(-w / 2, w / 2, 0.5, [k * xa, k * xb]), ys: stops(-d / 2, d / 2, 0.5, [yn]), top, under: (x, y) => Math.max(0, top(x, y) - 0.3), inside: (x, y) => Math.min(yf(x) - y, -court(x, y)), skin: ROOF, ground: (_x, _y, z) => 1 - ease(0.03, 1.4, z) });
  const under = (x: number, y: number) => top(x, y) - 0.28;
  const set = 0.7;
  const ends: Array<[number, number]> = [[-w / 2 + 1.2, xa - set], [xb + set, w / 2 - 1.2]];
  const glows: Glow[] = [];
  const rooms: Room[] = [];
  for (const [u0, u1] of ends) {
    const [p, q] = k > 0 ? [u0, u1] : [-u1, -u0];
    glaze(b, straight([q, yf(q) - set], [p, yf(p) - set]), under, { every: 1.6, step: 0.8 });
    glows.push({ x: (p + q) / 2, y: yf((p + q) / 2) + 0.8, z: 0.05, r: (q - p) * 0.5, k: 0.9 });
    const deep = d * 0.2;
    rooms.push({ x: (p + q) / 2, y: Math.min(yf(p), yf(q)) - set - deep / 2 - 0.2, w: (q - p) * 0.8, d: deep, turn: 0, z: 0.03 });
  }
  const [c0, c1] = [k * (k > 0 ? xa : xb), k * (k > 0 ? xb : xa)];
  glaze(b, straight([c1, yn - set], [c0, yn - set]), under, { every: 1.4 });
  glaze(b, straight([c0 - set, yf(c0) - set], [c0 - set, yn - set]), under, { every: 1.6 });
  glaze(b, straight([c1 + set, yn - set], [c1 + set, yf(c1) - set]), under, { every: 1.6 });
  slab(m, straight4(c0, yn, c1, Math.min(yf(c0), yf(c1))), [(c0 + c1) / 2, yn + d * 0.2], 0.04, 0, PAVE, 2, 0.6);
  return { rooms, trees: [well(b, (c0 + c1) / 2, yn + d * 0.2, 0.04, 1.1, h * between(roll, 1.5, 1.9), pick(roll, ["leaf", "cloud", "bare"]))], glows: [...glows, { x: (c0 + c1) / 2, y: yn + d * 0.16, z: 0.08, r: (c1 - c0) * 0.75, k: 0.9 }] };
};

// ---------- a gabled house whose roof runs on and rolls up ----------

const scroll: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const f = roll() > 0.5 ? 1 : -1;
  const y0 = -d / 2;
  const y1 = d * 0.12;
  const he = h * 0.56;
  const k = (h - he) / (w / 2);
  const r = w * 0.21;
  const c: P2 = [w * 0.2, d / 2 - r - 0.05];
  const plane = (x: number, y: number) => h - k * Math.abs(x) - Math.max(0, y - y1) * 0.16;
  const X = (x: number) => f * x;
  // what is left of the roof past the wall: a tongue from the eaves to the drum, cut by two arcs
  const leg: P2 = [-w * 0.33, d * 0.36];
  const tongue = (x: number, y: number) => {
    const v = X(x);
    if (y <= y1) return 1;
    const outer = v + w / 2 - (w * 0.17 * (1 - Math.cos((clamp((y - y1) / (leg[1] - y1)) * Math.PI) / 2)));
    const chord = (leg[1] - y) + ((v - leg[0]) * (c[1] + r - leg[1])) / (c[0] - leg[0]);
    const bite = Math.hypot(v - c[0], y - c[1]) - r;
    const right = v < c[0] ? 1 : Math.hypot(v - c[0], y - c[1]) < r + 0.01 ? 0 : v > c[0] + r * 0.2 ? -1 : 1;
    return Math.min(outer, chord, bite, right, 1);
  };
  sheet(m, { xs: stops(-w / 2, w / 2, 0.34, [0]), ys: stops(y0, d / 2, 0.34, [y1]), top: plane, thick: 0.24, inside: tongue, skin: ROOF });
  const under = (x: number, y: number) => plane(clamp(x, -w / 2, w / 2), Math.min(y, y1)) - 0.18;
  const side = windows(y1 - y0, 3, 0.9, 1.2, 1.4, { edge: 1.2 });
  wall(b, { path: straight([w / 2, y0], [w / 2, y1]), top: under, open: side, skin: PALE, step: 2 });
  wall(b, { path: straight([-w / 2, y1], [-w / 2, y0]), top: under, open: side, skin: PALE, step: 2 });
  wall(b, { path: straight([-w / 2, y0], [w / 2, y0]), top: under, open: [{ s: w / 2, w: 1.6, z: he * 0.95, h: 1.6 }], skin: PALE, step: 0.6 });
  wall(b, { path: straight([w / 2, y1 - 0.5], [-w / 2, y1 - 0.5]), top: under, open: [{ s: w / 2 + f * w * 0.12, w: w * 0.3, z: 0, h: he * 0.8 }], skin: STONE, step: 0.6 });
  // the drum, open to the sky, standing up to the roof's own plane; a gap in it is the way in
  const drum = circle(r, X(c[0]), c[1]);
  wall(b, { path: { ...drum, corners: [] }, top: (x, y) => plane(x, y), thick: 0.24, step: 0.35, open: [{ s: drum.len * (f > 0 ? 0.52 : 0.98), w: 1.5, z: 0, h: 2.4, bare: true }], skin: PALE });
  const from: P2 = [X(leg[0]), leg[1] - 0.1];
  const to: P2 = [X(leg[0] - w * 0.02), leg[1] - d * 0.13];
  wall(b, { path: f > 0 ? straight(from, to) : straight(to, from), top: (x, y) => plane(x, y) - 0.2, thick: 0.24, skin: PALE });
  return { rooms: [{ x: 0, y: (y0 + y1 - 0.5) / 2, w: w - 0.8, d: y1 - y0 - 1.3, turn: 0, z: 0 }], trees: [{ x: X(c[0]), y: c[1], z: 0, h: h * between(roll, 1, 1.25), kind: pick(roll, ["cloud", "leaf", "bare"]) }], glows: [{ x: X(-w * 0.05), y: y1 + 1.2, z: 0.05, r: w * 0.3, k: 1 }, { x: X(c[0]), y: c[1], z: 0.05, r, k: 0.9 }] };
};

// ---------- one plate, standing and folded out over posts ----------

const canopy: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const zf = h * 0.5;
  const ze = Math.max(2.7, h * 0.27);
  const r = 1.3;
  const wing = (x0: number, x1: number, k: number, out: number) => {
    const reach = d * out;
    const slope = Math.atan2(zf - ze, reach);
    const turn = Math.PI / 2 - slope;
    // down the wall, round the bend, and out along the slope
    const across = (v: number): [number, number] => {
      if (v < 0) return [0, zf + r * Math.tan(turn / 2) - v];
      const arc = r * turn;
      if (v < arc) {
        const a = v / r;
        return [r - r * Math.cos(a), zf + r * Math.tan(turn / 2) - r * Math.sin(a)];
      }
      const e: [number, number] = [r - r * Math.cos(turn), zf + r * Math.tan(turn / 2) - r * Math.sin(turn)];
      return [e[0] + (v - arc) * Math.cos(slope), e[1] - (v - arc) * Math.sin(slope)];
    };
    const upTo = h - zf - r * Math.tan(turn / 2);
    const end = r * turn + reach / Math.cos(slope) - r;
    surf(m, {
      us: stops(x0, x1, 2.4),
      vs: [...stops(-upTo, 0, 2), ...stops(0, r * turn, 0.22).slice(1), ...stops(r * turn, end, 2).slice(1)],
      at: (x, v) => {
        const [y, z] = across(v);
        return [x, k * y, z];
      },
      from: (x) => [x, k * d, -3],
      thick: 0.34,
      skin: STONE,
      below: STONE,
      ends: { u: true, v: true },
    });
    const [yo, zo] = across(end - 0.5);
    for (const x of x1 - x0 > 4 ? [x0 + 0.5, x1 - 0.5] : [(x0 + x1) / 2]) rod(m, [x, k * yo, 0], [x, k * yo, zo], 0.13, PALE, 10);
    return k * yo;
  };
  const cut = between(roll, 0.02, 0.16) * w;
  wing(-w / 2, cut, 1, 0.48);
  wing(-w * 0.12, w / 2, -1, 0.44);
  wing(w * between(roll, 0.24, 0.32), w / 2, 1, 0.38);
  for (let i = 0; i < 5; i++) {
    const x = lerp(-w * 0.42, w * 0.42, i / 4);
    if (Math.abs(x - w * 0.2) < 1.6) continue;
    block(m, x, d * (i % 2 ? -0.24 : 0.24), 0.75, 2.2, 1, 0.1, PALE);
    for (const k of [-1, 1]) block(m, x + k * 0.9, d * (i % 2 ? -0.24 : 0.24), 0, 0.1, 0.8, 0.75, FRAME);
  }
  return { rooms: [{ x: 0, y: d * 0.24, w: w * 0.8, d: d * 0.3, turn: 180, z: 0 }, { x: w * 0.06, y: -d * 0.24, w: w * 0.8, d: d * 0.3, turn: 0, z: 0 }], trees: [], glows: [{ x: -w * 0.2, y: d * 0.24, z: 0.05, r: d * 0.4, k: 0.9 }, { x: w * 0.2, y: -d * 0.22, z: 0.05, r: d * 0.36, k: 0.8 }] };
};

// ---------- a gabled hall within an oval wall of metal ----------

const harbour: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const r = d / 2 - 0.1;
  const half = w / 2 - r;
  const high = h * 0.42;
  const loop: Path = (() => {
    const [l, a] = [2 * half, Math.PI * r];
    const len = 2 * l + 2 * a;
    return { len, closed: true, corners: [l, l + a, 2 * l + a], at: (q) => {
      const s = ((q % len) + len) % len;
      if (s < l) return [-half + s, -r];
      if (s < l + a) return [half + r * Math.sin((s - l) / r), -r * Math.cos((s - l) / r)];
      if (s < 2 * l + a) return [half - (s - l - a), r];
      return [-half - r * Math.sin((s - 2 * l - a) / r), r * Math.cos((s - 2 * l - a) / r)];
    } };
  })();
  const door = 2 * half + Math.PI * r + half;
  wall(b, { path: loop, top: () => high, thick: 0.22, step: 0.5, open: [{ s: door + half * 0.5, w: 2.2, z: 0, h: Math.min(2.5, high - 0.4), bare: true }], skin: METAL });
  slab(m, loop, [0, 0], 0.05, 0, { mat: MAT.pave, tone: 1.03 }, 0.8, 0.3);
  // two leaves of roof, one over the other's edge, standing on their own walls
  const turn = between(roll, 6, 14) * (roll() > 0.5 ? 1 : -1);
  const [gl, gw] = [w * 0.46, d * 0.98];
  const x0 = -w * 0.1;
  const put = (x: number, y: number): P2 => {
    const a = (turn * Math.PI) / 180;
    return [x0 + x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  };
  const slope = (h - high - 0.25) / (gw / 2);
  for (const k of [-1, 1])
    surf(m, { us: stops(-gl / 2, gl / 2, 3), vs: stops(k > 0 ? -0.35 : 0, gw / 2, 2), at: (x, v) => [...put(x, k * v), h - v * slope + (k > 0 ? 0.24 : 0)], from: (x, v) => [...put(x, k * v), -40], thick: 0.2, skin: { ...STONE, tone: 1.02 }, ends: { u: true, v: true } });
  for (const [u, s] of [[-gl / 2 + 0.8, 1], [gl / 2 - 0.8, -1]] as const) {
    const [p, q] = [put(u, s * (gw / 2 - 1)), put(u, -s * (gw / 2 - 1))];
    const over = (x: number, y: number) => {
      const a = (-turn * Math.PI) / 180;
      const v = (x - x0) * Math.sin(a) + y * Math.cos(a);
      return h - Math.abs(v) * slope - 0.18;
    };
    if (s > 0) wall(b, { path: straight(p, q), top: over, thick: 0.25, step: 0.6, skin: STONE });
    else glaze(b, straight(p, q), over, { every: 1.5, step: 0.5 });
  }
  const [tx, ty] = [w * 0.33, -d * 0.12];
  return { rooms: [{ x: x0, y: 0, w: gl - 2.2, d: d * 0.62, turn, z: 0.05 }], trees: [well(b, tx, ty, 0.05, 0.95, h * between(roll, 0.9, 1.2), pick(roll, ["bare", "leaf", "cloud"]))], glows: [{ x: w * 0.2, y: 0, z: 0.1, r: d * 0.42, k: 1 }] };
};

// ---------- tall leaning plates, a room of glass between ----------

const lean: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const f = roll() > 0.5 ? 1 : -1;
  const lay = 0.2;
  const y0 = -d * 0.12;
  const out = d * 0.52;
  const [z0, z1] = [h * 0.42, h * 0.55];
  const back = (z: number) => y0 - (z / h) * d * 0.28;
  const skew = (x: number, z: number) => x + f * lay * w * (z / h - 0.4);
  const T = 0.34;
  const thin = { ...ROOF, tone: 0.99 };
  // the plate behind, whole, its head cut on a slant
  const plate = (off: number, a: number, z: (x: number) => number) =>
    surf(m, { us: stops(-w / 2, w / 2, 2), vs: stops(0, 1, 0.12), at: (x, v) => { const q = lerp(a, z(x), v); return [skew(x, q), back(q) + off, q]; }, from: () => [0, -60, 0], thick: T, skin: thin, ends: { u: true, v: true } });
  const head = (x: number) => h * (0.9 + 0.1 * ((f * x) / w + 0.5) * 1.0);
  plate(-1.25, 0, head);
  // the two before it bend out to hold a floor and its roof
  const bend = (dir: 1 | -1, zb: number, end: (x: number) => number) => {
    const r = 0.9;
    const arc = (r * Math.PI) / 2;
    surf(m, {
      us: stops(-w / 2, w / 2, 1.6),
      vs: [...stops(0, 1, 0.2), ...stops(1, 2, 0.14).slice(1), ...stops(2, 3, 0.5).slice(1)],
      at: (x, v) => {
        const zs = zb - dir * r;
        if (v <= 1) {
          const z = lerp(end(x), zs, v);
          return [skew(x, z), back(z), z];
        }
        if (v <= 2) {
          const a = ((v - 1) * arc) / r;
          return [skew(x, zb), back(zs) + r - r * Math.cos(a), zs + dir * r * Math.sin(a)];
        }
        return [skew(x, zb), lerp(back(zs) + r, out - (dir > 0 ? 0 : 0.8 - 0.1 * x / w), v - 2), zb];
      },
      from: (_x, v) => (dir > 0 ? [0, v < 1.5 ? 80 : 0, v < 1.5 ? 0 : 80] : [0, v < 1.5 ? 80 : 0, v < 1.5 ? h : -80]),
      thick: T,
      skin: thin,
      below: thin,
      ends: { u: true, v: true },
    });
  };
  bend(1, z0, () => 0);
  bend(-1, z1 + T, (x) => head(x) * 0.985);
  const [xa, xb] = [skew(-w / 2, z0) + 0.4, skew(w / 2, z0) - 0.4];
  const floor = z0 + T;
  const ceil = () => z1 + T;
  const g: Site = b;
  const front = out - 1.6;
  const panes = (p: P2, q: P2) => {
    const line = straight(p, q);
    glaze(g, line, ceil, { every: 1.15, base: floor, bar: 0.045 });
  };
  panes([xb, front], [xa, front]);
  panes([xb, y0 + 0.4], [xb, front]);
  panes([xa, front], [xa, y0 + 0.4]);
  // a balcony's rail
  for (let i = 0; i <= 16; i++) rod(m, [lerp(xa, xb, i / 16), out - 0.15, floor], [lerp(xa, xb, i / 16), out - 0.15, floor + 1], 0.02, FRAME, 3);
  rod(m, [xa, out - 0.15, floor + 1], [xb, out - 0.15, floor + 1], 0.035, FRAME, 4);
  wall(b, { path: straight([w * 0.3, y0 - 1.1], [w * 0.3, y0 + 0.4]), top: () => h * 0.5, thick: 0.25, skin: STONE });
  return { rooms: [{ x: (xa + xb) / 2, y: (y0 + 0.5 + front) / 2, w: xb - xa - 0.3, d: front - y0 - 0.7, turn: 0, z: floor }], trees: [], glows: [{ x: 0, y: d * 0.34, z: 0.05, r: w * 0.55, k: 0.5 }, { x: skew(0, z0), y: d * 0.1, z: floor + 0.05, r: w * 0.4, k: 1 }] };
};

// ---------- a row of bays under roofs that curve up to the light ----------

const sawtooth: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const n = Math.max(2, Math.round(w / 7));
  const bw = w / n;
  const lo = h * 0.5;
  const f = roll() > 0.5 ? 1 : -1;
  const t = (x: number, i: number) => {
    const u = clamp((x + w / 2 - i * bw) / bw);
    return f > 0 ? u : 1 - u;
  };
  const top = (x: number, i: number) => lo + (h - lo) * Math.pow(t(x, i), 1.9);
  const bay = (x: number) => Math.min(n - 1, Math.max(0, Math.floor((x + w / 2) / bw - 1e-6)));
  const glows: Glow[] = [{ x: 0, y: d / 2 + 1.4, z: 0.05, r: w * 0.4, k: 0.8 }];
  for (let i = 0; i < n; i++) {
    const a = -w / 2 + i * bw;
    const over = i === (f > 0 ? n - 1 : 0) ? 0 : 0.35;
    sheet(m, { xs: stops(a - (f < 0 ? over : 0), a + bw + (f > 0 ? over : 0), 0.4), ys: stops(-d / 2, d / 2, 2.2), top: (x) => top(clamp(x, a, a + bw), i) , thick: 0.2, skin: RIBBED(1.1), seams: "y" });
    const x = f > 0 ? a + bw - 0.12 : a + 0.12;
    const line = f > 0 ? straight([x, -d / 2 + 0.2], [x, d / 2 - 0.2]) : straight([x, d / 2 - 0.2], [x, -d / 2 + 0.2]);
    if (i !== (f > 0 ? n - 1 : 0)) glaze(b, line, () => h - 0.2, { base: lo + 0.1, every: 1.3, step: 3 });
  }
  const under = (x: number) => top(x, bay(x)) - 0.12;
  const gate = pick(roll, [Math.floor(n / 2), Math.floor((n - 1) / 2)]);
  const s = w - (gate + 0.5) * bw;
  const cuts = Array.from({ length: n - 1 }, (_, i) => (i + 1) * bw);
  // one bay is a door the whole height of the wall
  const big = bw * 0.62;
  const front = { ...straight([w / 2, d / 2], [-w / 2, d / 2]), corners: cuts.flatMap((c) => [w - c - 0.01, w - c + 0.01]) };
  wall(b, { path: front, top: under, step: 0.7, open: [{ s, w: big, z: 0, h: lo * 0.86 }, ...cuts.concat([w]).flatMap((c, i) => (i === n - 1 - gate ? [] : [{ s: c - bw / 2, w: bw * 0.5, z: 1, h: 1.5 }]))], skin: STONE });
  wall(b, { path: { ...straight([-w / 2, -d / 2], [w / 2, -d / 2]), corners: cuts.flatMap((c) => [c - 0.01, c + 0.01]) }, top: under, step: 0.7, open: windows(w, bw, bw * 0.5, 1, 1.5, { edge: bw * 0.2 }), skin: STONE });
  const long = windows(d, 3.4, 1.7, 1, 1.5, { edge: 1.4 });
  wall(b, { path: straight([w / 2, -d / 2], [w / 2, d / 2]), top: () => under(w / 2 - 0.02), open: long, skin: STONE, step: 3 });
  wall(b, { path: straight([-w / 2, d / 2], [-w / 2, -d / 2]), top: () => under(-w / 2 + 0.02), open: long, skin: STONE, step: 3 });
  for (let i = 0; i < 3; i++) block(m, w / 2 - s + (i - 1) * 1.5, d / 2 + 0.7, 0, 1, 0.7, 0.6 + (i % 2) * 0.4, PALE);
  return { trees: [], glows, rooms: [{ x: 0, y: 0, w: w - 0.9, d: d - 0.9, turn: 0, z: 0 }] };
};

// ---------- a house with one side of its roof run down to the ground ----------

const sweep: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const f = roll() > 0.5 ? 1 : -1;
  const X = (x: number) => f * x;
  // the ridge stands off the middle; past the wall the roof goes on down as the ground comes up
  const xr = -w * 0.16;
  const xl = -w / 2 + 0.3;
  const xw = w * 0.16;
  const he = h * 0.5;
  const kl = (h - he) / (xr - xl);
  const top0 = (v: number) => (v < xr ? h - (xr - v) * kl : 0.02 + (h - 0.02) * Math.pow(clamp(1 - (v - xr) / (w / 2 - xr)), 1.7));
  const top = (x: number) => top0(X(x));
  sheet(m, { xs: stops(-w / 2, w / 2, 0.34, [X(xr)]), ys: stops(-d / 2, d / 2, 0.8), top: (x) => top(x), under: (x) => Math.max(0, top(x) - 0.2), skin: RIBBED(0.55), seams: "y", ground: (_x, _y, z) => 1 - ease(0.02, 1.1, z) });
  const under = (x: number) => top(x) - 0.16;
  const sq = 1;
  const left = straight([-w / 2 + 0.35, d / 2 - 0.5], [-w / 2 + 0.35, -d / 2 + 0.5]);
  const right = straight([w / 2 - 0.35, -d / 2 + 0.5], [w / 2 - 0.35, d / 2 - 0.5]);
  wall(b, { path: f > 0 ? left : right, top: under, open: windows(d - 1, 2.6, sq, 1, sq, { edge: 1.1 }), skin: PALE, step: 2 });
  const [xa, xb] = f > 0 ? [-w / 2 + 0.35, xw] : [-xw, w / 2 - 0.35];
  const len = xb - xa;
  const at = (v: number) => xb - X(v);
  wall(b, { path: straight([xb, d / 2 - 0.5], [xa, d / 2 - 0.5]), top: under, step: 0.45, open: [{ s: at(xr + 0.2), w: 1.15, z: 0, h: 2.2 }, { s: at(xr + 0.1), w: sq, z: he + 0.1, h: sq * 1.1 }, { s: at(xr - 2.1), w: sq, z: 1, h: sq }, { s: at(xr + 2.4), w: sq, z: 1, h: sq }], skin: PALE });
  wall(b, { path: straight([xa, -d / 2 + 0.5], [xb, -d / 2 + 0.5]), top: under, step: 0.45, open: [{ s: len / 2, w: sq, z: 1, h: sq }], skin: PALE });
  wall(b, { path: f > 0 ? straight([X(xw), -d / 2 + 0.5], [X(xw), d / 2 - 0.5]) : straight([X(xw), d / 2 - 0.5], [X(xw), -d / 2 + 0.5]), top: under, skin: INSIDE, step: 3 });
  return { rooms: [{ x: (xa + xb) / 2, y: 0, w: len - 0.8, d: d - 1.8, turn: 0, z: 0 }], trees: [], glows: [{ x: X(xr), y: d / 2 + 0.8, z: 0.05, r: 2.6, k: 0.8 }] };
};

// ---------- a small house ----------

const cottage: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const he = h * 0.52;
  const curl = between(roll, 1, 1.35);
  const top = (x: number) => he + (h - he) * Math.pow(1 - Math.min(1, Math.abs(x) / (w / 2)), curl);
  sheet(m, { xs: stops(-w / 2, w / 2, 0.5, [0]), ys: stops(-d / 2, d / 2, 1.5), top, thick: 0.18, skin: RIBBED(0.5), seams: "y" });
  const under = (x: number) => top(clamp(x, -w / 2 + 0.01, w / 2 - 0.01)) - 0.14;
  const [a, c] = [w / 2 - 0.3, d / 2 - 0.35];
  const sq = 0.95;
  const glass = roll() > 0.45;
  if (glass) glaze(b, straight([a, c - 0.5], [-a, c - 0.5]), under, { every: (2 * a) / 4, step: 0.5 });
  else wall(b, { path: straight([a, c], [-a, c]), top: under, step: 0.5, open: [{ s: a, w: 1.1, z: 0, h: 2.15 }, { s: a, w: sq, z: he + 0.1, h: sq }, { s: a - w * 0.3, w: sq, z: 1, h: sq }, { s: a + w * 0.3, w: sq, z: 1, h: sq }], skin: PALE });
  wall(b, { path: straight([-a, -c], [a, -c]), top: under, step: 0.5, open: [{ s: a, w: sq, z: 1, h: sq }], skin: PALE });
  const side = windows(2 * c, 2.5, sq, 1, sq, { edge: 1 });
  wall(b, { path: straight([a, -c], [a, c]), top: () => under(a), open: side, skin: PALE, step: 2 });
  wall(b, { path: straight([-a, c], [-a, -c]), top: () => under(a), open: side, skin: PALE, step: 2 });
  return { rooms: [{ x: 0, y: glass ? -0.25 : 0, w: 2 * a - 0.7, d: 2 * c - (glass ? 1.2 : 0.7), turn: 0, z: 0 }], trees: [], glows: [{ x: 0, y: d / 2 + 0.9, z: 0.05, r: glass ? w * 0.6 : 2.4, k: glass ? 1.1 : 0.7 }] };
};

// ---------- the tree well: the ground raised round one tree ----------

const treeWell: Raise = (b, { w, h }, roll) => {
  const m = b.solid;
  const R = w / 2;
  const r = R * between(roll, 0.3, 0.38);
  const rim = Math.min(1.7, h);
  const tip = roll() * TAU;
  // higher on one side, so one sits on the low side of it
  const top = (x: number, y: number) => {
    const q = Math.hypot(x, y);
    const a = Math.atan2(y, x);
    return 0.012 + rim * (0.66 + 0.34 * Math.cos(a - tip)) * Math.pow(clamp(1 - (q - r) / (R - r)), 1.75);
  };
  surf(m, { us: stops(0, TAU, 0.07), vs: stops(r, R, 0.35), at: (a, q) => [Math.cos(a) * q, Math.sin(a) * q, top(Math.cos(a) * q, Math.sin(a) * q)], from: (a, q) => [Math.cos(a) * q, Math.sin(a) * q, -30], skin: ROOF, measure: (a, q) => [a * R, q], ground: (p) => 1 - ease(0.02, 0.95, p[2]) });
  const lip = circle(r);
  wall(b, { path: lip, top, thick: 0.02, base: () => 0.1, step: 0.3, skin: PALE });
  slab(m, circle(r), [0, 0], 0.12, 0, { mat: MAT.pave, tone: 0.9 }, 0.5, 0);
  // a seat round the inside
  surf(m, { us: stops(tip - 1.3, tip + 1.3, 0.12), vs: [r - 0.62, r - 0.05], at: (a, q) => [Math.cos(a) * q, Math.sin(a) * q, 0.52], from: (a, q) => [Math.cos(a) * q, Math.sin(a) * q, -9], thick: 0.12, skin: PALE, ends: { u: true, v: true } });
  slab(m, circle(r * 0.42), [0, 0], 0.16, 0, { mat: MAT.dark }, 0.4);
  return { trees: [{ x: 0, y: 0, z: 0.12, h: between(roll, 6.5, 9.5), kind: pick(roll, ["leaf", "leaf", "cloud", "bare"]) }], glows: [{ x: 0, y: 0, z: 0.2, r: r * 1.1, k: 0.9 }] };
};

// ---------- the station: one roof over a hall and its platform, the railway behind ----------

const station: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const back = -d * 0.1;
  const face = d / 2 - 1.1;
  const sharp = between(roll, 0.1, 0.15) * w;
  // it dips between the two, reaches out over the platform, and rises to a point over its door
  const head = (x: number) => h * (0.6 + 0.4 * Math.exp(-Math.abs(x) / sharp));
  const top = (x: number, y: number) => {
    const t = clamp((y + d / 2) / d);
    return t < 0.42 ? lerp(h * 0.68, h * 0.5, ease(0, 0.42, t)) : lerp(h * 0.5, head(x), ease(0.42, 1, t));
  };
  sheet(m, { xs: stops(-w / 2, w / 2, 0.5, [0]), ys: stops(-d / 2, d / 2, 0.5), top, thick: 0.22, skin: RIBBED(1) });
  const under = (x: number, y: number) => top(x, y) - 0.2;
  const half = w / 2 - 2.4;
  glaze(b, straight([half, face], [-half, face]), under, { every: 1.5, step: 0.75, mid: 2.5 });
  const doors = [0.2, 0.5, 0.8].map((f) => ({ s: f * 2 * half, w: 2.2, z: 0.5, h: 2.5, bare: true }));
  wall(b, { path: straight([-half, back], [half, back]), top: under, thick: 0.3, step: 1.5, open: [...doors, ...[0.35, 0.65].map((f) => ({ s: f * 2 * half, w: 3.2, z: 1.2, h: 1.6 }))], skin: PALE });
  wall(b, { path: straight([half, back], [half, face]), top: under, thick: 0.35, step: 0.8, open: [{ s: (face - back) / 2, w: 2.6, z: 1, h: 1.7 }], skin: STONE });
  wall(b, { path: straight([-half, face], [-half, back]), top: under, thick: 0.35, step: 0.8, open: [{ s: (face - back) / 2, w: 2.6, z: 1, h: 1.7 }], skin: STONE });
  // the platform, a pale line along its edge, and what holds the roof over it
  const edge = -d / 2 + 0.1;
  slab(m, straight4(-w / 2 + 0.4, edge, w / 2 - 0.4, back), [0, (edge + back) / 2], 0.5, 0.5, { mat: MAT.stone, tone: 0.98, rib: 1.2 }, 4);
  block(m, 0, edge + 0.55, 0.5, w - 1.2, 0.14, 0.015, { mat: MAT.paper, tone: 1.1 });
  const n = Math.round(w / 7);
  for (let i = 0; i < n; i++) {
    const x = lerp(-w / 2 + 1.6, w / 2 - 1.6, i / (n - 1));
    const y = edge + 1.5;
    rod(m, [x, y, 0.5], [x, y, 2.6], 0.13, PALE, 8, 0.1);
    for (const k of [-1, 1]) rod(m, [x, y, 2.6], [x + k * 1.5, y + 0.2, under(x + k * 1.5, y)], 0.07, PALE, 6);
    if (i < n - 1 && i % 2 === 0) block(m, x + 3.3, back - 0.7, 0.5, 2.4, 0.5, 0.42, PALE);
  }
  return {
    trees: [],
    glows: [{ x: 0, y: d / 2 + 1.5, z: 0.05, r: w * 0.2, k: 1.1 }, ...[-0.32, 0, 0.32].map((f) => ({ x: f * w, y: edge + 1.6, z: 0.55, r: 5.2, k: 1 }))],
    rooms: [{ x: 0, y: (back + face) / 2, w: 2 * half - 0.8, d: face - back - 0.7, turn: 0, z: 0 }],
  };
};

// ---------- a café: a room of glass at the back, one thin roof, tables out in front ----------

/** its tables, from its middle: two and two, the way to its door left between them */
const cafeTables = (w: number, d: number): P2[] => [-1, 1].flatMap((k): P2[] => [[k * w * 0.3, d * 0.11], [k * w * 0.32, d * 0.37]]);
/** where one sits there, and the way one looks: at the table, degrees from +x towards +y */
export const cafeSeats = (f: { w: number; d: number }): Array<{ x: number; y: number; a: number }> =>
  cafeTables(f.w, f.d).flatMap(([x, y]) => Array.from({ length: 4 }, (_, i) => {
    const a = (i * TAU) / 4 + Math.PI / 4;
    return { x: x + Math.cos(a) * CHAIR, y: y + Math.sin(a) * CHAIR, a: (a * 180) / Math.PI + 180 };
  }));
const cafe: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const [y0, y1] = [-d / 2 + 0.7, -d * 0.07];
  const a = w / 2 - 0.9;
  const tip = roll() > 0.5 ? 1 : -1;
  // one sheet, low over the counter and turned up towards the tables, higher at one corner
  const top = (x: number, y: number) => h * (0.68 + 0.2 * ease(-d / 2, d * 0.12, y) + 0.12 * clamp((tip * x) / w + 0.5) * ease(-d * 0.3, d * 0.12, y));
  const under = (x: number, y: number) => top(x, y) - 0.16;
  sheet(m, { xs: stops(-w / 2, w / 2, 0.7), ys: stops(-d / 2, d * 0.03, 0.5), top, thick: 0.18, skin: RIBBED(0.5), seams: "x" });
  wall(b, { path: straight([-a, y0], [a, y0]), top: under, thick: 0.3, step: 1.2, open: [{ s: a * 0.6, w: 1.4, z: 1.5, h: 0.7 }], skin: STONE });
  glaze(b, straight([a, y0], [a, y1]), under, { every: 1.4 });
  glaze(b, straight([-a, y1], [-a, y0]), under, { every: 1.4 });
  glaze(b, straight([a, y1], [0.8, y1]), under, { every: 1.3, step: 0.6 });
  glaze(b, straight([-0.8, y1], [-a, y1]), under, { every: 1.3, step: 0.6 });
  slab(m, straight4(-w / 2 + 0.2, y0, w / 2 - 0.2, d / 2 - 0.2), [0, 0], 0.045, 0, { mat: MAT.pave, tone: 1.03, rib: 0.9 }, 3, 0.7);
  cafeTables(w, d).forEach(([x, y], i) => parasol(m, x, y, i % 2 === 1 || roll() > 0.4));
  // two lines of lamps from its roof out over the tables
  for (const k of [-1, 1]) {
    rod(m, [k * (w / 2 - 0.4), d / 2 - 0.5, 0], [k * (w / 2 - 0.4), d / 2 - 0.5, 3], 0.04, FRAME, 5);
    for (let i = 0; i < 6; i++) {
      const at = (t: number): [number, number, number] => [k * (w / 2 - 0.4), lerp(d * 0.02, d / 2 - 0.5, t), lerp(under(k * (w / 2 - 0.4), 0), 3, t) - 0.35 * Math.sin(Math.PI * t)];
      rod(m, at(i / 6), at((i + 1) / 6), 0.015, FRAME, 3);
    }
  }
  return {
    trees: [],
    glows: [{ x: 0, y: y1 + 0.6, z: 0.05, r: w * 0.36, k: 1.1 }, ...[-1, 1].map((k) => ({ x: k * w * 0.31, y: d * 0.25, z: 0.05, r: d * 0.27, k: 0.75 }))],
    rooms: [{ x: 0, y: (y0 + y1) / 2, w: 2 * a - 0.6, d: y1 - y0 - 0.4, turn: 0, z: 0 }],
  };
};

// ---------- towers ----------

const STOREY = 3.7;
/** one storey: its floor's edge standing out, glass set back under it. It starts at z and is `tall` */
function storey(b: Site, edge: Path, glass: Path, mid: P2, z: number, tall: number, every: number, step: number) {
  glaze(b, glass, () => z + tall - 0.18, { base: z + 0.02, every, step, bar: 0.045 });
  if (z + tall < b.solid.cut) slab(b.solid, edge, mid, z + tall, 0.34, PALE, step);
}

/** a tulou grown tall */
const roundel: Raise = (b, { w, h }, roll) => {
  const m = b.solid;
  const crown = Math.min(h * 0.17, 6.5);
  const body = h - crown;
  const n = Math.max(4, Math.round(body / STOREY));
  const f = body / n;
  const out = w / 2 - 0.5;
  // it draws in at the waist and opens again towards its crown
  const waist = between(roll, 0.1, 0.17);
  const R = (z: number) => out * (1 - waist * Math.sin(clamp(z / body) * Math.PI * 0.86) - 0.03 * clamp(z / body));
  for (let i = 0; i < n; i++) {
    const z = i * f;
    const r = R(z + f);
    storey(b, circle(r + 0.1), circle(Math.min(R(z), r) - (i ? 1.25 : 1.7)), [0, 0], z, f, i ? 1.9 : 2.4, 1.4);
    // the gallery's rail
    if (i && z + 1.1 < m.cut) for (const [k, thick] of [[1.02, 0.035]] as const) surf(m, { us: stops(0, TAU, 0.12), vs: [z + k - 0.05, z + k + 0.02], at: (a, v) => [Math.cos(a) * (R(z) - 0.05), Math.sin(a) * (R(z) - 0.05), v], from: (_a, v) => [0, 0, v], thick, skin: FRAME });
  }
  // slender posts from the ground to the crown, each a little round as it goes up
  const many = Math.round((TAU * out) / 2.1);
  const sway = between(roll, -0.35, 0.35);
  for (let i = 0; i < many; i++) {
    const a = (i / many) * TAU;
    // the way in is left open
    const door = Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.16;
    for (let k = 0; k < n; k++) {
      if (door && !k) continue;
      const p = (z: number): [number, number, number] => [Math.cos(a + (sway * z) / body) * (R(z) + 0.02), Math.sin(a + (sway * z) / body) * (R(z) + 0.02), z];
      rod(m, p(k * f), p((k + 1) * f), 0.13, PALE, 5, 0.12);
    }
  }
  // the core behind the glass, so one does not look through it
  if (m.cut === Infinity) wall(b, { path: circle(out * 0.42), top: () => body, thick: 0.3, step: 1.6, skin: INSIDE });
  // and with its roof off, its floor is as round as it is
  else surf(m, { us: stops(0, TAU, 0.12), vs: [0, R(0) - 1.7], at: (a, r) => [Math.cos(a) * r, Math.sin(a) * r, 0.03], from: (a, r) => [Math.cos(a) * r, Math.sin(a) * r, -50], skin: FLOOR, measure: (a, r) => [Math.cos(a) * r, Math.sin(a) * r] });
  // its roof is a tulou's: a ring of ribs that rises to a point over its gate, open in the middle
  const top = R(body);
  const [r0, r1] = [top * 0.36, top + 0.9];
  const peak = (a: number) => Math.max(Math.exp(-Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) / 0.3), 0.62 * Math.exp(-Math.abs(Math.atan2(Math.sin(a + 1.9), Math.cos(a + 1.9))) / 0.4));
  const roof = (a: number, r: number) => {
    const t = Math.abs((r - (r0 + r1) / 2) / ((r1 - r0) / 2));
    return body + 1.1 + (crown - 1.1) * (0.42 + 0.58 * peak(a)) * Math.pow(Math.max(0, 1 - t), 1.12);
  };
  surf(m, { us: stops(0, TAU, 0.07, [Math.PI / 2]), vs: stops(r0, r1, (r1 - r0) / 8, [(r0 + r1) / 2]), at: (a, r) => [Math.cos(a) * r, Math.sin(a) * r, roof(a, r)], from: (a, r) => [Math.cos(a) * r, Math.sin(a) * r, -50], thick: 0.24, skin: RIBBED(0.62), measure: (a, r) => [a * out, r], ends: { v: true } });
  glaze(b, circle(top - 0.5), (x, y) => roof(Math.atan2(y, x), top - 0.5) - 0.24, { base: body, every: 1.9, step: 1.2 });
  return {
    trees: [{ x: 0, y: 0, z: body, h: crown * between(roll, 1.15, 1.45), kind: pick(roll, ["leaf", "leaf", "cloud"]) }],
    glows: [{ x: 0, y: out + 1, z: 0.05, r: out * 0.8, k: 1.1 }, { x: -out * 0.7, y: out * 0.75, z: 0.05, r: out * 0.6, k: 0.6 }, { x: out * 0.7, y: out * 0.75, z: 0.05, r: out * 0.6, k: 0.6 }],
    rooms: [{ x: 0, y: 0, w: out * 1.22, d: out * 1.22, turn: 0, z: 0.03, laid: true }],
  };
};

/** floors stepped back one over another, a garden on every step */
const terrace: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const n = Math.max(4, Math.round(h / STOREY));
  const f = h / n;
  const steps = Math.max(3, Math.min(5, Math.round(n / 2.2)));
  const side = roll() > 0.5 ? 1 : -1;
  const trees: Tree[] = [];
  // each step gives up some of its front and some of one side
  const at = (s: number) => {
    const t = s / steps;
    const x0 = side > 0 ? -w / 2 : -w / 2 + w * 0.46 * t;
    const x1 = side > 0 ? w / 2 - w * 0.46 * t : w / 2;
    return { x0, x1, y0: -d / 2, y1: d / 2 - d * 0.5 * t };
  };
  let z = 0;
  let had = 0;
  for (let i = 0; i < n; i++) {
    const s = Math.min(steps - 1, Math.floor((i / n) * steps));
    const q = at(s);
    const mid: P2 = [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2];
    const inset = i ? 0.75 : 1.3;
    if (i && s !== had) {
      // the roof of the step below is a garden: a low wall along it, and trees
      const p = at(had);
      wall(b, { path: straight4(p.x0 + 0.05, p.y0 + 0.05, p.x1 - 0.05, p.y1 - 0.05), base: () => z - 0.1, top: () => z + 0.75, thick: 0.22, step: 4, skin: PALE });
      const deep = p.y1 - q.y1;
      for (let x = p.x0 + 1.8; x < p.x1 - 1.2; x += between(roll, 2.6, 4.6)) if (deep > 1.6) trees.push({ x, y: q.y1 + deep * 0.55, z, h: between(roll, 2.6, 4.4), kind: pick(roll, ["leaf", "cloud", "shrub", "leaf"]) });
      const strip = side > 0 ? [q.x1, p.x1] : [p.x0, q.x0];
      if (strip[1] - strip[0] > 1.8) for (let y = q.y0 + 1.6; y < q.y1 - 1; y += between(roll, 3, 5)) trees.push({ x: (strip[0] + strip[1]) / 2, y, z, h: between(roll, 2.4, 3.8), kind: pick(roll, ["cloud", "shrub", "leaf"]) });
    }
    had = s;
    storey(b, straight4(q.x0, q.y0, q.x1, q.y1), straight4(q.x0 + inset, q.y0 + inset, q.x1 - inset, q.y1 - inset), mid, z, f, i ? 2.1 : 2.6, 3);
    // piers between floor and floor, along what one sees
    const posts = (a: P2, c: P2) => {
      const long = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const k = Math.max(1, Math.round(long / 4.2));
      for (let j = 0; j <= k; j++) block(m, lerp(a[0], c[0], j / k), lerp(a[1], c[1], j / k), z, 0.34, 0.34, f - 0.3, PALE);
    };
    posts([q.x0 + 0.3, q.y1 - 0.3], [q.x1 - 0.3, q.y1 - 0.3]);
    posts([side > 0 ? q.x1 - 0.3 : q.x0 + 0.3, q.y0 + 0.3], [side > 0 ? q.x1 - 0.3 : q.x0 + 0.3, q.y1 - 0.3]);
    z += f;
  }
  // a thin roof over the last of it, turned up like an eave
  const q = at(steps - 1);
  const mid = (q.x0 + q.x1) / 2;
  sheet(m, { xs: stops(q.x0 - 0.8, q.x1 + 0.8, 0.7, [mid]), ys: stops(q.y0 - 0.5, q.y1 + 1.2, 0.8), top: (x) => h + 0.5 + 1.7 * Math.pow(Math.abs(x - mid) / (q.x1 - q.x0) * 2, 2) * 0.5, thick: 0.2, skin: RIBBED(0.7) });
  return {
    trees,
    glows: [{ x: 0, y: d / 2 + 1, z: 0.05, r: w * 0.36, k: 1 }, { x: side * w * 0.42, y: d * 0.36, z: 0.05, r: 5, k: 0.7 }],
    rooms: [{ x: 0, y: 0, w: w - 3.6, d: d - 3.6, turn: 0, z: 0 }],
  };
};

/** two tall plates bowed towards each other, floors of glass between */
const blade: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  const lean = roll() > 0.5 ? 1 : -1;
  const half = (x: number) => (d / 2 - 0.4) * (1 - 0.62 * Math.pow(Math.abs(x) / (w / 2), 2.1));
  const cut = (k: number) => (x: number) => h * ((k > 0 ? 0.87 : 1) - 0.1 * (0.5 - (lean * k * x) / w));
  const n = Math.max(5, Math.round((h * 0.8) / STOREY));
  const f = (h * 0.8) / n;
  const door = 1.5;
  for (const k of [-1, 1]) {
    const head = cut(k);
    // the plate, in front of the glass, open at the foot where one goes in
    for (const [x0, x1, low] of k > 0 ? [[-w / 2, -door, 0], [-door, door, f - 0.4], [door, w / 2, 0]] : [[-w / 2, w / 2, 0]])
      surf(m, {
        us: stops(x0, x1, 0.8),
        vs: stops(0, 1, low ? 0.2 : 0.125),
        at: (x, v) => [x, k * half(x), lerp(low, m.cut < Infinity ? Math.min(m.cut - 0.21, head(x)) : head(x), v)],
        from: (x, v) => [x, 0, lerp(low, head(x), v)],
        thick: 0.42,
        skin: { mat: MAT.paper, rib: 0.8 },
        below: PALE,
        ends: { u: true, v: true },
      });
    // slots of window up it, off its middle, one long and one short
    for (const [x, from, to] of [[lean * k * w * 0.17, 1.3, n - 0.6], [-lean * k * w * 0.2, n * 0.45, n - 1.4]] as const)
      for (let i = Math.ceil(from); i < to; i++) {
        const [z0, z1] = [i * f + 0.8, i * f + f - 0.45];
        if (z1 > m.cut) break;
        const y = (q: number) => k * (half(q) + 0.03);
        m.flat([x - 0.9, y(x - 0.9), z0], [x + 0.9, y(x + 0.9), z0], [x + 0.9, y(x + 0.9), z1], [x - 0.9, y(x - 0.9), z1], [0, k, 0], { mat: MAT.dark });
        b.glass.quad({ p: [x - 0.9, y(x - 0.9) + k * 0.02, z0], n: [0, k, 0], u: 0, v: 0 }, { p: [x + 0.9, y(x + 0.9) + k * 0.02, z0], n: [0, k, 0], u: 1.8, v: 0 }, { p: [x + 0.9, y(x + 0.9) + k * 0.02, z1], n: [0, k, 0], u: 1.8, v: 1 }, { p: [x - 0.9, y(x - 0.9) + k * 0.02, z1], n: [0, k, 0], u: 0, v: 1 }, { mat: MAT.dark });
      }
  }
  // the ends between them are glass, floor over floor
  const e = w / 2 - 0.9;
  const lens: Path = (() => {
    const xs = stops(-e, e, 0.8);
    const pts: P2[] = [...xs.map((x): P2 => [x, -half(x) + 0.35]), ...[...xs].reverse().map((x): P2 => [x, half(x) - 0.35])];
    const sum = [0];
    for (let i = 1; i <= pts.length; i++) sum.push(sum[i - 1] + Math.hypot(pts[i % pts.length][0] - pts[i - 1][0], pts[i % pts.length][1] - pts[i - 1][1]));
    const len = sum[pts.length];
    return { len, closed: true, corners: [], at: (s) => {
      const x = ((s % len) + len) % len;
      let i = 1;
      while (i < pts.length && sum[i] < x) i++;
      const t = (x - sum[i - 1]) / (sum[i] - sum[i - 1] || 1);
      const [p, q] = [pts[i - 1], pts[i % pts.length]];
      return [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
    } };
  })();
  for (let i = 0; i < n; i++) {
    const z = i * f;
    const over = () => z + f - 0.18;
    for (const k of [-1, 1]) {
      const [x, y] = [k * (e - 0.5), half(e - 0.5) - 0.3];
      glaze(b, k > 0 ? straight([x, -y], [x, y]) : straight([x, y], [x, -y]), over, { base: z + 0.02, every: 1.2, step: 0.8 });
    }
    if (z + f < m.cut) slab(m, lens, [0, 0], z + f, 0.32, PALE, 1);
  }
  return {
    trees: [{ x: lean * w * 0.12, y: 0, z: h * 0.8, h: between(roll, 3.4, 4.6), kind: "cloud" }, { x: -lean * w * 0.1, y: -0.4, z: h * 0.8, h: between(roll, 3, 4), kind: "leaf" }],
    glows: [{ x: 0, y: d / 2 + 1.2, z: 0.05, r: w * 0.3, k: 1.2 }, ...[-1, 1].map((k) => ({ x: k * w * 0.5, y: 0, z: 0.05, r: d * 0.5, k: 0.9 }))],
    rooms: [{ x: 0, y: 0, w: w * 0.62, d: d * 0.66, turn: 0, z: 0 }],
  };
};

const RAISE: Record<TownFormKind, Raise> = { cafe, roundel, terrace, blade, station, ring: ringHouse(false), quad: ringHouse(true), swale, saddle, basin, emerge, tent, lift, scroll, canopy, harbour, lean, sawtooth, sweep, cottage, well: treeWell };

/** raise one building where `b` is placed (Solid.at) */
export function raiseForm(b: Site, kind: TownFormKind, size: Size, seed: number): Raised {
  const roll = dice((seed >>> 0) + 1);
  for (let i = 0; i < 3; i++) roll();
  b.solid.cut = b.glass.cut = b.cut ?? Infinity;
  return RAISE[kind](b, TOWN_FORMS[kind].round ? { ...size, d: size.w } : size, roll);
}
export { outward };
