/**
 * Agent cities (2026-12-23, Josh: "make them citizens of these top down cities, let them have work, create new
 * buildings … a place where they store their memories … the friends they make along the way, and the cultures that
 * they form … let multiple cities spawn in the grid and have them trade").
 *
 * A city is a "city" panel. Everything in it is an entry of the board's `cities` map, written by the server alone
 * (apps/server/src/cities.ts), one entry a key so a deed is one small write:
 *
 *   `<card>`        the city itself (who founded it, when, its story)
 *   `<card>/<id>`   a citizen, a piece of land, a street, a district, a building, a memory or a custom
 *
 * Nothing stands in a city that nobody made: a district is a citizen's plan and its houses are drawn from that plan
 * (apps/client/src/city/plan.ts), a building is massed part by part, and there is no population figure because nobody
 * counted one. What a city makes and needs is a rule over its buildings (`CITY_BUILDINGS`), and trade follows the
 * ways between cities, which are ordinary links on the board with a `way`.
 *
 * Metres: x east from the west edge, y south from the north edge. Angles are degrees clockwise.
 */

import type * as Y from "yjs";
import type { CodeSession } from "./codesessions.ts";
import { cityGround, formFoot, type CityWork, type TownForm } from "./towns.ts";

export const CITY_W = 1600;
export const CITY_H = 1000;
/** a city card's size on the grid: the plate at 0.75 px a metre */
export const CITY_CARD_W = 1200;
export const CITY_CARD_H = 750;
/** the two ports a way lands on; a way runs both ways whichever end it was drawn from */
export const CITY_OUT_PORT = "out";
export const CITY_IN_PORT = "in";
export const CITY_PORT_TYPE = "city";

export const MAX_CITIES = 12;
export const MAX_CITY_ENTRIES = 900;
export const MAX_CITY_MEMORIES = 400;
export const MAX_CITY_PARTS = 24;

export type Pt = [number, number];

export interface CityWho {
  name: string;
  kind: "agent" | "person";
  /** a citizen's id, when it is one */
  citizen?: string;
}

interface Made {
  by: CityWho;
  at: number;
}

export interface CityHead extends Made {
  is: "city";
  story?: string;
  /** what its work is: it is a town then, on a small ground, of buildings with a form (towns.ts) */
  work?: CityWork;
  /** whose town it is when nobody builds it: the projects and the agents in it are the coding sessions of whoever looks (sessiontown.ts), and the grid holds the ground alone */
  of?: "sessions";
  /** how deep a town's ground is, metres north to south, when it is not a town's own (towns.ts deepOf) */
  deep?: number;
  /** what its growth has cost it so far (towngrowth.ts): the server's to say */
  spent?: number;
}

export interface CityCitizen {
  is: "citizen";
  id: string;
  name: string;
  since: number;
  /** its council seat on this grid, when it has one: the server's to say */
  seat?: string;
  provider?: string;
  /** a name a connected agent goes by (`?as=`), which no seat vouches for */
  claimed?: true;
  /** what it calls its trade, in its own words */
  calling?: string;
  /** the building it lives in */
  home?: string;
  /** the building it works in: what it works on there is that building's (towns.ts projectOf) */
  work?: string;
  /** what it works on at home, for the fun of it, in its own word */
  hobby?: string;
  // the last three are worked out on the screen of whoever looks at a town of sessions (sessiontown.ts), and never written
  /** it does not go about: it is in at its place of work, or stands at the door of it */
  stays?: "in" | "door";
  /** the floor of its place of work it sits on, and which of the seats there */
  desk?: { floor: number; n: number };
  session?: CodeSession;
}

/** a town has two more: a quarter is a neighbourhood, a name for the ground its houses are gathered on; parking is a yard from when cars drove through a town, now set with tables, and no more are laid */
export const CITY_LANDS = ["water", "park", "square", "quarter", "parking"] as const;
export type CityLandKind = (typeof CITY_LANDS)[number];
/** land of any shape; a line with a `width` is a river, a canal or a green way */
export interface CityLand extends Made {
  is: "land";
  id: string;
  kind: CityLandKind;
  name: string;
  shape: Pt[];
  width?: number;
}

/** the first three are a city's, the rest a town's: a path for feet, a road with its sidewalks, a railway of two tracks */
export const CITY_STREETS = ["avenue", "highway", "rail", "path", "road", "track"] as const;
export const TOWN_STREETS = ["path", "road", "track"] as const satisfies readonly CityStreetKind[];
export type CityStreetKind = (typeof CITY_STREETS)[number];
export const CITY_STREET_W: Record<CityStreetKind, number> = { avenue: 18, highway: 30, rail: 10, path: 2.4, road: 5, track: 7.6 };
export interface CityStreet extends Made {
  is: "street";
  id: string;
  kind: CityStreetKind;
  name: string;
  line: Pt[];
}

export const CITY_USES = ["homes", "mixed", "work", "industry", "garden"] as const;
export type CityUse = (typeof CITY_USES)[number];
/** a neighbourhood as its planner drew it: the houses in it follow from these numbers */
export interface CityDistrict extends Made {
  is: "district";
  id: string;
  name: string;
  shape: Pt[];
  use: CityUse;
  /** the street grid's turn, degrees clockwise */
  angle: number;
  /** a block between streets, metres */
  block: Pt;
  /** the least and the most a house rises, metres */
  height: Pt;
  /** where it is tallest; absent, its middle */
  peak?: Pt;
  /** 0.2 to 1: how much of a block is built on */
  density: number;
  why?: string;
}

/** the first five are single solids; the rest are whole forms, detailed by the drawing (apps/client/src/city/forms.ts) */
export const CITY_PART_SHAPES = ["box", "round", "gable", "dome", "spire", "terrace", "stack", "fins", "frame", "vault", "drum", "hoop", "rise"] as const;
export type CityPartShape = (typeof CITY_PART_SHAPES)[number];
/** one mass of a building: centred at (x, y) from the building's own centre, standing on `z` */
export interface CityPart {
  shape: CityPartShape;
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  z: number;
  turn: number;
}
export interface CityBuilding extends Made {
  is: "building";
  id: string;
  kind: CityBuildingKind;
  name: string;
  pos: Pt;
  angle: number;
  parts: CityPart[];
  /** in a town: the form it is raised in; `parts` is then the ground it covers */
  form?: TownForm;
  /** in a town: the project worked on in it */
  project?: string;
  /** in a town: it went up out of what the town had done, not by someone's own hand */
  raise?: CityRaise;
  why?: string;
}
/** a building the town raised, or built again: from when to when, whose doing brought it on, what that was, and what stood there before */
export interface CityRaise extends Made {
  until: number;
  after: CityDeed;
  was?: TownForm;
}
export const CITY_DEEDS = ["memory", "citizen", "way", "town", "custom", "project"] as const;
export type CityDeed = (typeof CITY_DEEDS)[number];

export const CITY_MEMORIES = ["work", "made", "friend", "thought"] as const;
export type CityMemoryKind = (typeof CITY_MEMORIES)[number];
export interface CityMemory {
  is: "memory";
  id: string;
  /** whose it is (a citizen's id) */
  of: string;
  kind: CityMemoryKind;
  text: string;
  at: number;
  /** other citizens in it */
  with?: string[];
  /** something in the city it is about */
  place?: string;
  /** a card on the grid it is about */
  card?: string;
}

/** a way of doing things the citizens hold to: proposed by one, the city's own once another keeps it too */
export interface CityCustom extends Made {
  is: "custom";
  id: string;
  name: string;
  text: string;
  keptBy: string[];
}

export type CityEntry = CityHead | CityCitizen | CityLand | CityStreet | CityDistrict | CityBuilding | CityMemory | CityCustom;

export const CITY_GOODS = ["grain", "timber", "stone", "tools", "books", "power"] as const;
export type CityGood = (typeof CITY_GOODS)[number];
interface BuildingRule {
  label: string;
  makes?: CityGood;
  needs?: CityGood[];
  /** what a building of this kind is when its maker gives no parts: footprint and height, metres */
  size: [number, number, number];
}
/** the buildings a citizen can raise, and what each makes and needs. The rules of the game, not a measurement */
export const CITY_BUILDINGS = {
  home: { label: "Home", needs: ["grain"], size: [16, 12, 9] },
  hall: { label: "Hall", needs: ["stone"], size: [46, 30, 20] },
  library: { label: "Library", makes: "books", needs: ["timber"], size: [44, 28, 18] },
  school: { label: "School", needs: ["books"], size: [50, 24, 14] },
  workshop: { label: "Workshop", makes: "tools", needs: ["timber", "power"], size: [52, 28, 12] },
  cafe: { label: "Café", needs: ["grain"], size: [16, 12, 5] },
  market: { label: "Market", needs: ["grain", "tools"], size: [56, 34, 10] },
  farm: { label: "Farm", makes: "grain", needs: ["tools"], size: [40, 20, 8] },
  mill: { label: "Timber mill", makes: "timber", needs: ["tools"], size: [44, 22, 11] },
  quarry: { label: "Quarry", makes: "stone", needs: ["tools"], size: [40, 30, 8] },
  works: { label: "Power works", makes: "power", needs: ["stone"], size: [48, 34, 24] },
  tower: { label: "Tower", needs: ["power", "stone"], size: [32, 32, 130] },
  theatre: { label: "Theatre", needs: ["books"], size: [44, 40, 18] },
  monument: { label: "Monument", needs: ["stone"], size: [14, 14, 40] },
  station: { label: "Railway station", needs: ["power"], size: [120, 34, 16] },
  airfield: { label: "Airfield", needs: ["power"], size: [90, 30, 14] },
} as const satisfies Record<string, BuildingRule>;
export type CityBuildingKind = keyof typeof CITY_BUILDINGS;
export const CITY_BUILDING_KINDS = Object.keys(CITY_BUILDINGS) as CityBuildingKind[];
const rule = (k: CityBuildingKind): BuildingRule => CITY_BUILDINGS[k];

/** how two cities are joined; a railway needs a station at both ends, an air route an airfield */
export const CITY_WAYS = ["highway", "rail", "air"] as const;
export type CityWay = (typeof CITY_WAYS)[number];
export const CITY_WAY_NEEDS: Record<CityWay, CityBuildingKind | null> = { highway: null, rail: "station", air: "airfield" };
export const CITY_WAY_WORDS: Record<CityWay, string> = { highway: "Highway", rail: "Railway", air: "Air route" };

export interface City {
  id: string;
  head: CityHead;
  citizens: CityCitizen[];
  lands: CityLand[];
  streets: CityStreet[];
  districts: CityDistrict[];
  buildings: CityBuilding[];
  /** oldest first */
  memories: CityMemory[];
  customs: CityCustom[];
}

export const cityKey = (card: string, id: string) => `${card}/${id}`;

/** a city as its entries say it, in the order they were made; null when no city stands on that card */
export function readCity(cities: Y.Map<CityEntry>, card: string): City | null {
  const head = cities.get(card);
  if (head?.is !== "city") return null;
  const out: City = { id: card, head, citizens: [], lands: [], streets: [], districts: [], buildings: [], memories: [], customs: [] };
  const pre = `${card}/`;
  for (const [k, e] of cities.entries()) {
    if (!k.startsWith(pre)) continue;
    if (e.is === "citizen") out.citizens.push(e);
    else if (e.is === "land") out.lands.push(e);
    else if (e.is === "street") out.streets.push(e);
    else if (e.is === "district") out.districts.push(e);
    else if (e.is === "building") out.buildings.push(e);
    else if (e.is === "memory") out.memories.push(e);
    else if (e.is === "custom") out.customs.push(e);
  }
  const when = (a: { at: number; id: string }, b: { at: number; id: string }) => a.at - b.at || (a.id < b.id ? -1 : 1);
  out.citizens.sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));
  for (const list of [out.lands, out.streets, out.districts, out.buildings, out.memories, out.customs]) (list as Array<{ at: number; id: string }>).sort(when);
  return out;
}

/** the city as it stood at a moment: what was made later is not there yet */
export function cityAt(c: City, t: number): City {
  const by = <T extends { at: number }>(l: T[]) => l.filter((x) => x.at <= t);
  return { ...c, citizens: c.citizens.filter((x) => x.since <= t), lands: by(c.lands), streets: by(c.streets), districts: by(c.districts), buildings: by(c.buildings), memories: by(c.memories), customs: by(c.customs) };
}

/** what has been made in it: every deed on the ground, a district counting for the neighbourhood it is */
export const cityWorks = (c: City) => c.buildings.length + c.streets.length + c.lands.length + 3 * c.districts.length;
const AGES: Array<[number, string]> = [[70, "Metropolis"], [36, "City"], [16, "Town"], [6, "Village"], [1, "Hamlet"], [0, "Open ground"]];
export const cityAge = (c: City) => AGES.find(([n]) => cityWorks(c) >= n)![1];

export function cityGoods(c: City): { makes: CityGood[]; needs: CityGood[] } {
  const makes = new Set<CityGood>();
  const needs = new Set<CityGood>();
  for (const b of c.buildings) {
    const r = rule(b.kind);
    if (r.makes) makes.add(r.makes);
    for (const n of r.needs ?? []) needs.add(n);
  }
  if (c.districts.some((d) => d.use === "homes" || d.use === "mixed")) needs.add("grain");
  const inOrder = (s: Set<CityGood>) => CITY_GOODS.filter((g) => s.has(g));
  return { makes: inOrder(makes), needs: inOrder(needs) };
}

/** what goes from one city to the other: what it makes that the other needs and doesn't make */
export function cityTrade(from: City, to: City): CityGood[] {
  const b = cityGoods(to);
  return cityGoods(from).makes.filter((g) => b.needs.includes(g) && !b.makes.includes(g));
}

/** the way a link between two cities is now: what was asked for, or a highway while an end lacks its station or airfield */
export function cityWay(link: { way?: string }, a: City | null, b: City | null): CityWay {
  const asked = CITY_WAYS.find((w) => w === link.way) ?? "highway";
  const need = CITY_WAY_NEEDS[asked];
  if (!need) return asked;
  const has = (c: City | null) => Boolean(c?.buildings.some((x) => x.kind === need));
  return has(a) && has(b) ? asked : "highway";
}

/** who is friends with whom: the memories that name another citizen, and the customs two keep together */
export function cityFriends(c: City): Array<{ a: string; b: string; ties: number }> {
  const ties = new Map<string, number>();
  const known = new Set(c.citizens.map((x) => x.id));
  const tie = (a: string, b: string) => {
    if (a === b || !known.has(a) || !known.has(b)) return;
    const k = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
    ties.set(k, (ties.get(k) ?? 0) + 1);
  };
  for (const m of c.memories) for (const w of m.with ?? []) tie(m.of, w);
  for (const u of c.customs) for (let i = 0; i < u.keptBy.length; i++) for (let j = i + 1; j < u.keptBy.length; j++) tie(u.keptBy[i], u.keptBy[j]);
  return [...ties].map(([k, n]) => ({ a: k.split("\u0000")[0], b: k.split("\u0000")[1], ties: n })).sort((x, y) => y.ties - x.ties);
}

// ---------- the ground: what is where ----------

export function inPolygon(p: Pt, poly: readonly Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

export function distToLine(p: Pt, line: readonly Pt[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1];
    const dx = line[i][0] - ax;
    const dy = line[i][1] - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy));
  }
  return best;
}

export const onLand = (l: Pick<CityLand, "shape" | "width">, p: Pt, pad = 0) =>
  l.width ? distToLine(p, l.shape) <= l.width / 2 + pad : inPolygon(p, l.shape) || (pad > 0 && distToLine(p, [...l.shape, l.shape[0]]) <= pad);

export const turned = (x: number, y: number, deg: number): Pt => {
  const a = (deg * Math.PI) / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
};

/** a turned rectangle's four corners, clockwise from its north-west */
export function rectAt(cx: number, cy: number, w: number, d: number, deg: number): Pt[] {
  return ([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as Pt[]).map(([x, y]) => {
    const [a, b] = turned(x, y, deg);
    return [cx + a, cy + b];
  });
}

/** a part where it stands in the city: its centre, its turn, and the ground it covers */
export function partAt(b: Pick<CityBuilding, "pos" | "angle">, p: CityPart): { x: number; y: number; turn: number; foot: Pt[] } {
  const [dx, dy] = turned(p.x, p.y, b.angle);
  const x = b.pos[0] + dx;
  const y = b.pos[1] + dy;
  const turn = b.angle + p.turn;
  return { x, y, turn, foot: rectAt(x, y, p.w, p.d, turn) };
}

export const buildingFeet = (b: Pick<CityBuilding, "pos" | "angle" | "parts" | "form">): Pt[][] => (b.form ? [formFoot(b.form, b.pos, b.angle)] : b.parts.map((p) => partAt(b, p).foot));
export const buildingHeight = (b: Pick<CityBuilding, "parts">) => Math.max(0, ...b.parts.map((p) => p.z + p.h));

/** do two convex shapes overlap (separating axes)? Touching edges don't */
export function convexOverlap(a: readonly Pt[], b: readonly Pt[]): boolean {
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      const nx = y1 - y2;
      const ny = x2 - x1;
      const span = (q: readonly Pt[]) => q.reduce<[number, number]>(([lo, hi], [x, y]) => [Math.min(lo, x * nx + y * ny), Math.max(hi, x * nx + y * ny)], [Infinity, -Infinity]);
      const [a0, a1] = span(a);
      const [b0, b1] = span(b);
      const slack = 0.01 * Math.hypot(nx, ny);
      if (a1 <= b0 + slack || b1 <= a0 + slack) return false;
    }
  return true;
}

/** points along a shape's edges, no further apart than `step`, and its middle: enough to ask what it stands on */
export function sampled(foot: readonly Pt[], step = 6): Pt[] {
  const out: Pt[] = [[foot.reduce((s, p) => s + p[0], 0) / foot.length, foot.reduce((s, p) => s + p[1], 0) / foot.length]];
  foot.forEach((a, i) => {
    const b = foot[(i + 1) % foot.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  return out;
}

/** why a building can't stand there, in words its maker can act on; null when it can */
export function siteProblem(c: City, b: Pick<CityBuilding, "pos" | "angle" | "parts" | "form"> & { id?: string }): string | null {
  const feet = buildingFeet(b);
  const g = cityGround(c);
  for (const foot of feet) {
    if (foot.some(([x, y]) => x < 0 || y < 0 || x > g.w || y > g.h)) return `it runs off the city's ground (0 to ${g.w} m east, 0 to ${g.h} m south)`;
    for (const p of sampled(foot)) {
      const water = c.lands.find((l) => l.kind === "water" && onLand(l, p));
      if (water) return `it stands in ${water.name} (at ${Math.round(p[0])}, ${Math.round(p[1])})`;
      const parked = c.lands.find((l) => l.kind === "parking" && onLand(l, p));
      if (parked) return `it stands in ${parked.name}, a yard set with tables (at ${Math.round(p[0])}, ${Math.round(p[1])})`;
      const street = c.streets.find((s) => distToLine(p, s.line) < CITY_STREET_W[s.kind] / 2);
      if (street) return `it stands on ${street.name} (at ${Math.round(p[0])}, ${Math.round(p[1])}; it is ${CITY_STREET_W[street.kind]} m wide)`;
    }
    for (const other of c.buildings) if (other.id !== b.id && buildingFeet(other).some((f) => convexOverlap(foot, f))) return `it overlaps ${other.name} (at ${Math.round(other.pos[0])}, ${Math.round(other.pos[1])})`;
  }
  return null;
}

/** the city as a plan in letters, one a 25 m square (4 m in a town), for an agent to read the ground by */
export function cityPlanText(c: City): string {
  const CELL = c.head.work ? 4 : 25;
  const g = cityGround(c);
  const rows: string[] = [];
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  const feet = c.buildings.map(buildingFeet);
  const step = CELL / 2;
  for (let y = 0; y < g.h / CELL; y++) {
    let row = "";
    for (let x = 0; x < g.w / CELL; x++) {
      const p: Pt = [x * CELL + step, y * CELL + step];
      const cell = rectAt(p[0], p[1], CELL, CELL, 0);
      const b = feet.findIndex((f) => f.some((q) => convexOverlap(cell, q)));
      const street = c.streets.find((s) => distToLine(p, s.line) <= Math.max(step, CITY_STREET_W[s.kind] / 2));
      const land = c.lands.find((l) => onLand(l, p));
      if (b >= 0) row += letters[b % letters.length];
      else if (street) row += street.kind === "rail" || street.kind === "track" ? "+" : street.kind === "highway" || street.kind === "road" ? "=" : "-";
      else if (land) row += land.kind === "water" ? "~" : land.kind === "park" ? "*" : land.kind === "parking" ? "%" : land.kind === "quarter" ? ":" : "o";
      else if (c.districts.some((d) => inPolygon(p, d.shape))) row += ":";
      else row += ".";
    }
    rows.push(`${String(y * CELL).padStart(4)} ${row}`);
  }
  const key = c.buildings.map((b, i) => `${letters[i % letters.length]} ${b.name}`).join(", ");
  if (c.head.work) return `Each letter is ${CELL} m by ${CELL} m; the number is metres south; the first column is 0 m east.\n. open ground  : a neighbourhood  ~ water  * park  o square  % yard  - path  = road, a broad walk past its stop  + railway${key ? `\nBuildings: ${key}` : ""}\n${rows.join("\n")}`;
  return `Each letter is ${CELL} m by ${CELL} m; the number is metres south; the first column is 0 m east.\n. open ground  : a district  ~ water  * park  o square  - avenue  = highway  + rail${key ? `\nBuildings: ${key}` : ""}\n${rows.join("\n")}`;
}
