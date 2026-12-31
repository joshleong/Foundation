/**
 * A town as solids: every building raised in its form, its paths laid, its trees and bushes planted. The same town is
 * the same to the leaf. A generator, so a picture of one is worked out a few milliseconds at a time (TownPlate).
 */
import { distToLine, inPolygon, lineLength, partAt, pointAlong, ROAD, cityGround, TOWN_FORMS, TOWN_W, TOWN_WORKS, townDice, turned, type City, type Pt } from "@foundation/protocol";
import { hash } from "../plan";
import { raiseForm, type Glow, type Tree } from "./forms";
import { raiseSite, stepOf } from "./site";
import { Solid, TAU, type Drawn } from "./kit";
import { layRise, layWater, type Rise } from "./land";
import { benches, layCorners, layStreet, layYard, pave, streetsOf } from "./streets";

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
  /** a building's own trees come with it, and those up on it are `of` it: they are gone while its roof is off. The open ground's were always there. Oldest first */
  trees: Array<Tree & { at: number; of?: string }>;
  /** what goes on past its edge: its roads and its tracks, and half as wide as each is */
  out: Array<{ line: Pt[]; half: number }>;
  /** its ground: the middle of it, and how wide and deep it is */
  ground: { x: number; y: number; w: number; h: number };
}

/**
 * Is a point clear, by so much: of what was there from the first (streets, yards, water), and of what was built.
 * The two are asked apart, so that a new house takes the trees that stood in its place and moves no others.
 */
function clearOf(c: City) {
  const feet = c.buildings.map((b) => ({ s: b.parts[0], foot: partAt(b, b.parts[0]) }));
  const st = streetsOf(c);
  const lots = c.lands.filter((l) => l.kind === "parking" || (l.kind === "water" && !l.width));
  const rivers = c.lands.filter((l) => l.kind === "water" && l.width);
  const from = (w: (typeof st.ways)[number], p: Pt, pad: number) => distToLine(p, w.line) < (w.kind === "road" ? 6 : Math.max(w.half, 1.2)) + pad * (w.kind === "track" ? 1.4 : 0.45);
  const built = (p: Pt, pad: number) => {
    for (const { s, foot } of feet) {
      const [x, y] = turned(p[0] - foot.x, p[1] - foot.y, -foot.turn);
      if (Math.abs(x) < s.w / 2 + pad && Math.abs(y) < s.d / 2 + pad) return false;
    }
    return !st.ways.some((w) => w.kind === "step" && from(w, p, pad));
  };
  const ground = (p: Pt, pad: number) => {
    if (lots.some((l) => inPolygon(p, l.shape) || distToLine(p, [...l.shape, l.shape[0]]) < pad)) return false;
    if (rivers.some((l) => distToLine(p, l.shape) < l.width! / 2 + pad)) return false;
    // a road has its stop's width to itself, and the walks beside it
    return !st.ways.some((w) => w.kind !== "step" && from(w, p, pad));
  };
  return { built, ground, all: (p: Pt, pad: number) => ground(p, pad) && built(p, pad) };
}

/** built a building at a time; `now`: what is still on its way up is raised as far as it has come */
export function* buildTown(c: City, now = Date.now()): Generator<void, TownModel> {
  const parts: TownPart[] = [];
  const trees: TownModel["trees"] = [];
  const st = streetsOf(c);
  const deep = cityGround(c).h;
  const clear = clearOf(c);
  for (const s of c.streets) {
    if (s.line.length < 2) continue;
    const solid = new Solid();
    const glows = layStreet(solid, s, st);
    for (const w of st.ways) if (w.of === s.id && (w.kind === "path" || w.kind === "walk")) benches(solid, clear.all, w, townDice(hash(s.id)));
    parts.push({ id: s.id, at: s.at, solid: solid.drawn(), glass: null, glows });
    yield;
  }
  const wild = c.head.work === "nature";
  const rises: Rise[] = [];
  for (const l of c.lands) {
    if (l.kind !== "parking" && l.kind !== "water" && !(wild && l.kind === "park" && !l.width)) continue;
    const solid = new Solid();
    if (l.kind === "parking") layYard(solid, l);
    else if (l.kind === "water") layWater(solid, l);
    else rises.push(layRise(solid, l, 4.6, (p) => Math.min(p[0] - 2, TOWN_W - 6 - p[0], ...st.ways.map((w) => distToLine(p, w.line) - w.half), ...c.buildings.map((b) => Math.hypot(p[0] - b.pos[0], p[1] - b.pos[1]) - Math.hypot(b.parts[0].w, b.parts[0].d) / 2))));
    yield;
    parts.push({ id: l.id, at: l.at, solid: solid.drawn(), glass: null, glows: [] });
  }
  // the corners between them come with the streets that are there from the first
  const rounds = new Solid();
  layCorners(rounds, st);
  if (rounds.triangles) parts.push({ id: "corners", at: Math.min(...c.streets.map((s) => s.at)), solid: rounds.drawn(), glass: null, glows: [] });
  for (const b of c.buildings) {
    if (!b.form) continue;
    const solid = new Solid();
    const glass = new Solid();
    const step = st.ways.find((w) => w.kind === "step" && w.of === b.id);
    if (step && lineLength(step.line) > 1.4) pave(solid, step, 0.028, st);
    solid.at(b.pos[0], b.pos[1], b.angle);
    glass.at(b.pos[0], b.pos[1], b.angle);
    const stage = stepOf(b, now);
    const r = stage === null ? raiseForm({ solid, glass }, b.form.kind, b.form, b.form.seed) : raiseSite({ solid, glass }, b, stage);
    const put = <T extends { x: number; y: number }>(q: T): T => {
      const [x, y] = turned(q.x, q.y, b.angle);
      return { ...q, x: b.pos[0] + x, y: b.pos[1] + y };
    };
    trees.push(...r.trees.map((t) => ({ ...put(t), at: b.at, of: t.z > 2.4 ? b.id : undefined })));
    parts.push({ id: b.id, at: b.at, solid: solid.drawn(), glass: glass.triangles ? glass.drawn() : null, glows: r.glows.map(put) });
    yield;
  }
  const roll = townDice(hash(c.id));
  const off = clear.ground;
  const feet = c.buildings.map((b) => ({ b, foot: partAt(b, b.parts[0]) }));
  const stood: Pt[] = [];
  const apart = (p: Pt, d: number) => stood.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > d);
  const plants = (p: Pt, h: number, kind: Tree["kind"], pad: number) => {
    stood.push(p);
    if (!clear.built(p, pad)) return;
    trees.push({ x: p[0], y: p[1], z: Math.max(0, ...rises.map((r) => r.at(p[0], p[1]) - 0.1)), h, kind, at: 0 });
  };
  const rule = c.head.work ? TOWN_WORKS[c.head.work] : null;
  // a wood that was laid is planted in rows, as an orchard is
  for (const l of c.lands)
    if (l.kind === "park" && !l.width && wild) {
      // a wood that was left to itself stands as it came up, its tallest in the middle
      const mid: Pt = [l.shape.reduce((s, p) => s + p[0], 0) / l.shape.length, l.shape.reduce((s, p) => s + p[1], 0) / l.shape.length];
      const wide = Math.max(...l.shape.map((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1])));
      for (let n = 0; n < wide * wide * 0.5; n++) {
        const a = roll() * TAU;
        const q = Math.sqrt(roll()) * wide;
        const p: Pt = [mid[0] + Math.cos(a) * q, mid[1] + Math.sin(a) * q];
        // its edge by the town's own is no straighter than the rest of it
        if (p[0] < 6 + 4.5 * Math.sin(p[1] * 0.31) ** 2 || p[1] < 9 || p[0] > TOWN_W - 9 || !inPolygon(p, l.shape) || !off(p, 1.4) || !apart(p, 3.5)) continue;
        plants(p, (4.6 + 4.8 * (1 - q / wide)) * (0.8 + roll() * 0.4), roll() > 0.24 ? "leaf" : roll() > 0.5 ? "cloud" : "bare", 1.4);
      }
    } else if (l.kind === "park" && !l.width) {
      const [x0, x1] = [Math.min(...l.shape.map((p) => p[0])), Math.max(...l.shape.map((p) => p[0]))];
      const [y0, y1] = [Math.min(...l.shape.map((p) => p[1])), Math.max(...l.shape.map((p) => p[1]))];
      for (let x = x0; x < x1; x += 5.4)
        for (let y = y0; y < y1; y += 5.4) {
          const p: Pt = [x + (roll() - 0.5) * 0.8, y + (roll() - 0.5) * 0.8];
          if (inPolygon(p, l.shape) && off(p, 1.5)) plants(p, 3.6 + roll() * 1.2, "leaf", 1.5);
        }
    }
  yield;
  // a broad walk is lined with trees where nothing stands, and a road in a little further off
  for (const s of st.ways) if (!wild && (s.kind === "road" || s.kind === "walk"))
    for (let q = 9; q < lineLength(s.line) - 6; q += 9.5 + roll() * 3)
      for (const side of [1, -1]) {
        const { p, dir } = pointAlong(s.line, q + side * 2);
        const by = s.kind === "road" ? 6.4 : 4.2;
        const at: Pt = [p[0] + dir[1] * side * by, p[1] - dir[0] * side * by];
        if (roll() > 0.3 && at[0] > 6 && at[1] > 8 && at[0] < TOWN_W - 10 && at[1] < deep - 24 && off(at, 1.7) && apart(at, 6)) plants(at, 5.6 + roll() * 1.2, "leaf", 1.7);
      }
  yield;
  // trees in twos and threes where there is room; one kind stands together
  const want = rule ? Math.round((rule.trees * TOWN_W * deep) / 10000) * 1.2 - (wild ? stood.length : 0) : 0;
  for (let tries = 0, n = 0; n < want && tries < want * 14; tries++) {
    const p: Pt = [6 + roll() * (TOWN_W - 18), 9 + roll() * (deep - 16)];
    const kind: Tree["kind"] = roll() > 0.42 ? "leaf" : roll() > 0.45 ? "cloud" : "bare";
    const some = roll() > 0.55 ? 1 : 2 + Math.floor(roll() * 2.4);
    for (let i = 0; i < some; i++) {
      const q: Pt = i ? [p[0] + (roll() - 0.5) * 11, p[1] + (roll() - 0.5) * 11] : p;
      // its shade falls east and south, and stays in the picture
      if (q[0] < 6 || q[1] < 8 || q[0] > TOWN_W - 12 || q[1] > (st.rail ? deep - 24 : deep - 7) || !off(q, 2.1) || !apart(q, 5.6)) continue;
      plants(q, (kind === "leaf" ? 7.4 : kind === "cloud" ? 5.8 : 8.2) * (0.75 + roll() * 0.55), kind, 2.1);
      n++;
    }
    if (tries % 40 === 39) yield;
  }
  // bushes at the foot of walls
  for (const { b, foot } of feet) {
    if (stepOf(b, now) !== null) continue;
    const roll = townDice(hash(b.id));
    if (!b.form || b.form.kind === "well" || b.form.kind === "emerge" || b.form.kind === "lift") continue;
    const s = b.parts[0];
    const round = TOWN_FORMS[b.form.kind].round && b.form.kind === "ring";
    const n = Math.round((s.w + s.d) / 9);
    for (let i = 0; i < n; i++) {
      const a = roll() * TAU;
      const e = round ? [Math.cos(a) * (s.w / 2 + 0.5), Math.sin(a) * (s.w / 2 + 0.5)] : Math.abs(Math.cos(a)) * s.d > Math.abs(Math.sin(a)) * s.w ? [Math.sign(Math.cos(a)) * (s.w / 2 + 0.8), (roll() - 0.5) * s.d] : [(roll() - 0.5) * s.w, Math.sign(Math.sin(a)) * (s.d / 2 + 0.8)];
      const [x, y] = turned(e[0], e[1], foot.turn);
      const p: Pt = [foot.x + x, foot.y + y];
      if (clear.all(p, 0.25)) for (let k = 0; k < 1 + roll() * 3; k++) trees.push({ x: p[0] + (roll() - 0.5) * 1.5, y: p[1] + (roll() - 0.5) * 1.5, z: 0, h: 0.6 + roll() * 0.7, kind: "shrub", at: b.at });
    }
  }
  trees.sort((a, b) => a.at - b.at);
  const out = [...st.tracks.map((line) => ({ line, half: 1.55 })), ...st.spurs.map((s) => ({ line: s.line, half: ROAD.drive / 2 + 0.2 }))];
  return { parts, trees, out, ground: { x: TOWN_W / 2, y: deep / 2, w: TOWN_W, h: deep } };
}
