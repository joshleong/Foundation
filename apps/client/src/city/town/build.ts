/**
 * A town as solids: every building raised in its form, its paths laid, its trees and bushes planted. The same town is
 * the same to the leaf. A generator, so a picture of one is worked out a few milliseconds at a time (TownPlate).
 */
import { CITY_STREET_W, distToLine, doorstep, inPolygon, partAt, TOWN_FORMS, TOWN_H, TOWN_W, TOWN_WORKS, townDice, turned, type City, type Pt } from "@foundation/protocol";
import { hash } from "../plan";
import { raiseForm, type Glow, type Tree } from "./forms";
import { block, MAT, Solid, TAU, type Drawn, type Skin } from "./kit";

/** one thing that was made: a building, or the paths, from the moment it was there */
export interface TownPart {
  id: string;
  at: number;
  solid: Drawn;
  glass: Drawn | null;
  glows: Glow[];
}
export interface TownModel {
  parts: TownPart[];
  /** a building's own trees come with it; the open ground's were always there. Oldest first */
  trees: Array<Tree & { at: number }>;
}
const PAVE: Skin = { mat: MAT.pave, rib: 1.2 };

export const pathsOf = (c: City): Pt[][] => c.streets.filter((s) => s.line.length > 1).map((s) => s.line);
/** the paths and every building's own few steps to one */
export function walksOf(c: City): Pt[][] {
  const paths = pathsOf(c);
  return [...paths, ...c.buildings.flatMap((b) => (b.form && b.form.kind !== "well" ? [doorstep(b, paths)] : [])).filter((x) => x !== null)];
}

/** a paved way along a line, its joints square across it */
function pave(m: Solid, line: readonly Pt[], w: number, z: number, across: (p: Pt) => boolean) {
  let run = 0;
  const side = (i: number): Pt => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  };
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [na, nb] = [side(i - 1), side(i)];
    const at = (p: Pt, n: Pt, k: number, u: number) => ({ p: [p[0] + n[0] * k, p[1] + n[1] * k, z] as [number, number, number], n: [0, 0, 1] as [number, number, number], u, v: k, g: 1 });
    m.quad(at(a, na, -w / 2, run), at(b, nb, -w / 2, run + len), at(b, nb, w / 2, run + len), at(a, na, w / 2, run), PAVE);
    // a thin kerb, enough to hold a line of shade; it stops where another path comes in
    const parts = Math.max(1, Math.ceil(len / 0.7));
    const on = (f: number): [Pt, Pt] => [[a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], [na[0] + (nb[0] - na[0]) * f, na[1] + (nb[1] - na[1]) * f]];
    for (const k of [-1, 1]) {
      const h = 0.07;
      const e = ([p, n]: [Pt, Pt], o: number, zz: number): [number, number, number] => [p[0] + n[0] * k * (w / 2 + o), p[1] + n[1] * k * (w / 2 + o), zz];
      const lay = (f0: number, f1: number) => {
        const [p, q] = [on(f0), on(f1)];
        m.flat(e(p, 0, z), e(q, 0, z), e(q, 0, z + h), e(p, 0, z + h), [-na[0] * k, -na[1] * k, 0], { mat: MAT.paper });
        m.flat(e(p, 0, z + h), e(q, 0, z + h), e(q, 0.14, z + h), e(p, 0.14, z + h), [0, 0, 1], { mat: MAT.paper });
        m.flat(e(p, 0.14, 0), e(q, 0.14, 0), e(q, 0.14, z + h), e(p, 0.14, z + h), [na[0] * k, na[1] * k, 0], { mat: MAT.paper });
      };
      let from = -1;
      for (let i2 = 0; i2 <= parts; i2++) {
        const mid = e(on((i2 + 0.5) / parts), 0.07, 0);
        const open = i2 < parts && !across([mid[0], mid[1]]);
        if (open && from < 0) from = i2;
        if (!open && from >= 0) {
          lay(from / parts, i2 / parts);
          from = -1;
        }
      }
    }
    run += len;
  }
}

/** is a point clear of every building and path, by so much */
function clearOf(c: City) {
  const feet = c.buildings.map((b) => ({ s: b.parts[0], foot: partAt(b, b.parts[0]) }));
  const walks = walksOf(c);
  return (p: Pt, pad: number) => {
    for (const { s, foot } of feet) {
      const [x, y] = turned(p[0] - foot.x, p[1] - foot.y, -foot.turn);
      if (Math.abs(x) < s.w / 2 + pad && Math.abs(y) < s.d / 2 + pad) return false;
    }
    return !walks.some((l) => distToLine(p, l) < CITY_STREET_W.path / 2 + pad * 0.45);
  };
}
/** here and there along a path, somewhere to sit */
function benches(solid: Solid, c: City, l: readonly Pt[], roll: () => number) {
  const off = clearOf(c);
  let next = 6 + roll() * 12;
  let run = 0;
  for (let i = 1; i < l.length; i++) {
    const [a, b] = [l[i - 1], l[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (run + len > next) {
      const f = (next - run) / len;
      const k = roll() > 0.5 ? 1 : -1;
      const n: Pt = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
      const p: Pt = [a[0] + (b[0] - a[0]) * f + n[0] * k * 2, a[1] + (b[1] - a[1]) * f + n[1] * k * 2];
      if (off(p, 0.7)) {
        solid.at(p[0], p[1], (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI);
        block(solid, 0, 0, 0.3, 1.9, 0.5, 0.14, { mat: MAT.stone, tone: 1.12 });
        for (const x of [-0.7, 0.7]) block(solid, x, 0, 0, 0.16, 0.42, 0.3, { mat: MAT.stone });
      }
      next += 16 + roll() * 26;
    }
    run += len;
  }
}

/** built a building at a time */
export function* buildTown(c: City): Generator<void, TownModel> {
  const parts: TownPart[] = [];
  const trees: TownModel["trees"] = [];
  const paths = pathsOf(c);
  const steps = new Map(c.buildings.flatMap((b) => (b.form && b.form.kind !== "well" ? [[b.id, doorstep(b, paths)] as const] : [])));
  const ways: Array<{ of: string; line: Pt[]; half: number }> = [
    ...c.streets.filter((s) => s.line.length > 1).map((s) => ({ of: s.id, line: s.line, half: CITY_STREET_W[s.kind] / 2 })),
    ...[...steps].flatMap(([of, line]) => (line ? [{ of, line, half: 0.75 }] : [])),
  ];
  const across = (of: string) => (p: Pt) => ways.some((w) => w.of !== of && distToLine(p, w.line) < w.half + 0.1);
  for (const s of c.streets) {
    if (s.line.length < 2) continue;
    const solid = new Solid();
    pave(solid, s.line, CITY_STREET_W[s.kind], 0.03, across(s.id));
    benches(solid, c, s.line, townDice(hash(s.id)));
    parts.push({ id: s.id, at: s.at, solid: solid.drawn(), glass: null, glows: [] });
    yield;
  }
  for (const b of c.buildings) {
    if (!b.form) continue;
    const solid = new Solid();
    const glass = new Solid();
    const step = steps.get(b.id);
    if (step && Math.hypot(step[0][0] - step[1][0], step[0][1] - step[1][1]) > 1.4) pave(solid, step, 1.5, 0.028, across(b.id));
    solid.at(b.pos[0], b.pos[1], b.angle);
    glass.at(b.pos[0], b.pos[1], b.angle);
    const r = raiseForm({ solid, glass }, b.form.kind, b.form, b.form.seed);
    const put = <T extends { x: number; y: number }>(q: T): T => {
      const [x, y] = turned(q.x, q.y, b.angle);
      return { ...q, x: b.pos[0] + x, y: b.pos[1] + y };
    };
    trees.push(...r.trees.map((t) => ({ ...put(t), at: b.at })));
    parts.push({ id: b.id, at: b.at, solid: solid.drawn(), glass: glass.triangles ? glass.drawn() : null, glows: r.glows.map(put) });
    yield;
  }
  const roll = townDice(hash(c.id));
  const off = clearOf(c);
  const feet = c.buildings.map((b) => ({ b, foot: partAt(b, b.parts[0]) }));
  const stood: Pt[] = [];
  const apart = (p: Pt, d: number) => stood.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > d);
  const plants = (p: Pt, h: number, kind: Tree["kind"]) => {
    stood.push(p);
    trees.push({ x: p[0], y: p[1], z: 0, h, kind, at: 0 });
  };
  const rule = c.head.work ? TOWN_WORKS[c.head.work] : null;
  // a wood that was laid is planted in rows, as an orchard is
  for (const l of c.lands)
    if (l.kind === "park" && !l.width) {
      const [x0, x1] = [Math.min(...l.shape.map((p) => p[0])), Math.max(...l.shape.map((p) => p[0]))];
      const [y0, y1] = [Math.min(...l.shape.map((p) => p[1])), Math.max(...l.shape.map((p) => p[1]))];
      for (let x = x0; x < x1; x += 5.4)
        for (let y = y0; y < y1; y += 5.4) {
          const p: Pt = [x + (roll() - 0.5) * 0.8, y + (roll() - 0.5) * 0.8];
          if (inPolygon(p, l.shape) && off(p, 1.5)) plants(p, 3.6 + roll() * 1.2, "leaf");
        }
    }
  yield;
  // trees in twos and threes where there is room; one kind stands together
  const want = rule ? Math.round((rule.trees * TOWN_W * TOWN_H) / 10000) : 0;
  for (let tries = 0, n = 0; n < want && tries < want * 14; tries++) {
    const p: Pt = [6 + roll() * (TOWN_W - 18), 9 + roll() * (TOWN_H - 16)];
    const kind: Tree["kind"] = roll() > 0.42 ? "leaf" : roll() > 0.45 ? "cloud" : "bare";
    const some = roll() > 0.55 ? 1 : 2 + Math.floor(roll() * 2.4);
    for (let i = 0; i < some; i++) {
      const q: Pt = i ? [p[0] + (roll() - 0.5) * 11, p[1] + (roll() - 0.5) * 11] : p;
      // its shade falls east and south, and stays in the picture
      if (q[0] < 6 || q[1] < 8 || q[0] > TOWN_W - 12 || q[1] > TOWN_H - 7 || !off(q, 2.1) || !apart(q, 5.6)) continue;
      plants(q, (kind === "leaf" ? 7.4 : kind === "cloud" ? 5.8 : 8.2) * (0.75 + roll() * 0.55), kind);
      n++;
    }
    if (tries % 40 === 39) yield;
  }
  // bushes at the foot of walls
  for (const { b, foot } of feet) {
    if (!b.form || b.form.kind === "well" || b.form.kind === "emerge" || b.form.kind === "lift") continue;
    const s = b.parts[0];
    const round = TOWN_FORMS[b.form.kind].round && b.form.kind === "ring";
    const n = Math.round((s.w + s.d) / 9);
    for (let i = 0; i < n; i++) {
      const a = roll() * TAU;
      const e = round ? [Math.cos(a) * (s.w / 2 + 0.5), Math.sin(a) * (s.w / 2 + 0.5)] : Math.abs(Math.cos(a)) * s.d > Math.abs(Math.sin(a)) * s.w ? [Math.sign(Math.cos(a)) * (s.w / 2 + 0.8), (roll() - 0.5) * s.d] : [(roll() - 0.5) * s.w, Math.sign(Math.sin(a)) * (s.d / 2 + 0.8)];
      const [x, y] = turned(e[0], e[1], foot.turn);
      const p: Pt = [foot.x + x, foot.y + y];
      if (off(p, 0.25)) for (let k = 0; k < 1 + roll() * 3; k++) trees.push({ x: p[0] + (roll() - 0.5) * 1.5, y: p[1] + (roll() - 0.5) * 1.5, z: 0, h: 0.6 + roll() * 0.7, kind: "shrub", at: b.at });
    }
  }
  trees.sort((a, b) => a.at - b.at);
  return { parts, trees };
}
