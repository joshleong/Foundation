/**
 * A building of storeys, raised from what it is made of (packages/protocol/src/townstoreys.ts): its volumes floor by
 * floor, its skin on every side of them, its base, its crown, and its way up inside and, where it is of that kind,
 * outside. Every part takes a rectangle and two heights, so any goes with any other.
 */
import { insetOf, roomsOn, stackOf, STAIR_W, stairFor, STEPS_D, STOREY, type TownStack, type TownVolume } from "@foundation/protocol";
import { layCore } from "./core";
import { block, ease, glaze, lerp, MAT, rod, stops, straight, surf, wall, type Opening, type P2, type P3, type Site, type Skin } from "./kit";
import { between, FLOOR, FRAME, INSIDE, PALE, PAVE, pick, STONE, storey, straight4, type Glow, type Raise, type Roll, type Room, type Tree } from "./pieces";
import { floor, gables, inset, liftHead, openHead, parapet, planks, planted, sideOf, slats, swept, walled, type Rect } from "./roofs";

const LIGHTER: Skin = { mat: MAT.paper, tone: 0.99 };
const JOINT: Skin = { mat: MAT.stone, tone: 0.72 };
const BAY = 1.8;
const BAR = 0.3;
const DEEP = 0.8;

type Heights = { z0: number; z1: number; floors: number[] };

/** posts and rails as deep as an arm, a square between them, and glass behind */
function frameSkin(b: Site, r: Rect, side: number, { z0, z1, floors }: Heights, foot: boolean) {
  const m = b.solid;
  const [p] = sideOf(r, side);
  const across = side % 2 === 0;
  const len = across ? r.x1 - r.x0 : r.y1 - r.y0;
  const inward = side === 0 || side === 3 ? -1 : 1;
  const n = Math.max(2, Math.round(len / BAY));
  const put = (s: number, z: number, w: number, h: number) => {
    const at = across ? [lerp(r.x0, r.x1, s / len), p[1] + (inward * DEEP) / 2] : [p[0] + (inward * DEEP) / 2, lerp(r.y0, r.y1, s / len)];
    block(m, at[0], at[1], z, across ? w : DEEP, across ? DEEP : w, h, PALE);
  };
  for (let i = 0; i <= n; i++) {
    const s = lerp(BAR / 2, len - BAR / 2, i / n);
    // on the ground every third comes down, for posts
    const from = foot && i % 3 && i !== n ? floors[1] - BAR : z0;
    put(s, from, BAR, z1 - from);
  }
  for (let k = 0; k < floors.length - 1; k++) {
    const [a, c] = [floors[k], floors[k + 1]];
    put(len / 2, c - BAR, len, BAR);
    if (foot && !k) continue;
    put(len / 2, (a + c) / 2 - BAR / 2, len, BAR);
    if (a + 0.3 < m.cut) pane(b, r, side, DEEP + 0.04, a, Math.min(m.cut, c - 0.1));
  }
}
/** a storey of glass in one piece */
function pane(b: Site, r: Rect, side: number, back: number, z0: number, z1: number) {
  if (z1 <= z0) return;
  const [p, q] = sideOf(inset(r, back), side);
  const n: P3 = side === 0 ? [0, 1, 0] : side === 1 ? [-1, 0, 0] : side === 2 ? [0, -1, 0] : [1, 0, 0];
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
  b.glass.quad({ p: [...p, z0], n, u: 0, v: 0 }, { p: [...q, z0], n, u: l, v: 0 }, { p: [...q, z1], n, u: l, v: 1 }, { p: [...p, z1], n, u: 0, v: 1 }, { mat: MAT.dark });
}

/** how the windows of a wall are laid out */
type Pattern = "slots" | "bands" | "few" | "none";
function wallSkin(b: Site, r: Rect, side: number, { z0, z1, floors }: Heights, skin: Skin, how: Pattern, roll: Roll, door: boolean) {
  const line = straight(...sideOf(r, side));
  const open: Opening[] = [];
  for (let k = 0; k < floors.length - 1; k++) {
    const [a, c] = [floors[k], floors[k + 1]];
    const ground = a < 0.1;
    if (how === "slots") for (let s = 2.1; s < line.len - 1.6; s += 2.4) (ground && door) || open.push({ s, w: 0.72, z: a + 0.75, h: c - a - 1.35 });
    if (how === "bands" && line.len > 5) open.push({ s: line.len / 2, w: line.len - 2.4, z: a + 1, h: (c - a) * 0.4 });
    if (how === "few") for (let s = between(roll, 2, 4); s < line.len - 2.4; s += between(roll, 4.2, 7.4)) (ground && Math.abs(s - line.len / 2) < 4) || (roll() > 0.3 && open.push({ s, w: pick(roll, [1.1, 2.3, 1.1, 0.7]), z: a + 0.9, h: Math.min(c - a - 1.4, pick(roll, [1.5, 2, 1.5])) }));
  }
  if (door) {
    const w = Math.min(5.6, line.len * 0.4);
    for (let i = open.length - 1; i >= 0; i--) if (open[i].z < 3 && Math.abs(open[i].s - line.len / 2) < w / 2 + open[i].w / 2 + 0.4) open.splice(i, 1);
    open.push({ s: line.len / 2, w, z: 0.02, h: Math.min(3.1, floors[1] - 0.7) });
  }
  wall(b, { path: line, base: () => z0, top: () => z1, thick: 0.4, step: 60, open, skin, inner: PALE });
  // the joints of its panels, floor by floor
  if (skin.rib) for (const z of floors.slice(1, -1)) {
    if (z > b.solid.cut - 0.3) break;
    const [p, q] = sideOf(r, side);
    const [w, d] = [Math.abs(q[0] - p[0]) + 0.02, Math.abs(q[1] - p[1]) + 0.02];
    for (const [s0, s1] of clearOf(line.len, open, z)) {
      const [c0, c1] = [line.at(s0), line.at(s1)];
      block(b.solid, (c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2, z, w > d ? s1 - s0 : 0.03, w > d ? 0.03 : s1 - s0, 0.045, JOINT);
    }
  }
}
/** the lengths of a wall no opening crosses at a height */
function clearOf(len: number, open: readonly Opening[], z: number): P2[] {
  const at = open.filter((o) => o.z < z + 0.05 && o.z + o.h > z - 0.05).sort((a, b) => a.s - b.s);
  const out: P2[] = [];
  let from = 0;
  for (const o of at) {
    if (o.s - o.w / 2 > from + 0.05) out.push([from, o.s - o.w / 2]);
    from = Math.max(from, o.s + o.w / 2);
  }
  if (len > from + 0.05) out.push([from, len]);
  return out;
}

// ---------- outside ----------

/** a flight as long as the face is wide, up it storey over storey behind a high parapet, each begun where the last one was */
function ramps(b: Site, s: TownStack, v: TownVolume, seed: number) {
  const m = b.solid;
  const wide = 2;
  const [y0, y1] = [v.y1, v.y1 + wide];
  const [xa, xb] = s.hand > 0 ? [v.x0, v.x1] : [v.x1, v.x0];
  const k = s.hand;
  const goes = Math.max(2, Math.min(s.floors - 2, 5 + (seed % 3)));
  const band = (a: P2, c: P2, y: number, n: number, from: number, to: number, skin = STONE) => {
    if (Math.min(a[1], c[1]) + from > m.cut) return;
    const hi = (p: P2) => Math.min(m.cut, p[1] + to);
    m.flat([a[0], y, a[1] + from], [c[0], y, c[1] + from], [c[0], y, hi(c)], [a[0], y, hi(a)], [0, n, 0], skin);
  };
  for (let f = 0; f < goes; f++) {
    const [za, zb] = [f ? s.ground + (f - 1) * STOREY : 0, s.ground + f * STOREY];
    if (za > m.cut) break;
    // cut, a flight ends where it goes up through that
    const t = Math.min(1, (m.cut - za) / (zb - za));
    const [a, c]: [P2, P2] = [[xa, za], [lerp(xa, xb, t), lerp(za, zb, t)]];
    const low = f ? -0.45 : 0;
    band(a, c, y1, 1, low, 1.15);
    band(a, c, y1 - 0.22, -1, 0, 1.15);
    const rise: P3 = [((za - zb) / (xb - xa)) * k * k, 0, 1];
    const cap = (y: number, w: number, up: number, skin: Skin) => zb + up < m.cut && m.flat([xa, y, za + up], [xb, y, zb + up], [xb, y + w, zb + up], [xa, y + w, za + up], rise, skin);
    cap(y1 - 0.22, 0.22, 1.15, PALE);
    if (f) cap(y0, wide, low, STONE);
    // the steps in it
    const st = stairFor(zb - za);
    for (let i = 0; i < st.risers; i++) block(m, lerp(xa, xb, (i + 0.5) / st.risers), (y0 + y1) / 2, za + (zb - za) * (i / st.risers) - 0.3, Math.abs(xb - xa) / st.risers, wide - 0.3, 0.3 + st.rise * 0.5, i % 2 ? PALE : STONE);
    // at its foot and its head a landing round the corner of the building, with a door in
    const land = (x: number, out: number, z: number, door: boolean) => {
      if (z < 0.1 || z > m.cut) return;
      const [x0, x1] = [Math.min(x, x + out * 2), Math.max(x, x + out * 2)];
      const back = y0 - 3.2;
      block(m, (x0 + x1) / 2, (back + y1) / 2, z - 0.45, x1 - x0, y1 - back, 0.45, STONE);
      const wallAt = (cx: number, cy: number, w: number, d: number) => block(m, cx, cy, z, w, d, 1.15, STONE);
      wallAt((x0 + x1) / 2, y1 - 0.11, x1 - x0, 0.22);
      wallAt(x + out * 1.89, (back + y1) / 2, 0.22, y1 - back);
      wallAt((x0 + x1) / 2, back + 0.11, x1 - x0, 0.22);
      if (door) block(m, x + out * 0.02, y0 - 1.7, z, 0.06, 1.1, 2.15, { mat: MAT.dark });
    };
    land(xa, -k, za, true);
    land(xb, k, zb, true);
  }
}

/** down from a door in the wall, over nothing, in the hollow of one folded sheet */
function foldedStair(b: Site, s: TownStack, v: TownVolume, z: number) {
  const m = b.solid;
  const k = s.hand;
  const st = stairFor(z / 2);
  const steps = st.risers * 2;
  const y0 = v.y1;
  const wide = 1.7;
  const xa = (k > 0 ? v.x0 : v.x1) + k * (v.x1 - v.x0) * 0.2;
  const run = steps * st.tread + 1.3;
  const xb = xa + k * (1.4 + run);
  const down = (t: number) => z * (1 - t);
  // the landing before the door
  block(m, xa, y0 + wide / 2, z - 0.24, 2.8, wide, 0.24, PALE);
  block(m, xa, y0 + 0.02, z, 1.1, 0.08, 2.2, { mat: MAT.dark });
  const from = xa + k * 1.4;
  for (let i = 0; i < steps; i++) {
    // a level piece half way, to rest on
    const x = from + k * (st.tread * (i + 0.5) + (i >= steps / 2 ? 1.3 : 0));
    block(m, x, y0 + wide / 2, z - st.rise * (i + 1) - 0.16, st.tread, wide - 0.1, 0.16, i % 2 ? PALE : LIGHTER);
  }
  block(m, from + k * (st.tread * (steps / 2) + 0.65), y0 + wide / 2, z / 2 - 0.2, 1.3, wide - 0.1, 0.2, PALE);
  // the sheet: it leaves the wall under the steps, rounds, and stands up before them to a point
  const at = (t: number, q: number): P3 => {
    const low = down(t) - 0.55;
    const edge = down(t) + 0.35 + 3.4 * Math.max(0, t < 0.42 ? (t - 0.12) / 0.3 : (1 - t) / 0.58) * (t < 0.12 ? 0 : 1);
    const r = 0.7;
    const x = lerp(from, xb, t);
    if (q < 1) return [x, y0 + 0.06 + q * (wide + 0.2 - r), Math.max(0.03, low)];
    if (q < 2) {
      const a = ((q - 1) * Math.PI) / 2;
      return [x, y0 + 0.26 + wide - r + Math.sin(a) * r, Math.max(0.03, low + r * (1 - Math.cos(a)))];
    }
    return [x, y0 + 0.26 + wide + (q - 2) * 0.5, lerp(Math.max(0.03, low + r), Math.max(0.5, edge), q - 2)];
  };
  surf(m, { us: stops(0, 1, 0.05, [0.12, 0.42]), vs: [0, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.5, 3], at, from: (t) => [lerp(from, xb, t), y0 + 0.9, down(t) + 2], thick: 0.14, skin: LIGHTER, below: LIGHTER, ends: { u: true, v: true }, measure: (t, q) => [t * run, q] });
  // the rail along the wall's side, and at its foot
  for (let i = 0; i <= 14; i++) rod(m, [lerp(from, xb, i / 14), y0 + 0.14, down(i / 14)], [lerp(from, xb, i / 14), y0 + 0.14, down(i / 14) + 1], 0.018, FRAME, 3);
  rod(m, [from, y0 + 0.14, z + 1], [xb, y0 + 0.14, 1], 0.028, FRAME, 4);
  for (const x of [-1.3, 1.3]) rod(m, [xa + x, y0 + wide - 0.08, z], [xa + x, y0 + wide - 0.08, z + 1], 0.02, FRAME, 4);
  rod(m, [xa - 1.3, y0 + wide - 0.08, z + 1], [xa + 1.3, y0 + wide - 0.08, z + 1], 0.028, FRAME, 4);
  block(m, lerp(from, xb, 0.8), y0 + wide / 2, 0, 0.5, 0.7, Math.max(0.2, down(0.8) - 0.6), STONE);
}

/** a street of glass on thin legs that goes round the foot of a building and up into the room of air through it */
function gallery(b: Site, s: TownStack, hole: Rect, deep: number) {
  const m = b.solid;
  const k = s.hand;
  const foot = s.volumes[0];
  const W = 1.55;
  const tall = 2.9;
  const zh = s.ground;
  const [ya, yb] = [foot.y1 + 2.1, foot.y1 + deep - 1.9];
  const xo = k > 0 ? foot.x0 - 3.6 : foot.x1 + 3.6;
  const xh = lerp(k > 0 ? hole.x0 : hole.x1, k > 0 ? hole.x1 : hole.x0, 0.34);
  const up = 0.7;
  // from the back of it round the end, along the front, and in
  const line: P3[] = [[xo, foot.y0 + 1.8, up], [xo, yb, up], [lerp(xo, xh, 0.35), yb, up], [xh, yb, lerp(up, zh, 0.72)], [xh, ya - 2.4, zh]];
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1], line[i]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [u, v] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    // each piece runs on into the corner
    const a: P3 = [p[0] - u * (i > 1 ? W : 0), p[1] - v * (i > 1 ? W : 0), p[2]];
    const e: P3 = [q[0] + u * (i < line.length - 1 ? W : 0), q[1] + v * (i < line.length - 1 ? W : 0), q[2]];
    const n: P2 = [-v, u];
    const rise = (q[2] - p[2]) / l;
    const g = (o: P3, side: number, z: number): P3 => [o[0] + n[0] * W * side, o[1] + n[1] * W * side, o[2] + z];
    const slab = (z: number, t: number, skin: Skin) => {
      if (Math.max(a[2], e[2]) + z > m.cut) return;
      m.flat(g(a, -1, z), g(e, -1, z), g(e, 1, z), g(a, 1, z), [-u * rise, -v * rise, 1], skin);
      m.flat(g(a, -1, z - t), g(e, -1, z - t), g(e, 1, z - t), g(a, 1, z - t), [u * rise, v * rise, -1], skin);
      for (const w of [-1, 1]) m.flat(g(a, w, z - t), g(e, w, z - t), g(e, w, z), g(a, w, z), [n[0] * w, n[1] * w, 0], skin);
      for (const [o, d] of [[a, -1], [e, 1]] as const) m.flat(g(o, -1, z - t), g(o, 1, z - t), g(o, 1, z), g(o, -1, z), [u * d, v * d, 0], skin);
    };
    slab(0, 0.24, PALE);
    slab(tall, 0.26, LIGHTER);
    const bays = Math.max(1, Math.round(l / 2.5));
    for (const w of [-0.93, 0.93]) {
      const on = (t: number, z: number): P3 => {
        const o: P3 = [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
        return g(o, w, z);
      };
      for (let j = 0; j <= bays; j++) {
        const t = j / bays;
        rod(m, on(t, 0), on(t, tall - 0.2), 0.045, FRAME, 4);
        // where it climbs it is braced like a bridge
        if (j < bays && rise) rod(m, on(t, 0.05), on((j + 1) / bays, tall - 0.25), 0.03, FRAME, 4);
        const o = on(t, -0.2);
        if (j < bays && o[2] > 0.3) rod(m, [o[0], o[1], 0], o, 0.06, FRAME, 5);
      }
      if (Math.max(p[2], q[2]) + tall < m.cut) {
        const [c0, c1, c2, c3] = [on(0, 0.05), on(1, 0.05), on(1, tall - 0.26), on(0, tall - 0.26)];
        const nn: P3 = [n[0] * w, n[1] * w, 0];
        b.glass.quad({ p: c0, n: nn, u: 0, v: 0 }, { p: c1, n: nn, u: l, v: 0 }, { p: c2, n: nn, u: l, v: 1 }, { p: c3, n: nn, u: 0, v: 1 }, { mat: MAT.dark });
      }
    }
    // a way that climbs is a stair, not a slope
    if (rise) {
      const st = Math.ceil(Math.abs(q[2] - p[2]) / 0.17);
      for (let j = 0; j < st; j++) {
        const t = (j + 0.5) / st;
        const o: P3 = [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
        block(m, o[0], o[1], o[2] - 0.05, Math.abs(u) > 0.5 ? l / st : W * 1.7, Math.abs(u) > 0.5 ? W * 1.7 : l / st, 0.14, j % 2 ? PALE : STONE);
      }
    }
  }
  // the way up to it from the street
  const [x, y] = [lerp(xo, xh, 0.18), yb + W];
  for (let i = 0; i < 4; i++) block(m, x, y + 0.2 + i * 0.32, 0, 2.4, 0.32, up - (i + 1) * 0.17, PALE);
}

/** broad steps and platforms heaped up to a building, their edges shifted one against the next: one sits on them */
function heaped(b: Site, r: Rect, high: number, roll: Roll, rows = Math.max(3, Math.round((r.y1 - r.y0) / 1.15))) {
  const m = b.solid;
  const deep = (r.y1 - r.y0) / rows;
  for (let j = 0; j < rows; j++) {
    const y = r.y0 + deep * (j + 0.5);
    const z = high * (1 - (j + 0.6) / (rows + 0.3));
    for (let x = r.x0; x < r.x1 - 0.4; ) {
      const w = Math.min(r.x1 - x, between(roll, 2.2, 5.6));
      const h = Math.max(0.17, z + pick(roll, [0, 0, 0.17, -0.17, 0.34]) * Math.min(1, high));
      const out = between(roll, 0, 0.5);
      block(m, x + w / 2, y + out / 2, 0, w, deep + out, h, roll() > 0.8 ? { mat: MAT.pave } : PALE);
      x += w;
    }
  }
}

/** the long front of a house whose wall was slit and bent outward, so that one looks in at its floors */
function slitWall(b: Site, s: TownStack, v: TownVolume, skin: Skin) {
  const m = b.solid;
  const k = s.hand;
  const [a, e] = k > 0 ? [v.x0, v.x1] : [v.x1, v.x0];
  const long = Math.abs(e - a);
  const at = (t: number) => a + (e - a) * t;
  const [t0, t1, t2] = [0.26, 0.4, 0.74];
  const foot = Math.min(2.6, s.roof * 0.2);
  const top = s.roof + 0.5;
  // before the slit it is a wall like the other; past it, it stands off by as much as it is high there
  const line = (p: number, q: number) => (k > 0 ? straight([at(q), v.y1], [at(p), v.y1]) : straight([at(p), v.y1], [at(q), v.y1]));
  wall(b, { path: line(0, t0), base: () => 0, top: () => top, thick: 0.4, step: 60, skin });
  wall(b, { path: line(t0, t2), base: () => 0, top: () => foot, thick: 0.4, step: 60, skin });
  const door = { s: k > 0 ? long * (1 - t2) * 0.5 : long * (1 - t2) * 0.5, w: 1.3, z: 0.02, h: 2.3 };
  wall(b, { path: line(t2, 1), base: () => 0, top: () => top, thick: 0.4, step: 60, open: [door], skin });
  const out = (t: number, z: number) => 2.2 * (1 - ease(t1, t2, t)) * ease(foot, foot + (top - foot) * 0.8, z);
  const zs = stops(foot, Math.min(top, m.cut), 0.9);
  if (zs.length > 1 && m.cut > foot + 0.5)
    surf(m, { us: stops(t1, t2, 0.03), vs: zs, at: (t, z) => [at(t), v.y1 - 0.02 + out(t, z), z], from: (t, z) => [at(t), v.y1 - 40, z], thick: 0.36, skin, below: PALE, ends: { u: true, v: true }, measure: (t, z) => [t * long, z] });
  // behind the slit: glass, floor after floor
  pane(b, { x0: Math.min(at(t0), at(t2)), x1: Math.max(at(t0), at(t2)), y0: v.y0, y1: v.y1 }, 0, 0.7, foot, Math.min(m.cut, s.roof));
  for (let f = 1; f < s.floors; f++) block(m, (at(t0) + at(t2)) / 2, v.y1 - 0.5, levelAtOf(s, f) - 0.24, long * (t2 - t0), 0.7, 0.24, PALE);
}
const levelAtOf = (s: TownStack, f: number) => (f ? s.ground + (f - 1) * STOREY : 0);

// ---------- the whole of it ----------

export const stack: Raise = (b, form, roll) => {
  const m = b.solid;
  const s = stackOf(form)!;
  const { make, volumes } = s;
  const at = (f: number) => levelAtOf(s, f);
  const trees: Tree[] = [];
  const glows: Glow[] = [];
  const skin: Skin = make.skin === "panel" ? { mat: MAT.paper, rib: 1.2, tone: 0.98 } : STONE;
  const how: Pattern[] = make.skin === "panel" ? pick(roll, [["slots", "none"], ["bands", "bands"], ["slots", "slots"]] as Pattern[][]) : ["few", "few"];
  const doorZ = s.climb === "fold" ? 2 : 0;

  for (const v of volumes) {
    const floors = Array.from({ length: v.to - v.from + 1 }, (_, i) => at(v.from + i));
    const h: Heights = { z0: floors[0], z1: floors[floors.length - 1], floors };
    if (h.z0 >= m.cut - 0.1) continue;
    const ground = v.from === 0;
    const [w, d] = [v.x1 - v.x0, v.y1 - v.y0];
    // what stands under it, or over it: its floor and its roof show where it reaches past them
    const under = volumes.filter((o) => o.to === v.from && o.x1 > v.x0 && o.x0 < v.x1 && o.y1 > v.y0 && o.y0 < v.y1);
    if (!ground && (under.length !== 1 || under[0].x0 > v.x0 + 0.1 || under[0].x1 < v.x1 - 0.1)) m.flat([v.x0, v.y0, h.z0], [v.x1, v.y0, h.z0], [v.x1, v.y1, h.z0], [v.x0, v.y1, h.z0], [0, 0, -1], INSIDE);
    if (h.z1 < m.cut) floor(m, v, h.z1, 0.02, PAVE);
    if (s.body === "split") {
      slitWall(b, s, v, skin);
      wallSkin(b, v, 2, h, skin, "few", roll, false);
      for (const side of [1, 3]) for (let f = 0; f < s.floors; f++) glaze(b, straight(...sideOf(inset(v, 0.4), side)), () => at(f + 1) - 0.2, { base: at(f), every: 1.3, step: 3 });
      for (const x of [v.x0 + 0.55, v.x1 - 0.55]) for (const f of floors.slice(1, -1)) block(m, x, (v.y0 + v.y1) / 2, f - 0.24, 1, d - 0.8, 0.24, PALE);
    } else if (make.skin === "glass") {
      for (let i = 0; i < floors.length - 1; i++) {
        const back = ground && !i ? (make.base === "posts" ? 2.2 : 1.4) : 1.05;
        storey(b, straight4(v.x0, v.y0, v.x1, v.y1), straight4(v.x0 + back, v.y0 + back, v.x1 - back, v.y1 - back), [(v.x0 + v.x1) / 2, (v.y0 + v.y1) / 2], floors[i], floors[i + 1] - floors[i], 2.1, 6);
      }
      for (let side = 0; side < 4; side++) {
        const line = straight(...sideOf(inset(v, 0.28), side));
        const k = Math.max(2, Math.round(line.len / 3.6));
        for (let i = 0; i < k; i++) block(m, ...line.at((line.len * i) / k), h.z0, 0.3, 0.3, h.z1 - h.z0 - 0.2, PALE);
        // a rail to every balcony
        for (const f of floors.slice(ground ? 1 : 0, -1)) rod(m, [...line.at(0), f + 1], [...line.at(line.len), f + 1], 0.03, FRAME, 4);
      }
    } else for (let side = 0; side < 4; side++) {
      // the short ends of a plate are shut, but for the one that is seen into
      const end = side % 2 ? d < w * 0.72 : w < d * 0.72;
      const blind = end && make.skin === "frame" && (side === (s.hand > 0 ? 1 : 3) || (s.body === "twin" && side === 0));
      if (make.skin === "frame" && !blind) frameSkin(b, v, side, h, ground && make.base === "posts");
      else wallSkin(b, v, side, h, skin, blind ? "none" : how[end ? 1 : 0], roll, ground && side === 0 && !blind);
    }
    if (ground && make.base === "posts" && make.skin !== "glass") {
      // a room of glass set back behind the posts
      const back = make.skin === "frame" ? 2.2 : 0;
      if (back) glaze(b, straight4(v.x0 + back, v.y0 + back, v.x1 - back, v.y1 - back), () => floors[1] - 0.3, { base: 0.02, every: 2.4, step: 6 });
    }
    // floors one sees at the glass
    if (make.skin === "frame") for (const f of floors.slice(1, -1)) if (f < m.cut) floor(m, inset(v, DEEP), f, 0.3, STONE);
    // where a lower part ends, what it leaves is a garden
    const above = volumes.filter((o) => o.from === v.to && o.x1 > v.x0 && o.x0 < v.x1 && o.y1 > v.y0 && o.y0 < v.y1);
    const last = !above.length;
    const open: Rect | null = above.length && (above[0].x1 < v.x1 - 2 || above[0].x0 > v.x0 + 2 || above[0].y1 < v.y1 - 2) ? v : null;
    if (open && h.z1 < m.cut) {
      parapet(b, inset(v, 0.05), h.z1, 0.9);
      trees.push(...planted(b, v, h.z1, above, roll, [2.4, 3.9], 2.9));
    }
    if (last && h.z1 < m.cut) trees.push(...crownOf(b, s, v, h.z1, roll, volumes.indexOf(v) !== volumes.length - 1 && s.body !== "twin"));
  }

  // its way up: shut in, or on the floor that is looked at laid out
  for (const c of s.cores) {
    const mid: P2 = [(c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2];
    const level = b.level;
    const to = level === undefined ? Math.min(m.cut, at(c.floors)) : at(level) - (level ? at(level) - at(level - 1) : 0) / 2;
    if (to > 0.1) block(m, mid[0], mid[1], 0, c.x1 - c.x0, c.y1 - c.y0, to, INSIDE);
    if (level !== undefined && level < c.floors) layCore(b, c, at(level), at(level + 1) - at(level), level ? at(level) - at(level - 1) : 0, level, form.seed);
  }
  const rooms: Room[] = [];
  if (b.level !== undefined) {
    const z = at(b.level);
    for (const v of volumes.filter((v) => v.from <= b.level! && b.level! < v.to)) {
      const r = inset(v, insetOf(make, b.level) - 0.05);
      const c = s.cores.find((k) => k.x0 > v.x0 - 0.1 && k.x1 < v.x1 + 0.1 && k.y0 > v.y0 - 0.1 && k.y1 < v.y1 + 0.1);
      const lay = (x0: number, x1: number, y0: number, y1: number) => x1 > x0 && y1 > y0 && m.flat([x0, y0, z + 0.03], [x1, y0, z + 0.03], [x1, y1, z + 0.03], [x0, y1, z + 0.03], [0, 0, 1], FLOOR);
      // the floor itself; its rooms are listed below
      if (!c) lay(r.x0, r.x1, r.y0, r.y1);
      else {
        lay(r.x0, c.x0, r.y0, r.y1);
        lay(c.x1, r.x1, r.y0, r.y1);
        lay(c.x0, c.x1, c.y1, r.y1);
        lay(c.x0, c.x1, r.y0, c.y0);
      }
    }
  }

  if (b.level !== undefined) for (const r of roomsOn(s, b.level)) rooms.push({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2, w: r.x1 - r.x0, d: r.y1 - r.y0, turn: 0, z: at(b.level) + 0.02, laid: true, ...(s.cores.some((c) => Math.abs(r.y0 - c.y1) < 0.4 && Math.abs(r.x0 - c.x0) < 0.1) ? { open: true } : {}) });

  // what is before it and on it, outside
  const foot = volumes[0];
  if (s.climb === "ramps") ramps(b, s, foot, form.seed);
  if (s.climb === "fold") foldedStair(b, s, volumes[1], at(doorZ));
  if (s.body === "gate") {
    const [leg, end] = [volumes[1], volumes[2]];
    const hole: Rect = s.hand > 0 ? { x0: leg.x1, x1: end.x0, y0: leg.y0, y1: leg.y1 } : { x0: end.x1, x1: leg.x0, y0: leg.y0, y1: leg.y1 };
    gallery(b, s, hole, form.d / 2 - foot.y1);
    glows.push({ x: (hole.x0 + hole.x1) / 2, y: (hole.y0 + hole.y1) / 2, z: at(1) + 0.06, r: 5.5, k: 1 });
  }
  if (s.body === "twin") {
    const other = volumes[2];
    const r: Rect = { x0: s.hand > 0 ? -form.w / 2 : other.x1, x1: s.hand > 0 ? other.x0 : form.w / 2, y0: foot.y1, y1: form.d / 2 };
    heaped(b, { ...r, y0: r.y0 + 0.3, y1: r.y1 - 0.6 }, 3.4, roll);
    glows.push({ x: (r.x0 + r.x1) / 2, y: r.y1 - 1, z: 0.1, r: 8, k: 0.8 });
  } else if (make.base === "steps") heaped(b, { x0: -form.w / 2, x1: form.w / 2, y0: form.d / 2 - STEPS_D + 0.1, y1: form.d / 2 - 0.5 }, 0.9, roll, 4);
  glows.push({ x: (foot.x0 + foot.x1) / 2, y: foot.y1 + 1, z: 0.05, r: Math.min(9, (foot.x1 - foot.x0) * 0.42), k: 1.05 }, { x: foot.x1 + 0.4, y: (foot.y0 + foot.y1) / 2, z: 0.05, r: 5, k: 0.5 });
  return { trees, glows, rooms };
};

/** what stands on the last floor of a volume; `side`: a lesser one, which only gets a garden */
function crownOf(b: Site, s: TownStack, v: TownVolume, z: number, roll: Roll, side: boolean): Tree[] {
  const { crown, skin } = s.make;
  const h = s.crown;
  const [w, d] = [v.x1 - v.x0, v.y1 - v.y0];
  const cores = s.cores.filter((c) => c.x0 < v.x1 && c.x1 > v.x0 && c.y0 < v.y1 && c.y1 > v.y0);
  // one stair comes out on the roof; the lifts' own room stands over them
  const heads = () => cores.forEach((c) => liftHead(b, c, c.lifts, 1, z, STAIR_W));
  const around: Rect[] = cores;
  const made: Skin = skin === "plain" ? STONE : skin === "panel" ? { mat: MAT.paper, rib: 1.2, tone: 0.98 } : PALE;
  if (crown === "gables") {
    gables(b, v, z, h, s.hand, roll);
    return [];
  }
  const low = side || Math.min(w, d) < 8 ? "garden" : crown;
  if (low === "open") {
    openHead(b, v, z, h, BAY, BAR, DEEP);
    heads();
    return planted(b, inset(v, 1.4), z, around, roll, [2, 2.8], 4.2);
  }
  if (low === "walled") {
    walled(b, v, z, h - 0.4, made);
    heads();
    return planted(b, inset(v, 1), z, around, roll, [3, 4.8], 4);
  }
  if (low === "slats") {
    parapet(b, v, z, 0.9, made);
    slats(b, inset(v, -0.5), z, h, roll);
    return planted(b, inset(v, 0.8), z, around, roll, [1.4, 2], 4);
  }
  if (low === "swept") {
    // one sheet, or two whose low ends meet
    const g = inset(v, 0.1);
    const two = Math.max(w, d) > 17;
    parapet(b, v, z, 0.5, made);
    if (!two) swept(b, g, z, h, s.hand > 0 ? 3 : 1, { walls: true, shut: 2 });
    else if (w > d) {
      const x = lerp(g.x0, g.x1, s.hand > 0 ? 0.42 : 0.58);
      swept(b, { ...g, x1: x }, z, h * (s.hand > 0 ? 0.86 : 1), 1, { walls: true, shut: 2 });
      swept(b, { ...g, x0: x }, z, h * (s.hand > 0 ? 1 : 0.86), 3, { walls: true, shut: 2 });
    } else {
      const y = lerp(g.y0, g.y1, 0.5);
      swept(b, { ...g, y1: y }, z, h, 2, { walls: true, shut: 1 });
      swept(b, { ...g, y0: y }, z, h * 0.86, 0, { walls: true, shut: 1 });
    }
    return [];
  }
  if (low === "planks") {
    parapet(b, v, z, 0.5, made);
    planks(b, inset(v, 0.1), z, h, s.hand, { walls: true });
    return [];
  }
  parapet(b, v, z, 0.9, made);
  heads();
  return planted(b, inset(v, 0.4), z, around, roll, low === "garden" ? [2.6, 4.4] : [1.2, 1.9], low === "garden" ? 3 : 5);
}
