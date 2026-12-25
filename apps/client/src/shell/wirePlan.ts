/**
 * Where every data line on this grid runs, worked out once for both wire layers (DESIGN §5.1). The layers ask each
 * frame; the answer is the same object until a card, a section or a line has moved, and then only the sections that
 * changed are planned again (linePlan.ts, pure).
 *
 * A wire between two typed ports has its two places given (shell/ports.ts) and keeps the plain road of rules 1 to 5.
 * Any other line has at least one end free to take the side of its card that faces the other: a table, a map, a note,
 * a chart, or a section a formula reads. Where those ends came out is said here too, for the nubs drawn on the cards.
 */

import type { LinkDoc } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { workbook } from "../engine/workbook";
import { getState, objectWorldRect, sectionBodyRect, sectionCardRect, sharedSection, wireClipRect, type AnyObject, type AppState } from "../state/store";
import type { DataChannel } from "./channelModel";
import { dataChannels } from "./channels";
import { planLines, type PlanEnd, type Planned } from "./linePlan";
import { anchorsVersion } from "./portAnchors";
import { endPanel, endRect, obstaclesFor, passedUnder, portPoint, portSide, sectionEndRect } from "./ports";
import type { WireRoute } from "./routeRegistry";
import { polyline, routeSides, type P, type Rect, type Side } from "./wireGeometry";

export interface PlannedRoute extends WireRoute {
  /** what is drawn at rest: the road, less any trunk another line already draws */
  own: { pts: P[]; d: string; starts: boolean; ends: boolean };
  /** the cards its chip keeps off: those it goes between, and for a line between sections every card it may pass under */
  among?: Rect[];
}

export interface WirePlan {
  version: number;
  routes: Map<string, PlannedRoute>;
}

/** where a line meets a card that has no ports: the side, and how far along it in the card's own px */
export interface NubAt {
  dir: "in" | "out";
  side: Side;
  at: number;
}

const BETWEEN = 480; // between sections a turn may be one long diagonal
const REACH = 400; // how far beyond a line's ends a card may still be in its way

/** the channels a road is drawn for: a section read by a table inside it has none, and nothing leaves a card that is gone */
export function drawnChannels(): DataChannel[] {
  const st = getState();
  const there = (id: string) => Boolean(st.sections[id] ?? objectOf(st, id));
  return dataChannels().filter((c) => there(c.from) && there(c.to) && !(st.sections[c.from] && st.tables[c.to]?.sectionId === c.from));
}

const objectOf = (st: AppState, id: string): AnyObject | undefined => st.tables[id] ?? st.maps[id] ?? st.notes[id] ?? st.panels[id] ?? st.media[id];

let books = 0;
let listening = false;
let last: WirePlan = { version: 0, routes: new Map() };
let lastFrame: unknown = null;
let lastFrom: unknown[] = [];
let lastAt = new Float64Array(0);
let channels: DataChannel[] = [];
const yards = new Map<string, { key: string; lines: Map<string, Planned> }>();

/** this frame's plan */
export function wirePlan(): WirePlan {
  // both layers ask in one frame: the second is told what the first was
  const frame = document.hidden ? null : document.timeline.currentTime;
  if (frame !== null && frame === lastFrame) return last;
  lastFrame = frame;
  if (!listening) {
    listening = true;
    workbook.subscribeAll(() => void books++);
  }
  const st = getState();
  const from = [st.grid, st.sections, st.links, st.tables, st.maps, st.notes, st.panels, st.media, books, anchorsVersion()];
  const listed = from.every((v, i) => v === lastFrom[i]);
  if (!listed) channels = drawnChannels();
  if (!channels.length && !last.routes.size) {
    lastFrom = from;
    return last;
  }
  const rects = new Map<string, Rect & { s: number }>();
  const objects: AnyObject[] = [];
  for (const kind of [st.tables, st.maps, st.notes, st.media, st.panels])
    for (const o of Object.values(kind) as AnyObject[]) {
      const r = objectWorldRect(o);
      if (!r) continue;
      rects.set(o.id, r);
      objects.push(o);
    }
  const sections = Object.values(st.sections).map((s) => ({ id: s.id, rect: sectionCardRect(st.grid, s) }));
  const at = new Float64Array((objects.length + sections.length) * 4);
  let n = 0;
  for (const r of [...rects.values(), ...sections.map((s) => s.rect)]) {
    at[n++] = r.x;
    at[n++] = r.y;
    at[n++] = r.w;
    at[n++] = r.h;
  }
  if (listed && at.length === lastAt.length && at.every((v, i) => v === lastAt[i])) return last;
  lastFrom = from;
  lastAt = at;
  last = { version: last.version + 1, routes: planAll(st, channels, objects, rects, sections) };
  return last;
}

function planAll(st: AppState, list: DataChannel[], objects: AnyObject[], rects: Map<string, Rect & { s: number }>, sections: Array<{ id: string; rect: Rect }>): Map<string, PlannedRoute> {
  const links = Object.values(st.links);
  const portLines: Array<{ c: DataChannel; l: LinkDoc }> = [];
  const free: Array<{ c: DataChannel; from: PlanEnd; to: PlanEnd; home: string | null; key: string }> = [];
  const wires = new Map(links.map((l) => [l.id, l]));
  const end = (c: DataChannel, dir: "from" | "to"): PlanEnd | null => {
    const id = c[dir];
    const l = c.how === "wire" ? wires.get(c.id) : undefined;
    const p = l && endPanel(id);
    if (l && p) {
      const at = portPoint(p, l[dir].port, l.id, links);
      const rect = endRect(rects, id);
      return at && rect ? { card: id, rect, port: { side: portSide(p, l[dir].port, l.id), at } } : null;
    }
    const r = rects.get(id);
    if (r) return { card: id, rect: r, s: r.s };
    const sec = sectionEndRect(id);
    return sec ? { card: id, rect: sec } : null;
  };
  const degree = new Map<string, number>();
  for (const c of list) {
    const a = end(c, "from");
    const b = end(c, "to");
    if (!a || !b) continue;
    if (a.port && b.port) {
      portLines.push({ c, l: wires.get(c.id)! });
      continue;
    }
    if (!a.port) degree.set(`out ${a.card}`, (degree.get(`out ${a.card}`) ?? 0) + 1);
    if (!b.port) degree.set(`in ${b.card}`, (degree.get(`in ${b.card}`) ?? 0) + 1);
    const oa = objectOf(st, c.from);
    const ob = objectOf(st, c.to);
    const home = (oa && ob && sharedSection(oa, ob)?.id) ?? null;
    free.push({ c, from: a, to: b, home, key: home ?? `${oa?.sectionId ?? c.from} ${ob?.sectionId ?? c.to}` });
  }
  const out = new Map<string, PlannedRoute>();
  // a line between sections passes under what stands between them (DESIGN 5.1.10), so its chip minds every card
  const every = FLOWFORM ? undefined : objects.map((o) => rects.get(o.id)).filter((r) => r !== undefined);
  // a line that came out where it was is the same object, so the layers write nothing for it
  const lay = (id: string, r: PlannedRoute) => {
    const was = last.routes.get(id);
    const still = was && was.d === r.d && was.own.d === r.own.d && was.own.starts === r.own.starts && was.own.ends === r.own.ends && String(was.clip && Object.values(was.clip)) === String(r.clip && Object.values(r.clip));
    if (still) was.among = r.among;
    out.set(id, still ? was : r);
  };
  const clipOf = (c: DataChannel) => {
    const a = objectOf(st, c.from);
    const b = objectOf(st, c.to);
    return a && b ? wireClipRect(a, b) : null;
  };

  // port to port: the plain road, in lanes where wires share a card
  const lanes = (dir: "from" | "to") => {
    const groups = new Map<string, LinkDoc[]>();
    for (const { l } of portLines) groups.set(l[dir].panel, [...(groups.get(l[dir].panel) ?? []), l]);
    const other = dir === "from" ? "to" : "from";
    const y = (l: LinkDoc) => (sectionEndRect(l[other].panel) ?? rects.get(l[other].panel))?.y ?? 0;
    const lane = new Map<string, number>();
    for (const g of groups.values()) g.sort((a, b) => y(a) - y(b) || a.id.localeCompare(b.id)).forEach((l, i) => lane.set(l.id, i - (g.length - 1) / 2));
    return lane;
  };
  const into = lanes("to");
  const outOf = lanes("from");
  for (const { c, l } of portLines) {
    const a = end(c, "from")!;
    const b = end(c, "to")!;
    const classic = a.port!.side === "right" && b.port!.side === "left";
    const pts = routeSides(a.port!.at, a.port!.side, b.port!.at, b.port!.side, {
      src: a.rect,
      dst: b.rect,
      lane: classic ? (into.get(l.id) ?? 0) : 0,
      srcLane: classic ? (outOf.get(l.id) ?? 0) : 0,
      obstacles: obstaclesFor(rects, c.from, c.to),
    });
    const d = polyline(pts);
    lay(c.id, { pts, d, clip: clipOf(c), own: { pts, d, starts: true, ends: true }, among: objectOf(st, c.from)?.sectionId === objectOf(st, c.to)?.sectionId ? undefined : every });
  }

  // the rest, a yard at a time: only a yard something moved in is planned again
  const groups = new Map<string, typeof free>();
  for (const f of free) {
    f.from.many = (degree.get(`out ${f.from.card}`) ?? 0) > 1;
    f.to.many = (degree.get(`in ${f.to.card}`) ?? 0) > 1;
    const g = groups.get(f.key);
    if (g) g.push(f);
    else groups.set(f.key, [f]);
  }
  for (const k of yards.keys()) if (!groups.has(k)) yards.delete(k);
  const nubs = new Map<string, NubAt[]>();
  for (const [key, g] of groups) {
    const home = g[0].home;
    const bounds = home ? sectionBodyRect(st.grid, st.sections[home]) : null;
    const cards = yardCards(g, home, objects, rects, sections);
    const among = home ? objects.filter((o) => o.sectionId === home).map((o) => rects.get(o.id)!) : (every ?? cards);
    const lines = g.map((f) => ({ id: f.c.id, from: f.from, to: f.to }));
    const say = JSON.stringify([bounds, cards, lines], (_, v: unknown) => (typeof v === "number" ? Math.round(v * 10) / 10 : v));
    let yard = yards.get(key);
    if (yard?.key !== say) {
      yard = { key: say, lines: planLines({ lines, cards, bounds, turn: home ? undefined : BETWEEN }) };
      yards.set(key, yard);
    }
    for (const f of g) {
      const p = yard.lines.get(f.c.id);
      if (!p) continue;
      lay(f.c.id, { pts: p.pts, d: polyline(p.pts), clip: clipOf(f.c), own: { pts: p.own, d: polyline(p.own), starts: p.starts, ends: p.ends }, among });
      for (const [dir, e, side, pt] of [["out", f.from, p.from, p.pts[0]], ["in", f.to, p.to, p.pts[p.pts.length - 1]]] as const) {
        if (e.port) continue;
        const along = side === "left" || side === "right" ? pt.y - e.rect.y : pt.x - e.rect.x;
        const list = nubs.get(e.card) ?? [];
        const mine = { dir, side, at: Math.round(along / (e.s ?? 1)) };
        if (!list.some((o) => o.dir === dir && o.side === side && Math.abs(o.at - mine.at) < 2)) list.push(mine);
        nubs.set(e.card, list);
      }
    }
  }
  tellNubs(nubs);
  return out;
}

/** what a yard's lines go round: its section's cards but its pictures; between two sections, the cards of both (what lies between is passed under) */
function yardCards(g: Array<{ c: DataChannel; from: PlanEnd; to: PlanEnd }>, home: string | null, objects: AnyObject[], rects: Map<string, Rect>, sections: Array<{ id: string; rect: Rect }>): Rect[] {
  const ends = g.flatMap((f) => [f.from, f.to]);
  if (home) return objects.filter((o) => o.sectionId === home && (!passedUnder(o) || ends.some((e) => e.card === o.id))).map((o) => rects.get(o.id)!);
  const st = getState();
  const homes = new Set(g.flatMap((f) => [f.c.from, f.c.to].map((id) => objectOf(st, id)?.sectionId ?? id)));
  const x0 = Math.min(...ends.map((e) => e.rect.x)) - REACH;
  const x1 = Math.max(...ends.map((e) => e.rect.x + e.rect.w)) + REACH;
  const y0 = Math.min(...ends.map((e) => e.rect.y)) - REACH;
  const y1 = Math.max(...ends.map((e) => e.rect.y + e.rect.h)) + REACH;
  const near = (r: Rect) => r.x < x1 && r.x + r.w > x0 && r.y < y1 && r.y + r.h > y0;
  // a section read whole is its own card: nothing in it is in the way
  const whole = new Set(ends.filter((e) => st.sections[e.card]).map((e) => e.card));
  const out = objects.filter((o) => (FLOWFORM || homes.has(o.sectionId)) && !whole.has(o.sectionId)).map((o) => rects.get(o.id)!);
  for (const s of sections) if (whole.has(s.id) || (FLOWFORM && !homes.has(s.id))) out.push(s.rect);
  // a hosted app fills its section: the wire's end is the section
  for (const e of ends) if (e.port && !out.includes(e.rect)) out.push(e.rect);
  return out.filter(near);
}

// ---------- the nubs' places ----------

let nubsAt = new Map<string, NubAt[]>();
let nubsSay = "";
const nubSubs = new Set<() => void>();

function tellNubs(next: Map<string, NubAt[]>) {
  nubsAt = next;
  const say = JSON.stringify([...next]);
  if (say === nubsSay) return;
  nubsSay = say;
  nubSubs.forEach((f) => f());
}

export function subscribeNubs(fn: () => void): () => void {
  nubSubs.add(fn);
  return () => void nubSubs.delete(fn);
}

/** where a card's lines meet it now (nothing until the first plan) */
export const nubsOf = (id: string): readonly NubAt[] => nubsAt.get(id) ?? [];
