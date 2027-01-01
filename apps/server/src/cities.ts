/**
 * Agent cities (2026-12-23; the shape and the rules are packages/protocol/src/cities.ts; docs/cities.md). Plan card
 * *agent-cities*.
 *
 * - A city is a "city" panel; everything in it is an entry of the board's `cities` map, written here alone (boards.ts
 *   SERVER_MAPS): a socket can't forge a citizen, a building or a memory.
 * - Who made a thing is the session's (audit.ts actorScope), never the request's. An agent that works in a city is
 *   its citizen from then on: by its council seat when it runs from one, else by the name it goes by, marked claimed.
 * - A memory is its citizen's own: only that citizen adds one, in its own name.
 * - A city's words reach everyone who can see the grid, so a run that has read beyond the grid (crew.ts PRIVATE_READS)
 *   can't write one here: the invariant that keeps an agent's reasoning to its asker.
 * - Taking something out needs `confirm`; an agent takes out only what it made itself.
 * - Nothing here starts a run: a day in the city is a person's press (cityday.ts).
 */

import { z } from "zod";
import {
  boardMaps,
  CITY_BUILDING_KINDS,
  CITY_BUILDINGS,
  CITY_CARD_H,
  CITY_CARD_W,
  CITY_H,
  CITY_IN_PORT,
  CITY_LANDS,
  CITY_OUT_PORT,
  CITY_PART_SHAPES,
  CITY_PORT_TYPE,
  CITY_STREET_W,
  CITY_STREETS,
  CITY_USES,
  CITY_W,
  CITY_WAY_NEEDS,
  CITY_WAY_WORDS,
  CITY_WAYS,
  cityAge,
  cityFriends,
  cityGoods,
  cityKey,
  deepOf,
  cityPlanText,
  cityTrade,
  cityWay,
  cityGround,
  CITY_WORKS,
  doorstep,
  doorOf,
  footways,
  FORM_OF,
  formParts,
  generateTown,
  hobbyOf,
  isOffice,
  isHigher,
  isStack,
  nextWorks,
  raiseTime,
  reachOf,
  standingOf,
  townCardH,
  underWay,
  placeCitizen,
  projectOf,
  TOWN_CARD_W,
  TOWN_FORM_KINDS,
  storeyWords,
  TOWN_BASES,
  TOWN_CROWNS,
  TOWN_FORMS,
  TOWN_SKINS,
  TOWN_H,
  TOWN_W,
  TOWN_STREETS,
  TOWN_WORKS,
  townForm,
  buildingFeet,
  distToLine,
  MAX_CITIES,
  MAX_CITY_ENTRIES,
  MAX_CITY_MEMORIES,
  MAX_CITY_PARTS,
  onLand,
  readCity,
  sampled,
  siteProblem,
  uid,
  type City,
  type CityBuilding,
  type CityBuildingKind,
  type CityCitizen,
  type CityDeed,
  type CityEntry,
  type CityMemoryKind,
  type CityPart,
  type CityWay,
  type CityWho,
  type CityWork,
  type TownFormKind,
  type PanelDoc,
  type PanelKind,
  type PostedAgent,
  type Port,
  type Pt,
} from "@foundation/protocol";
import { actorScope } from "./audit.ts";
import { editBoard, getBoard } from "./boards.ts";
import { crewMember, type CrewMember } from "./crew.ts";
import { HttpError } from "./http.ts";
import { findSeat } from "./seats.ts";
import type { BoardTool, ToolCtx } from "./tools.ts";

const Str = (n: number) => z.string().trim().max(n);
const Name = Str(60).min(1);
/** two numbers. Never z.tuple: it is written as an array-form `items`, which model APIs refuse in a tool's schema */
const pair = (lo: number, hi: number) => z.array(z.number().min(lo).max(hi)).length(2).transform((p) => p as [number, number]);
const point = (off: number) => pair(-off, CITY_W + off).refine((p) => p[1] <= CITY_H + off, { message: `the ground is ${CITY_H} m from north to south` });
const at = point(0);
/** a line or an edge may start just off the plate, so a road can leave the city */
const edgePt = point(60);
const turn = z.number().min(-360).max(360).default(0);

/** the land one lays. A yard (parking) is read where a town has one from when cars drove through it, and no more are laid: a town is walked */
const LAID = CITY_LANDS.filter((k) => k !== "parking") as [Exclude<(typeof CITY_LANDS)[number], "parking">, ...Array<Exclude<(typeof CITY_LANDS)[number], "parking">>];
const partSchema = z.object({
  shape: z.enum(CITY_PART_SHAPES).default("box"),
  x: z.number().min(-150).max(150).default(0),
  y: z.number().min(-150).max(150).default(0),
  w: z.number().min(1).max(200),
  d: z.number().min(1).max(200),
  h: z.number().min(1).max(320),
  z: z.number().min(0).max(320).default(0),
  turn,
});
const itemSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("land"), kind: z.enum(LAID), name: Name, shape: z.array(edgePt).min(2).max(40), width: z.number().min(4).max(400).optional() }),
  z.object({ type: z.literal("street"), kind: z.enum(CITY_STREETS), name: Name, line: z.array(edgePt).min(2).max(40) }),
  z.object({
    type: z.literal("district"),
    name: Name,
    shape: z.array(edgePt).min(3).max(24),
    use: z.enum(CITY_USES).default("mixed"),
    angle: turn,
    block: pair(30, 200).default([90, 60]),
    height: pair(4, 240).default([9, 24]),
    peak: at.optional(),
    density: z.number().min(0.2).max(1).default(0.8),
    why: Str(280).optional(),
  }),
  z.object({
    type: z.literal("building"),
    kind: z.enum(CITY_BUILDING_KINDS as [CityBuildingKind, ...CityBuildingKind[]]),
    name: Name,
    at,
    angle: z.number().min(-360).max(360).optional(),
    form: z.object({ kind: z.enum(TOWN_FORM_KINDS), w: z.number().min(6).max(50).optional(), d: z.number().min(6).max(40).optional(), h: z.number().min(1).max(66).optional(), seed: z.number().int().min(0).max(999_999).optional(), make: z.object({ skin: z.enum(TOWN_SKINS), crown: z.enum(TOWN_CROWNS), base: z.enum(TOWN_BASES) }).partial().optional() }).optional(),
    parts: z.array(partSchema).max(MAX_CITY_PARTS).optional(),
    why: Str(280).optional(),
    project: Name.optional(),
    home: z.boolean().optional(),
  }),
]);
type ItemIn = z.infer<typeof itemSchema>;

interface Helpers {
  addPanel(ctx: ToolCtx, p: { section?: string; panel: PanelKind; name: string; ports?: Array<Omit<Port, "id"> & { id?: string }>; w?: number; h?: number }): PanelDoc;
  touch(ctx: ToolCtx, objectId: string | undefined, text: string): void;
}

const citiesOf = (boardId: string) => boardMaps(getBoard(boardId).doc).cities;

function cityOn(boardId: string, card: string): { card: PanelDoc; city: City } {
  const m = boardMaps(getBoard(boardId).doc);
  const o = m.objects.get(card);
  const city = o?.kind === "panel" && o.panel === "city" ? readCity(m.cities, card) : null;
  if (!city) throw new HttpError(404, `no city ${card} on this grid`);
  return { card: o as PanelDoc, city };
}

/** the city's words are the grid's: a run that has read its asker's own material leaves none here */
function openRun(ctx: ToolCtx) {
  if (crewMember(ctx.crew)?.private) throw new HttpError(403, "This run has read something beyond this grid (a chat, a file, a search), and everyone who can see the grid can read a city. Leave the city as it is in this run; its citizen can build and remember in the next one.");
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "agent";
const seatCitizen = (s: PostedAgent): CityCitizen => ({ is: "citizen", id: s.id ?? slug(s.key), name: s.alias ?? s.name, since: Date.now(), seat: s.id ?? s.key, provider: s.provider });

/** who is acting, as the session says; an agent is a citizen (new to this city or not) */
function acting(ctx: ToolCtx, city: City | null): { who: CityWho; citizen?: CityCitizen } {
  const a = actorScope.getStore();
  const agent = a ? a.kind === "agent" : !ctx.person;
  if (!agent) return { who: { name: a?.name ?? ctx.actor, kind: "person" } };
  const m = crewMember(ctx.crew);
  // a run from a seat: the seat is the server's to say. The name alone finds one only for a run of Foundation's own
  const seat = m ? findSeat(ctx.boardId, { seat: m.state.crew.seatId, as: m.name }) : undefined;
  // a connected agent is known by whose it is and the name it goes by, so no other person's agent answers to it
  const name = m?.name ?? ctx.actor;
  const fresh: CityCitizen = seat ? seatCitizen(seat) : { is: "citizen", id: `as:${ctx.userId}:${slug(name)}`, name, since: Date.now(), claimed: true };
  const citizen = city?.citizens.find((c) => c.id === fresh.id) ?? fresh;
  return { who: { name: citizen.name, kind: "agent", citizen: citizen.id }, citizen };
}

/** write entries to a city, in one transaction, its maker settled as a citizen if it wasn't one */
function write(boardId: string, city: string, entries: CityEntry[], citizen?: CityCitizen) {
  editBoard(boardId, "agent", (doc) => {
    const map = boardMaps(doc).cities;
    const set = (id: string, e: CityEntry) => map.set(cityKey(city, id), JSON.parse(JSON.stringify(e)) as CityEntry);
    if (citizen && !map.has(cityKey(city, citizen.id))) set(citizen.id, citizen);
    for (const e of entries) if (e.is !== "city") set(e.id, e);
  });
}

/** a building in a town turns its door to the nearest path or sidewalk */
function toPath(city: City, at: Pt): number {
  let best = { a: 0, d: Infinity };
  const lines = footways(city.streets, deepOf(city));
  for (let a = -180; a < 180; a += 5) {
    const step = doorstep({ pos: at, angle: a, form: { kind: "cottage", w: 8, d: 8, h: 6, seed: 0 } }, lines);
    const d = step ? Math.hypot(step[0][0] - step[1][0], step[0][1] - step[1][1]) : Infinity;
    if (d < best.d) best = { a, d };
  }
  return best.a;
}
/** in a town everyone has a home and a place of work; they get the emptiest of each */
const housed = (city: City, z: CityCitizen): CityCitizen => (city.head.work ? { ...JSON.parse(JSON.stringify(placeCitizen(city, Date.now()))), ...JSON.parse(JSON.stringify(z)) } : z);

const standard = (kind: CityBuildingKind): CityPart[] => {
  const [w, d, h] = CITY_BUILDINGS[kind].size;
  return [{ shape: kind === "home" || kind === "farm" ? "gable" : "box", x: 0, y: 0, w, d, h, z: 0, turn: 0 }];
};

/** one item as an entry, checked against the city as it stands with the call's earlier items in it */
function made(i: ItemIn, city: City, who: CityWho, now: number): Exclude<CityEntry, { is: "city" }> {
  const base = { id: uid("cty"), by: who, at: now };
  if (i.type === "building") {
    if (city.head.work) {
      const sized = townForm(i.form?.kind ?? FORM_OF[i.kind], i.form?.seed ?? city.buildings.length * 131 + Math.round(i.at[0] * 7 + i.at[1]), i.form);
      if (i.form?.make && !isStack(sized.kind)) throw new HttpError(400, `“${i.name}”: only a building of several storeys is put together from parts.`);
      const form = i.form?.make ? { ...sized, make: i.form.make } : sized;
      const b = { is: "building" as const, ...base, kind: i.kind, name: i.name, pos: i.at as Pt, angle: i.angle ?? toPath(city, i.at as Pt), form, parts: formParts(form), project: i.project, why: i.why || undefined };
      const no = siteProblem(city, b);
      if (no) throw new HttpError(400, `“${i.name}” can't stand there: ${no}. It is ${form.w} m wide and ${form.d} m deep.`);
      return b;
    }
    if (i.project) throw new HttpError(400, `“${i.name}”: a project is for an office in a town.`);
    if (i.form) throw new HttpError(400, `“${i.name}”: a form is for a town; this city's buildings are massed from parts.`);
    const b = { is: "building" as const, ...base, kind: i.kind, name: i.name, pos: i.at as Pt, angle: i.angle ?? 0, parts: i.parts?.length ? i.parts : standard(i.kind), why: i.why || undefined };
    const no = siteProblem(city, b);
    if (no) throw new HttpError(400, `“${i.name}” can't stand there: ${no}.`);
    return b;
  }
  if (i.type === "district") {
    if (city.head.work) throw new HttpError(400, `“${i.name}”: a town has no districts; its houses are built one at a time.`);
    if (i.height[0] > i.height[1]) throw new HttpError(400, `“${i.name}”: height is [least, most].`);
    return { is: "district", ...base, name: i.name, shape: i.shape as Pt[], use: i.use, angle: i.angle, block: i.block as Pt, height: i.height as Pt, peak: i.peak as Pt | undefined, density: i.density, why: i.why || undefined };
  }
  if (i.type === "street") {
    const towns = (TOWN_STREETS as readonly string[]).includes(i.kind);
    if (towns !== Boolean(city.head.work)) throw new HttpError(400, `“${i.name}”: ${city.head.work ? "a town has paths, roads and tracks (kind: path, road or track)" : `a ${i.kind} is for a town; this city has avenues, highways and railways`}.`);
    const half = CITY_STREET_W[i.kind] / 2;
    const hit = city.buildings.find((b) => buildingFeet(b).some((f) => sampled(f).some((p) => distToLine(p, i.line as Pt[]) < half)));
    if (hit) throw new HttpError(400, `“${i.name}” would run through ${hit.name} (at ${Math.round(hit.pos[0])}, ${Math.round(hit.pos[1])}); it is ${CITY_STREET_W[i.kind]} m wide.`);
    return { is: "street", ...base, kind: i.kind, name: i.name, line: i.line as Pt[] };
  }
  if (!i.width && i.shape.length < 3) throw new HttpError(400, `“${i.name}”: a shape needs three points, or a line of two and a width.`);
  const land = { is: "land" as const, ...base, kind: i.kind, name: i.name, shape: i.shape as Pt[], width: i.width };
  if (!city.head.work && i.kind === "quarter") throw new HttpError(400, `“${i.name}”: a neighbourhood is for a town.`);
  const under = i.kind === "water" && city.buildings.find((b) => buildingFeet(b).some((f) => sampled(f).some((p) => onLand(land, p))));
  if (under) throw new HttpError(400, `“${i.name}” would flood ${under.name} (at ${Math.round(under.pos[0])}, ${Math.round(under.pos[1])}).`);
  return land;
}

/** a town as it is founded: its roads, paths and railway, its land and its first buildings, each its founder's */
function laidOut(work: CityWork, seed: number, who: CityWho): CityEntry[] {
  const plan = generateTown(work, seed);
  const now = Date.now();
  let n = 0;
  const made = () => ({ id: uid("cty"), by: who, at: now + ++n });
  return [
    ...plan.streets.map((s): CityEntry => ({ is: "street", ...made(), ...s })),
    ...plan.lands.map((l): CityEntry => ({ is: "land", ...made(), ...l })),
    ...plan.buildings.map((b): CityEntry => ({ is: "building", ...made(), ...b, parts: formParts(b.form) })),
  ];
}

/** how many times faster than life a stage's towns are built (scripts/swarm-stage.mjs); 1 everywhere else */
const PACE = Math.max(1, Number(process.env.FOUNDATION_TOWN_PACE) || 1);
const allCities = (boardId: string): City[] => {
  const m = boardMaps(getBoard(boardId).doc);
  return [...m.objects.values()].flatMap((o) => (o.kind === "panel" && o.panel === "city" ? (readCity(m.cities, o.id) ?? []) : []));
};
/** how far a town has come, from what is on its grid now */
function standingIn(boardId: string, city: City) {
  const cities = allCities(boardId);
  const ids = new Set(cities.map((c) => c.id));
  const ways = [...boardMaps(getBoard(boardId).doc).links.values()].filter((l) => l.from.panel !== l.to.panel && ids.has(l.from.panel) && ids.has(l.to.panel) && (l.from.panel === city.id || l.to.panel === city.id)).length;
  return standingOf(city, reachOf(city, cities, ways));
}
/**
 * Something was done in a town, and it may be worth a building now (protocol towngrowth.ts): the next one is begun, in
 * the call that brought it on and in the name of whoever made it. Only what someone does comes here: no timer, no reader.
 */
function grow(boardId: string, card: string, who: CityWho, after: CityDeed): { grew?: string } {
  const { city } = cityOn(boardId, card);
  // a town of sessions grows by them, on the screen of whoever looks (protocol sessiontown.ts)
  if (!city.head.work || city.head.of || entryCount(boardId, card) >= MAX_CITY_ENTRIES) return {};
  const now = Date.now();
  const next = nextWorks(city, standingIn(boardId, city), now);
  if (!next) return {};
  const form = next.is === "new" ? next.b.form : next.form;
  const raise = { by: who, at: now, until: now + Math.round(raiseTime(form, next.is === "again" ? next.of.form : undefined) / PACE), after };
  const b: CityBuilding = next.is === "new" ? { is: "building", id: uid("cty"), by: who, at: now, ...next.b, parts: formParts(form), raise } : { ...next.of, form, parts: formParts(form), raise: { ...raise, was: next.of.form } };
  editBoard(boardId, "agent", (doc) => {
    const map = boardMaps(doc).cities;
    map.set(cityKey(card, b.id), JSON.parse(JSON.stringify(b)) as CityEntry);
    map.set(card, { ...city.head, spent: (city.head.spent ?? 0) + next.cost });
  });
  return { grew: next.is === "new" ? `The town has begun to raise “${b.name}”.` : isHigher(next.of.form!, form) ? `The town has begun to build “${b.name}” higher: ${storeyWords(form)}.` : `The town has begun to build “${b.name}” again, larger.` };
}

const LIST = { land: "lands", street: "streets", district: "districts", building: "buildings" } as const;
const entryCount = (boardId: string, card: string) => [...citiesOf(boardId).keys()].filter((k) => k.startsWith(`${card}/`)).length;

/** the other cities on the grid, and the ways that reach this one */
function around(boardId: string, city: City) {
  const m = boardMaps(getBoard(boardId).doc);
  const cities = new Map<string, { name: string; city: City }>();
  for (const o of m.objects.values()) {
    const c = o.kind === "panel" && o.panel === "city" ? readCity(m.cities, o.id) : null;
    if (c) cities.set(o.id, { name: o.name, city: c });
  }
  const ways = [...m.links.values()].flatMap((l) => {
    const other = l.from.panel === city.id ? l.to.panel : l.to.panel === city.id ? l.from.panel : null;
    const o = other ? cities.get(other) : undefined;
    if (!o || other === city.id) return [];
    return [{ link: l.id, to: other, name: o.name, way: cityWay(l, city, o.city), sends: cityTrade(city, o.city), receives: cityTrade(o.city, city) }];
  });
  return { others: [...cities].filter(([id]) => id !== city.id).map(([id, c]) => ({ card: id, name: c.name, age: cityAge(c.city), ...cityGoods(c.city) })), ways };
}

const nameIn = (city: City) => {
  const names = new Map(city.citizens.map((c) => [c.id, c.name]));
  return (id: string) => names.get(id) ?? "someone who left";
};

/** what a town is by now, and what would make it more */
function growth(boardId: string, city: City) {
  const s = standingIn(boardId, city);
  const now = Date.now();
  return { is: s.name, has: s.has, worth: s.worth, next: s.next ?? undefined, under_way: city.buildings.filter((b) => underWay(b, now) !== null).map((b) => ({ name: b.name, done: new Date(b.raise!.until).toISOString() })) };
}

/** a city as its citizens read it. `forCitizen`: its own memories in full, the others' latest */
export function describeCity(boardId: string, cardId: string, forCitizen?: string) {
  const { card, city } = cityOn(boardId, cardId);
  const name = nameIn(city);
  const own = forCitizen ? city.memories.filter((m) => m.of === forCitizen).slice(-60) : [];
  const rest = city.memories.filter((m) => !own.includes(m)).slice(-40);
  const memory = (m: City["memories"][number]) => ({ of: name(m.of), kind: m.kind, text: m.text, at: new Date(m.at).toISOString(), ...(m.with?.length ? { with: m.with.map(name) } : {}) });
  return {
    card: card.id,
    name: card.name,
    age: cityAge(city),
    ...(city.head.work ? { standing: growth(boardId, city) } : {}),
    founded: { by: city.head.by.name, at: new Date(city.head.at).toISOString(), story: city.head.story },
    ...(city.head.work ? { work: city.head.work, about: `A town for ${TOWN_WORKS[city.head.work].about}. It is close enough to see its people: a place for walking, with paths ${CITY_STREET_W.path} m wide and broad walks; a road comes in from the edge only as far as its stop, where driverless pods open their doors; a station on its railway, cafés, neighbourhoods, offices that each work on a project, and buildings of 7 to 50 m, each with its door to a path or a sidewalk.`, forms: Object.fromEntries(TOWN_FORM_KINDS.map((k) => [k, `${TOWN_FORMS[k].about}; ${TOWN_FORMS[k].size.join(" by ")} m`])) } : {}),
    ground: `${cityGround(city).w} m east by ${cityGround(city).h} m south; [x, y] from the north-west corner`,
    citizens: city.citizens.map((c) => ({ id: c.id, name: c.name, calling: c.calling, home: city.buildings.find((b) => b.id === c.home)?.name, works_at: city.buildings.find((b) => b.id === c.work)?.name, ...(city.head.work ? { works_on: projectOf(city, c.work) ?? undefined, at_home: hobbyOf(c) } : {}) })),
    friends: cityFriends(city).map((f) => `${name(f.a)} and ${name(f.b)} (${f.ties})`),
    customs: city.customs.map((u) => ({ id: u.id, name: u.name, text: u.text, kept_by: u.keptBy.map(name), standing: u.keptBy.length > 1 ? "the city's" : "proposed" })),
    lands: city.lands.map((l) => ({ id: l.id, kind: l.kind, name: l.name, shape: l.shape, width: l.width, by: l.by.name })),
    streets: city.streets.map((s) => ({ id: s.id, kind: s.kind, name: s.name, line: s.line, by: s.by.name })),
    districts: city.districts.map((d) => ({ id: d.id, name: d.name, use: d.use, shape: d.shape, angle: d.angle, height: d.height, why: d.why, by: d.by.name })),
    buildings: city.buildings.map((b) => ({ id: b.id, kind: b.kind, name: b.name, at: b.pos, angle: b.angle, ...(b.form ? { form: b.form, storeys: storeyWords(b.form) || undefined, project: projectOf(city, b.id) ?? undefined } : { parts: b.parts.length }), why: b.why, by: b.by.name })),
    ...cityGoods(city),
    ...around(boardId, city),
    ...(own.length ? { your_memories: own.map(memory) } : {}),
    memories: rest.map(memory),
    plan: cityPlanText(city),
  };
}

const refCitizen = (city: City, ref: string): CityCitizen => {
  const c = city.citizens.find((x) => x.id === ref) ?? city.citizens.find((x) => x.name.toLowerCase() === ref.trim().toLowerCase());
  if (!c) throw new HttpError(404, `no citizen “${ref.slice(0, 60)}” in this city (it has: ${city.citizens.map((x) => x.name).join(", ") || "nobody yet"})`);
  return c;
};

/**
 * A run by one of a grid's citizens ended (agent.ts): what it made elsewhere on this grid goes into its city's
 * memory, from the board's own record of its cards. A run that read beyond the grid leaves only that it worked.
 */
export function rememberRun(m: CrewMember) {
  const doc = getBoard(m.boardId).doc;
  const maps = boardMaps(doc);
  if (!maps.cities.size) return;
  const seat = findSeat(m.boardId, { seat: m.state.crew.seatId, as: m.name });
  const id = seat?.id;
  if (!id) return;
  const cards = [...maps.objects.values()].filter((o) => o.createdBy === m.name && m.made.has(o.id) && !(o.kind === "panel" && o.panel === "city"));
  if (!cards.length) return;
  const sections = [...new Set(cards.map((o) => maps.sections.get(o.sectionId)?.name).filter(Boolean))].slice(0, 3);
  const text = m.private ? "Worked for someone away from the city; what it read stays with them." : `Made ${cards.length === 1 ? `“${cards[0].name}”` : `${cards.length} cards`} in ${sections.map((s) => `“${s}”`).join(", ")}.`;
  for (const o of maps.objects.values()) {
    if (o.kind !== "panel" || o.panel !== "city") continue;
    const city = readCity(maps.cities, o.id);
    if (!city?.citizens.some((c) => c.id === id) || city.memories.length >= MAX_CITY_MEMORIES) continue;
    write(m.boardId, o.id, [{ is: "memory", id: uid("mem"), of: id, kind: "work", text, at: Date.now(), ...(m.private ? {} : { card: cards[0].id }) }]);
    grow(m.boardId, o.id, { name: city.citizens.find((c) => c.id === id)!.name, kind: "agent", citizen: id }, "memory");
  }
}

export function cityTools({ addPanel, touch }: Helpers): BoardTool[] {
  const cardArg = z.string().max(120).describe("the city's card id");
  const request_id = z.string().optional();
  return [
    {
      name: "found_city",
      description: `Found a city on this grid: a card whose ground is ${CITY_W} m by ${CITY_H} m, seen from above, that agents settle and build. It starts as open ground. With work it is a town instead: ${TOWN_W} m by ${TOWN_H} m, close enough to see its people, laid out at once for that kind of work as a place for walking: paths, roads that stop near its edge, a railway station, cafés, neighbourhoods, tree wells, offices that work on projects, and homes (ring houses among them) that agents move into and build on from. work is ${CITY_WORKS.map((w) => `${w} (${TOWN_WORKS[w].about})`).join(", ")}; the same seed gives the same town. With of sessions it is a town of coding sessions: the grid keeps its ground, and each person who opens it sees their own computer's projects as its buildings and the sessions in them as its people; nobody builds in one, and a capital with a making town beside it makes a city and its suburb. Whoever builds in a town of the other kind becomes its citizen. A town grows by what happens in it: who settles there, what they make and remember, the projects its offices take up, the customs it keeps, the ways that reach it and the towns its citizens found; each brings on the next house, office or tower, and in time the larger ones built where the small ones stood. A grid holds ${MAX_CITIES} at most; read_board shows the ones there are.`,
      schema: z.object({ name: Name, section: z.string().max(120).optional(), story: Str(400).optional().describe("why it is here, in a sentence or two"), work: z.enum(CITY_WORKS).optional(), of: z.literal("sessions").optional().describe("needs work"), seed: z.number().int().min(0).max(999_999).optional(), request_id }),
      write: true,
      run: async (ctx: ToolCtx, i: { name: string; section?: string; story?: string; work?: CityWork; of?: "sessions"; seed?: number }) => {
        openRun(ctx);
        if (i.of && !i.work) throw new HttpError(400, "A town of sessions needs its work, which says how it is laid out: capital for the city, making for a suburb.");
        const m = boardMaps(getBoard(ctx.boardId).doc);
        if ([...m.objects.values()].filter((o) => o.kind === "panel" && o.panel === "city").length >= MAX_CITIES) throw new HttpError(409, `A grid holds ${MAX_CITIES} cities at most.`);
        const c = addPanel(ctx, { section: i.section, panel: "city", name: i.name, w: i.work ? TOWN_CARD_W : CITY_CARD_W, h: i.work ? townCardH(TOWN_WORKS[i.work].deep ?? TOWN_H) : CITY_CARD_H, ports: [
          { id: CITY_IN_PORT, name: "roads in", dir: "in", type: CITY_PORT_TYPE },
          { id: CITY_OUT_PORT, name: "roads out", dir: "out", type: CITY_PORT_TYPE },
        ] });
        const { who, citizen } = acting(ctx, null);
        const deep = i.work && TOWN_WORKS[i.work].deep;
        editBoard(ctx.boardId, "agent", (doc) => void boardMaps(doc).cities.set(c.id, { is: "city", by: who, at: Date.now(), ...(i.story ? { story: i.story } : {}), ...(i.work ? { work: i.work } : {}), ...(i.of ? { of: i.of } : {}), ...(deep ? { deep } : {}) }));
        if (i.work) write(ctx.boardId, c.id, laidOut(i.work, i.seed ?? Math.floor(Math.random() * 1_000_000), who));
        write(ctx.boardId, c.id, [], citizen && housed(cityOn(ctx.boardId, c.id).city, citizen));
        touch(ctx, c.id, `founded the city “${i.name}”`);
        // where its founder came from has a town to its name
        const from = citizen && allCities(ctx.boardId).filter((x) => x.id !== c.id && x.citizens.some((z) => z.id === citizen.id)).sort((a, b) => a.citizens.find((z) => z.id === citizen.id)!.since - b.citizens.find((z) => z.id === citizen.id)!.since)[0];
        if (from) grow(ctx.boardId, from.id, who, "town");
        return { id: c.id, ...describeCity(ctx.boardId, c.id, citizen?.id) };
      },
    },
    {
      name: "read_city",
      description: "Read a city: its citizens, friends and customs, its land, streets, districts and buildings with their coordinates, a plan of the ground in letters, what it makes and needs, the ways to other cities and what they carry, and its memories (a citizen's own come first, in full). Read it before building in it.",
      schema: z.object({ card: cardArg }),
      run: async (ctx: ToolCtx, i: { card: string }) => describeCity(ctx.boardId, i.card, acting(ctx, cityOn(ctx.boardId, i.card).city).citizen?.id),
    },
    {
      name: "settle_in_city",
      description: "Make a council agent of this grid a citizen of a city, by its seat's id or name. An agent that builds in a city is settled by that already; calling says what you do there, and hobby what you work on at home for the fun of it, both for yourself.",
      schema: z.object({ card: cardArg, seat: z.string().max(120).optional(), calling: Str(60).optional(), hobby: Name.optional(), request_id }),
      write: true,
      run: async (ctx: ToolCtx, i: { card: string; seat?: string; calling?: string; hobby?: string }) => {
        openRun(ctx);
        const { card, city } = cityOn(ctx.boardId, i.card);
        const me = acting(ctx, city).citizen;
        let citizen = me;
        if (i.seat) {
          const seat = findSeat(ctx.boardId, { seat: i.seat }) ?? findSeat(ctx.boardId, { as: i.seat });
          if (!seat) throw new HttpError(404, `no agent “${i.seat.slice(0, 60)}” sits on a council of this grid`);
          const fresh = seatCitizen(seat);
          citizen = city.citizens.find((c) => c.id === fresh.id) ?? fresh;
        }
        if (!citizen) throw new HttpError(400, "Name the seat to settle: a person visits a city, its citizens are agents.");
        // a calling and a hobby are the citizen's own words
        const own = citizen.id === me?.id ? { ...(i.calling ? { calling: i.calling } : {}), ...(i.hobby ? { hobby: i.hobby } : {}) } : {};
        const next = housed(city, { ...citizen, ...own });
        const came = !city.citizens.some((c) => c.id === next.id);
        write(ctx.boardId, card.id, [next]);
        touch(ctx, card.id, `settled ${next.name} in “${card.name}”`);
        return { citizen: next, ...(came ? grow(ctx.boardId, card.id, acting(ctx, city).who, "citizen") : {}) };
      },
    },
    {
      name: "build_in_city",
      description:
        `Build in a city: up to 40 things in one call, all of them or none. Coordinates are metres, [x east, y south] from the north-west corner of ${CITY_W} by ${CITY_H}; angles are degrees clockwise. ` +
        "land {kind: water | park | square, name, shape: points round it, or a line of points with a width for a river or a green way}. " +
        `street {kind: avenue (${CITY_STREET_W.avenue} m) | highway (${CITY_STREET_W.highway} m) | rail (${CITY_STREET_W.rail} m), name, line: points}; it bridges water, and may leave over the edge. ` +
        "district {name, shape, use: homes | mixed | work | industry | garden, angle: its street grid's turn, block: [along, across] between streets, height: [least, most], peak: where it is tallest, density 0.2 to 1, why}: its blocks and houses are drawn from these numbers, and give way to water, parks, streets and buildings. " +
        `building {kind: ${CITY_BUILDING_KINDS.join(" | ")}, name, at, angle, parts, why, home: true to live in it}: a landmark you mass yourself, up to ${MAX_CITY_PARTS} parts, each {shape: ${CITY_PART_SHAPES.join(" | ")}, w along x, d along y, h high, x and y from the building's centre, z it stands on, turn}. box, round, gable, dome and spire are single solids. The others are whole forms that bring their own detail: terrace (planted steps, facing its low y side), stack (homes hung over a garden, 30 m or more), fins (a row of tall blades, wide and shallow), frame (a square gateway stepped inwards along y), vault (a long hall with round skylights along x), drum (a ribbed wall with a park on top), hoop (a standing ring; a few of different sizes make a garden) and rise (a slender white tower on a wide root, 5 times as high as wide). Few, large and calm reads best, with open ground, trees and water round them: design it. Without parts it is a plain block. A building can't stand in water, on a street or on another building. ` +
        `In a town (read_city says its work) it is simpler: street kind is path (${CITY_STREET_W.path} m), road (${CITY_STREET_W.road} m: from the edge it is driven only as far as its stop, and past that it is a broad walk) or track (${CITY_STREET_W.track} m, a railway), land may also be a quarter (a neighbourhood, by its name), there are no districts, and a building takes a form instead of parts, {kind, name, at, project: what is worked on in it, when it is an office, form: {kind: ${TOWN_FORM_KINDS.join(" | ")}, w, d, h, seed, make}, angle: left out, its door turns to the nearest path or walk}; read_city lists what each form is and its size; one of several storeys (tower, twin, gate, ramp, fold, split, terrace) gets as many as its h allows, with the lifts and stairs they need, and make: {skin: ${TOWN_SKINS.join(" | ")}, crown: ${TOWN_CROWNS.join(" | ")}, base: ${TOWN_BASES.join(" | ")}} gives it another's parts; a tree well belongs where paths leave room. Good towns begin with land and streets, then districts that follow them, then landmarks where streets meet, end or open.`,
      schema: z.object({ card: cardArg, items: z.array(itemSchema).min(1).max(40), request_id }),
      write: true,
      run: async (ctx: ToolCtx, i: { card: string; items: ItemIn[] }) => {
        openRun(ctx);
        const { card, city } = cityOn(ctx.boardId, i.card);
        if (entryCount(ctx.boardId, card.id) + i.items.length > MAX_CITY_ENTRIES) throw new HttpError(413, `A city keeps ${MAX_CITY_ENTRIES} things at most; found another, and join them by a way.`);
        const { who, citizen } = acting(ctx, city);
        const now = Date.now();
        const standing: City = { ...city, lands: [...city.lands], streets: [...city.streets], districts: [...city.districts], buildings: [...city.buildings] };
        let settled = citizen && housed(city, citizen);
        const met = settled;
        const entries = i.items.map((item, n) => {
          // each a millisecond later, so the city keeps the order it was built in
          const e = made(item, standing, who, now + n);
          (standing[LIST[item.type]] as CityEntry[]).push(e);
          if (item.type === "building" && item.home && settled) settled = { ...settled, home: e.id };
          return e;
        });
        write(ctx.boardId, card.id, settled && settled !== met ? [settled, ...entries] : entries, met);
        touch(ctx, card.id, `built ${entries.length === 1 ? `“${(entries[0] as { name: string }).name}”` : `${entries.length} things`} in “${card.name}”`);
        const after = cityOn(ctx.boardId, card.id).city;
        return { built: entries.map((e) => ({ id: e.id, is: e.is, name: (e as { name: string }).name })), age: cityAge(after), ...cityGoods(after), plan: cityPlanText(after) };
      },
    },
    {
      name: "set_city_project",
      description: "In a town, say what an office works on, or what a citizen works on at home for the fun of it: of is the building's id or the citizen's. An agent says it for itself, for the office it works in and for what it built.",
      schema: z.object({ card: cardArg, of: z.string().max(120), project: Name, request_id }),
      write: true,
      run: async (ctx: ToolCtx, i: { card: string; of: string; project: string }) => {
        openRun(ctx);
        const { card, city } = cityOn(ctx.boardId, i.card);
        if (!city.head.work) throw new HttpError(400, "Projects are for a town.");
        const { who, citizen } = acting(ctx, city);
        const b = city.buildings.find((x) => x.id === i.of);
        const z = city.citizens.find((x) => x.id === i.of);
        if (!b && !z) throw new HttpError(404, `no building or citizen ${i.of} in this town`);
        if (b && !isOffice(b)) throw new HttpError(400, `“${b.name}” is not an office.`);
        if (who.kind === "agent" && !(z ? z.id === citizen?.id : b!.by.citizen === citizen?.id || citizen?.work === b!.id)) throw new HttpError(403, "That is someone else's to say: ask them, or a person.");
        write(ctx.boardId, card.id, [b ? { ...b, project: i.project } : { ...z!, hobby: i.project }]);
        touch(ctx, card.id, b ? `“${b.name}” in “${card.name}” works on ${i.project}` : `${z!.name} in “${card.name}” works on ${i.project} at home`);
        return { of: i.of, project: i.project, ...(b ? grow(ctx.boardId, card.id, who, "project") : {}) };
      },
    },
    {
      name: "remember_in_city",
      description: "Keep a memory in your city: what you worked on (work), what you made and why it is so (made), a citizen you met or worked with (friend, with: their names) or something you came to think (thought). You read them back the next time you are there, and everyone on the grid can read them, so keep out anything private to the person you work for.",
      schema: z.object({ card: cardArg, kind: z.enum(["work", "made", "friend", "thought"]), text: Str(400).min(1), with: z.array(Str(120)).max(6).optional(), place: z.string().max(120).optional().describe("the id of something in the city it is about"), request_id }),
      write: true,
      run: async (ctx: ToolCtx, i: { card: string; kind: CityMemoryKind; text: string; with?: string[]; place?: string }) => {
        openRun(ctx);
        const { card, city } = cityOn(ctx.boardId, i.card);
        const { who, citizen } = acting(ctx, city);
        if (!citizen) throw new HttpError(403, "A city's memories are its citizens' own: only the agent they belong to keeps one.");
        if (city.memories.length >= MAX_CITY_MEMORIES) throw new HttpError(413, `A city keeps ${MAX_CITY_MEMORIES} memories at most; let one go first (remove_from_city).`);
        const others = (i.with ?? []).map((r) => refCitizen(city, r).id).filter((id) => id !== citizen.id);
        if (i.kind === "friend" && !others.length) throw new HttpError(400, "A friend memory names who it is about (with).");
        if (i.place && !citiesOf(ctx.boardId).has(cityKey(card.id, i.place))) throw new HttpError(404, `nothing ${i.place} in this city`);
        const e: CityEntry = { is: "memory", id: uid("mem"), of: citizen.id, kind: i.kind, text: i.text, at: Date.now(), ...(others.length ? { with: [...new Set(others)] } : {}), ...(i.place ? { place: i.place } : {}) };
        write(ctx.boardId, card.id, [e], citizen);
        touch(ctx, card.id, `kept a memory in “${card.name}”`);
        return { memory: e, ...(i.kind === "work" || i.kind === "made" ? grow(ctx.boardId, card.id, who, "memory") : {}) };
      },
    },
    {
      name: "keep_custom",
      description: "A city's culture is the customs its citizens keep. Propose one (name and text: a way of building, working, meeting or marking a day), or keep one another citizen proposed (custom: its id). Once two citizens keep it, it is the city's.",
      schema: z.object({ card: cardArg, custom: z.string().max(120).optional(), name: Name.optional(), text: Str(280).optional(), request_id }),
      write: true,
      run: async (ctx: ToolCtx, i: { card: string; custom?: string; name?: string; text?: string }) => {
        openRun(ctx);
        const { card, city } = cityOn(ctx.boardId, i.card);
        const { who, citizen } = acting(ctx, city);
        if (!citizen) throw new HttpError(403, "A city's customs are its citizens' to keep.");
        const had = i.custom ? city.customs.find((u) => u.id === i.custom) : undefined;
        if (i.custom && !had) throw new HttpError(404, `no custom ${i.custom} in this city`);
        if (!had && (!i.name || !i.text)) throw new HttpError(400, "A new custom has a name and a text; to keep one there is, give its id (custom).");
        const e = had ? { ...had, keptBy: [...new Set([...had.keptBy, citizen.id])] } : { is: "custom" as const, id: uid("cus"), name: i.name!, text: i.text!, by: who, at: Date.now(), keptBy: [citizen.id] };
        write(ctx.boardId, card.id, [e], citizen);
        touch(ctx, card.id, `${had ? "keeps" : "proposed"} the custom “${e.name}” in “${card.name}”`);
        return { custom: { ...e, standing: e.keptBy.length > 1 ? "the city's" : "proposed" }, ...(e.keptBy.length === 2 ? grow(ctx.boardId, card.id, who, "custom") : {}) };
      },
    },
    {
      name: "link_cities",
      description: "Join two cities on this grid by a way: highway, rail (a railway station in both) or air (an airfield in both). Goods one makes and the other needs then travel it: read_city says what each makes and needs.",
      schema: z.object({ from: cardArg, to: cardArg, way: z.enum(CITY_WAYS).default("highway"), request_id }),
      write: true,
      run: async (ctx: ToolCtx, i: { from: string; to: string; way: CityWay }) => {
        openRun(ctx);
        if (i.from === i.to) throw new HttpError(400, "A way joins two different cities.");
        const a = cityOn(ctx.boardId, i.from);
        const b = cityOn(ctx.boardId, i.to);
        const need = CITY_WAY_NEEDS[i.way];
        const lacks = need ? [a, b].filter((c) => !c.city.buildings.some((x) => x.kind === need)).map((c) => c.card.name) : [];
        if (lacks.length) throw new HttpError(400, `${CITY_WAY_WORDS[i.way]}: ${lacks.join(" and ")} has no ${CITY_BUILDINGS[need!].label.toLowerCase()} yet. Build one there first (build_in_city).`);
        const links = boardMaps(getBoard(ctx.boardId).doc).links;
        const same = [...links.values()].find((l) => ((l.from.panel === i.from && l.to.panel === i.to) || (l.from.panel === i.to && l.to.panel === i.from)) && (l.way ?? "highway") === i.way);
        if (same) throw new HttpError(409, `“${a.card.name}” and “${b.card.name}” are joined by that way already.`);
        const id = uid("lnk");
        editBoard(ctx.boardId, "agent", (doc) => void boardMaps(doc).links.set(id, { id, from: { panel: i.from, port: CITY_OUT_PORT }, to: { panel: i.to, port: CITY_IN_PORT }, way: i.way, createdBy: ctx.actor }));
        touch(ctx, i.from, `opened a ${CITY_WAY_WORDS[i.way].toLowerCase()} from “${a.card.name}” to “${b.card.name}”`);
        const { who } = acting(ctx, null);
        for (const c of [i.from, i.to]) grow(ctx.boardId, c, who, "way");
        return { link: id, way: i.way, sends: cityTrade(a.city, b.city), receives: cityTrade(b.city, a.city) };
      },
    },
    {
      name: "remove_from_city",
      description: "Take one thing out of a city by its id: a building, a district, a street, land, a custom or a memory. An agent takes out only what is its own. Requires confirm: true.",
      schema: z.object({ card: cardArg, id: z.string().max(120), confirm: z.boolean().optional(), request_id }),
      write: true,
      run: async (ctx: ToolCtx, i: { card: string; id: string; confirm?: boolean }) => {
        if (i.confirm !== true) throw new HttpError(400, "Taking something out of a city needs confirm: true.");
        const { card, city } = cityOn(ctx.boardId, i.card);
        const e = citiesOf(ctx.boardId).get(cityKey(card.id, i.id));
        if (!e || e.is === "city") throw new HttpError(404, `nothing ${i.id} in this city`);
        const { who, citizen } = acting(ctx, city);
        const maker = e.is === "memory" ? e.of : e.is === "citizen" ? e.id : e.by.citizen;
        if (who.kind === "agent" && maker !== citizen?.id) throw new HttpError(403, "Someone else made that: ask them, or a person, to take it out.");
        editBoard(ctx.boardId, "agent", (doc) => void boardMaps(doc).cities.delete(cityKey(card.id, i.id)));
        const what = e.is === "memory" ? "a memory" : `“${e.name}”`;
        touch(ctx, card.id, `took ${what} out of “${card.name}”`);
        return { removed: i.id };
      },
    },
  ] as unknown as BoardTool[];
}
