/**
 * Where a way between two cities runs, from what the two are: it leaves each where that city's own road or line runs
 * off its ground, or from its airfield. Pure: city/ways.tsx says where the cards stand.
 */
import { CITY_H, CITY_W, TOWN_H, TOWN_W, type City, type CityWay, type Pt } from "@foundation/protocol";
import type { WireRoute } from "../shell/routeRegistry";
import { railOf, type Side as RailSide } from "./town/traffic";
import { onCard, SEEN, SLANT } from "./town/view";

export interface P {
  x: number;
  y: number;
}
export interface Box extends P {
  w: number;
  h: number;
}
const bezier = (a: P, c: P, d: P, b: P): P[] =>
  Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    const u = 1 - t;
    return { x: u ** 3 * a.x + 3 * u * u * t * c.x + 3 * u * t * t * d.x + t ** 3 * b.x, y: u ** 3 * a.y + 3 * u * u * t * c.y + 3 * u * t * t * d.y + t ** 3 * b.y };
  });

/** what a city's box on the grid shows of it, metres: a town's is its picture, seen from the south */
export const shown = (c: City) => (c.head.work ? SEEN : { w: CITY_W, h: CITY_H });
/** a point of a city's ground, on the grid */
function onGrid(box: Box, p: Pt, c: City): P {
  if (c.head.work) {
    const k = box.w / SEEN.w;
    const [x, y] = onCard(p);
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
  const [w, h] = [TOWN_W, TOWN_H];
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
      const [a, b] = [onCard(before), onCard(last)];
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
  const p = onGrid(a, ra.line[ra.line.length - 1], ca);
  const q = onGrid(b, rb.line[rb.line.length - 1], cb);
  const reach = Math.max(sa === sb ? Math.abs(q.y - p.y) * 0.62 : 0, Math.abs(q.x - p.x) * 0.5);
  return [p, { x: p.x + (sa === "e" ? reach : -reach), y: p.y }, { x: q.x + (sb === "e" ? reach : -reach), y: q.y }, q];
}

/** a way laid on the ground two towns stand on: seen from the south as they are, so narrower where it runs east and west (`ground`: its line before that, drawn squashed by SLANT) */
function onGround([p, c, d, q]: P[]): WireRoute {
  const as = (k: number) => [p, c, d, q].map((o) => `${o.x.toFixed(2)} ${(o.y * k).toFixed(2)}`);
  const path = (l: string[]) => `M${l[0]}C${l[1]} ${l[2]} ${l[3]}`;
  return { pts: bezier(p, c, d, q), d: path(as(1)), clip: null, ground: path(as(1 / SLANT)) };
}
/** the ends of a town's roads at its edge (of its paths, where it has none), and how each is heading as it is seen */
function gates(city: City): Array<{ at: Pt; h: P }> {
  const roads = city.streets.filter((s) => s.kind === "road");
  const of = roads.length ? roads : city.streets.filter((s) => s.kind !== "track");
  return of
    .flatMap((s) => [s.line[0], s.line[s.line.length - 1]])
    .filter(([x, y]) => Math.min(x, y, TOWN_W - x, TOWN_H - y) < 14)
    .flatMap((at) => {
      const h = heading(city, at);
      return h ? [{ at, h }] : [];
    });
}
/** a road between two towns goes on from the end of one's to the end of the other's: the two that make the shortest way which stays off both towns and touches nothing else */
function road(a: Box, b: Box, ca: City, cb: City, clear: (pts: P[]) => boolean): P[] | null {
  let best: { line: P[]; cost: number } | null = null;
  const within = (o: P, r: Box) => o.x > r.x + r.w * 0.05 && o.x < r.x + r.w * 0.95 && o.y > r.y + r.h * 0.08 && o.y < r.y + r.h * 0.96;
  for (const m of gates(ca))
    for (const n of gates(cb)) {
      const [p, q] = [onGrid(a, m.at, ca), onGrid(b, n.at, cb)];
      const far = Math.hypot(q.x - p.x, q.y - p.y);
      for (const f of [0.15, 0.35, 0.6, 0.95]) {
        const reach = Math.max(far * f, a.w * 0.05);
        const line = [p, { x: p.x + m.h.x * reach, y: p.y + m.h.y * reach }, { x: q.x + n.h.x * reach, y: q.y + n.h.y * reach }, q];
        const pts = bezier(line[0], line[1], line[2], line[3]);
        let cost = 0;
        for (let i = 1; i < pts.length; i++) {
          const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
          cost += d * (within(pts[i], a) || within(pts[i], b) ? 5 : 1);
        }
        if ((!best || cost < best.cost) && clear(pts)) best = { line, cost };
      }
    }
  return best?.line ?? null;
}

export function lay(way: CityWay, a: Box, b: Box, ca: City, cb: City, others: () => Box[]): WireRoute | null {
  if (way === "air") {
    const field = (c: City): Pt => c.buildings.find((x) => x.kind === "airfield")?.pos ?? (c.head.work ? [TOWN_W / 2, TOWN_H / 2] : [CITY_W / 2, CITY_H / 2]);
    return flight(onGrid(a, field(ca), ca), onGrid(b, field(cb), cb));
  }
  const dx = b.x + b.w / 2 - a.x - a.w / 2;
  const dy = b.y + b.h / 2 - a.y - a.h / 2;
  const gapX = Math.max(b.x - a.x - a.w, a.x - b.x - b.w);
  const gapY = Math.max(b.y - a.y - a.h, a.y - b.y - b.h);
  if (Math.max(gapX, gapY) < 0) return null;
  const cards = others();
  const clear = (pts: P[]) => !cards.some((r) => pts.some((o) => o.x > r.x - 14 && o.x < r.x + r.w + 14 && o.y > r.y - 14 && o.y < r.y + r.h + 14));
  const line = ca.head.work && cb.head.work ? (way === "rail" ? rails(a, b, ca, cb) : road(a, b, ca, cb, clear)) : null;
  if (line) {
    const laid = onGround(line);
    return clear(laid.pts) ? laid : null;
  }
  // over the wider gap, unless the other way round more of it is their own roads and there is room to turn
  const TURN = 120;
  const pair = (h: boolean): [Side, Side] => (h ? (dx > 0 ? ["e", "w"] : ["w", "e"]) : dy > 0 ? ["s", "n"] : ["n", "s"]);
  const own = (h: boolean) => Number(Boolean(exit(ca, way, pair(h)[0]))) + Number(Boolean(exit(cb, way, pair(h)[1])));
  const wider = gapX >= gapY;
  const across = Math.min(gapX, gapY) > TURN && own(!wider) > own(wider) ? !wider : wider;
  const [sa, sb] = pair(across);
  const [ga, gb] = [gate(ca, way, sa), gate(cb, way, sb)];
  const from = onGrid(a, ga, ca);
  const to = onGrid(b, gb, cb);
  const edge = (p: P, r: Box, s: Side): P => ({ x: s === "e" ? r.x + r.w : s === "w" ? r.x : Math.max(r.x + 14, Math.min(r.x + r.w - 14, p.x)), y: s === "s" ? r.y + r.h : s === "n" ? r.y : Math.max(r.y + 14, Math.min(r.y + r.h - 14, p.y)) });
  // a town's own path ends on open ground, and the way goes on from that very end
  const p = ca.head.work ? from : edge(from, a, sa);
  const q = cb.head.work ? to : edge(to, b, sb);
  const reach = across ? (q.x - p.x) * 0.55 : (q.y - p.y) * 0.55;
  const c = across ? { x: p.x + reach, y: p.y } : { x: p.x, y: p.y + reach };
  const d = across ? { x: q.x - reach, y: q.y } : { x: q.x, y: q.y - reach };
  // and it sets off the way that path was going, unless that is back into the town
  const on = (city: City, end: Pt, at: P, other: P, was: P): P => {
    const h = city.head.work ? heading(city, end) : null;
    const far = Math.hypot(other.x - at.x, other.y - at.y);
    if (!h || (h.x * (other.x - at.x) + h.y * (other.y - at.y)) / (far || 1) < 0.1) return was;
    return { x: at.x + h.x * far * 0.42, y: at.y + h.y * far * 0.42 };
  };
  Object.assign(c, on(ca, ga, p, q, c));
  Object.assign(d, on(cb, gb, q, p, d));
  const pts = bezier(p, c, d, q);
  if (!clear(pts)) return null;
  return { pts, d: `M${p.x} ${p.y}C${c.x} ${c.y} ${d.x} ${d.y} ${q.x} ${q.y}`, clip: null };
}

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
