/**
 * Where a way between two cities runs, from what the two are: it leaves each where that city's own road or line runs
 * off its ground, or from its airfield. Pure: city/ways.tsx says where the cards stand.
 */
import { CITY_H, CITY_W, type City, type CityWay, type Pt } from "@foundation/protocol";
import type { WireRoute } from "../shell/routeRegistry";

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

/** a point of a city's ground, on the grid */
function onGrid(box: Box, p: Pt): P {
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
/** where a way leaves a city on that side: by its own road; with none, from the middle of the side */
export function gate(city: City, way: "highway" | "rail", side: Side): Pt {
  const own = exit(city, way, side);
  if (own) return own;
  return side === "e" ? [CITY_W, CITY_H / 2] : side === "w" ? [0, CITY_H / 2] : side === "s" ? [CITY_W / 2, CITY_H] : [CITY_W / 2, 0];
}

export function lay(way: CityWay, a: Box, b: Box, ca: City, cb: City, others: () => Box[]): WireRoute | null {
  if (way === "air") {
    const field = (c: City): Pt => c.buildings.find((x) => x.kind === "airfield")?.pos ?? [CITY_W / 2, CITY_H / 2];
    return flight(onGrid(a, field(ca)), onGrid(b, field(cb)));
  }
  const dx = b.x + b.w / 2 - a.x - a.w / 2;
  const dy = b.y + b.h / 2 - a.y - a.h / 2;
  const gapX = Math.max(b.x - a.x - a.w, a.x - b.x - b.w);
  const gapY = Math.max(b.y - a.y - a.h, a.y - b.y - b.h);
  if (Math.max(gapX, gapY) < 0) return null;
  // over the wider gap, unless the other way round more of it is their own roads and there is room to turn
  const TURN = 120;
  const pair = (h: boolean): [Side, Side] => (h ? (dx > 0 ? ["e", "w"] : ["w", "e"]) : dy > 0 ? ["s", "n"] : ["n", "s"]);
  const own = (h: boolean) => Number(Boolean(exit(ca, way, pair(h)[0]))) + Number(Boolean(exit(cb, way, pair(h)[1])));
  const wider = gapX >= gapY;
  const across = Math.min(gapX, gapY) > TURN && own(!wider) > own(wider) ? !wider : wider;
  const [sa, sb] = pair(across);
  const from = onGrid(a, gate(ca, way, sa));
  const to = onGrid(b, gate(cb, way, sb));
  const edge = (p: P, r: Box, s: Side): P => ({ x: s === "e" ? r.x + r.w : s === "w" ? r.x : Math.max(r.x + 14, Math.min(r.x + r.w - 14, p.x)), y: s === "s" ? r.y + r.h : s === "n" ? r.y : Math.max(r.y + 14, Math.min(r.y + r.h - 14, p.y)) });
  const p = edge(from, a, sa);
  const q = edge(to, b, sb);
  const reach = across ? (q.x - p.x) * 0.55 : (q.y - p.y) * 0.55;
  const c = across ? { x: p.x + reach, y: p.y } : { x: p.x, y: p.y + reach };
  const d = across ? { x: q.x - reach, y: q.y } : { x: q.x, y: q.y - reach };
  const pts = bezier(p, c, d, q);
  if (others().some((r) => pts.some((o) => o.x > r.x - 14 && o.x < r.x + r.w + 14 && o.y > r.y - 14 && o.y < r.y + r.h + 14))) return null;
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
