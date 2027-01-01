/**
 * Where a way between two cities runs, from what the two are: it leaves each where that city's own road or line runs
 * off its ground, or from its airfield; and which goes over which where two cross. Pure: city/ways.tsx says where the cards stand.
 */
import { CITY_H, CITY_W, cityGround, deepOf, leadsOut, pointAlong, ROAD, spursOf, type City, type CityWay, type Pt } from "@foundation/protocol";
import type { WireRoute } from "../shell/routeRegistry";
import { nearOnTrack, nearOnWay, railOf, type Near, type Side as RailSide } from "./town/traffic";
import { frameOf, onCard, SLANT } from "./town/view";

export interface P {
  x: number;
  y: number;
}
export interface Box extends P {
  w: number;
  h: number;
}
const bezier = (a: P, c: P, d: P, b: P, n = 72): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    return { x: u ** 3 * a.x + 3 * u * u * t * c.x + 3 * u * t * t * d.x + t ** 3 * b.x, y: u ** 3 * a.y + 3 * u * u * t * c.y + 3 * u * t * t * d.y + t ** 3 * b.y };
  });

/** what a city's box on the grid shows of it, metres: a town's is its picture, seen from the south */
export const shown = (c: City) => (c.head.work ? frameOf(c) : { w: CITY_W, h: CITY_H });
/** a point of a city's ground, on the grid */
export function groundPoint(box: Box, p: Pt, c: City): P {
  if (c.head.work) {
    const f = frameOf(c);
    const k = box.w / f.w;
    const [x, y] = onCard(p, f);
    return { x: box.x + box.w / 2 + x * k, y: box.y + box.h / 2 + y * k };
  }
  const k = Math.max(box.w / CITY_W, box.h / CITY_H);
  return { x: box.x + box.w / 2 + (p[0] - CITY_W / 2) * k, y: box.y + box.h / 2 + (p[1] - CITY_H / 2) * k };
}

type Side = "n" | "e" | "s" | "w";
/** where a city's own road or line leaves its ground on that side */
function exit(city: City, way: "highway" | "rail", side: Side): Pt | null {
  const off = ([x, y]: Pt) => (side === "e" ? x >= CITY_W - 4 : side === "w" ? x <= 4 : side === "s" ? y >= CITY_H - 4 : y <= 4);
  for (const kind of way === "rail" ? (["rail"] as const) : (["highway", "avenue"] as const))
    for (const s of city.streets) if (s.kind === kind) {
      const ends: Array<[Pt, Pt]> = [[s.line[0], s.line[1]], [s.line[s.line.length - 1], s.line[s.line.length - 2]]];
      for (const [end, before] of ends) {
        if (!off(end)) continue;
        // where it crosses the edge, not where it was drawn to beyond it
        const f = side === "e" ? (CITY_W - before[0]) / (end[0] - before[0]) : side === "w" ? before[0] / (before[0] - end[0]) : side === "s" ? (CITY_H - before[1]) / (end[1] - before[1]) : before[1] / (before[1] - end[1]);
        const t = Number.isFinite(f) ? Math.max(0, Math.min(1, f)) : 1;
        return [before[0] + (end[0] - before[0]) * t, before[1] + (end[1] - before[1]) * t];
      }
    }
  return null;
}
/** the end of the road that comes nearest a town's edge on that side, or of the path where it has no road; none, and it is the middle of the side */
function lane(city: City, side: Side): Pt {
  const { w, h } = cityGround(city);
  const from = ([x, y]: Pt) => (side === "e" ? w - x : side === "w" ? x : side === "s" ? h - y : y);
  const mid: Pt = side === "e" ? [w - 6, h / 2] : side === "w" ? [6, h / 2] : side === "s" ? [w / 2, h - 6] : [w / 2, 6];
  const roads = city.streets.filter((s) => s.kind === "road");
  const all = (roads.length ? roads : city.streets.filter((s) => s.kind !== "track")).flatMap((s) => [s.line[0], s.line[s.line.length - 1]]);
  // a road that stops within the town leads nowhere
  const out = all.filter(([x, y]) => Math.min(x, y, w - x, h - y) < 14);
  const ends = out.length ? out : all;
  // the nearest the edge, and of those the one most in the middle of it
  const cost = (p: Pt) => from(p) + 0.12 * Math.hypot(p[0] - mid[0], p[1] - mid[1]);
  return ends.sort((a, b) => cost(a) - cost(b))[0] ?? mid;
}
/** the way a town's path is heading where it ends, as it is seen; null when it is not the end of one */
function heading(city: City, end: Pt): P | null {
  for (const { line } of city.streets)
    for (const l of [line, [...line].reverse()]) {
      const [last, before] = [l[l.length - 1], l[l.length - 2]];
      if (last !== end) continue;
      const f = frameOf(city);
      const [a, b] = [onCard(before, f), onCard(last, f)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return { x: (b[0] - a[0]) / len, y: (b[1] - a[1]) / len };
    }
  return null;
}
/** where a way leaves a city on that side: by its own road; with none, from the middle of the side */
export function gate(city: City, way: "highway" | "rail", side: Side): Pt {
  if (city.head.work) return lane(city, side);
  const own = exit(city, way, side);
  if (own) return own;
  return side === "e" ? [CITY_W, CITY_H / 2] : side === "w" ? [0, CITY_H / 2] : side === "s" ? [CITY_W / 2, CITY_H] : [CITY_W / 2, 0];
}

/** how far a railway that has much to climb in a narrow gap may lean over the edge of a town, metres */
const INTO = 22;
/** the sides a railway between two towns leaves them by: their tracks run east and west */
export function railSides(a: Box, b: Box): [RailSide, RailSide] {
  const dx = b.x + b.w / 2 - a.x - a.w / 2;
  const first = dx >= 0 ? "e" : "w";
  // one over the other: out on one side, and in again by the same
  return [first, Math.abs(dx) < (a.w + b.w) / 4 ? first : first === "e" ? "w" : "e"];
}
/** a railway goes on from the end of one town's track to the end of the other's, level with each as it leaves */
function rails(a: Box, b: Box, ca: City, cb: City): P[] | null {
  const [sa, sb] = railSides(a, b);
  const [ra, rb] = [railOf(ca, sa), railOf(cb, sb)];
  if (!ra || !rb) return null;
  const p = groundPoint(a, pointAlong(ra.line, ra.length - INNER).p, ca);
  const q = groundPoint(b, pointAlong(rb.line, rb.length - INNER).p, cb);
  // out and in again on one side it goes round in as good as a half circle; else it leans over all the way there
  const across = Math.abs(q.x - p.x);
  const reach = sa === sb ? Math.max((Math.abs(q.y - p.y) / SLANT) * 0.68, across * 0.6) : Math.max(across * 0.55, Math.min(across + INTO * (a.w / shown(ca).w), (Math.abs(q.y - p.y) / SLANT) * 0.5));
  return [p, { x: p.x + (sa === "e" ? reach : -reach), y: p.y }, { x: q.x + (sb === "e" ? reach : -reach), y: q.y }, q];
}

/** a way laid on the ground two towns stand on: seen from the south as they are, so narrower where it runs east and west (`ground`: its line before that, drawn squashed by SLANT) */
function onGround([p, c, d, q]: P[]): Pick<Laid, "route" | "fine"> {
  const as = (k: number) => [p, c, d, q].map((o) => `${o.x.toFixed(2)} ${(o.y * k).toFixed(2)}`);
  const path = (l: string[]) => `M${l[0]}C${l[1]} ${l[2]} ${l[3]}`;
  return { route: { pts: bezier(p, c, d, q), d: path(as(1)), clip: null, ground: path(as(1 / SLANT)) }, fine: bezier(p, c, d, q, 260) };
}
/** where a way takes over from a town's own road: its end, or as good as, for both are thin enough to see through and would show twice where they lay on one another */
export const INNER = 0;
/** the ways into a town by its roads (by its paths, where it has none), and how each is heading as it is seen. `key`: the road (Spur.key) */
export function gates(city: City): Array<{ key: string; at: Pt; h: P }> {
  const seen = ([x, y]: Pt): P => {
    const l = Math.hypot(x, y * SLANT) || 1;
    return { x: x / l, y: (y * SLANT) / l };
  };
  const spurs = spursOf(city.streets, deepOf(city));
  if (spurs.length)
    return spurs.map((s) => {
      const { p, dir } = pointAlong(s.line, INNER);
      return { key: s.key, at: p, h: seen([-dir[0], -dir[1]]) };
    });
  return city.streets.flatMap((s, i) => (s.kind === "track" ? [] : [s.line, [...s.line].reverse()].flatMap((l, e) => {
    const [last, before] = [l[l.length - 1], l[l.length - 2]];
    return leadsOut(last, deepOf(city)) ? [{ key: `${i}${e ? "a" : "b"}`, at: last, h: seen([last[0] - before[0], last[1] - before[1]]) }] : [];
  })));
}

/** a way to be laid: what it is, and what stands at each end of it */
export interface Way {
  id: string;
  way: CityWay;
  a: Box;
  b: Box;
  ca: City;
  cb: City;
}
/** where one way goes over another: how far along the one on top, px on the grid's ground, and how far to either side its bridge reaches */
export interface Bridge {
  s: number;
  half: number;
  /** how high it is there, metres */
  high: number;
}
export interface Laid {
  route: WireRoute;
  /** the same line in smaller steps, between two towns, and how many pixels of the grid a metre of them is */
  fine?: P[];
  k: number;
  /** the roads it takes in the two towns */
  by: [string, string] | null;
  over: Bridge[];
  /** how far along it others go over it, px on the grid's ground */
  under: number[];
  /** where a railway is on its level, for want of room for a bridge: how far along, px on the grid's ground, and is a train there */
  level: Array<{ s: number; near: Near }>;
  /** what it passes under: the cards that stand on it */
  cut: Box[];
}
/** half as wide as it is drawn between two towns, metres (city.css) */
const HALF: Record<CityWay, number> = { highway: ROAD.drive / 2, rail: 1.7, air: 0 };
const ground = (p: P): P => ({ x: p.x, y: p.y / SLANT });
/** where two lines on the grid cross: how far along the first and along the other, and the sine of the angle between them, on the ground */
function crossings(a: readonly P[], b: readonly P[]): Array<{ s: number; u: number; sin: number }> {
  const out: Array<{ s: number; u: number; sin: number }> = [];
  const [ga, gb] = [a.map(ground), b.map(ground)];
  let run = 0;
  for (let i = 1; i < ga.length; i++) {
    const [p, q] = [ga[i - 1], ga[i]];
    const [rx, ry] = [q.x - p.x, q.y - p.y];
    const lr = Math.hypot(rx, ry);
    let along = 0;
    for (let j = 1; j < gb.length; j++) {
      const [c, d] = [gb[j - 1], gb[j]];
      const [sx, sy] = [d.x - c.x, d.y - c.y];
      const ls = Math.hypot(sx, sy);
      const from = along;
      along += ls;
      const k = rx * sy - ry * sx;
      if (Math.abs(k) < 1e-9) continue;
      const t = ((c.x - p.x) * sy - (c.y - p.y) * sx) / k;
      const u = ((c.x - p.x) * ry - (c.y - p.y) * rx) / k;
      if (t >= 0 && t < 1 && u >= 0 && u < 1) out.push({ s: run + lr * t, u: from + ls * u, sin: Math.abs(k) / (lr * ls || 1) });
    }
    run += lr;
  }
  return out;
}
/** pixels of the grid a metre of the smaller of its two ends */
const metre = (w: Way) => Math.min(w.a.w / shown(w.ca).w, w.b.w / shown(w.cb).w);
/** the bend a road between towns keeps to, metres */
const WIDE = 48;
/** and what a bridge's ramp wants of it before the end */
const RUN_UP = 45;
/** the shortest ramp a railway climbs by, metres */
const LEAST_RAMP = 14;
/** how far it goes on as it set out before it turns, of the distance between its ends */
const REACH = [0.24, 0.36, 0.52, 0.75, 1.05, 1.4];
/** how high one goes over another: over a road a pod's height and its deck, over a railway a train's, metres */
const HIGH: Record<CityWay, number> = { highway: 3.5, rail: 4.9, air: 0 };
const thinned = (l: readonly P[]) => l.filter((_, i) => i % 6 === 0 || i === l.length - 1);
const on = (o: P, r: Box, pad = 0) => o.x > r.x - pad && o.x < r.x + r.w + pad && o.y > r.y - pad && o.y < r.y + r.h + pad;
/** a road from the end of one town's to the end of the other's: of all the pairs, the shortest that keeps off both towns, off what else stands on the grid, off the roads that others took, and across as few ways as may be. It may go under a card; it would rather not */
function road(w: Way, cards: readonly Box[], taken: ReadonlySet<string>, laid: readonly Laid[], own: readonly P[][]): { line: P[]; by: [string, string] } | null {
  let best: { line: P[]; cost: number; by: [string, string] } | null = null;
  const inside = (o: P, r: Box) => o.x > r.x + r.w * 0.03 && o.x < r.x + r.w * 0.97 && o.y > r.y + r.h * 0.05 && o.y < r.y + r.h;
  const others = laid.map((l) => ({ pts: thinned(l.route.pts), len: lengthOn(l.route.pts) }));
  // what lies beyond everything that stands is far to go round by
  const all = [w.a, w.b, ...cards];
  const out = { x0: Math.min(...all.map((r) => r.x)), y0: Math.min(...all.map((r) => r.y)), x1: Math.max(...all.map((r) => r.x + r.w)), y1: Math.max(...all.map((r) => r.y + r.h)) };
  const beyond = (o: P) => o.x < out.x0 || o.y < out.y0 || o.x > out.x1 || o.y > out.y1;
  const k = metre(w);
  for (const m of gates(w.ca))
    for (const n of gates(w.cb)) {
      const [p, q] = [groundPoint(w.a, m.at, w.ca), groundPoint(w.b, n.at, w.cb)];
      const far = Math.hypot(q.x - p.x, q.y - p.y);
      const used = (taken.has(`${w.ca.id}/${m.key}`) ? 1 : 0) + (taken.has(`${w.cb.id}/${n.key}`) ? 1 : 0);
      for (const f of REACH) for (const e of REACH) {
        const [r1, r2] = [Math.max(far * f, w.a.w * 0.08), Math.max(far * e, w.b.w * 0.08)];
        const line = [p, { x: p.x + m.h.x * r1, y: p.y + m.h.y * r1 }, { x: q.x + n.h.x * r2, y: q.y + n.h.y * r2 }, q];
        const pts = bezier(line[0], line[1], line[2], line[3], 32);
        let cost = used * w.a.w * 0.35;
        // no tighter a bend than one would drive: what turns within less than WIDE of its own length costs by how much
        let was: P | null = null;
        for (let i = 1; i < pts.length; i++) {
          const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
          cost += d * (inside(pts[i], w.a) || inside(pts[i], w.b) ? 5 : cards.some((r) => on(pts[i], r, -r.w * 0.12)) ? 7 : cards.some((r) => on(pts[i], r)) || beyond(pts[i]) ? 2.5 : 1);
          const [gx, gy] = [pts[i].x - pts[i - 1].x, (pts[i].y - pts[i - 1].y) / SLANT];
          const g = Math.hypot(gx, gy) || 1;
          const now = { x: gx / g, y: gy / g };
          if (was) {
            const turn = Math.acos(Math.max(-1, Math.min(1, now.x * was.x + now.y * was.y)));
            const tight = Math.max(0, 1 - g / (turn * WIDE * k || 1e-6));
            cost += g * tight * tight * 60;
          }
          was = now;
          if (best && cost >= best.cost) break;
        }
        if (best && cost >= best.cost) continue;
        const mine = thinned(pts);
        // a bridge needs a run-up: one that would have to stand by a town's edge, or on its own streets, is no way to go
        for (const o of others) for (const x of crossings(mine, o.pts)) cost += w.a.w * (Math.min(x.u, o.len - x.u) < RUN_UP * k ? 1.1 : 0.12);
        if (best && cost >= best.cost) continue;
        for (const o of own) cost += crossings(mine, o).filter((x) => x.s > 3 * k && x.s < far * 9).length * w.a.w * 1.1;
        if (!best || cost < best.cost) best = { line, cost, by: [m.key, n.key] };
      }
    }
  return best && { line: best.line, by: best.by };
}

/** one way with the rest of them in mind, or null when its two ends stand on one another */
function layOne(w: Way, cards: readonly Box[], taken: ReadonlySet<string>, laid: readonly Laid[], lines: readonly P[][]): Pick<Laid, "route" | "by" | "fine"> | null {
  const { way, a, b, ca, cb } = w;
  if (way === "air") {
    const field = (c: City): Pt => c.buildings.find((x) => x.kind === "airfield")?.pos ?? [cityGround(c).w / 2, cityGround(c).h / 2];
    return { route: flight(groundPoint(a, field(ca), ca), groundPoint(b, field(cb), cb)), by: null };
  }
  const dx = b.x + b.w / 2 - a.x - a.w / 2;
  const dy = b.y + b.h / 2 - a.y - a.h / 2;
  const gapX = Math.max(b.x - a.x - a.w, a.x - b.x - b.w);
  const gapY = Math.max(b.y - a.y - a.h, a.y - b.y - b.h);
  if (Math.max(gapX, gapY) < 0) return null;
  if (ca.head.work && cb.head.work) {
    if (way === "rail") {
      const line = rails(a, b, ca, cb);
      if (line) return { ...onGround(line), by: railSides(a, b) };
    } else {
      const r = road(w, cards, taken, laid, lines);
      if (r) return { ...onGround(r.line), by: r.by };
    }
  }
  // over the wider gap, unless the other way round more of it is their own roads and there is room to turn
  const TURN = 120;
  const pair = (h: boolean): [Side, Side] => (h ? (dx > 0 ? ["e", "w"] : ["w", "e"]) : dy > 0 ? ["s", "n"] : ["n", "s"]);
  const own = (h: boolean) => Number(Boolean(exit(ca, way, pair(h)[0]))) + Number(Boolean(exit(cb, way, pair(h)[1])));
  const wider = gapX >= gapY;
  const across = Math.min(gapX, gapY) > TURN && own(!wider) > own(wider) ? !wider : wider;
  const [sa, sb] = pair(across);
  const [ga, gb] = [gate(ca, way, sa), gate(cb, way, sb)];
  const from = groundPoint(a, ga, ca);
  const to = groundPoint(b, gb, cb);
  const edge = (p: P, r: Box, s: Side): P => ({ x: s === "e" ? r.x + r.w : s === "w" ? r.x : Math.max(r.x + 14, Math.min(r.x + r.w - 14, p.x)), y: s === "s" ? r.y + r.h : s === "n" ? r.y : Math.max(r.y + 14, Math.min(r.y + r.h - 14, p.y)) });
  // a town's own path ends on open ground, and the way goes on from that very end
  const p = ca.head.work ? from : edge(from, a, sa);
  const q = cb.head.work ? to : edge(to, b, sb);
  const reach = across ? (q.x - p.x) * 0.55 : (q.y - p.y) * 0.55;
  const c = across ? { x: p.x + reach, y: p.y } : { x: p.x, y: p.y + reach };
  const d = across ? { x: q.x - reach, y: q.y } : { x: q.x, y: q.y - reach };
  // and it sets off the way that path was going, unless that is back into the town
  const goes = (city: City, end: Pt, at: P, other: P, was: P): P => {
    const h = city.head.work ? heading(city, end) : null;
    const far = Math.hypot(other.x - at.x, other.y - at.y);
    if (!h || (h.x * (other.x - at.x) + h.y * (other.y - at.y)) / (far || 1) < 0.1) return was;
    return { x: at.x + h.x * far * 0.42, y: at.y + h.y * far * 0.42 };
  };
  Object.assign(c, goes(ca, ga, p, q, c));
  Object.assign(d, goes(cb, gb, q, p, d));
  return { route: { pts: bezier(p, c, d, q), d: `M${p.x} ${p.y}C${c.x} ${c.y} ${d.x} ${d.y} ${q.x} ${q.y}`, clip: null }, by: null };
}

/** in what order ways are laid, and drawn: the roads lowest, the railways over them, and the flights over everything */
export const RANK: Record<CityWay, number> = { highway: 0, rail: 1, air: 2 };
export const inOrder = <T extends { id: string; way: CityWay }>(l: readonly T[]): T[] => [...l].sort((x, y) => RANK[x.way] - RANK[y.way] || (x.id < y.id ? -1 : 1));
/**
 * Every way on the grid, laid together, so that no two are at odds. The railways come first, for a track can only go
 * straight on; the roads find their way round them, each from a road of its town's that no other has taken while there
 * is one. Where two cross, the one drawn later goes over on a bridge. `cards`: what else stands on the grid.
 */
export function layAll(ways: readonly Way[], cards: readonly Box[]): Map<string, Laid> {
  const out = new Map<string, Laid>();
  const taken = new Set<string>();
  const order = inOrder(ways);
  const towns = new Map(ways.flatMap((w) => [[w.ca.id, { c: w.ca, r: w.a }], [w.cb.id, { c: w.cb, r: w.b }]] as const).filter(([, t]) => t.c.head.work));
  // every town's own tracks and roads, which a road between two others had best not run over
  const own = [...towns.values()].flatMap(({ c, r }) => [...(["e", "w"] as const).map((s) => railOf(c, s)?.line ?? []), ...spursOf(c.streets, deepOf(c)).map((s) => s.line)].map((l) => l.map((p) => groundPoint(r, p, c))));
  for (const w of [...order.filter((x) => x.way !== "highway"), ...order.filter((x) => x.way === "highway")]) {
    const ends = new Set([w.ca.id, w.cb.id]);
    const others = ways.flatMap((o) => [[o.ca.id, o.a], [o.cb.id, o.b]] as const).filter(([id]) => !ends.has(id)).map(([, r]) => r);
    const at = layOne(w, [...cards, ...others], taken, [...out.values()].filter((l) => l.route.ground), own);
    if (!at) continue;
    if (at.by && w.way === "highway") {
      taken.add(`${w.ca.id}/${at.by[0]}`);
      taken.add(`${w.cb.id}/${at.by[1]}`);
    }
    // between towns it lies over what stands there, faintly (town/WayPlates.tsx); any other goes under it
    const cut = w.way === "air" || at.by ? [] : cards.filter((r) => at.route.pts.some((o) => on(o, r, 30)));
    out.set(w.id, { ...at, k: metre(w), over: [], under: [], level: [], cut });
  }
  order.forEach((w, i) => {
    const top = out.get(w.id);
    if (!top?.route.ground) return;
    const { k } = top;
    const len = lengthOn(top.route.pts);
    for (const o of order.slice(0, i)) {
      const low = out.get(o.id);
      if (!low?.route.ground) continue;
      for (const x of crossings(top.route.pts, low.route.pts)) {
        const half = Math.min(16, (HALF[o.way] + 1.6) / Math.max(0.2, x.sin) + 1.2) * k;
        const room = Math.min(x.s, len - x.s);
        // a railway with no room to climb crosses a road on its level, behind barriers
        if (w.way === "rail" && o.way === "highway" && room < half + LEAST_RAMP * k) {
          low.level.push({ s: x.u, near: nearOnWay(w.id, x.s / len) });
          continue;
        }
        // two that leave a town by one road part there: that is a fork, not a crossing
        if (room < 10 * k) continue;
        top.over.push({ s: x.s, half, high: HIGH[o.way] });
        low.under.push(x.u);
      }
    }
  });
  // and a town's own track, where a road between towns comes over it
  for (const w of order) {
    const low = out.get(w.id);
    if (w.way !== "highway" || !low?.by) continue;
    const len = lengthOn(low.route.pts);
    for (const { c, r } of towns.values()) for (const side of ["e", "w"] as const) {
      const rail = railOf(c, side);
      if (!rail) continue;
      for (const x of crossings(low.route.pts, rail.line.map((p) => groundPoint(r, p, c)))) if (x.s > 4 * low.k && x.s < len - 4 * low.k) low.level.push({ s: x.s, near: nearOnTrack(c, side, x.u / (r.w / shown(c).w)) });
    }
    // two tracks side by side have one barrier
    low.level = low.level.sort((a, b) => a.s - b.s).reduce<Laid["level"]>((all, x) => {
      const last = all[all.length - 1];
      if (!last || x.s - last.s > 14 * low.k) return [...all, x];
      return [...all.slice(0, -1), { s: (last.s + x.s) / 2, near: (t) => last.near(t) || x.near(t) }];
    }, []);
  }
  return out;
}
export const lengthOn = (pts: readonly P[]) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, (p.y - pts[i - 1].y) / SLANT) : 0), 0);
/** a flight climbs between two airfields: a shallow arc */
export function flight(a: P, b: P): WireRoute {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const rise = Math.min(420, len * 0.22) * (dx >= 0 ? -1 : 1);
  const c = { x: (a.x + b.x) / 2 - (dy / len) * rise, y: (a.y + b.y) / 2 + (dx / len) * rise };
  const pts = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    return { x: (1 - t) ** 2 * a.x + 2 * t * (1 - t) * c.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * t * (1 - t) * c.y + t * t * b.y };
  });
  return { pts, d: `M${a.x} ${a.y}Q${c.x} ${c.y} ${b.x} ${b.y}`, clip: null };
}
