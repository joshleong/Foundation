/**
 * How a town grows (2026-12-30, Josh: "the city should have a sense of growth, reconstruction, building new buildings,
 * especially if towns are created by them, there should be a natural economic progression that represents the complexity
 * and size of projects"). A town is worth what has really happened in it: who came to live there, what they made and
 * remember, the ways that reach it, the towns its citizens went out and founded. That worth is spent on buildings, one
 * at a time, each time something more is done; what it can afford and how large it builds follow its stage. Nothing
 * grows by itself: no timer writes, and a town where nothing happens stays as it is.
 *
 * Going up is not written either. A building keeps when it was begun and when it is done, and how far it has come is
 * read from the clock.
 *
 * Pure: the server writes what `nextWorks` answers in the call that brought it on (apps/server/src/cities.ts).
 */
import type { City, CityBuilding, CityBuildingKind, Pt } from "./cities.ts";
import { plotsOn, townName, type Placing } from "./townbuild.ts";
import { deepOf, isOffice, townDice, townForm, TOWN_FORMS, TOWN_H, TOWN_W, TOWN_WORKS, type TownForm, type TownFormKind } from "./towns.ts";
import { grows, higher, isHigher } from "./townstoreys.ts";

/** what a town can become, and what it has to be worth to be it. The rules of the game, not a measurement */
export const TOWN_STAGES = [
  { name: "Camp", at: 0 },
  { name: "Hamlet", at: 8 },
  { name: "Village", at: 20 },
  { name: "Town", at: 45 },
  { name: "City", at: 90 },
  { name: "Great city", at: 180 },
] as const;
/** what each thing that happened adds */
export const TOWN_WORTH = { citizens: 3, made: 1, projects: 4, customs: 3, ways: 4, founded: 10 } as const;
export type TownWorthOf = keyof typeof TOWN_WORTH;
/** the most buildings a town has: more could not be drawn, or walked */
export const MOST_BUILDINGS = 130;
/** and a place left to its trees */
const MOST_WILD = 18;

/** what a town has beyond its own ground: the ways that reach it, and the towns founded from it */
export interface TownReach {
  ways: number;
  founded: number;
}
/** a town was founded from where its founder had settled first */
export function reachOf(c: City, cities: readonly City[], ways: number): TownReach {
  const homeOf = (id: string) => cities.flatMap((x) => x.citizens.flatMap((z) => (z.id === id ? [{ x, since: z.since }] : []))).sort((a, b) => a.since - b.since)[0]?.x.id;
  return { ways, founded: cities.filter((o) => o.id !== c.id && o.head.work && o.head.by.citizen && homeOf(o.head.by.citizen) === c.id).length };
}
export interface TownStanding {
  has: Record<TownWorthOf, number>;
  worth: number;
  /** its place in TOWN_STAGES */
  stage: number;
  name: string;
  /** what it could be next, and what it lacks for that; null when it has come as far as it goes */
  next: { name: string; lacks: number } | null;
}
export function standingOf(c: City, reach: TownReach): TownStanding {
  const rule = c.head.work ? TOWN_WORKS[c.head.work] : null;
  const has = {
    citizens: c.citizens.length,
    made: c.memories.filter((m) => m.kind === "work" || m.kind === "made").length,
    // only what someone said: the usual projects are no one's word
    projects: new Set(c.buildings.flatMap((b) => (b.project ? [b.project.toLowerCase()] : []))).size,
    customs: c.customs.filter((u) => u.keptBy.length > 1).length,
    ...reach,
  };
  const worth = (Object.keys(TOWN_WORTH) as TownWorthOf[]).reduce((s, k) => s + TOWN_WORTH[k] * has[k], 0);
  const upto = rule?.upto ?? TOWN_STAGES.length - 1;
  const stage = Math.min(upto, Math.max(rule?.from ?? 0, TOWN_STAGES.filter((s) => worth >= s.at).length - 1));
  const then = stage < upto ? TOWN_STAGES[stage + 1] : null;
  return { has, worth, stage, name: TOWN_STAGES[stage].name, next: then && { name: then.name, lacks: then.at - worth } };
}

const solid = (f: TownForm) => f.w * f.d * f.h;
/** what a building costs: a small house 4, a hall about 9, a tower 14 */
export const costOf = (f: TownForm) => 2 + Math.round(Math.sqrt(solid(f)) / 12);
/** how long it takes to go up, milliseconds: a small house half an hour, a tower most of a working day, more storeys on one that stands only what they are */
export const raiseTime = (f: TownForm, was?: TownForm) => Math.round(18 + (was && isHigher(was, f) ? solid(f) - solid(was) : solid(f)) / 42) * 60_000;
/** how far a building has come, 0 to 1; null once it stands, or was never on its way */
export function underWay(b: Pick<CityBuilding, "raise">, now: number): number | null {
  const r = b.raise;
  return r && now < r.until ? Math.max(0, (now - r.at) / (r.until - r.at)) : null;
}

/** the homes of each stage, the ones it would rather have first */
const HOMES_AT: TownFormKind[][] = [["cottage"], ["planks", "cottage"], ["planks", "cottage", "split"], ["split", "planks", "ring"], ["split", "tower", "terrace"], ["tower", "terrace", "split"]];
/** what a house is built again as, when the town has outgrown it */
const AGAIN: Partial<Record<TownFormKind, TownFormKind[]>> = { cottage: ["split", "planks"], sweep: ["tower", "split"], planks: ["tower", "split"], emerge: ["split"], quad: ["terrace"] };
/** how high it builds at each stage, metres */
const TALLEST = [0, 0, 18, 28, 46, 66];
/** one that can be built higher begins with part of its storeys */
const begun = (f: TownForm): TownForm => (grows(f) ? townForm(f.kind, f.seed, { ...f, h: f.h * 0.62 }) : f);
const OFFICES = ["New", "Second", "Far", "North", "South", "Corner", "Upper", "Lower", "Garden", "Bridge"];
/** the plain word for a place of work, by its form */
const WORD: Partial<Record<TownFormKind, string>> = { sawtooth: "Shop", canopy: "Roof", slats: "Roof", saddle: "House", planks: "House", split: "Studio", pinwheel: "Rooms", tower: "Tower", ramp: "Tower", twin: "Towers", gate: "Gate", fold: "Library", terrace: "Terraces", tent: "Rooms", basin: "Library", ring: "School", quad: "Court", swale: "Room", lift: "Lawn", emerge: "Barn" };

export type TownWorks = { is: "new"; b: Placing; cost: number } | { is: "again"; of: CityBuilding; form: TownForm; cost: number };
/** what the town builds next with what it has to spend; null while it saves for it, has enough under way, or has no room left */
export function nextWorks(c: City, standing: TownStanding, now: number): TownWorks | null {
  const work = c.head.work;
  if (!work) return null;
  const { stage } = standing;
  const purse = standing.worth - (c.head.spent ?? 0);
  const forms = c.buildings.filter((b): b is CityBuilding & { form: TownForm } => Boolean(b.form));
  if (purse < 4 || forms.length >= (work === "nature" ? MOST_WILD : MOST_BUILDINGS) || forms.filter((b) => underWay(b, now) !== null).length > stage) return null;
  const rule = TOWN_WORKS[work];
  const deep = deepOf(c);
  const grown = forms.filter((b) => b.raise).length;
  const roll = townDice(grown * 97 + forms.length * 13 + c.streets.length);
  const lands = c.lands.filter((l) => (l.kind === "water" || (work === "nature" && l.kind === "park")) && !l.width);
  const siteWithout = (id?: string) => {
    const s = plotsOn({ streets: c.streets as never, lands, deep }, roll);
    for (const b of forms) if (b.id !== id) s.put(b);
    return s;
  };
  const taken = new Set(c.buildings.map((b) => b.name));

  // now and then a town that has come some way builds larger where it stands. What someone raised by hand is left to them
  const theirs = (b: CityBuilding) => Boolean(b.raise) || b.at - c.head.at < 2000;
  const again = (): TownWorks | null => {
    if (stage < 3) return null;
    const small = forms.filter((b) => b.kind === "home" && AGAIN[b.form.kind] && theirs(b) && underWay(b, now) === null).sort((a, b) => solid(a.form) - solid(b.form));
    for (const b of small.slice(0, 8)) {
      const site = siteWithout(b.id);
      for (const kind of AGAIN[b.form.kind]!)
        for (const k of [1, 0.88, 0.76]) {
          const form = site.sized(kind, k * (stage > 4 ? 1.12 : 1), 0.04);
          if (kind === "tower" && stage < 5 && work !== "capital") continue;
          const cost = costOf(form);
          if (solid(form) > solid(b.form) * 1.6 && site.fits(b.pos, b.angle, form, 1.6)) return cost <= purse ? { is: "again", of: b, form, cost } : null;
        }
    }
    return null;
  };
  // and a tower goes on up, a few storeys at a time, while people go on using what stands: the lowest of them first
  const taller = (): TownWorks | null => {
    const low = forms.filter((b) => grows(b.form) && b.form.h < TALLEST[stage] - 4 && theirs(b) && underWay(b, now) === null).sort((a, b) => a.form.h - b.form.h);
    for (const b of low) {
      const form = higher(b.form, 2 + Math.floor(roll() * 3), TALLEST[stage]);
      // tall things keep clear of the far edge (plotsOn)
      if (!form || b.pos[1] < form.h * 1.1) continue;
      const cost = 2 + costOf(form) - costOf(b.form);
      return cost <= purse ? { is: "again", of: b, form, cost } : null;
    }
    return null;
  };
  if (grown % 3) {
    const a = grown % 3 === 1 ? taller() : (again() ?? taller());
    if (a) return a;
  }

  const n = (f: (b: CityBuilding) => boolean) => forms.filter(f).length;
  const [homes, offices, cafes, wells] = [n((b) => b.kind === "home"), n(isOffice), n((b) => b.kind === "cafe"), n((b) => b.form?.kind === "well")];
  const site = siteWithout();
  // it goes on from what stands: a new house has neighbours
  const mid: Pt = [TOWN_W / 2, deep / 2];
  const likes = (p: Pt) => -Math.min(...forms.map((b) => Math.hypot(b.pos[0] - p[0], b.pos[1] - p[1]))) / 24 - 0.5 * Math.hypot((p[0] - mid[0]) / (TOWN_W / 2), (p[1] - mid[1]) / (TOWN_H / 2));
  const build = (kind: CityBuildingKind, form: TownForm, name: string, gap: number): TownWorks | null | "none" => {
    const cost = costOf(form);
    if (cost > purse) return null;
    const at = site.front(form, likes, gap);
    return at ? { is: "new", cost, b: { kind, name, form, ...at } } : "none";
  };
  const home = () => {
    const l = HOMES_AT[stage];
    // the first is what it would rather have; a third of them are the others
    const form = roll() < 0.66 ? l[0] : l[Math.floor(roll() * l.length)];
    return build("home", begun(site.sized(form, 0.9 + 0.05 * stage)), townName(form, taken), 2.4);
  };
  const office = () => {
    const l = [rule.heart, ...rule.work].filter((p) => solid(townForm(p.form, 1)) < [1500, 3000, 5000, 9000, 16000, Infinity][stage]);
    const p = l[Math.floor(roll() * l.length)] ?? { form: "sawtooth" as const, kind: "workshop" as const };
    const word = WORD[p.form] ?? TOWN_FORMS[p.form].label;
    const name = OFFICES.map((o) => `${o} ${word}`).find((x) => !taken.has(x)) ?? `${word} ${forms.length + 1}`;
    return build(p.kind, begun(site.sized(p.form, 0.76 + 0.07 * stage)), name, 3);
  };
  const wild = work === "nature";
  const order = !wild && offices < homes * 0.55 ? [office, home] : cafes < forms.length / 14 ? [() => build("cafe", site.sized("cafe"), townName("cafe", taken), 2.4), home] : [home, office];
  if (wells < forms.length / 11) {
    const w = site.well(0.8, townName("well", taken));
    if (w) return { is: "new", b: w, cost: costOf(w.form) };
  }
  for (const f of order) {
    const got = f();
    if (got !== "none") return got;
  }
  return again() ?? taller();
}
