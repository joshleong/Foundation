/**
 * A town as solids: every building raised in its form, its paths laid, its trees and bushes planted. The same town is
 * the same to the leaf. A generator, so a picture of one is worked out a few milliseconds at a time (TownPlate).
 */
import { distToLine, inPolygon, lineLength, parkingOf, partAt, pointAlong, TOWN_FORMS, TOWN_H, TOWN_W, TOWN_WORKS, townDice, turned, type City, type Pt } from "@foundation/protocol";
import { hash } from "../plan";
import { raiseForm, type Glow, type Tree } from "./forms";
import { Solid, TAU, type Drawn } from "./kit";
import { benches, layLot, layStreet, pave, streetsOf } from "./streets";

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

/** is a point clear of every building, street and car park, by so much */
function clearOf(c: City) {
  const feet = c.buildings.map((b) => ({ s: b.parts[0], foot: partAt(b, b.parts[0]) }));
  const st = streetsOf(c);
  const lots = parkingOf(c);
  return (p: Pt, pad: number) => {
    for (const { s, foot } of feet) {
      const [x, y] = turned(p[0] - foot.x, p[1] - foot.y, -foot.turn);
      if (Math.abs(x) < s.w / 2 + pad && Math.abs(y) < s.d / 2 + pad) return false;
    }
    if (lots.some((l) => inPolygon(p, l.shape) || distToLine(p, [...l.shape, l.shape[0]]) < pad)) return false;
    return !st.ways.some((w) => distToLine(p, w.line) < Math.max(w.half, 1.2) + pad * (w.kind === "track" ? 1.4 : 0.45));
  };
}

/** built a building at a time */
export function* buildTown(c: City): Generator<void, TownModel> {
  const parts: TownPart[] = [];
  const trees: TownModel["trees"] = [];
  const st = streetsOf(c);
  const clear = clearOf(c);
  for (const s of c.streets) {
    if (s.line.length < 2) continue;
    const solid = new Solid();
    const glows = layStreet(solid, s, st);
    if (s.kind === "path") benches(solid, clear, s.line, townDice(hash(s.id)));
    parts.push({ id: s.id, at: s.at, solid: solid.drawn(), glass: null, glows });
    yield;
  }
  for (const l of parkingOf(c)) {
    const solid = new Solid();
    layLot(solid, l);
    parts.push({ id: l.id, at: l.at, solid: solid.drawn(), glass: null, glows: [] });
  }
  for (const b of c.buildings) {
    if (!b.form) continue;
    const solid = new Solid();
    const glass = new Solid();
    const step = st.steps.get(b.id);
    if (step && Math.hypot(step[0][0] - step[1][0], step[0][1] - step[1][1]) > 1.4) pave(solid, step, 1.5, 0.028, st.across(b.id), st.driven());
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
  const off = clear;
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
  // a road is lined with trees where nothing stands
  for (const s of c.streets) if (s.kind === "road")
    for (let q = 9; q < lineLength(s.line) - 6; q += 9.5 + roll() * 3)
      for (const side of [1, -1]) {
        const { p, dir } = pointAlong(s.line, q + side * 2);
        const at: Pt = [p[0] + dir[1] * side * 6.3, p[1] - dir[0] * side * 6.3];
        if (roll() > 0.3 && at[0] > 6 && at[1] > 8 && at[0] < TOWN_W - 10 && at[1] < TOWN_H - 24 && off(at, 1.7) && apart(at, 6)) plants(at, 5.6 + roll() * 1.2, "leaf");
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
      if (q[0] < 6 || q[1] < 8 || q[0] > TOWN_W - 12 || q[1] > (st.rail ? TOWN_H - 24 : TOWN_H - 7) || !off(q, 2.1) || !apart(q, 5.6)) continue;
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
