/**
 * The low houses that came with the same nine pictures as the towers (stack.ts): a ring whose lower floors are cut at the
 * front and swung out straight, four rooms of glass under sheets that meet like a pinwheel, a roof of slats to stand
 * under, and a house that is one pointed roof of planks. The last three are the very roofs a tower is crowned with (roofs.ts).
 */
import { ringOf } from "@foundation/protocol";
import { layCore } from "./core";
import { block, curve, glaze, lerp, MAT, rod, slab, stops, straight, surf, TAU, turned, wall, windows, type Opening, type P2, type Path, type Site, type Skin } from "./kit";
import { between, circle, FLOOR, FRAME, INSIDE, PALE, PAVE, pick, STONE, straight4, well, type Glow, type Raise, type Room } from "./pieces";
import { planks, slats, swept, type Rect } from "./roofs";

const FRONT = Math.PI / 2;
const EARTH: Skin = { mat: MAT.stone, tone: 1.03 };
const JOINT: Skin = { mat: MAT.stone, tone: 0.72 };

/** a straight wing of one floor from a point, `turn` radians on the plan, glass at its far end */
function wing(b: Site, from: P2, dir: P2, long: number, wide: number, z: number, h: number) {
  const m = b.solid;
  if (z > m.cut - 0.2) return;
  const top = Math.min(m.cut, z + h);
  const n: P2 = [-dir[1], dir[0]];
  const at = (s: number, k: number): P2 => [from[0] + dir[0] * s + n[0] * k * (wide / 2), from[1] + dir[1] * s + n[1] * k * (wide / 2)];
  for (const k of [-1, 1]) {
    const [p, q] = [at(0, k), at(long, k)];
    wall(b, { path: k > 0 ? straight(q, p) : straight(p, q), base: () => z, top: () => z + h, thick: 0.3, step: 60, skin: EARTH, open: k > 0 && z ? [] : [{ s: long / 2, w: Math.min(2.6, long * 0.4), z: z + 1, h: 1.1 }] });
  }
  const end = straight(at(long, -1), at(long, 1));
  wall(b, { path: end, base: () => z, top: () => z + h, thick: 0.3, step: 60, skin: EARTH, open: [{ s: wide / 2, w: wide - 1.1, z: z + (z ? 0.55 : 0.02), h: h - (z ? 1 : 0.6) }] });
  const lid = (y: number, up: number, skin: Skin) => y <= m.cut && m.flat([...at(0, -1), y], [...at(long, -1), y], [...at(long, 1), y], [...at(0, 1), y], [0, 0, up], skin);
  if (z + h <= top) lid(z + h, 1, PALE);
  if (z) lid(z, -1, INSIDE);
  lid(z + 0.03, 1, FLOOR);
}

/** a tulou, storey over storey round its court under one sloping rim; its lower floors stop before the gate and leave as wings */
export const ring: Raise = (b, f, roll) => {
  const m = b.solid;
  const { floors, storey, out, in: inner, gap } = ringOf(f);
  const at = (a: number, r: number): P2 => [Math.cos(a) * r, Math.sin(a) * r];
  const line = (r: number, a0: number, a1: number, back = false): Path => curve((a) => at(back ? a0 + a1 - a : a, r), a0, a1, 200, a1 - a0 > TAU - 1e-6);
  const cut: [number, number] = [FRONT + gap, FRONT - gap + TAU];
  const whole: [number, number] = [0, TAU];
  const T = out - inner;
  for (let k = 0; k < floors; k++) {
    const z = k * storey;
    if (z > m.cut - 0.2) break;
    const last = k === floors - 1;
    const [a0, a1] = last ? whole : cut;
    const step = 1.1;
    const outer = line(out, a0, a1);
    const court = line(inner, a0, a1, true);
    const eyes: Opening[] = windows(outer.len, k ? 3.4 : 5.2, k ? 0.95 : 0.6, z + 1.05, 1.15, { edge: 1.6 }).filter(() => roll() > 0.24);
    wall(b, { path: outer, base: () => z, top: () => z + storey, thick: 0.5, step, open: eyes, skin: EARTH, inner: PALE });
    wall(b, { path: court, base: () => z, top: () => z + storey, thick: 0.25, step, open: windows(court.len, 2.7, 1.7, z + (k ? 0.75 : 0.05), k ? 1.6 : 2.3, { edge: 0.8 }), skin: PALE, inner: PALE });
    // the line between one floor and the next
    if (k && z < m.cut) for (const [r, s] of [[out + 0.012, 1], [inner - 0.012, -1]] as const) surf(m, { us: stops(a0, a1, 0.08), vs: [z - 0.045, z + 0.045], at: (a, v) => [...at(a, r), v], from: (a, v) => [...at(a, s > 0 ? 0 : 99), v], skin: JOINT });
    if (!last) for (const [n, a] of [a0, a1].entries()) wall(b, { path: n ? straight(at(a, out), at(a, inner)) : straight(at(a, inner), at(a, out)), base: () => z, top: () => z + storey, thick: 0.3, step: 60, open: [{ s: T / 2, w: T - 1.3, z: z + (k ? 0.5 : 0.02), h: storey - (k ? 1 : 0.7) }], skin: EARTH });
    // the ring that goes on over the gate has an underside, and a floor
    if (k && last && z < m.cut) surf(m, { us: stops(FRONT - gap - 0.02, FRONT + gap + 0.02, 0.06), vs: [inner, out], at: (a, r) => [...at(a, r), z], from: (a, r) => [...at(a, r), z + 9], thick: 0.02, skin: INSIDE, below: STONE });
  }
  // a rim that falls towards the court
  const top = floors * storey;
  surf(m, { us: stops(0, TAU, 0.06), vs: [inner - 0.25, inner + T * 0.5, out + 0.06], at: (a, r) => [...at(a, r), lerp(top + 0.1, f.h, (r - inner) / T)], from: (a, r) => [...at(a, r), -50], thick: 0.2, skin: { mat: MAT.paper }, below: STONE, ends: { v: true }, measure: (a, r) => [a * out, r] });
  surf(m, { us: stops(0, TAU, 0.06), vs: [top - 0.1, f.h - 0.1], at: (a, z) => [...at(a, out + 0.05), z], from: (_a, z) => [0, 0, z], skin: { mat: MAT.paper } });
  // the wings: what was cut from each floor, straightened, one from either side in turn
  const first = roll() > 0.5 ? 1 : -1;
  for (let k = 0; k < floors - 1; k++) {
    const s = k % 2 ? -first : first;
    const a = FRONT + s * (gap + 0.04);
    const go = Math.atan2(-Math.cos(a) * s, Math.sin(a) * s);
    const dir: P2 = [Math.cos(go), Math.sin(go)];
    wing(b, at(a, inner + T / 2), dir, out * [0.6, 0.66, 0.42][k], T - 0.5, k * storey, storey);
  }
  slab(m, circle(inner), [0, 0], 0.05, 0, PAVE, 0.8, 0.5);
  const off: P2 = [between(roll, -0.24, 0.24) * inner, between(roll, -0.3, -0.05) * inner];
  const trees = [well(b, off[0], off[1], 0.05, Math.min(1.7, inner * 0.2), f.h * between(roll, 0.85, 1.1), pick(roll, ["leaf", "cloud", "leaf"]))];
  if (inner > 7) block(m, off[0] + inner * 0.44, off[1] + inner * 0.2, 0.05, 0.5, 2.2, 0.45, PALE);
  const glows: Glow[] = [{ x: 0, y: 0, z: 0.1, r: inner + 1.2, k: 0.85 }, { x: 0, y: out, z: 0.05, r: 4.6, k: 0.75 }];

  const rooms: Room[] = [];
  if (b.level !== undefined) {
    const level = b.level;
    const z = level * storey;
    const last = level === floors - 1;
    const [a0, a1] = last ? whole : cut;
    const [r0, r1] = [inner + 0.3, out - 0.55];
    surf(m, { us: stops(a0, a1, 0.07), vs: [r0 - 0.1, r1 + 0.1], at: (a, r) => [...at(a, r), z + 0.03], from: (a, r) => [...at(a, r), z - 9], skin: FLOOR, measure: (a, r) => [a * r, r] });
    // a stair by either end of the cut, one in a small house; the rooms between them, and on the last floor over the gate
    const by = 3.2 / ((r0 + r1) / 2);
    const stairs = out > 12 ? [cut[0] + by, cut[1] - by] : [cut[0] + by];
    for (const [n, a] of stairs.entries()) {
      const [x, y] = at(a, (r0 + r1) / 2);
      turned(b, x, y, (a * 180) / Math.PI, () => layCore(b, { x0: -1.45, x1: 1.45, y0: -2.95, y1: 2.95, lifts: 0, stairs: 1, floors }, z, storey, level ? storey : 0, level, f.seed + n));
    }
    const runs: Array<[number, number]> = [[cut[0] + 2 * by, stairs[1] ? cut[1] - 2 * by : cut[1]]];
    if (last) runs.push([cut[1], cut[0] + TAU]);
    for (const [from, to] of runs) {
      const many = Math.max(1, Math.round(((to - from) * r0) / 5));
      const wide = (to - from) / many;
      for (let i = 0; i <= many; i++) {
        const side = from + i * wide;
        wall(b, { path: straight(at(side, r0 - 0.1), at(side, r1 + 0.1)), base: () => z, top: () => z + storey, thick: 0.16, step: 60, skin: PALE });
        if (i === many) break;
        const a = side + wide / 2;
        // the arc's own hollow is lost to a square room
        const w = Math.min(wide * r0 - 0.35, 2 * Math.sqrt(r1 * r1 - (r1 - 0.4) ** 2));
        const far = Math.sqrt(r1 * r1 - (w / 2) ** 2);
        rooms.push({ x: (Math.cos(a) * (r0 + far)) / 2, y: (Math.sin(a) * (r0 + far)) / 2, w, d: far - r0, turn: (a * 180) / Math.PI + 90, z: z + 0.04, laid: true });
      }
    }
  }
  return { trees, glows, rooms };
};

/** four rooms of glass, each under a sheet hung from its own ridge, their low ends together in the middle */
export const pinwheel: Raise = (b, { w, h }, roll) => {
  const m = b.solid;
  const [a, c] = [w * 0.03, w * 0.375];
  const rects: Array<[Rect, 0 | 1 | 2 | 3]> = [
    [{ x0: 0.1, x1: w / 2, y0: a, y1: c }, 3],
    [{ x0: -c, x1: -a, y0: 0.1, y1: w / 2 }, 0],
    [{ x0: -w / 2, x1: -0.1, y0: -c, y1: -a }, 1],
    [{ x0: a, x1: c, y0: -w / 2, y1: -0.1 }, 2],
  ];
  const rooms: Room[] = [];
  const glows: Glow[] = [];
  const shut = Math.floor(roll() * 4);
  for (const [i, [r, high]] of rects.entries()) {
    swept(b, r, 0, h * [1, 0.88, 0.96, 0.8][(i + shut) % 4], high, { walls: true, shut: i === shut || i === (shut + 2) % 4 ? (high + 1) % 4 : undefined });
    const [x, y] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
    rooms.push({ x, y, w: r.x1 - r.x0 - 1.7, d: r.y1 - r.y0 - 1.7, turn: 0, z: 0 });
    glows.push({ x, y, z: 0.06, r: w * 0.23, k: 0.8 });
  }
  // the ground they stand on together
  slab(m, straight4(-w * 0.12, -w * 0.12, w * 0.12, w * 0.12), [0, 0], 0.045, 0, PAVE, 4, 0.5);
  return { rooms, trees: [], glows };
};

/** a roof of slats between two piers, stalls and stools under it, and a small room of glass at the back */
export const slatted: Raise = (b, { w, d, h }, roll) => {
  const m = b.solid;
  slats(b, { x0: -w / 2, x1: w / 2, y0: -d / 2, y1: d / 2 }, 0, h, roll);
  const g: Rect = { x0: -w * 0.2, x1: w * 0.22, y0: -d / 2 + 1, y1: -d * 0.14 };
  if (0.1 < m.cut) {
    glaze(b, straight4(g.x0, g.y0, g.x1, g.y1), () => Math.min(3, h * 0.5), { base: 0.02, every: 1.8, step: 4 });
    if (3 < m.cut) slab(m, straight4(g.x0 - 0.2, g.y0 - 0.2, g.x1 + 0.2, g.y1 + 0.2), [(g.x0 + g.x1) / 2, (g.y0 + g.y1) / 2], Math.min(3.1, h * 0.5 + 0.1), 0.16, PALE, 60);
  }
  slab(m, straight4(-w / 2 + 0.6, -d / 2 + 0.6, w / 2 - 0.6, d / 2 - 0.6), [0, 0], 0.045, 0, { ...PAVE, rib: 0.9 }, 60, 0.6);
  for (let i = 0; i < Math.round(w / 2.6); i++) {
    const [x, y] = [between(roll, -w * 0.4, w * 0.4), between(roll, 0, d * 0.42)];
    block(m, x, y, 0.045, 0.5, 0.5, 0.46, STONE);
  }
  for (const k of [-0.26, 0.2]) {
    block(m, w * k, d * 0.1, 0.72, 2.4, 0.9, 0.06, PALE);
    for (const s of [-1, 1]) rod(m, [w * k + s, d * 0.1, 0.045], [w * k + s, d * 0.1, 0.72], 0.05, FRAME, 5);
  }
  return {
    trees: [],
    glows: [{ x: 0, y: d * 0.18, z: 0.06, r: w * 0.42, k: 1 }, { x: 0, y: -d * 0.3, z: 0.06, r: w * 0.24, k: 0.9 }],
    rooms: [{ x: (g.x0 + g.x1) / 2, y: (g.y0 + g.y1) / 2, w: g.x1 - g.x0 - 0.6, d: g.y1 - g.y0 - 0.6, turn: 0, z: 0 }, { x: 0, y: d * 0.18, w: w * 0.62, d: d * 0.42, turn: 0, z: 0.03, laid: true }],
  };
};

/** a house that is one roof: a point over the door, a long low side, an eye in the steep one */
export const plankHouse: Raise = (b, { w, d, h }, roll) => {
  planks(b, { x0: -w / 2, x1: w / 2, y0: -d / 2, y1: d / 2 }, 0, h, roll() > 0.5 ? 1 : -1, { walls: true });
  return { trees: [], glows: [{ x: 0, y: d / 2 + 0.8, z: 0.05, r: w * 0.4, k: 1.05 }], rooms: [{ x: 0, y: -0.4, w: w - 2.8, d: d - 2.4, turn: 0, z: 0 }] };
};
