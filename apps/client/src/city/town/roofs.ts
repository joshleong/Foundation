/**
 * Roofs, each a part by itself (2026-12-30, Josh, with nine pictures: "add these roofs and use these parts
 * interchangeably"). A roof is laid over a rectangle at any height, so what covers a pavilion on the ground is what
 * crowns a tower: sheets hung from a ridge, slats that curl up over their piers, a steep point of planks that runs out
 * low, gables in a row, a frame left open, a garden behind a wall. Metres in the building's own frame, its front to +y.
 */
import { block, clamp, glaze, lerp, MAT, rod, sheet, slab, Solid, stops, straight, surf, wall, type P2, type P3, type Site, type Skin } from "./kit";
import { between, FRAME, INSIDE, PALE, PAVE, pick, RIBBED, soft, STONE, straight4, type Roll, type Tree, type TreeKind } from "./pieces";

export interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
/** a side of a rectangle: 0 the front (+y), 1 the left, 2 the back, 3 the right. Walked so that its outside is out */
export const sideOf = ({ x0, x1, y0, y1 }: Rect, side: number): [P2, P2] => ([[[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]], [[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]]] as Array<[P2, P2]>)[side];
export const inset = (r: Rect, by: number): Rect => ({ x0: r.x0 + by, x1: r.x1 - by, y0: r.y0 + by, y1: r.y1 - by });
const mid = (r: Rect): P2 => [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
export const floor = (m: Solid, r: Rect, z: number, thick: number, skin: Skin) => slab(m, straight4(r.x0, r.y0, r.x1, r.y1), mid(r), z, thick, skin, 60);

/**
 * A thin sheet hung from a ridge that falls from `high`, the side its tall end is on, and turned up again at its
 * corners. `walls` puts it on glass with one side shut
 */
export function swept(b: Site, r: Rect, z: number, h: number, high: 0 | 1 | 2 | 3, o: { walls?: boolean; shut?: number } = {}) {
  const m = b.solid;
  if (z > m.cut - 0.3) return;
  const along = high % 2 === 1;
  const [a0, a1, c0, c1] = along ? [r.x0, r.x1, r.y0, r.y1] : [r.y0, r.y1, r.x0, r.x1];
  const up = high === 0 || high === 3;
  const lo = z + h * 0.5;
  const top = (x: number, y: number) => {
    const [p, q] = along ? [x, y] : [y, x];
    const t = clamp((p - a0) / (a1 - a0));
    const u = up ? t : 1 - t;
    const v = clamp(Math.abs((2 * (q - c0)) / (c1 - c0) - 1));
    return lo + h * 0.5 * (0.24 + 0.76 * u ** 1.25) * (1 - v) ** 1.75 + h * 0.26 * v * v * (2 * u - 1) ** 2;
  };
  const c = (c0 + c1) / 2;
  const [xs, ys] = [stops(r.x0, r.x1, 0.8, along ? [] : [c]), stops(r.y0, r.y1, 0.8, along ? [c] : [])];
  sheet(m, { xs, ys, top, thick: 0.24, skin: RIBBED(0.6), below: PALE, seams: along ? "y" : "x" });
  if (!o.walls) return;
  const g = inset(r, 0.55);
  const under = (x: number, y: number) => top(x, y) - 0.2;
  for (let s = 0; s < 4; s++) {
    const line = straight(...sideOf(g, s));
    if (s === o.shut) {
      // the one wall that is shut is of boards, set apart
      wall(b, { path: line, top: under, base: () => z, thick: 0.25, step: 0.9, skin: { mat: MAT.paper, tone: 0.9, rib: 0.3 }, inner: INSIDE });
      continue;
    }
    glaze(b, line, under, { base: z, every: 1.9, step: 0.95 });
    // one bay braced
    const [p, q] = [line.at(0.1), line.at(Math.min(line.len, 1.9))];
    if (under(...p) < m.cut) for (const [e, f] of [[p, q], [q, p]]) rod(m, [...e, z + 0.1], [...f, Math.min(under(...f), under(...e))], 0.03, FRAME, 4);
  }
}

/** a strip bent along x and z, `t` thick across it and `deep` up and down, standing at y */
function bent(m: Solid, pts: P2[], y: number, t: number, deep: number, skin: Skin) {
  for (let i = 1; i < pts.length; i++) {
    const [a, c] = [pts[i - 1], pts[i]];
    if (Math.max(a[1], c[1]) > m.cut) continue;
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const n: P2 = [-(c[1] - a[1]) / l, (c[0] - a[0]) / l];
    const at = (p: P2, k: number, e: number): P3 => [p[0] - n[0] * deep * e, y + k * t, p[1] - n[1] * deep * e];
    m.flat(at(a, -0.5, 0), at(c, -0.5, 0), at(c, 0.5, 0), at(a, 0.5, 0), [n[0], 0, n[1]], skin);
    for (const k of [-0.5, 0.5]) m.flat(at(a, k, 0), at(c, k, 0), at(c, k, 1), at(a, k, 1), [0, k * 2, 0], skin);
  }
}
const SLAT: Skin = { mat: MAT.paper, tone: 1.04 };
const PIER: Skin = { mat: MAT.stone, tone: 0.94 };
/** a roof of thin slats on battens, hung between piers and curled up over them */
export function slats(b: Site, r: Rect, z: number, h: number, roll: Roll) {
  const m = b.solid;
  if (z > m.cut - 0.3) return;
  const deck = z + h * 0.6;
  const deep = r.y1 - r.y0;
  const thick = Math.min(2.2, (r.x1 - r.x0) * 0.1);
  const turn = roll() > 0.5;
  const span = (a: number, c: number): P2 => (turn ? [r.y1 - deep * c, r.y1 - deep * a] : [r.y0 + deep * a, r.y0 + deep * c]);
  // a pier at either end, one of them pitched
  const [left, right] = [span(0.08, 0.5), span(0.42, 0.78)];
  const [xl, xr] = [r.x0 + 0.5, r.x1 - 0.5 - thick];
  const mids = (left[0] + left[1]) / 2;
  const reach = (left[1] - left[0]) / 2;
  const peak = (y: number) => z + h * (0.72 + 0.28 * (1 - Math.abs(y - mids) / reach));
  for (const [x, w] of [[xl, 0], [xl + thick, 0]]) wall(b, { path: x === xl ? straight([x, left[1]], [x, left[0]]) : straight([x + w, left[0]], [x + w, left[1]]), base: () => z, top: (_x, y) => peak(y), thick: 0.05, step: 60, skin: PIER });
  sheet(m, { xs: [xl, xl + thick], ys: stops(...left, 60, [mids]), top: (_x, y) => peak(y), under: (_x, y) => Math.max(z, peak(y) - 60), skin: PIER });
  const flat = z + h * 0.94;
  block(m, xr + thick / 2, (right[0] + right[1]) / 2, z, thick, right[1] - right[0], flat - z, PIER);
  const n = Math.round(deep / 0.42);
  const curl = 0.75;
  for (let i = 0; i <= n; i++) {
    const y = lerp(r.y0 + 0.06, r.y1 - 0.06, i / n);
    const pts: P2[] = [];
    // where there is a pier it goes up its face and lies on its head
    const arc = (x: number, s: 1 | -1): P2[] => Array.from({ length: 5 }, (_, k): P2 => [x + s * curl * (1 - Math.sin((k / 4) * (Math.PI / 2))), deck + curl * (1 - Math.cos((k / 4) * (Math.PI / 2)))]);
    if (y > left[0] && y < left[1]) pts.push([xl, peak(y) + 0.1], [xl + thick + 0.05, peak(y) + 0.1], ...arc(xl + thick + 0.05, 1).reverse());
    else pts.push([r.x0, deck]);
    if (y > right[0] && y < right[1]) pts.push(...arc(xr - 0.05, -1), [xr - 0.05, flat + 0.1], [xr + thick, flat + 0.1]);
    else pts.push([r.x1, deck]);
    bent(m, pts, y, 0.17, 0.2, SLAT);
  }
  const battens = Math.max(3, Math.round((r.x1 - r.x0) / 2.7));
  for (let i = 1; i < battens; i++) block(m, lerp(r.x0, r.x1, i / battens), (r.y0 + r.y1) / 2, deck - 0.34, 0.12, deep - 0.3, 0.16, PALE);
  // and a thin post where it reaches furthest from them
  for (const [x, y] of [[r.x0 + 1, turn ? r.y0 + 0.8 : r.y1 - 0.8], [r.x1 - 1, turn ? r.y1 - 0.8 : r.y0 + 0.8]]) rod(m, [x, y, z], [x, y, deck - 0.2], 0.08, FRAME, 6);
}

/** a steep point of planks over the front that sinks along its ridge, one side run out long and low, an eye lifted in the other */
export function planks(b: Site, r: Rect, z: number, h: number, hand: 1 | -1, o: { walls?: boolean } = {}) {
  const m = b.solid;
  if (z > m.cut - 0.3) return { eave: () => z };
  const w = r.x1 - r.x0;
  const cx = (r.x0 + r.x1) / 2;
  // worked out as if it always ran out to the right
  const X = (x: number) => cx + hand * (x - cx);
  const xr = r.x0 + w * 0.34;
  const low = z + h * 0.24;
  const ridge = (y: number) => z + h * (1 - 0.32 * clamp((r.y1 - y) / (r.y1 - r.y0)));
  const top0 = (x: number, y: number) => {
    const p = ridge(y);
    if (x < xr) return lerp(z + h * 0.14, p, clamp((x - r.x0) / (xr - r.x0)));
    const q = (x - xr) / (r.x1 - xr);
    const gentle = 0.3 * (1 - q);
    return low + (p - low) * (gentle + soft(1 - 2.5 * q - gentle, 0.05));
  };
  const top = (x: number, y: number) => top0(X(x), y);
  // the eye: a piece of the steep side cut on two lines and lifted at its foot
  const [ey, eh, ex0, ex1] = [lerp(r.y0, r.y1, 0.46), Math.min(2.6, (r.y1 - r.y0) * 0.2), r.x0 + w * 0.07, r.x0 + w * 0.255];
  const eye = (x: number, y: number) => {
    const t = clamp((ex1 - x) / (ex1 - ex0));
    return Math.min(eh * t - Math.abs(y - ey), x - ex0);
  };
  sheet(m, {
    xs: stops(r.x0, r.x1, 0.42, [X(xr), X(ex0), X(ex1)]), ys: stops(r.y0, r.y1, 0.7, [ey]), top, thick: 0.22,
    inside: (x, y) => -eye(X(x), y), skin: RIBBED(0.34), below: PALE, seams: "x",
  });
  const lid = (u: number, v: number): P3 => {
    const x = lerp(ex1, ex0 - 0.35, v);
    const y = ey + u * eh * v;
    const on = top0(Math.max(r.x0, x), y);
    const free = top0(ex1, ey) - (ex1 - x) * 0.34;
    return [X(x), y, lerp(free, on, Math.abs(u) ** 2.4)];
  };
  surf(m, { us: stops(-1, 1, 0.2), vs: [0.03, 0.25, 0.5, 0.75, 1], at: lid, from: () => [X(xr), ey, z - 8], thick: 0.14, skin: RIBBED(0.34), below: PALE, measure: (u, v) => [u * eh, v * 3], ends: { v: true } });
  const sill = straight(hand > 0 ? [X(ex0), ey + eh] : [X(ex0), ey - eh], hand > 0 ? [X(ex0), ey - eh] : [X(ex0), ey + eh]);
  glaze(b, sill, (_x, y) => lid((y - ey) / eh, 1)[2] - 0.1, { base: top0(ex0, ey), every: 0.9, step: 0.45 });
  if (o.walls) {
    const g = inset(r, 0.5);
    const under = (x: number, y: number) => top(x, clamp(y, r.y0 + 0.01, r.y1 - 0.01)) - 0.18;
    glaze(b, straight([g.x1, g.y1 - 0.5], [g.x0, g.y1 - 0.5]), under, { base: z, every: 1.5, step: 0.5, mid: z + 2.6 });
    // two struts lean out to the point of it
    for (const k of [-1, 1]) rod(m, [X(xr) + k * w * 0.11, g.y1 - 0.4, z], [X(xr), r.y1 - 0.12, ridge(r.y1) - 0.5], 0.09, FRAME, 6);
    wall(b, { path: straight([g.x0, g.y0], [g.x1, g.y0]), top: under, base: () => z, step: 0.6, open: [{ s: (g.x1 - g.x0) * 0.4, w: 1.4, z: z + 1, h: 1.2 }], skin: PALE });
    for (const s of [1, 3]) wall(b, { path: straight(...sideOf({ ...g, y1: g.y1 - 0.5 }, s)), top: under, base: () => z, step: 2, open: X(sideOf(g, s)[0][0]) > cx ? [0.3, 0.7].map((f) => ({ s: (g.y1 - 0.5 - g.y0) * f, w: 1.5, z: z + 0.7, h: 0.8 })) : [], skin: PALE });
  }
  return { eave: (x: number) => top(x, r.y1) };
}

/** gables in a row between two walls, each a step higher than the last, one side of each a curve */
export function gables(b: Site, r: Rect, z: number, h: number, hand: 1 | -1, roll: Roll) {
  const m = b.solid;
  if (z > m.cut - 0.3) return;
  const w = r.x1 - r.x0;
  const cuts = [0, between(roll, 0.26, 0.36), between(roll, 0.62, 0.72), 1];
  for (let i = 0; i < 3; i++) {
    const [a, c] = hand > 0 ? [r.x0 + w * cuts[i], r.x0 + w * cuts[i + 1]] : [r.x1 - w * cuts[i + 1], r.x1 - w * cuts[i]];
    const tall = h * [0.52, 0.76, 1][i];
    const p = lerp(a, c, hand > 0 ? 0.4 : 0.6);
    const top = (x: number) => z + 0.15 + tall * (x < p === hand > 0 ? clamp(1 - Math.abs(x - p) / Math.abs((hand > 0 ? a : c) - p)) : (1 - clamp(Math.abs(x - p) / Math.abs((hand > 0 ? c : a) - p))) ** 1.7);
    sheet(m, { xs: stops(a, c, 0.45, [p]), ys: stops(r.y0 + 0.1, r.y1 - 0.1, 3), top, thick: 0.2, skin: RIBBED(0.5), seams: "y" });
    for (const s of [0, 2]) {
      const y = s ? r.y0 + 0.4 : r.y1 - 0.4;
      const line = s ? straight([a, y], [c, y]) : straight([c, y], [a, y]);
      if (i === 1) wall(b, { path: line, base: () => z, top, step: 0.6, thick: 0.25, skin: PALE });
      else glaze(b, line, top, { base: z, every: 1.4, step: 0.7 });
    }
  }
}

/** a low wall round a roof */
export function parapet(b: Site, r: Rect, z: number, h: number, skin: Skin = PALE, thick = 0.24) {
  if (z + 0.1 < b.solid.cut) wall(b, { path: straight4(r.x0, r.y0, r.x1, r.y1), base: () => z - 0.05, top: () => z + h, thick, step: 60, skin });
}
/** trees and a bench or two on a roof, clear of what stands on it */
export function planted(b: Site, r: Rect, z: number, clear: Rect[], roll: Roll, h: [number, number] = [2.6, 4.4], every = 3.4): Tree[] {
  const out: Tree[] = [];
  if (z > b.solid.cut - 0.3) return out;
  const free = (x: number, y: number, by: number) => !clear.some((c) => x > c.x0 - by && x < c.x1 + by && y > c.y0 - by && y < c.y1 + by);
  for (let x = r.x0 + 1.6; x < r.x1 - 1.2; x += every)
    for (let y = r.y0 + 1.6; y < r.y1 - 1.2; y += every) {
      const [px, py] = [x + between(roll, -0.5, 0.5), y + between(roll, -0.5, 0.5)];
      const some = roll();
      if (!free(px, py, 1)) continue;
      if (some > 0.42) {
        block(b.solid, px, py, z, 1.5, 1.5, 0.45, PALE);
        out.push({ x: px, y: py, z: z + 0.4, h: between(roll, ...h), kind: pick(roll, ["leaf", "cloud", "leaf", "shrub"] satisfies TreeKind[]) });
      } else if (some > 0.24) block(b.solid, px, py, z, 1.9, 0.5, 0.44, PALE);
    }
  return out;
}
/** the head of a lift and of the stair beside it, where they come out on a roof */
export function liftHead(b: Site, c: Rect, lifts: number, stairs: number, z: number, stairW: number) {
  const m = b.solid;
  if (z > m.cut - 0.3) return;
  if (stairs) {
    const x = c.x0 + stairW / 2;
    block(m, x, (c.y0 + c.y1) / 2, z, stairW, c.y1 - c.y0, 2.5, STONE);
    block(m, x + 0.55, c.y1 + 0.02, z, 1, 0.06, 2.1, { mat: MAT.dark });
  }
  if (lifts) {
    const [x0, x1] = [c.x0 + stairW, c.x0 + stairW + (c.x1 - c.x0 - stairs * stairW)];
    block(m, (x0 + x1) / 2, c.y0 + 1.15, z, x1 - x0, 2.3, 3, STONE);
    block(m, (x0 + x1) / 2, c.y0 + 1.15, z + 3, x1 - x0 - 0.5, 1.8, 0.12, { mat: MAT.metal });
  }
}
/** a frame that goes on past the last floor with nothing in it: posts, rails, and beams over the whole of the head */
export function openHead(b: Site, r: Rect, z: number, h: number, bay: number, t: number, deep: number) {
  const m = b.solid;
  if (z > m.cut - 0.3) return;
  const [w, d] = [r.x1 - r.x0, r.y1 - r.y0];
  const [nx, ny] = [Math.max(2, Math.round(w / bay)), Math.max(2, Math.round(d / bay))];
  for (let i = 0; i <= nx; i++) {
    const x = lerp(r.x0 + t / 2, r.x1 - t / 2, i / nx);
    for (const y of [r.y0 + deep / 2, r.y1 - deep / 2]) block(m, x, y, z, t, deep, h, PALE);
    block(m, x, (r.y0 + r.y1) / 2, z + h - t, t, d, t, PALE);
  }
  for (let j = 0; j <= ny; j++) {
    const y = lerp(r.y0 + t / 2, r.y1 - t / 2, j / ny);
    for (const x of [r.x0 + deep / 2, r.x1 - deep / 2]) block(m, x, y, z, deep, t, h, PALE);
    block(m, (r.x0 + r.x1) / 2, y, z + h - t, w, t, t, PALE);
  }
  const rails = Math.max(1, Math.round(h / bay));
  for (let k = 1; k < rails; k++) for (let s = 0; s < 4; s++) {
    const [p, q] = sideOf(r, s);
    const g = s % 2 ? [deep, d] : [w, deep];
    const at: P2 = [(p[0] + q[0]) / 2 + (s === 1 ? deep / 2 : s === 3 ? -deep / 2 : 0), (p[1] + q[1]) / 2 + (s === 0 ? -deep / 2 : s === 2 ? deep / 2 : 0)];
    block(m, at[0], at[1], z + (h * k) / rails, g[0], g[1], t, PALE);
  }
}
/** a room of sky behind high walls */
export function walled(b: Site, r: Rect, z: number, h: number, skin: Skin) {
  if (z > b.solid.cut - 0.3) return;
  parapet(b, r, z, h, skin, 0.4);
  floor(b.solid, inset(r, 0.4), z + 0.04, 0, PAVE);
}
