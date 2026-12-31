/**
 * Towns: a city close enough to see its people (2026-12-30, Josh, with thirteen pictures: "buildings emerging from the
 * background … with the agents that size, plants, sidewalks … let's give the agents homes and generate buildings and
 * places of work and be able to see where they are going, … generate different cities of these buildings to represent
 * different types of work").
 *
 * A town is a city (cities.ts) whose head says what its work is. Its ground is 240 by 216 m, seen from one corner
 * rather than from a plane, and its buildings are forms: a ring house, a roof hung round a tree, a hall that rises out
 * of the ground. `generateTown` lays one out from its work and a number, the same every time: paths first, then the
 * heart of it, then the places of work and the homes along the paths, each with its door to one. What it answers is
 * entries like any citizen's, so a town goes on being built, and taken apart, by the same tools.
 *
 * Pure: the server writes what it says, the client draws from the same numbers (apps/client/src/city/town).
 */
import { CITY_H, CITY_STREET_W, CITY_W, convexOverlap, distToLine, rectAt, turned, type City, type CityBuilding, type CityBuildingKind, type CityCitizen, type CityLandKind, type CityPart, type Pt } from "./cities.ts";

export const TOWN_W = 240;
export const TOWN_H = 216;
/** its card: 8 px a metre, so a person is 14 px high at 100 % */
export const TOWN_CARD_W = 1920;
export const TOWN_CARD_H = 1200;
/** how steeply it is looked down on, degrees above the ground */
export const TOWN_TILT = 40;

/** a city's ground, metres: a town's is small enough to see who is in it */
export const cityGround = (c: Pick<City, "head">): { w: number; h: number } => (c.head.work ? { w: TOWN_W, h: TOWN_H } : { w: CITY_W, h: CITY_H });

export const TOWN_FORM_KINDS = ["ring", "quad", "swale", "saddle", "basin", "emerge", "tent", "lift", "scroll", "canopy", "harbour", "lean", "sawtooth", "sweep", "cottage", "well"] as const;
export type TownFormKind = (typeof TOWN_FORM_KINDS)[number];
export interface TownForm {
  kind: TownFormKind;
  w: number;
  d: number;
  h: number;
  /** two of a kind with different seeds are cousins */
  seed: number;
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
  ring: { label: "Ring house", about: "a tulou: an earth wall round a court, two galleries of rooms, its roof rising over the gate", size: [31, 31, 11], least: [22, 22, 8], most: [46, 46, 15], round: true, spot: [0.05, 0.16] },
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
  well: { label: "Tree well", about: "the ground raised round one tree, with a seat inside", size: [14, 14, 1.6], least: [8, 8, 1], most: [26, 26, 2.4], round: true, spot: [0.1, 0.12] },
};

/** what a building of a form covers, in the words siteProblem reads */
export const formParts = (f: TownForm): CityPart[] => [{ shape: TOWN_FORMS[f.kind].round ? "round" : "box", x: 0, y: 0, w: f.w, d: TOWN_FORMS[f.kind].round ? f.w : f.d, h: f.h, z: 0, turn: 0 }];
/** the ground a form covers where it stands, `grow` wider all round: a round building keeps its corners to itself, so a path may curve close by it */
export const formFoot = (f: TownForm, [x, y]: Pt, angle: number, grow = 0): Pt[] =>
  f.kind === "ring" || f.kind === "well" ? Array.from({ length: 16 }, (_, i): Pt => [x + Math.cos((i / 8) * Math.PI) * (f.w / 2 + grow), y + Math.sin((i / 8) * Math.PI) * (f.w / 2 + grow)]) : rectAt(x, y, f.w + 2 * grow, f.d + 2 * grow, angle);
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
  plan: (roll: () => number) => Array<{ name: string; line: Pt[] }>;
  heart: Place;
  work: Place[];
  homes: Array<{ form: TownFormKind; n: number; scale?: number }>;
  wells: number;
  /** trees to a hectare of open ground */
  trees: number;
  /** the square its heart stands on, or a wood */
  land?: { kind: CityLandKind; name: string; r: number; at?: Pt };
}

const arc = (r: number, a0: number, a1: number, cx = 0, cy = 0, squash = 1): Pt[] => {
  const n = Math.max(3, Math.ceil((Math.abs(a1 - a0) * r) / 3.5));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * squash];
  });
};
const bend = (pts: Pt[]): Pt[] => {
  // a smooth line through the points
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
    for (let k = 0; k < 8; k++) {
      const t = k / 8;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return [...out, pts[pts.length - 1]];
};
const PI = Math.PI;

export const CITY_WORKS = ["care", "making", "study", "design", "growing", "trade"] as const;
export type CityWork = (typeof CITY_WORKS)[number];
export const TOWN_WORKS: Record<CityWork, WorkRule> = {
  care: {
    label: "Care",
    about: "people, operations and keeping things going",
    plan: (roll) => {
      const turn = roll() * 0.6;
      const spoke = (a: number, r0: number, r1: number): Pt[] => [[Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1, Math.sin(a) * r1]];
      return [
        { name: "Hearth walk", line: arc(29, 0, 2 * PI) },
        { name: "Outer walk", line: arc(75, turn + 0.35, turn + 2 * PI - 0.55) },
        ...[0.5, 1.75, 3.05, 4.35, 5.5].map((a, i) => ({ name: ["Well lane", "Kitchen lane", "Lantern lane", "Elder lane", "Garden lane"][i], line: spoke(turn + a, 29, 75) })),
      ];
    },
    heart: { form: "ring", kind: "hall", names: ["Hearth House"], scale: 1.32 },
    work: [
      { form: "saddle", kind: "school", names: ["Long Table", "The Listening House"] },
      { form: "quad", kind: "hall", names: ["Four Corners"] },
      { form: "swale", kind: "theatre", names: ["Gathering Roof"] },
      { form: "lift", kind: "market", names: ["Kitchen Garden"] },
      { form: "tent", kind: "school", names: ["Morning Rooms"] },
    ],
    homes: [{ form: "ring", n: 4, scale: 0.8 }, { form: "sweep", n: 4 }, { form: "cottage", n: 6 }],
    wells: 5,
    trees: 17,
    land: { kind: "square", name: "Hearth court", r: 27.5 },
  },
  making: {
    label: "Making",
    about: "building and mending: code, machines, parts",
    plan: () => [
      { name: "Long lane", line: [[-104, -33], [104, -33]] },
      { name: "Bench lane", line: [[-104, 33], [104, 33]] },
      { name: "West cut", line: [[-62, -78], [-62, 80]] },
      { name: "Yard cut", line: [[2, -33], [2, 33]] },
      { name: "East cut", line: [[64, -80], [64, 78]] },
    ],
    heart: { form: "lean", kind: "tower", names: ["Drafting Tower"], scale: 1.15 },
    work: [
      { form: "sawtooth", kind: "workshop", names: ["Long Shop", "Fitting Shop", "Pattern Shop"], scale: 1.25 },
      { form: "sawtooth", kind: "mill", names: ["Joinery", "Timber Shop"] },
      { form: "harbour", kind: "works", names: ["Casting Hall"], scale: 1.1 },
      { form: "canopy", kind: "market", names: ["Parts Hall", "Loading Roof"] },
      { form: "saddle", kind: "workshop", names: ["Testing House"] },
      { form: "scroll", kind: "library", names: ["Drawing Store"] },
    ],
    homes: [{ form: "quad", n: 1 }, { form: "ring", n: 2, scale: 0.8 }, { form: "sweep", n: 4 }, { form: "cottage", n: 7 }],
    wells: 3,
    trees: 9,
  },
  study: {
    label: "Study",
    about: "research, reading and writing",
    plan: () => [
      { name: "Cloister walk", line: [[-46, -44], [46, -44], [46, 44], [-46, 44], [-46, -44]] },
      { name: "North walk", line: [[0, -44], [0, -100]] },
      { name: "South walk", line: [[0, 44], [0, 100]] },
      { name: "East walk", line: [[46, 0], [108, 0]] },
      { name: "West walk", line: [[-46, 0], [-108, 0]] },
      { name: "Reading walk", line: bend([[-46, 44], [-72, 52], [-92, 40], [-108, 48]]) },
      { name: "Far walk", line: bend([[46, -44], [70, -54], [92, -44], [106, -52]]) },
    ],
    heart: { form: "basin", kind: "library", names: ["The Library"], scale: 1.36 },
    work: [
      { form: "ring", kind: "school", names: ["Round School"], scale: 1.1 },
      { form: "basin", kind: "library", names: ["Map Room", "The Archive"], scale: 0.86 },
      { form: "saddle", kind: "school", names: ["Reading House", "The Long Quiet"] },
      { form: "lean", kind: "tower", names: ["The Lookout"] },
      { form: "lift", kind: "library", names: ["Under-lawn Stacks"] },
    ],
    homes: [{ form: "quad", n: 2, scale: 0.92 }, { form: "emerge", n: 2, scale: 0.86 }, { form: "sweep", n: 3 }, { form: "cottage", n: 6 }],
    wells: 5,
    trees: 19,
    land: { kind: "square", name: "Cloister lawn", r: 34 },
  },
  design: {
    label: "Design",
    about: "drawing, pictures, film and how things feel",
    plan: () => [
      { name: "Ribbon walk", line: bend([[-108, 40], [-70, 8], [-30, 24], [0, -8], [34, -30], [72, -4], [108, -34]]) },
      { name: "Pencil lane", line: bend([[-30, 24], [-22, 58], [-34, 92]]) },
      { name: "Colour lane", line: bend([[34, -30], [26, -64], [38, -98]]) },
      { name: "Model lane", line: bend([[72, -4], [70, 36], [44, 62], [50, 94]]) },
      { name: "Light lane", line: bend([[-70, 8], [-74, -34], [-50, -62], [-58, -94]]) },
    ],
    heart: { form: "swale", kind: "theatre", names: ["The Hung Room"], scale: 1.3 },
    work: [
      { form: "scroll", kind: "workshop", names: ["Studio One", "Studio Two", "Studio Three"], scale: 1.12 },
      { form: "tent", kind: "school", names: ["Light Rooms"], scale: 1.4 },
      { form: "lift", kind: "library", names: ["The Gallery"] },
      { form: "harbour", kind: "theatre", names: ["Film Hall"] },
      { form: "canopy", kind: "market", names: ["Print Roof"] },
      { form: "basin", kind: "library", names: ["Colour Library"], scale: 0.9 },
    ],
    homes: [{ form: "ring", n: 3, scale: 0.84 }, { form: "sweep", n: 4 }, { form: "cottage", n: 5 }],
    wells: 5,
    trees: 15,
  },
  growing: {
    label: "Growing",
    about: "slow work: land, food, data that wants tending",
    plan: () => [
      { name: "Field path", line: bend([[-106, -18], [-66, -40], [-22, -34], [16, -8], [58, -14], [106, -44]]) },
      { name: "Water path", line: bend([[-22, -34], [-38, 6], [-18, 44], [26, 56], [66, 40], [106, 58]]) },
      { name: "Hill path", line: bend([[16, -8], [22, 24], [26, 56]]) },
      { name: "Orchard path", line: bend([[-66, -40], [-78, 6], [-70, 48], [-94, 88]]) },
      { name: "Seed path", line: bend([[58, -14], [52, -52], [70, -94]]) },
    ],
    heart: { form: "lift", kind: "farm", names: ["The Granary"], scale: 1.25 },
    work: [
      { form: "emerge", kind: "farm", names: ["Seed House", "Root House", "Hill Dairy"], scale: 1.1 },
      { form: "swale", kind: "market", names: ["Harvest Roof"] },
      { form: "sawtooth", kind: "mill", names: ["Glass House"] },
      { form: "saddle", kind: "farm", names: ["Bee House"] },
    ],
    homes: [{ form: "ring", n: 3, scale: 0.86 }, { form: "emerge", n: 2, scale: 0.8 }, { form: "sweep", n: 5 }, { form: "cottage", n: 4 }],
    wells: 7,
    trees: 30,
    land: { kind: "park", name: "Old orchard", r: 21, at: [-92, -72] },
  },
  trade: {
    label: "Trade",
    about: "customers, orders, shipping and money",
    plan: () => [
      { name: "Market street", line: [[-112, 0], [112, 0]] },
      { name: "Weighing lane", line: bend([[-58, 0], [-62, 34], [-52, 66], [-58, 98]]) },
      { name: "Lantern lane", line: bend([[-40, 0], [-36, -36], [-46, -66], [-40, -98]]) },
      { name: "Quay lane", line: bend([[56, 0], [50, 36], [58, 68], [52, 98]]) },
      { name: "Ledger lane", line: bend([[44, 0], [50, -38], [42, -68], [48, -98]]) },
      { name: "Back lane", line: bend([[-62, 34], [-20, 46], [20, 44], [50, 36]]) },
    ],
    heart: { form: "canopy", kind: "market", names: ["The Exchange"], scale: 1.4 },
    work: [
      { form: "tent", kind: "market", names: ["Cloth Market", "Paper Market"], scale: 1.35 },
      { form: "harbour", kind: "hall", names: ["Post House", "Weigh House"] },
      { form: "canopy", kind: "market", names: ["Fruit Roof"] },
      { form: "quad", kind: "hall", names: ["Guild House"], scale: 1.1 },
      { form: "sawtooth", kind: "workshop", names: ["Packing Hall"] },
      { form: "lean", kind: "tower", names: ["Signal Tower"], scale: 0.95 },
    ],
    homes: [{ form: "ring", n: 3, scale: 0.86 }, { form: "sweep", n: 3 }, { form: "cottage", n: 8 }],
    wells: 4,
    trees: 11,
  },
};

const HOMES: Record<string, string[]> = {
  ring: ["East Ring", "Moon Ring", "Rain Ring", "Quiet Ring", "Old Ring"],
  quad: ["Square House", "Granary Court", "Stone Court"],
  emerge: ["Under the Hill", "Hollow House", "Grass House"],
  sweep: ["Slope House", "Ski House", "Leeward", "Windward", "Low Eaves"],
  cottage: ["Finch", "Wren", "Plover", "Thrush", "Lark", "Swift", "Heron", "Dunlin"],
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

export interface TownPlan {
  paths: Array<{ name: string; line: Pt[] }>;
  lands: Array<{ kind: CityLandKind; name: string; shape: Pt[] }>;
  buildings: Array<{ kind: CityBuildingKind; name: string; pos: Pt; angle: number; form: TownForm }>;
}
const r1 = (n: number) => Math.round(n * 10) / 10;
/** the paths of a town are laid across its ground at this turn, so its fronts are seen from a corner */
const LAID = -32;
const PAD = 9;

/** a whole town for one kind of work, the same for the same seed */
export function generateTown(work: CityWork, seed: number): TownPlan {
  const HALF = CITY_STREET_W.path / 2;
  const roll = townDice(seed + CITY_WORKS.indexOf(work) * 7919 + 1);
  const rule = TOWN_WORKS[work];
  const mid: Pt = [TOWN_W / 2, TOWN_H / 2];
  const flip = roll() > 0.5 ? -1 : 1;
  const place = (p: Pt): Pt => {
    const [x, y] = turned(p[0], p[1] * flip, LAID);
    return [r1(mid[0] + x), r1(mid[1] + y)];
  };
  const within = ([x, y]: Pt, pad = PAD) => x > pad && y > pad && x < TOWN_W - pad && y < TOWN_H - pad;
  // a path ends where the ground does
  const paths = rule.plan(roll).flatMap(({ name, line }) => {
    const pts = line.map(place);
    const dense: Pt[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
      for (let k = 1; k <= n; k++) dense.push([r1(a[0] + ((b[0] - a[0]) * k) / n), r1(a[1] + ((b[1] - a[1]) * k) / n)]);
    }
    const first = dense.findIndex((p) => within(p, 4));
    let last = dense.length - 1;
    while (last > first && !within(dense[last], 4)) last--;
    const kept = first < 0 ? [] : dense.slice(first, last + 1);
    return kept.length > 1 ? [{ name, line: thin(kept) }] : [];
  });
  const lines: Pt[][] = paths.map((p) => p.line);
  const out: TownPlan["buildings"] = [];
  const feet: Array<{ at: Pt; foot: Pt[] }> = [];
  const steps: Pt[][] = [];
  const fits = (pos: Pt, angle: number, f: TownForm, gap: number): boolean => {
    const foot = formFoot(f, pos, angle);
    if (!foot.every((p) => within(p))) return false;
    // tall things keep clear of the far edge, where they would stand out over the card
    if (pos[1] < f.h * 1.1) return false;
    const wide = formFoot(f, pos, angle, gap);
    const reach = Math.hypot(f.w, f.d) / 2;
    if (feet.some((o) => Math.hypot(o.at[0] - pos[0], o.at[1] - pos[1]) < reach + 36 && convexOverlap(wide, o.foot))) return false;
    const clear = formFoot(f, pos, angle, HALF + 0.7);
    return ![...lines, ...steps].some((l) => l.some((p, i) => i > 0 && crosses(clear, l[i - 1], p)));
  };
  const put = (b: TownPlan["buildings"][number]) => {
    out.push(b);
    feet.push({ at: b.pos, foot: formFoot(b.form, b.pos, b.angle) });
    const step = doorstep(b, lines);
    if (step && b.form.kind !== "well") steps.push(step);
  };
  const sized = (kind: TownFormKind, scale = 1, loose = 0.1): TownForm => {
    const s = TOWN_FORMS[kind].size;
    const k = () => scale * (1 - loose + 2 * loose * roll());
    return townForm(kind, Math.floor(roll() * 1e6), { w: s[0] * k(), d: s[1] * k(), h: s[2] * Math.sqrt(scale) * (1 - loose / 2 + loose * roll()) });
  };
  // everywhere a front could stand on a path
  const fronts: Array<{ p: Pt; a: number }> = [];
  for (const l of lines)
    for (let i = 1; i < l.length; i++) {
      const [a, b] = [l[i - 1], l[i]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = 1; s < len; s += 3) fronts.push({ p: [a[0] + ((b[0] - a[0]) * s) / len, a[1] + ((b[1] - a[1]) * s) / len], a: Math.atan2(b[1] - a[1], b[0] - a[0]) });
    }
  const far = (p: Pt) => Math.hypot((p[0] - mid[0]) / (TOWN_W / 2), (p[1] - mid[1]) / (TOWN_H / 2));
  const along = (p: Omit<Place, "names"> & { name: string }, near: number, gap: number): boolean => {
    const form = sized(p.form, p.scale);
    let best: { pos: Pt; angle: number; score: number } | null = null;
    for (const f of fronts)
      for (const side of [1, -1]) {
        const back = HALF + 1.6 + form.d / 2 + (side > 0 ? 0 : 0.4);
        const n: Pt = [-Math.sin(f.a) * side, Math.cos(f.a) * side];
        const pos: Pt = [r1(f.p[0] + n[0] * back), r1(f.p[1] + n[1] * back)];
        // fronts that look towards the viewer show their doors and their glass
        const angle = Math.round((Math.atan2(-n[1], -n[0]) * 180) / PI - 90);
        const facing = -n[1];
        const score: number = roll() * 0.55 + near * far(pos) + facing * 0.5;
        if (best && score <= best.score) continue;
        if (fits(pos, angle, form, gap)) best = { pos, angle, score };
      }
    if (!best) return false;
    put({ kind: p.kind, name: p.name, pos: best.pos, angle: best.angle, form });
    return true;
  };

  // the heart: in the middle, or as near to it as its paths leave room, its front to the viewer
  const heart = sized(rule.heart.form, rule.heart.scale, 0.02);
  let at: { pos: Pt; angle: number } | null = null;
  for (let r = 0; r < 60 && !at; r += 3)
    for (let i = 0; i < Math.max(1, r); i++) {
      const a = (i / Math.max(1, r)) * 2 * PI + 1;
      const pos: Pt = [r1(mid[0] + Math.cos(a) * r), r1(mid[1] + Math.sin(a) * r)];
      if (fits(pos, LAID, heart, 2)) {
        at = { pos, angle: LAID };
        break;
      }
    }
  if (at) put({ kind: rule.heart.kind, name: rule.heart.names[0], ...at, form: heart });

  const works = rule.work.flatMap((p) => p.names.map((name) => ({ ...p, name })));
  works.sort((a, b) => TOWN_FORMS[b.form].size[0] * TOWN_FORMS[b.form].size[1] * (b.scale ?? 1) ** 2 - TOWN_FORMS[a.form].size[0] * TOWN_FORMS[a.form].size[1] * (a.scale ?? 1) ** 2);
  for (const p of works) along(p, -0.5, 3.2);
  const named: Record<string, number> = {};
  const home = (form: TownFormKind) => {
    const l = HOMES[form] ?? ["House"];
    const n = (named[form] = (named[form] ?? -1) + 1);
    return n < l.length ? l[n] : `${l[n % l.length]} ${Math.floor(n / l.length) + 1}`;
  };
  for (const h of rule.homes) for (let i = 0; i < h.n; i++) along({ form: h.form, kind: "home", name: home(h.form), scale: h.scale }, 0.25, h.form === "cottage" ? 2 : 3);
  // tree wells take the open ground that is left, the widest places first
  for (let i = 0; i < rule.wells; i++) {
    const form = sized("well", lerpIn(1.25, 0.75, i / Math.max(1, rule.wells - 1)));
    for (let t = 0; t < 260; t++) {
      const pos: Pt = [r1(PAD + roll() * (TOWN_W - 2 * PAD)), r1(PAD + roll() * (TOWN_H - 2 * PAD))];
      const near = Math.min(...lines.map((l) => distToLine(pos, l)));
      if (near > form.w / 2 + 16 || !fits(pos, 0, form, 2.4)) continue;
      const to = doorstepFrom(pos, lines);
      const angle = Math.round((Math.atan2(to[1] - pos[1], to[0] - pos[0]) * 180) / PI - 90);
      put({ kind: "monument", name: ["Elder’s Well", "Rain Well", "Shade Well", "Sitting Well", "Low Well", "Bird Well", "Far Well"][i % 7], pos, angle, form });
      break;
    }
  }
  const lands: TownPlan["lands"] = [];
  if (rule.land) {
    const c = rule.land.at ? place(rule.land.at) : (at?.pos ?? mid);
    lands.push({ kind: rule.land.kind, name: rule.land.name, shape: arc(rule.land.r, 0, 2 * PI - 0.2).map((p): Pt => [r1(c[0] + p[0]), r1(c[1] + p[1])]) });
  }
  return { paths, lands, buildings: out };
}
const lerpIn = (a: number, b: number, t: number) => a + (b - a) * t;
const doorstepFrom = (p: Pt, lines: Pt[][]): Pt => lines.map((l) => nearestOnLine(p, l)).sort((a, b) => a.d - b.d)[0].p;
/** a line without the points that say nothing: none left out is further than a hand from what is drawn */
function thin(l: Pt[]): Pt[] {
  if (l.length < 3) return l;
  let far = 0;
  let at = 0;
  for (let i = 1; i < l.length - 1; i++) {
    const { d } = nearestOnLine(l[i], [l[0], l[l.length - 1]]);
    if (d > far) [far, at] = [d, i];
  }
  return far < 0.12 ? [l[0], l[l.length - 1]] : [...thin(l.slice(0, at + 1)).slice(0, -1), ...thin(l.slice(at))];
}
function crosses(foot: readonly Pt[], a: Pt, b: Pt): boolean {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const n: Pt = [((b[1] - a[1]) / l) * 0.02, (-(b[0] - a[0]) / l) * 0.02];
  return convexOverlap(foot, [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]]);
}

/** the form a kind of building takes in a town when its maker names none */
export const FORM_OF: Record<CityBuildingKind, TownFormKind> = {
  home: "sweep",
  hall: "quad",
  library: "basin",
  school: "saddle",
  workshop: "sawtooth",
  market: "canopy",
  works: "harbour",
  mill: "sawtooth",
  farm: "emerge",
  station: "tent",
  airfield: "lift",
  tower: "lean",
  quarry: "harbour",
  theatre: "swale",
  monument: "well",
};

/** where a new citizen of a town lives and works: the home with the fewest in it, the work with the fewest hands */
export function placeCitizen(c: City): Pick<CityCitizen, "home" | "work"> {
  const least = (l: CityBuilding[], of: "home" | "work") => {
    const n = (b: CityBuilding) => c.citizens.filter((z) => z[of] === b.id).length;
    return [...l].sort((a, b) => n(a) - n(b))[0]?.id;
  };
  const forms = c.buildings.filter((b) => b.form && b.form.kind !== "well");
  // the ring houses fill first: that is what they are for
  const homes = forms.filter((b) => b.kind === "home").sort((a, b) => rank(a) - rank(b));
  const works = forms.filter((b) => b.kind !== "home");
  return { home: least(homes, "home"), work: least(works, "work") };
}
const rank = (b: CityBuilding) => (b.form?.kind === "ring" ? 0 : b.form?.kind === "quad" ? 1 : 2);
