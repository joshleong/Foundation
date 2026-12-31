/**
 * Towns: a city close enough to see its people (2026-12-30, Josh, with thirteen pictures: "buildings emerging from the
 * background … with the agents that size, plants, sidewalks … let's give the agents homes and generate buildings and
 * places of work and be able to see where they are going, … generate different cities of these buildings to represent
 * different types of work").
 *
 * A town is a city (cities.ts) whose head says what its work is. Its ground is 240 by 216 m, seen from one corner
 * rather than from a plane, and its buildings are forms: a ring house, a roof hung round a tree, a hall that rises out
 * of the ground. `generateTown` lays one out from its work and a number, the same every time: its roads, paths and
 * railway first (townplans.ts), then its station and its heart, its cafés, the places of work, and the homes
 * gathered in its quarters, each with its door to a street. What it answers is
 * entries like any citizen's, so a town goes on being built, and taken apart, by the same tools.
 *
 * Pure: the server writes what it says, the client draws from the same numbers (apps/client/src/city/town).
 */
import { CITY_H, CITY_W, rectAt, turned, type City, type CityBuilding, type CityBuildingKind, type CityCitizen, type CityLandKind, type CityPart, type Pt } from "./cities.ts";
import type { TownLayKind } from "./townplans.ts";
import type { TownMake } from "./townstoreys.ts";

export const TOWN_W = 240;
export const TOWN_H = 216;
/** its card: 8 px a metre, so a person is 14 px high at 100 % */
export const TOWN_CARD_W = 1920;
export const TOWN_CARD_H = 1200;
/** how steeply it is looked down on, degrees above the ground */
export const TOWN_TILT = 40;

/** how deep a town's ground is, north to south: the city's fills a section two rows high (2026-12-30, Josh: "the city can expand a little bit to it's section") */
export const deepOf = (c: Pick<City, "head">): number => c.head.deep ?? TOWN_H;
/** how high a town's card is, for ground so deep */
export const townCardH = (deep: number) => Math.round(TOWN_CARD_H + (TOWN_CARD_W / TOWN_W) * (deep - TOWN_H) * Math.sin((TOWN_TILT * Math.PI) / 180));
/** a city's ground, metres: a town's is small enough to see who is in it */
export const cityGround = (c: Pick<City, "head">): { w: number; h: number } => (c.head.work ? { w: TOWN_W, h: deepOf(c) } : { w: CITY_W, h: CITY_H });

export const TOWN_FORM_KINDS = ["ring", "quad", "swale", "saddle", "basin", "emerge", "tent", "lift", "scroll", "canopy", "harbour", "lean", "sawtooth", "sweep", "cottage", "well", "station", "cafe", "roundel", "terrace", "blade", "tower", "twin", "gate", "ramp", "fold", "split", "pinwheel", "slats", "planks"] as const;
export type TownFormKind = (typeof TOWN_FORM_KINDS)[number];
export interface TownForm {
  kind: TownFormKind;
  w: number;
  d: number;
  h: number;
  /** two of a kind with different seeds are cousins */
  seed: number;
  /** for one of several storeys: the parts it was given instead of its own (townstoreys.ts) */
  make?: Partial<TownMake>;
}
interface FormRule {
  label: string;
  about: string;
  /** width along its front, depth, height; metres */
  size: [number, number, number];
  least: [number, number, number];
  most: [number, number, number];
  /** as deep as it is wide */
  round?: true;
  /** where one stands in it and is still seen, from its middle, as parts of its width and depth */
  spot?: Pt;
}
export const TOWN_FORMS: Record<TownFormKind, FormRule> = {
  ring: { label: "Ring house", about: "a tulou: storeys of rooms round a court under one sloping rim, the lower ones cut at the front and swung out as straight wings", size: [31, 31, 11], least: [22, 22, 8], most: [46, 46, 15], round: true, spot: [0.05, 0.16] },
  quad: { label: "Square house", about: "a tulou with corners: a square of rooms round a court", size: [27, 27, 10], least: [22, 22, 8], most: [40, 40, 14], round: true, spot: [0.04, 0.15] },
  swale: { label: "Hung roof", about: "a roof hung like cloth between two long houses, a tree up through it", size: [26, 24, 9], least: [18, 16, 7], most: [36, 34, 13], spot: [0, 0.2] },
  saddle: { label: "Long house", about: "a long ribbed roof that sinks to a round court with a tree", size: [36, 13, 8.5], least: [24, 10, 6], most: [50, 18, 12] },
  basin: { label: "Poured court", about: "a square block whose roof pours into a court shaped like a leaf", size: [28, 25, 9], least: [20, 18, 7], most: [40, 36, 13] },
  emerge: { label: "Hill house", about: "a glass-fronted house the ground has drawn itself over", size: [15, 28, 7], least: [11, 20, 5], most: [22, 40, 10] },
  tent: { label: "Tents", about: "thin curved roofs over glass, side by side", size: [22, 17, 7], least: [10, 12, 5], most: [44, 24, 10] },
  lift: { label: "Lifted ground", about: "the ground raised like a lid, rooms of glass under its edge, a court cut into it", size: [34, 26, 5.5], least: [24, 18, 4], most: [48, 38, 9] },
  scroll: { label: "Rolled roof", about: "a gabled house whose roof runs on and rolls up into a drum round a tree", size: [14, 19, 10], least: [10, 14, 7], most: [20, 27, 14] },
  canopy: { label: "Folded plate", about: "one tall plate folded out over posts: an open hall", size: [24, 16, 11], least: [16, 12, 8], most: [36, 24, 16], spot: [-0.14, 0.24] },
  harbour: { label: "Walled hall", about: "a gabled hall within an oval wall of metal", size: [30, 17, 8], least: [22, 13, 6], most: [44, 24, 11], spot: [0.24, 0.16] },
  lean: { label: "Leaning plates", about: "tall leaning plates with a room of glass held between them", size: [15, 13, 24], least: [11, 10, 16], most: [22, 18, 38] },
  sawtooth: { label: "Workshop bays", about: "a row of bays under roofs that curve up to the light", size: [28, 19, 8.5], least: [14, 12, 6], most: [49, 28, 12] },
  sweep: { label: "Swept house", about: "a house with one side of its roof run down to the ground", size: [13, 12, 7.5], least: [10, 9, 6], most: [20, 18, 11] },
  cottage: { label: "Small house", about: "a small ribbed gable, glass or windows to the front", size: [7.5, 10, 6.4], least: [6, 7, 5], most: [11, 15, 9] },
  station: { label: "Railway station", about: "a hall and a long roof that curves out over the platform behind it; it stands with its back to a track", size: [44, 13, 8], least: [30, 11, 6], most: [64, 17, 11], spot: [0.2, -0.36] },
  cafe: { label: "Café", about: "a small room of glass under one thin roof, and tables out in front under parasols", size: [13, 13, 4.6], least: [11, 12, 4], most: [18, 17, 6], spot: [0, 0.24] },
  roundel: { label: "Round tower", about: "a tower of an earlier plan, square now behind its posts", size: [22, 22, 40], least: [16, 16, 20], most: [30, 30, 62], round: true },
  blade: { label: "Blade tower", about: "a plate of floors of an earlier plan, a swept roof over it", size: [24, 13, 46], least: [16, 10, 24], most: [32, 18, 66] },
  terrace: { label: "Garden tower", about: "floors stepped back one over another, a garden with trees on every step", size: [25, 21, 30], least: [18, 16, 19], most: [36, 28, 48] },
  tower: { label: "Tower", about: "put together from parts: a plate, shifted boxes or steps, in a deep frame, in panels or in glass, with any of the roofs on it", size: [24, 17, 44], least: [18, 13, 16], most: [32, 26, 66] },
  twin: { label: "Frame towers", about: "two plates in a deep square frame, the taller reaching over the other, broad steps heaped between them", size: [38, 29, 50], least: [32, 24, 27], most: [48, 36, 66] },
  gate: { label: "Gate block", about: "a tall plate of panels with a room of air through it, and a street of glass that winds round its foot and up into that", size: [37, 25, 34], least: [30, 21, 23], most: [46, 30, 58] },
  ramp: { label: "Ramp tower", about: "a square tower of concrete with a flight up its face to every floor, and a walled garden for a roof", size: [20, 19, 34], least: [16, 16, 19], most: [25, 24, 54] },
  fold: { label: "Folded stair", about: "a wall of rooms standing on one leg, its door two floors up at the head of a stair in one folded sheet", size: [25, 15, 26], least: [21, 14, 19], most: [32, 20, 46] },
  split: { label: "Split house", about: "a narrow house between two high walls, one of them slit and bent open, gables in a row over it", size: [25, 12.4, 18], least: [18, 11.5, 14.5], most: [36, 15, 28] },
  pinwheel: { label: "Swept roofs", about: "four rooms of glass, each under a sheet hung from its own ridge, together like a pinwheel", size: [30, 30, 6.6], least: [20, 20, 5], most: [42, 42, 9], round: true, spot: [0.14, 0.44] },
  slats: { label: "Slatted roof", about: "a roof of thin slats hung between two piers, curled up over them: a place to stand under", size: [24, 16, 7], least: [16, 11, 5.5], most: [34, 24, 9.5], spot: [0.1, 0.3] },
  planks: { label: "Plank house", about: "a house that is one roof of planks: a point over its door, a long low side, an eye lifted in the steep one", size: [15, 12, 8.4], least: [10, 9, 6], most: [26, 20, 12.5] },
  well: { label: "Tree well", about: "the ground raised round one tree, with a seat inside", size: [14, 14, 1.6], least: [8, 8, 1], most: [26, 26, 2.4], round: true, spot: [0.1, 0.12] },
};

/** what a building of a form covers, in the words siteProblem reads */
export const formParts = (f: TownForm): CityPart[] => [{ shape: TOWN_FORMS[f.kind].round ? "round" : "box", x: 0, y: 0, w: f.w, d: TOWN_FORMS[f.kind].round ? f.w : f.d, h: f.h, z: 0, turn: 0 }];
/** the ground a form covers where it stands, `grow` wider all round: a round building keeps its corners to itself, so a path may curve close by it */
export const formFoot = (f: TownForm, [x, y]: Pt, angle: number, grow = 0): Pt[] =>
  f.kind === "ring" || f.kind === "well" || f.kind === "roundel" ? Array.from({ length: 16 }, (_, i): Pt => [x + Math.cos((i / 8) * Math.PI) * (f.w / 2 + grow), y + Math.sin((i / 8) * Math.PI) * (f.w / 2 + grow)]) : rectAt(x, y, f.w + 2 * grow, f.d + 2 * grow, angle);
/** a form as it was asked for, held to what it can be */
export function townForm(kind: TownFormKind, seed: number, size: { w?: number; d?: number; h?: number } = {}): TownForm {
  const r = TOWN_FORMS[kind];
  const of = (v: number | undefined, i: 0 | 1 | 2) => Math.round(Math.max(r.least[i], Math.min(r.most[i], v ?? r.size[i])) * 10) / 10;
  const w = of(size.w, 0);
  return { kind, w, d: r.round ? w : of(size.d, 1), h: of(size.h, 2), seed: Math.abs(Math.round(seed)) % 1_000_000 };
}

type Placed = Pick<CityBuilding, "pos" | "angle" | "form">;
/** just outside its front, where its path begins */
export function doorOf(b: Placed): Pt {
  const [x, y] = turned(0, (b.form?.d ?? 8) / 2 + 1.1, b.angle);
  return [b.pos[0] + x, b.pos[1] + y];
}
/** where one stands once in it, or null: it is under a roof */
export function spotIn(b: Placed): Pt | null {
  const s = b.form && TOWN_FORMS[b.form.kind].spot;
  if (!b.form || !s) return null;
  const [x, y] = turned(s[0] * b.form.w, s[1] * b.form.d, b.angle);
  return [b.pos[0] + x, b.pos[1] + y];
}
export function nearestOnLine(p: Pt, line: readonly Pt[]): { p: Pt; d: number } {
  let best: { p: Pt; d: number } = { p, d: Infinity };
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1];
    const [dx, dy] = [line[i][0] - ax, line[i][1] - ay];
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2)) : 0;
    const q: Pt = [ax + t * dx, ay + t * dy];
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < best.d) best = { p: q, d };
  }
  return best;
}
/** the few steps from a building's door to the nearest path; null when there is none to reach */
export function doorstep(b: Placed, paths: ReadonlyArray<readonly Pt[]>): [Pt, Pt] | null {
  const from = doorOf(b);
  let best: { p: Pt; d: number } | null = null;
  for (const l of paths) {
    const q = nearestOnLine(from, l);
    if (!best || q.d < best.d) best = q;
  }
  return best && best.d < 60 ? [from, best.p] : null;
}

// ---------- what a town is for ----------

interface Place {
  form: TownFormKind;
  kind: CityBuildingKind;
  names: string[];
  /** against the form's own size */
  scale?: number;
}
interface WorkRule {
  label: string;
  /** the work of the agents who live there */
  about: string;
  /** the ways it can lie; the seed says which */
  lays: TownLayKind[];
  heart: Place;
  work: Place[];
  homes: Array<{ form: TownFormKind; n: number; scale?: number }>;
  wells: number;
  /** trees to a hectare of open ground */
  trees: number;
  /** the square its heart stands on, or a wood */
  land?: { kind: CityLandKind; name: string; r: number; at?: Pt };
  /** how many cafés; two when it does not say */
  cafes?: number;
  /** its station is only a small one */
  halt?: true;
  /** how deep its ground is, when it is not a town's own */
  deep?: number;
  /** the stages it is founded at and stops at (towngrowth.ts): a city was one from the first, and wild land stays so */
  from?: number;
  upto?: number;
}

export const CITY_WORKS = ["care", "making", "study", "design", "growing", "trade", "capital", "nature"] as const;
export type CityWork = (typeof CITY_WORKS)[number];
export const TOWN_WORKS: Record<CityWork, WorkRule> = {
  care: {
    label: "Care",
    about: "people, operations and keeping things going",
    lays: ["rings", "hamlets", "crescents"],
    heart: { form: "ring", kind: "hall", names: ["Hearth House"], scale: 1.32 },
    work: [
      { form: "saddle", kind: "school", names: ["Long Table"] },
      { form: "split", kind: "school", names: ["The Listening House"] },
      { form: "quad", kind: "hall", names: ["Four Corners"] },
      { form: "swale", kind: "theatre", names: ["Gathering Roof"] },
      { form: "slats", kind: "market", names: ["Kitchen Garden"] },
      { form: "pinwheel", kind: "school", names: ["Morning Rooms"] },
    ],
    homes: [{ form: "ring", n: 3, scale: 0.84 }, { form: "split", n: 2, scale: 0.86 }, { form: "planks", n: 5 }, { form: "cottage", n: 5 }],
    wells: 5,
    trees: 17,
    land: { kind: "square", name: "Hearth court", r: 27.5 },
  },
  making: {
    label: "Making",
    about: "building and mending: code, machines, parts",
    lays: ["lanes", "terraces", "cross"],
    heart: { form: "ramp", kind: "tower", names: ["Drafting Tower"] },
    work: [
      { form: "sawtooth", kind: "workshop", names: ["Long Shop", "Fitting Shop", "Pattern Shop"], scale: 1.25 },
      { form: "sawtooth", kind: "mill", names: ["Joinery", "Timber Shop"] },
      { form: "gate", kind: "works", names: ["Casting Hall"], scale: 0.84 },
      { form: "slats", kind: "market", names: ["Parts Hall", "Loading Roof"] },
      { form: "saddle", kind: "workshop", names: ["Testing House"] },
      { form: "fold", kind: "library", names: ["Drawing Store"], scale: 0.92 },
    ],
    homes: [{ form: "quad", n: 1 }, { form: "ring", n: 1, scale: 0.84 }, { form: "split", n: 2, scale: 0.86 }, { form: "planks", n: 4 }, { form: "cottage", n: 6 }],
    wells: 3,
    trees: 9,
  },
  study: {
    label: "Study",
    about: "research, reading and writing",
    lays: ["cloister", "crescents", "terraces"],
    heart: { form: "basin", kind: "library", names: ["The Library"], scale: 1.36 },
    work: [
      { form: "ring", kind: "school", names: ["Round School"], scale: 1.1 },
      { form: "fold", kind: "library", names: ["Map Room", "The Archive"], scale: 0.94 },
      { form: "split", kind: "school", names: ["Reading House"] },
      { form: "saddle", kind: "school", names: ["The Long Quiet"] },
      { form: "ramp", kind: "tower", names: ["The Lookout"], scale: 0.86 },
      { form: "lift", kind: "library", names: ["Under-lawn Stacks"] },
    ],
    homes: [{ form: "quad", n: 2, scale: 0.92 }, { form: "emerge", n: 1, scale: 0.86 }, { form: "planks", n: 5 }, { form: "cottage", n: 5 }],
    wells: 5,
    trees: 19,
    land: { kind: "square", name: "Cloister lawn", r: 34 },
  },
  design: {
    label: "Design",
    about: "drawing, pictures, film and how things feel",
    lays: ["ribbon", "cross", "hamlets"],
    heart: { form: "pinwheel", kind: "theatre", names: ["The Hung Room"], scale: 1.25 },
    work: [
      { form: "split", kind: "workshop", names: ["Studio One", "Studio Two", "Studio Three"] },
      { form: "tent", kind: "school", names: ["Light Rooms"], scale: 1.4 },
      { form: "fold", kind: "library", names: ["The Gallery"] },
      { form: "swale", kind: "theatre", names: ["Film Hall"] },
      { form: "slats", kind: "market", names: ["Print Roof"] },
      { form: "basin", kind: "library", names: ["Colour Library"], scale: 0.9 },
    ],
    homes: [{ form: "ring", n: 2, scale: 0.84 }, { form: "planks", n: 5 }, { form: "cottage", n: 5 }],
    wells: 5,
    trees: 15,
  },
  growing: {
    label: "Growing",
    about: "slow work: land, food, data that wants tending",
    lays: ["fields", "hamlets", "ribbon"],
    heart: { form: "lift", kind: "farm", names: ["The Granary"], scale: 1.25 },
    work: [
      { form: "emerge", kind: "farm", names: ["Seed House", "Root House", "Hill Dairy"], scale: 1.1 },
      { form: "slats", kind: "market", names: ["Harvest Roof"], scale: 1.1 },
      { form: "sawtooth", kind: "mill", names: ["Glass House"] },
      { form: "planks", kind: "farm", names: ["Bee House"], scale: 1.45 },
      { form: "pinwheel", kind: "school", names: ["Field School"], scale: 0.9 },
    ],
    homes: [{ form: "ring", n: 2, scale: 0.86 }, { form: "emerge", n: 2, scale: 0.8 }, { form: "planks", n: 6 }, { form: "cottage", n: 4 }],
    wells: 7,
    trees: 30,
    land: { kind: "park", name: "Old orchard", r: 21, at: [-92, -72] },
  },
  trade: {
    label: "Trade",
    about: "customers, orders, shipping and money",
    lays: ["market", "cross", "lanes"],
    heart: { form: "slats", kind: "market", names: ["The Exchange"], scale: 1.4 },
    work: [
      { form: "tent", kind: "market", names: ["Cloth Market", "Paper Market"], scale: 1.35 },
      { form: "gate", kind: "hall", names: ["Post House"], scale: 0.86 },
      { form: "fold", kind: "hall", names: ["Weigh House"], scale: 0.92 },
      { form: "canopy", kind: "market", names: ["Fruit Roof"] },
      { form: "quad", kind: "hall", names: ["Guild House"], scale: 1.1 },
      { form: "sawtooth", kind: "workshop", names: ["Packing Hall"] },
      { form: "ramp", kind: "tower", names: ["Signal Tower"], scale: 0.9 },
    ],
    homes: [{ form: "ring", n: 2, scale: 0.84 }, { form: "split", n: 2, scale: 0.86 }, { form: "planks", n: 3 }, { form: "cottage", n: 7 }],
    wells: 4,
    trees: 11,
  },
  capital: {
    label: "City",
    about: "a small city: towers with gardens on them, an office for every kind of work, homes high up",
    lays: ["avenues"],
    heart: { form: "twin", kind: "hall", names: ["Crown Towers"], scale: 1.08 },
    work: [
      { form: "gate", kind: "hall", names: ["The Gate"], scale: 1.08 },
      { form: "tower", kind: "tower", names: ["North Tower", "South Tower", "Market Tower"], scale: 1.1 },
      { form: "ramp", kind: "tower", names: ["Lantern Tower"], scale: 1.12 },
      { form: "fold", kind: "library", names: ["Hanging Library"], scale: 1.12 },
      { form: "terrace", kind: "school", names: ["Garden College"] },
      { form: "pinwheel", kind: "theatre", names: ["City Theatre"] },
      { form: "slats", kind: "market", names: ["Avenue Market"] },
    ],
    homes: [{ form: "tower", n: 3, scale: 0.88 }, { form: "terrace", n: 2, scale: 0.86 }, { form: "split", n: 3 }, { form: "ring", n: 1, scale: 0.8 }],
    wells: 4,
    trees: 12,
    cafes: 5,
    deep: 449,
    from: 4,
  },
  nature: {
    label: "Nature",
    about: "land left to itself: a lake, wooded rises, a few houses and a halt where a train and a pod stop",
    lays: ["wild"],
    heart: { form: "pinwheel", kind: "library", names: ["Lake House"], scale: 0.74 },
    work: [{ form: "emerge", kind: "farm", names: ["Ranger’s House"], scale: 0.86 }],
    homes: [{ form: "planks", n: 2 }, { form: "cottage", n: 2 }],
    wells: 2,
    trees: 62,
    cafes: 1,
    halt: true,
    upto: 1,
  },
};

/** the same numbers again for the same seed */
export function townDice(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** the form a kind of building takes in a town when its maker names none */
export const FORM_OF: Record<CityBuildingKind, TownFormKind> = {
  home: "planks",
  cafe: "cafe",
  hall: "pinwheel",
  library: "fold",
  school: "split",
  workshop: "sawtooth",
  market: "slats",
  works: "gate",
  mill: "sawtooth",
  farm: "emerge",
  station: "station",
  airfield: "lift",
  tower: "tower",
  quarry: "sawtooth",
  theatre: "swale",
  monument: "well",
};

/** somewhere one goes to work, not to live, to eat or to leave from */
export const isOffice = (b: Pick<CityBuilding, "kind" | "form">) => b.kind !== "home" && b.kind !== "cafe" && b.kind !== "station" && b.form?.kind !== "well";

/** what the offices of a town work on, and what is worked on at home for the fun of it, until someone says otherwise (2026-12-30, Josh: "projects that are like foundation or vision or Ando … at home they can work on fun projects like I do, such as Wild Child and Frontier which are games") */
export const OFFICE_PROJECTS = ["Foundation", "Vision", "Ando"] as const;
export const HOME_PROJECTS = ["Wild Child", "Frontier"] as const;
/** what is worked on in a building: what its maker said, or the offices take the usual ones in turn, oldest first. None in a home, a café or a well */
export function projectOf(c: Pick<City, "buildings">, id: string | undefined): string | null {
  const offices = c.buildings.filter(isOffice);
  const n = offices.findIndex((b) => b.id === id);
  return n < 0 ? null : (offices[n].project ?? OFFICE_PROJECTS[n % OFFICE_PROJECTS.length]);
}
/** what a citizen works on at home: its own word, or one of the usual, always the same */
export const hobbyOf = (z: Pick<CityCitizen, "id" | "hobby">): string => z.hobby ?? HOME_PROJECTS[([...z.id].reduce((s, x) => (s * 33 + x.charCodeAt(0)) % 1_000_003, 7) >> 3) % HOME_PROJECTS.length];

/** where a new citizen of a town lives and works: the home with the fewest in it, the work with the fewest hands */
export function placeCitizen(c: City, now = Infinity): Pick<CityCitizen, "home" | "work"> {
  const least = (l: CityBuilding[], of: "home" | "work") => {
    const n = (b: CityBuilding) => c.citizens.filter((z) => z[of] === b.id).length;
    return [...l].sort((a, b) => n(a) - n(b))[0]?.id;
  };
  // no one moves into a house that is still going up
  const forms = c.buildings.filter((b) => b.form && b.form.kind !== "well" && !(b.raise && !b.raise.was && now < b.raise.until));
  // the ring houses fill first: that is what they are for
  const homes = forms.filter((b) => b.kind === "home").sort((a, b) => rank(a) - rank(b));
  const works = forms.filter(isOffice);
  return { home: least(homes, "home"), work: least(works, "work") };
}
const rank = (b: CityBuilding) => (b.form?.kind === "ring" ? 0 : b.form?.kind === "quad" ? 1 : 2);
