/**
 * Buildings of several storeys, put together from parts (2026-12-30, Josh, with nine pictures: "I've added these to be
 * the base for the city towers as well, we should add some levels to these buildings and try to be accurate about
 * elevators and stairs, let the city engine grow these buildings parametrically and add these roofs and use these parts
 * interchangeably").
 *
 * A building is a body (which volumes stand on which floors), a skin, a base, a crown and a way up. Its kind says which
 * picture it comes from and so which parts it would rather have; its seed, or whoever asks for it, may give it another's.
 * How many storeys it has follows from its height, so a town grows a tower by making it taller and nothing else.
 *
 * The way up is worked out as it is for a real building of that size: how many lifts carry the people on those floors
 * within the rush of a morning, and how many steps make up a storey. Pure: the server says it in words, the client
 * draws it (apps/client/src/city/town/stack.ts).
 */
import type { CityBuilding, CityBuildingKind } from "./cities.ts";
import { townDice, TOWN_FORMS, townForm, type TownForm, type TownFormKind } from "./towns.ts";

export const TOWN_SKINS = ["frame", "panel", "plain", "glass"] as const;
export const TOWN_CROWNS = ["flat", "open", "walled", "garden", "swept", "slats", "planks", "gables"] as const;
export const TOWN_BASES = ["plain", "posts", "steps", "gallery"] as const;
export const TOWN_CLIMBS = ["core", "ramps", "fold"] as const;
export type TownSkin = (typeof TOWN_SKINS)[number];
export type TownCrown = (typeof TOWN_CROWNS)[number];
export type TownBase = (typeof TOWN_BASES)[number];
export type TownClimb = (typeof TOWN_CLIMBS)[number];
/** the parts of a building that can be another's */
export interface TownMake {
  skin: TownSkin;
  crown: TownCrown;
  base: TownBase;
}
type Body = "slab" | "square" | "stack" | "stepped" | "twin" | "gate" | "leg" | "split";
interface Recipe {
  bodies: Body[];
  /** the first of each is the picture's own */
  skins: TownSkin[];
  crowns: TownCrown[];
  bases: TownBase[];
  climb: TownClimb;
  /** the fewest storeys it is itself with */
  least: number;
}
const RECIPES: Partial<Record<TownFormKind, Recipe>> = {
  tower: { bodies: ["slab", "stack", "slab", "stepped"], skins: ["frame", "panel", "glass", "frame"], crowns: ["open", "swept", "slats", "planks", "garden", "walled"], bases: ["posts", "steps"], climb: "core", least: 3 },
  twin: { bodies: ["twin"], skins: ["frame"], crowns: ["open", "slats", "garden"], bases: ["steps"], climb: "core", least: 6 },
  gate: { bodies: ["gate"], skins: ["panel", "frame"], crowns: ["flat", "slats", "garden", "swept"], bases: ["gallery"], climb: "core", least: 5 },
  ramp: { bodies: ["square"], skins: ["plain"], crowns: ["walled", "swept", "planks"], bases: ["plain"], climb: "ramps", least: 4 },
  fold: { bodies: ["leg"], skins: ["plain", "panel"], crowns: ["flat", "planks", "walled"], bases: ["plain"], climb: "fold", least: 4 },
  split: { bodies: ["split"], skins: ["plain"], crowns: ["gables"], bases: ["plain"], climb: "core", least: 3 },
  terrace: { bodies: ["stepped"], skins: ["frame", "glass"], crowns: ["swept", "slats", "garden"], bases: ["posts"], climb: "core", least: 4 },
  // the round tower and the blade are no longer raised (Josh: "I don't love some of the cylindrical designed buildings"); where one stands, it is one of these
  roundel: { bodies: ["square"], skins: ["frame", "plain"], crowns: ["walled", "swept", "open"], bases: ["posts"], climb: "core", least: 4 },
  blade: { bodies: ["slab"], skins: ["panel", "frame"], crowns: ["swept", "open"], bases: ["posts"], climb: "core", least: 4 },
};
export const isStack = (kind: TownFormKind) => Boolean(RECIPES[kind]);

/** from floor to floor, metres, and the ground floor, which is higher */
export const STOREY = 3.6;
const LOBBY = 4.5;
/** what stands over the last storey, metres */
const CROWN: Record<TownCrown, number> = { flat: 3.2, open: 4, walled: 4.4, garden: 3.4, swept: 5.4, slats: 4.6, planks: 6.6, gables: 5 };
const MOST_STOREYS = 18;

/** on which floors a box stands: from the first of them up to, and not, the last */
export interface TownVolume {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  from: number;
  to: number;
}
/** the lifts in a row with a stair at either end, their doors to a lobby on the front's side */
export interface TownCore {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  lifts: number;
  stairs: 1 | 2;
  /** how many floors it serves, the ground among them */
  floors: number;
}
export interface TownStack {
  make: TownMake;
  body: Body;
  climb: TownClimb;
  floors: number;
  /** the height of the ground floor */
  ground: number;
  /** the height of the last storey's roof, and of the crown over it */
  roof: number;
  crown: number;
  volumes: TownVolume[];
  cores: TownCore[];
  /** 1, or -1 where it is built the other way round */
  hand: 1 | -1;
}

// ---------- the way up ----------

/** a stair between two walls: a flight, half a landing, and a flight back beside it */
export interface TownStair {
  /** steps in a storey, in two flights of the same number */
  risers: number;
  rise: number;
  tread: number;
  wide: number;
  landing: number;
}
/** no step higher than 175 mm, on treads of 280: what two flights of the same number of steps make of a storey */
export function stairFor(storey: number): TownStair {
  const risers = 2 * Math.ceil(storey / 0.175 / 2);
  return { risers, rise: storey / risers, tread: 0.28, wide: 1.2, landing: 1.2 };
}
const longOf = (s: TownStair) => 2 * s.landing + s.tread * (s.risers / 2 - 1);
/** the room a stair and a lift take, walls and all: the stair's length is the ground floor's, the longest there is */
export const STAIR_W = 2 * 1.2 + 0.1 + 0.4;
export const CORE_D = Math.round((longOf(stairFor(LOBBY)) + 0.4) * 10) / 10;
export const LIFT_W = 2.2;
/** a car for thirteen, 1.6 by 1.4 m */
const PEOPLE_A_CAR = 13;
/**
 * Lifts for a building of so many floors above the ground and so much floor on each, by the usual reckoning of a
 * morning's rush: a person to ten square metres of the three quarters that are not walls and lobby, an eighth of them
 * arriving in five minutes, and how long one car takes to go round. None for two storeys; two from seven up, so that one
 * can be mended.
 */
export function liftsFor(floors: number, area: number): number {
  const up = floors - 1;
  if (up < 2) return 0;
  const people = (up * area * 0.75) / 10;
  const load = PEOPLE_A_CAR * 0.8;
  const stops = up * (1 - (1 - 1 / up) ** load);
  const speed = up * STOREY < 32 ? 1.6 : 2.5;
  const round = (2 * up * STOREY) / speed + (stops + 1) * 7 + 2 * load * 1.2;
  return Math.max(floors > 6 ? 2 : 1, Math.ceil((people * 0.125) / ((300 / round) * load)));
}

// ---------- what stands where ----------

const grow = (v: TownVolume, by: number): TownVolume => ({ ...v, x0: v.x0 - by, x1: v.x1 + by, y0: v.y0 - by, y1: v.y1 + by });
const over = (l: readonly TownVolume[]) => l.reduce((a, b) => ({ ...a, x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1), y0: Math.max(a.y0, b.y0), y1: Math.min(a.y1, b.y1) }));
const areaOf = (v: TownVolume) => (v.x1 - v.x0) * (v.y1 - v.y0);

/** the ground before a building that its steps or its stair take */
export const STEPS_D = 4.4;
export const FOLD_D = 4.2;
export const SLIT_D = 2.4;
const RAMP_W = 2.1;
const GALLERY_W = 3.4;

function volumesOf(body: Body, w: number, d: number, n: number, base: TownBase, climb: TownClimb): { all: TownVolume[]; served: TownVolume[][] } {
  const [x0, x1, y0, y1] = [-w / 2, w / 2, -d / 2, d / 2];
  const v = (x0: number, x1: number, y0: number, y1: number, from: number, to: number): TownVolume => ({ x0, x1, y0, y1, from, to });
  const one = (...all: TownVolume[]) => ({ all, served: [all] });
  const front = base === "steps" && body !== "twin" ? y1 - STEPS_D : y1;
  if (body === "twin") {
    // two plates at a right angle; the taller one reaches over the other at its head
    const a = y0 + Math.min(12.5, d * 0.43);
    const k = Math.max(3, Math.round(n * 0.74));
    const low = Math.max(2, Math.min(k - 2, Math.round(n * 0.58)));
    const foot = v(x0, x0 + w * 0.56, y0, a, 0, k);
    const other = v(x1 - Math.min(12.5, w * 0.33), x1, y0 + 0.8, y1, 0, low);
    return { all: [foot, v(x0, x1, y0, a, k, n), other], served: [[foot, v(x0, x1, y0, a, k, n)], [other]] };
  }
  if (body === "gate") {
    // a tall plate with a room of air through it, a floor above the street
    const [a, left] = [y0 + Math.min(12.5, d * 0.52), x0 + GALLERY_W + 2.6];
    const long = x1 - left;
    const [h0, h1] = [left + long * 0.44, x1 - Math.max(2.4, long * 0.1)];
    const high = n > 7 ? 3 : 2;
    const foot = v(left, h0, y0, a, 1, 1 + high);
    const all = [v(left, x1, y0, a, 0, 1), foot, v(h1, x1, y0, a, 1, 1 + high), v(left, x1, y0, a, 1 + high, n)];
    return { all, served: [[all[0], foot, all[3]]] };
  }
  if (body === "leg") {
    // it stands on one leg, and is walked into two floors up
    const a = y1 - FOLD_D;
    return one(v(x0, x0 + w * 0.42, y0, a, 0, 2), v(x0, x1, y0, a, 2, n));
  }
  if (body === "square" && climb === "ramps") return one(v(x0 + RAMP_W, x1 - RAMP_W, y0, y1 - RAMP_W, 0, n));
  if (body === "stepped") {
    const steps = Math.max(2, Math.min(5, Math.round(n / 2.3)));
    // the last of them still has a room before its lifts
    const back = Math.max(0, Math.min((front - y0) * 0.4, front - y0 - CORE_D - 5));
    return one(...Array.from({ length: steps }, (_, i) => v(x0, x1 - (w * 0.42 * i) / steps, y0, front - (back * i) / steps, Math.round((i * n) / steps), Math.round(((i + 1) * n) / steps))));
  }
  if (body === "stack" && n > 4) {
    const [a, b] = [Math.max(1, Math.round(n * 0.34)), Math.round(n * 0.7)];
    return one(v(x0, x1 - w * 0.13, y0, front - 1.4, 0, a), v(x0 + w * 0.13, x1, y0, front, a, b), v(x0 + w * 0.02, x1 - w * 0.17, y0 + 0.8, front - 1.8, b, n));
  }
  // its front wall bends out over the ground before it
  if (body === "split") return one(v(x0, x1, y0, y1 - SLIT_D, 0, n));
  return one(v(x0, x1, y0, front, 0, n));
}

/** how far a floor's rooms keep from the edge of it: the depth of its skin, and on the ground of its arcade */
export const insetOf = (make: TownMake, floor: number) => (make.base === "posts" && !floor ? 2.3 : make.skin === "frame" ? 1 : make.skin === "glass" ? 1.2 : 0.45);

const known = new WeakMap<TownForm, TownStack>();
/** what a building of storeys is made of; null for one that is not */
export function stackOf(f: TownForm): TownStack | null {
  const r = RECIPES[f.kind];
  if (!r) return null;
  const had = known.get(f);
  if (had) return had;
  const roll = townDice(f.seed + 911);
  // one of its own more often than not; a tower is any mix
  const pick = <T,>(l: readonly T[]): T => (roll() < 0.5 && f.kind !== "tower" ? l[0] : l[Math.min(l.length - 1, Math.floor(roll() * l.length))]);
  const hand = roll() > 0.5 ? 1 : -1;
  const body = pick(r.bodies);
  const make: TownMake = { skin: pick(r.skins), crown: pick(r.crowns), base: pick(r.bases), ...f.make };
  if (make.base === "gallery" && body !== "gate") make.base = "plain";
  // a round tower's ground is a circle: what stands there now keeps inside it
  const [w, d] = f.kind === "roundel" ? [f.w * 0.72, f.w * 0.72] : [f.w, f.d];
  // steps are only laid before what is deep enough to give up the ground
  if (make.base === "steps" && body !== "twin" && d < 14) make.base = "posts";
  // nor is a small one set back behind posts: nothing would be left to stand in
  if (make.base === "posts" && Math.min(w, d) < 12.5) make.base = "plain";
  const ground = body === "split" ? STOREY : LOBBY;
  // the lowest ones wear theirs lower
  const crown = Math.max(2.6, Math.min(CROWN[make.crown], f.h - ground - (r.least - 1) * STOREY));
  const floors = Math.max(r.least, Math.min(MOST_STOREYS, Math.round((f.h - crown - ground) / STOREY) + 1));
  const { all, served } = volumesOf(body, w, d, floors, make.base, r.climb);
  const turned = (v: TownVolume): TownVolume => (hand > 0 ? v : { ...v, x0: -v.x1, x1: -v.x0 });
  const cores = served.map((group): TownCore => {
    const l = group.map(turned);
    const room = over(l);
    const top = Math.max(...l.map((v) => v.to));
    const wide = room.x1 - room.x0 - 1.6;
    const stairs = top > 4 && wide > 2 * STAIR_W + LIFT_W ? 2 : 1;
    const area = l.reduce((s, v) => s + areaOf(v) * (v.to - v.from), 0) / top;
    const lifts = Math.min(liftsFor(top, area), Math.max(0, Math.floor((wide - stairs * STAIR_W) / LIFT_W)));
    const long = stairs * STAIR_W + lifts * LIFT_W;
    const mid = (room.x0 + room.x1) / 2;
    const deep = room.y1 - room.y0;
    // in the middle where there is room on both sides of it, else against the back wall
    const back = room.y0 + (deep > CORE_D + 9 ? (deep - CORE_D) * 0.42 : insetOf(make, 1));
    return { x0: mid - long / 2, x1: mid + long / 2, y0: back, y1: back + CORE_D, lifts, stairs, floors: top };
  });
  const roof = ground + (floors - 1) * STOREY;
  const out: TownStack = { make, body, climb: r.climb, floors, ground, roof, crown, volumes: all.map(turned), cores, hand };
  known.set(f, out);
  return out;
}

// ---------- its floors ----------

/** a ring house: storeys round a court, a sloping rim over them, and the lower ones cut at the front */
export interface TownRing {
  floors: number;
  storey: number;
  out: number;
  in: number;
  /** where the lower floors stop, either side of the front, radians from it */
  gap: number;
}
/** how far a ring's rim falls towards its court */
const RIM = 2.3;
export function ringOf(f: Pick<TownForm, "w" | "h">): TownRing {
  const floors = Math.max(2, Math.min(4, Math.round((f.h - RIM) / 3.1)));
  const out = f.w * 0.4;
  return { floors, storey: (f.h - RIM) / floors, out, in: out - Math.max(3.9, Math.min(6.2, out * 0.36)), gap: 0.86 };
}
/** how many floors can be looked into */
export const levelsOf = (f: TownForm): number => (f.kind === "ring" ? ringOf(f).floors : (stackOf(f)?.floors ?? 1));
/** how high a floor lies */
export function levelAt(f: TownForm, n: number): number {
  const s = stackOf(f);
  return s ? (n ? s.ground + (n - 1) * STOREY : 0) : f.kind === "ring" ? n * ringOf(f).storey : 0;
}
/** of these the ground floor is what they are for */
const OPEN_BELOW: CityBuildingKind[] = ["market", "theatre", "station", "airfield"];
/** the first floor anyone works or lives on: a tower's ground floor is its hall */
export const firstFloor = (b: Pick<CityBuilding, "kind" | "form">) => (b.form && isStack(b.form.kind) && !OPEN_BELOW.includes(b.kind) ? 1 : 0);
export const levelName = (n: number) => (n ? `Floor ${n + 1}` : "Ground floor");

/** the rooms on a floor of a stack: what is left of it round its lifts and stairs */
export function roomsOn(s: TownStack, floor: number): Array<{ x0: number; x1: number; y0: number; y1: number }> {
  return s.volumes.filter((v) => v.from <= floor && floor < v.to).flatMap((whole) => {
    const v = grow(whole, -insetOf(s.make, floor) - 0.15);
    const c = s.cores.find((k) => floor < k.floors && k.x0 < v.x1 && k.x1 > v.x0 && k.y0 < v.y1 && k.y1 > v.y0);
    const l = c
      ? [
          { x0: v.x0, x1: c.x0 - 0.15, y0: v.y0, y1: v.y1 },
          { x0: c.x1 + 0.15, x1: v.x1, y0: v.y0, y1: v.y1 },
          { x0: c.x0, x1: c.x1, y0: c.y1 + 0.3, y1: v.y1 },
          { x0: c.x0, x1: c.x1, y0: v.y0, y1: c.y0 - 0.3 },
        ]
      : [v];
    return l.filter((r) => r.x1 - r.x0 > 1.7 && r.y1 - r.y0 > 1.7).map(({ x0, x1, y0, y1 }) => ({ x0, x1, y0, y1 }));
  });
}

/** one whose lower floors stay as they are when there are more on top of them */
export function grows(f: TownForm): boolean {
  const s = stackOf(f);
  return Boolean(s) && (["slab", "square", "leg", "split"].includes(s!.body) || (s!.body === "gate" && s!.floors > 7));
}
/** the same building with so many more storeys; null when it does not grow, or is as high as its kind or `most` goes */
export function higher(f: TownForm, more: number, most = Infinity): TownForm | null {
  const s = stackOf(f);
  if (!s || !grows(f)) return null;
  // its parts are kept as they are, whatever they were chosen from
  const next = { ...townForm(f.kind, f.seed, { w: f.w, d: f.d, h: Math.round((s.roof + s.crown + more * STOREY) * 10) / 10 }), ...(f.make ? { make: f.make } : {}) };
  return stackOf(next)!.floors > s.floors && next.h <= Math.min(most, TOWN_FORMS[f.kind].most[2]) ? next : null;
}
/** a building built again only to be higher: what stands stays, and goes on up */
export const isHigher = (was: TownForm, now: TownForm) => was.kind === now.kind && was.seed === now.seed && was.w === now.w && was.d === now.d && now.h > was.h && grows(was);

const SAID: Record<TownCrown, string> = { flat: "a flat roof", open: "its frame left open at the head", walled: "a walled garden for a roof", garden: "a garden on its roof", swept: "swept roofs", slats: "a roof of slats", planks: "a pointed roof of planks", gables: "gables" };
const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;
/** a building's way up in words; empty for one of a single storey */
export function storeyWords(f: TownForm): string {
  const s = stackOf(f);
  if (!s) return f.kind === "ring" ? `${ringOf(f).floors} storeys` : "";
  const [lifts, stairs] = [s.cores.reduce((a, c) => a + c.lifts, 0), s.cores.reduce((a, c) => a + c.stairs, 0)];
  return `${s.floors} storeys, ${lifts ? `${n(lifts, "lift")} and ` : ""}${n(stairs, "stair")}, ${SAID[s.make.crown]}`;
}
