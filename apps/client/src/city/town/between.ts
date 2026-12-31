/**
 * The way between two towns, as solid as what it joins (2026-12-30, Josh: "that level of detail we can apply to all the
 * roads and the train tracks … that level of physical detail on the cross over and underpass and overpass as roads
 * connect"). It lies on ground of its own, in the towns' metres, seen as they are: a road with its kerb and its lamps, a
 * track on its sleepers, and where one crosses another a bridge, risen to on a long ramp between walls, open where the
 * other goes under. Its picture is made as a town's is (shot.ts), so the two meet without a seam.
 *
 * All of them make one picture, so that a bridge throws its shade on what runs under it. Pure: city/routes.ts says where
 * each runs, city/town/WayPlates.tsx puts the picture on the grid.
 */
import { deepOf, distToLine, lineLength, partOfLine, pointAlong, ROAD, spursOf, type City, type Pt } from "@foundation/protocol";
import { groundPoint, type Box, type Laid, type P, type Way } from "../routes";
import type { TownModel } from "./build";
import type { Glow } from "./pieces";
import { ease, MAT, Solid, type P3, type Skin } from "./kit";
import { hash } from "../plan";
import { kerb, lampPost, layTrack, off, pieces, strip } from "./streets";
import { arms, barrier, coaches, podsOn, railOf, runOf, swerve, trainAt, type Barrier, type Rolling, type Side } from "./traffic";
import { RISE, SLANT, type Frame } from "./view";

/** one going over another: how far along, how far to either side of that its opening reaches, and how high it has to be there */
export interface Over {
  s: number;
  half: number;
  high: number;
}
export interface WayGround {
  id: string;
  way: "highway" | "rail";
  /** from the edge of the one town to the edge of the other, metres of its own ground */
  line: Pt[];
  /** the last metres within each town, on to the line and on from it: what drives is drawn here before it leaves */
  lead: [Pt[], Pt[]];
  over: Over[];
  /** how far along it others go over it */
  under: number[];
  /** the barriers on it, where a railway crosses it on the level */
  bars: Barrier[];
}
/** the ways between towns that stand at one size, on one ground */
export interface WayNet {
  /** another when its picture is */
  sig: string;
  /** pixels of the grid a metre, and the grid's point where its own ground begins */
  k: number;
  at: P;
  frame: Frame;
  ways: WayGround[];
  /** what else stands on the grid, in the same metres of picture */
  cards: Box[];
}
/** how far inside a town a way takes over what runs: half a coach, half a pod, and a little */
export const HAND = { rail: 9, highway: 3.4 };
/** a bridge's deck, and the wall along it */
const DECK = 0.55;
const WALL = 0.34;
export const halfOfWay = (way: WayGround["way"]) => (way === "rail" ? 1.9 : ROAD.drive / 2 + 0.25);

/** how high it is along its line: it rises to each bridge as gently as there is room for */
export function heightOf(g: WayGround): (s: number) => number {
  const len = lineLength(g.line);
  const want = g.way === "rail" ? 62 : 36;
  const humps = g.over.map((o) => {
    const room = (side: 1 | -1) => {
      const end = side > 0 ? len - o.s : o.s;
      const low = g.under.map((u) => (u - o.s) * side).filter((d) => d > 0);
      return Math.max(9, Math.min(want, Math.min(end - 2, ...low.map((d) => d - 5)) - o.half));
    };
    return { ...o, a: room(-1), b: room(1) };
  });
  return (s) => Math.max(0, ...humps.map((o) => {
    const d = Math.abs(s - o.s) - o.half;
    const ramp = s < o.s ? o.a : o.b;
    return d <= 0 ? o.high : d >= ramp ? 0 : o.high * ease(0, 1, 1 - d / ramp);
  }));
}
/** how far a way is laid into the town at each end, metres: a hair, for both are seen through and more would show as a darker band */
const LAP = 0.13;
const TAR: Skin = { mat: MAT.road };
const STONE: Skin = { mat: MAT.stone, tone: 1.1 };

/** the walls of its ramps: from the ground to its edge and a hand over that, open under each bridge in a flat arch */
function walls(m: Solid, g: WayGround, z: (s: number) => number) {
  const half = halfOfWay(g.way);
  const low = (s: number) => {
    const o = g.over.find((x) => Math.abs(s - x.s) < x.half);
    const under = z(s) - DECK;
    return o ? Math.max(0, under * (1 - Math.abs((s - o.s) / o.half) ** 5) ** 0.5) : 0;
  };
  const high = (s: number) => z(s) + 0.85 * ease(0.15, 1.1, z(s));
  for (const k of [1, -1])
    pieces(g.line, 0.5, (p, q, np, nq, run, len) => {
      const [s, t] = [run, run + len];
      if (Math.max(z(s), z(t)) < 0.12) return;
      const at = (o: Pt, n: Pt, d: number, h: number): P3 => [...off(o, n, k * (half + d)), h];
      const side = (d: number, n: number) => m.flat(at(p, np, d, low(s)), at(q, nq, d, low(t)), at(q, nq, d, high(t)), at(p, np, d, high(s)), [np[0] * k * n, np[1] * k * n, 0], STONE);
      side(WALL, 1);
      side(0, -1);
      m.flat(at(p, np, 0, high(s)), at(q, nq, 0, high(t)), at(q, nq, WALL, high(t)), at(p, np, WALL, high(s)), [0, 0, 1], { ...STONE, tone: 1.2 });
    });
}

/** one way as solids */
function layWay(g: WayGround, roads: readonly WayGround[]) {
  const m = new Solid();
  const glows: Glow[] = [];
  const len = lineLength(g.line);
  const z = heightOf(g);
  const none = () => false;
  // it begins a hair within each town, so that no light shows between the two pictures
  const [first, last] = [g.lead[0], [...g.lead[1]].reverse()].map((l) => pointAlong(l, Math.max(0, lineLength(l) - LAP)).p);
  const line = [first, ...g.line, last];
  const up = (s: number) => z(s - LAP);
  if (g.way === "rail") layTrack(m, line, none, up);
  else {
    strip(m, line, -ROAD.drive / 2, ROAD.drive / 2, 0.02, TAR, 1, none, up);
    // two that leave a town by one road part without a kerb between them
    const shared = (p: Pt) => roads.some((o) => o !== g && distToLine(p, o.line) < ROAD.drive / 2 && [g, o].every((x) => Math.min(...[x.line[0], x.line[x.line.length - 1]].map((e) => Math.hypot(e[0] - p[0], e[1] - p[1]))) < 40));
    for (const k of [-1, 1]) kerb(m, line, (k * ROAD.drive) / 2, 0.13, 0, 0.1, shared, up);
  }
  walls(m, g, z);
  // its lamps: along a road on either side by turns, along a track one mast after another down the one side
  const every = g.way === "rail" ? 34 : 24;
  const n = Math.max(1, Math.floor((len - 6) / every));
  for (let i = 0; i < n; i++) {
    const s = len / 2 + (i - (n - 1) / 2) * every;
    const k = g.way === "rail" || i % 2 ? 1 : -1;
    if ([...g.over, ...g.under.map((u) => ({ s: u, half: 5 })), ...g.bars.map((b) => ({ s: b.s, half: 7 }))].some((o) => Math.abs(o.s - s) < o.half + 1)) continue;
    const { p, dir } = pointAlong(g.line, s);
    // the way is faint where it is not pointed at (WayPlates.tsx); its lamps make up for that
    const lamp = lampPost(m, p, [dir[1] * k, -dir[0] * k], halfOfWay(g.way) + (z(s) > 0.12 ? WALL / 2 : 0.4), z(s), g.way === "rail");
    glows.push({ ...lamp, r: lamp.r * 1.15, k: lamp.k * 2 });
  }
  return { id: g.id, at: 0, solid: m.drawn(), glass: null, glows };
}
/** all of them as solids */
export function layNet({ ways, frame: f }: WayNet): TownModel {
  const roads = ways.filter((w) => w.way === "highway");
  return { parts: ways.map((w) => layWay(w, roads)), trees: [], out: [], ground: { x: f.mid[0], y: f.mid[1], w: f.w, h: f.h / SLANT } };
}

/** a bridge as it lies on the picture, in little pieces: what goes under it is hidden there. Metres of picture */
export function decksOf(g: WayGround): Pt[][] {
  const z = heightOf(g);
  const half = halfOfWay(g.way) + WALL;
  const on = (p: Pt, h: number): Pt => [p[0], p[1] * SLANT - h * RISE];
  return g.over.flatMap((o) => {
    const out: Pt[][] = [];
    const [a, b] = [Math.max(0, o.s - o.half - 6), Math.min(lineLength(g.line), o.s + o.half + 6)];
    const n = Math.max(2, Math.ceil((b - a) / 2));
    const cut = (s: number) => {
      const { p, dir } = pointAlong(g.line, s);
      return [1, -1].map((k) => ({ p: off(p, [dir[1], -dir[0]], k * half), h: z(s) }));
    };
    for (let i = 0; i < n; i++) {
      const [s, t] = [cut(a + ((b - a) * i) / n), cut(a + ((b - a) * (i + 1)) / n)];
      const open = Math.abs(a + ((b - a) * (i + 0.5)) / n - o.s) < o.half * 0.92;
      // its floor and the wall over it; and beside the opening the wall under it, down to the ground
      out.push([on(s[0].p, s[0].h), on(t[0].p, t[0].h), on(t[1].p, t[1].h), on(s[1].p, s[1].h)]);
      for (const k of [0, 1]) out.push([on(s[k].p, s[k].h + 0.85), on(t[k].p, t[k].h + 0.85), on(t[k].p, open ? t[k].h - DECK : 0), on(s[k].p, open ? s[k].h - DECK : 0)]);
    }
    return out;
  });
}

/** what runs on it, on its own ground */
export function rollingOn(g: WayGround): (t: number) => Rolling[] {
  const heights = heightOf(g);
  const whole = [...g.lead[0], ...g.line.slice(1), ...g.lead[1].slice(1)];
  const lead = lineLength(g.lead[0]);
  const len = lineLength(g.line);
  const hand = HAND[g.way];
  return (t) => {
    const run = runOf(g.id)?.run;
    if (!run) return [];
    const at = (s: number): { p: Pt; dir: Pt; z: number } | null => {
      if (s < run.a - hand || s > run.a + run.between + hand) return null;
      const on = s < run.a ? s - run.a : s > run.a + run.between ? len + s - run.a - run.between : (s - run.a) * (len / (run.between || 1));
      return { ...pointAlong(whole, lead + on), z: heights(on) };
    };
    if (g.way === "rail") {
      const train = trainAt(g.id, run, t);
      return coaches(train.s).flatMap((c): Rolling[] => {
        const q = at(c.s);
        return q ? [{ kind: c.nose ? "end" : "middle", p: q.p, z: q.z, a: Math.atan2(q.dir[1], q.dir[0]) + (c.nose < 0 ? Math.PI : 0), going: train.going }] : [];
      });
    }
    return [...g.bars.flatMap((b) => arms(b, t)), ...podsOn(g.id, run, t).flatMap((pod): Rolling[] => {
      const q = at(pod.s);
      if (!q) return [];
      const by = swerve(pod, run);
      return [{ kind: pod.kind, p: [q.p[0] - q.dir[1] * by, q.p[1] + q.dir[0] * by], z: q.z, a: Math.atan2(q.dir[1] * pod.dir, q.dir[0] * pod.dir), going: pod.going }];
    })];
  };
}

/** room round the outermost of them, for lamps and walls */
const ROOM = 9;
/** the last of a town's own road or track, from within it to its edge, on its own ground */
function leadOf(w: Way, end: 0 | 1, by: string): Pt[] | null {
  const c: City = end ? w.cb : w.ca;
  const far = HAND[w.way === "rail" ? "rail" : "highway"] + 3;
  if (w.way === "rail") {
    const r = railOf(c, by as Side);
    return r && partOfLine(r.line, r.length - far, r.length);
  }
  const spur = spursOf(c.streets, deepOf(c)).find((x) => x.key === by);
  return spur ? partOfLine(spur.line, 0, far).reverse() : null;
}
/** the ways between towns as they are laid now, for as many sizes as their towns stand in */
export function netsOf(ways: readonly Way[], laid: ReadonlyMap<string, Laid>, cards: readonly Box[]): WayNet[] {
  const sizes = new Map<string, Array<{ w: Way; l: Laid; by: [string, string]; k: number }>>();
  for (const w of ways) {
    const l = laid.get(w.id);
    if (!l?.by || !l.fine || w.way === "air") continue;
    const key = l.k.toFixed(2);
    sizes.set(key, [...(sizes.get(key) ?? []), { w, l, by: l.by, k: l.k }]);
  }
  return [...sizes.values()].map((all): WayNet => {
    const { k } = all[0];
    const pts = all.flatMap(({ l }) => l.fine!);
    const [x0, y0] = [Math.min(...pts.map((p) => p.x)) - ROOM * k, Math.min(...pts.map((p) => p.y)) - ROOM * k];
    const [w, h] = [(Math.max(...pts.map((p) => p.x)) - x0) / k + ROOM, (Math.max(...pts.map((p) => p.y)) - y0) / k + ROOM];
    const own = (p: P): Pt => [(p.x - x0) / k, (p.y - y0) / k / SLANT];
    const grounds = all.flatMap(({ w: way, l, by }): WayGround[] => {
      const [a, b] = [leadOf(way, 0, by[0]), leadOf(way, 1, by[1])];
      if (!a || !b) return [];
      const line = l.fine!.map(own);
      return [{
        id: way.id,
        way: way.way as WayGround["way"],
        line,
        lead: [a.map((p) => own(groundPoint(way.a, p, way.ca))), b.map((p) => own(groundPoint(way.b, p, way.cb))).reverse()],
        over: l.over.map((o) => ({ s: o.s / k, half: o.half / k, high: o.high })),
        under: l.under.map((s) => s / k),
        bars: l.level.map((x, i) => {
          const { p, dir } = pointAlong(line, x.s / k);
          return barrier({ key: `${way.id}/${i}`, s: x.s / k, p, a: Math.atan2(dir[1], dir[0]) }, x.near);
        }),
      }];
    });
    const sig = `${hash(JSON.stringify([w.toFixed(1), h.toFixed(1), ...grounds.map((g) => [g.id, g.line.filter((_, i) => i % 12 === 0).map((p) => p.map((v) => v.toFixed(1))), g.over.map((o) => [o.s.toFixed(1), o.half.toFixed(1), o.high]), g.under.map((u) => u.toFixed(1)), g.bars.map((b) => b.s.toFixed(1))])]))}`;
    return { sig, k, at: { x: x0, y: y0 }, frame: { w, h, mid: [w / 2, h / 2 / SLANT] }, ways: grounds, cards: cards.map((c) => ({ x: (c.x - x0) / k, y: (c.y - y0) / k, w: c.w / k, h: c.h / k })) };
  });
}
