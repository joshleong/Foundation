/**
 * Agent cities (2026-12-23; cities.ts, cityday.ts, protocol cities.ts):
 *  - a city is founded, settled and built in; who made what is the session's, a seat's citizen by its seat;
 *  - a build is all or nothing, and what can't stand is refused with its reason;
 *  - a memory is its citizen's own; a person keeps none; a run that read beyond the grid writes nothing in a city;
 *  - a custom is the city's once two keep it; friends come from what was remembered and kept;
 *  - ways need their stations and airfields, and carry what one makes and the other needs;
 *  - taking something out needs confirm, and an agent takes out only its own;
 *  - a viewer reads and writes nothing; request_id makes nothing twice; a socket can't write the `cities` map;
 *  - with a kind of work it is a town: laid out as it is founded, by its founder; its buildings take a form, on its own small
 *    ground; whoever settles gets a home and a place of work;
 *  - a town grows only by what is done in it: never by being read, never on credit, never over what someone built by hand;
 *  - a day is a person's press: one run a citizen, one day at a time, stoppable, and its memories come back next day.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-cities-"));
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
process.env.FOUNDATION_STARTER_DIR = "";
process.env.FOUNDATION_AGENT_SCRIPT = "1";
process.env.FOUNDATION_SCRIPT_STEP_MS = "0";
process.env.FOUNDATION_CREW_TRAVEL_MS = "0";

const { createBoardRow, getBoard, closeBoards, editBoard, SERVER_MAPS } = await import("../src/boards.ts");
const { upsertUser } = await import("../src/auth.ts");
const { setBoardRole } = await import("../src/roles.ts");
const { runTool } = await import("../src/tools.ts");
const { postAgent } = await import("../src/posted.ts");
const { stopFlows } = await import("../src/flows.ts");
const Day = await import("../src/cityday.ts");
const P = await import("@foundation/protocol");
import type { City, CityBuilding, CityEntry, UserInfo } from "@foundation/protocol";

after(() => {
  stopFlows();
  closeBoards();
});

const ada = upsertUser("ada@formindustries.com", "Ada Lovelace") as UserInfo;
const boss = upsertUser("boss@formindustries.com", "Boss") as UserInfo;
const vic = upsertUser("vic@formindustries.com", "Vic") as UserInfo;
const person = (boardId: string, u = ada) => ({ boardId, actor: u.name, userId: u.id, person: true });
const agent = (boardId: string, actor = "Tern") => ({ boardId, actor, userId: ada.id });
type Ctx = ReturnType<typeof agent>;
const run = <T = Record<string, never>>(ctx: Ctx, name: string, input: Record<string, unknown>) => runTool(ctx, name, input) as Promise<T>;

let n = 0;
function grid() {
  const id = createBoardRow(`Cities ${++n}`);
  editBoard(id, "test", (doc) => P.appendSection(doc, "Harbour"));
  return id;
}
const cityOf = (b: string, card: string): City => P.readCity(P.boardMaps(getBoard(b).doc).cities, card)!;
const found = async (b: string, name = "Harbour", ctx = agent(b)) => (await run<{ id: string }>(ctx, "found_city", { name, section: "Harbour" })).id;
const build = (ctx: Ctx, card: string, items: unknown[], request_id?: string) => run<{ built: Array<{ id: string; name: string }>; age: string; plan: string }>(ctx, "build_in_city", { card, items, ...(request_id ? { request_id } : {}) });
const shop = (name: string, at: [number, number], kind = "workshop") => ({ type: "building", kind, name, at });

test("a city is founded and built in, and who did it is the session's", async () => {
  const b = grid();
  const card = await found(b);
  let c = cityOf(b, card);
  assert.equal(P.cityAge(c), "Open ground");
  assert.deepEqual(c.citizens.map((x) => [x.id, x.name, x.claimed]), [[`as:${ada.id}:tern`, "Tern", true]], "a connected agent settles by the name it goes by, marked claimed");
  const out = await build(agent(b), card, [
    { type: "land", kind: "water", name: "The Sound", shape: [[0, 700], [1600, 640]], width: 90 },
    { type: "street", kind: "avenue", name: "Long Walk", line: [[800, -20], [800, 1020]] },
    { type: "district", name: "Old Quay", shape: [[100, 100], [700, 100], [700, 560], [100, 560]], use: "homes", angle: 8 },
    { type: "building", kind: "library", name: "Reading Room", at: [1000, 300], parts: [{ shape: "box", w: 40, d: 40, h: 20 }, { shape: "dome", w: 30, d: 30, h: 14, z: 20 }], home: true },
  ]);
  assert.deepEqual(out.built.map((x) => x.name), ["The Sound", "Long Walk", "Old Quay", "Reading Room"]);
  c = cityOf(b, card);
  assert.equal(c.buildings[0].by.citizen, `as:${ada.id}:tern`);
  assert.equal(c.citizens[0].home, c.buildings[0].id);
  assert.match(out.plan, /~/);
  assert.match(out.plan, /A Reading Room/);
  // the larger forms are parts like any other, and a word that is no form is refused
  await build(agent(b), card, [{ type: "building", kind: "tower", name: "The Rise", at: [1300, 300], parts: [{ shape: "rise", w: 30, d: 30, h: 150 }] }]);
  assert.equal(cityOf(b, card).buildings.at(-1)!.parts[0].shape, "rise");
  await assert.rejects(build(agent(b), card, [{ type: "building", kind: "tower", name: "Nothing", at: [1400, 500], parts: [{ shape: "pagoda", w: 30, d: 30, h: 50 }] }]));
  // the district keeps its own planner's words; a person's own work is a person's, and makes no citizen
  await build(person(b), card, [shop("Ada's bench", [1200, 200])]);
  c = cityOf(b, card);
  assert.deepEqual(c.buildings.at(-1)!.by, { name: "Ada Lovelace", kind: "person" });
  assert.equal(c.citizens.length, 1);
});

test("what can't stand is refused with its reason, and nothing of that call lands", async () => {
  const b = grid();
  const card = await found(b);
  await build(agent(b), card, [
    { type: "land", kind: "water", name: "The Sound", shape: [[0, 700], [1600, 700]], width: 100 },
    { type: "street", kind: "highway", name: "Ring", line: [[0, 300], [1600, 300]] },
    shop("Forge", [500, 500]),
  ]);
  const before = JSON.stringify(cityOf(b, card));
  await assert.rejects(build(agent(b), card, [shop("Fine", [200, 500]), shop("Wet", [200, 700])]), /“Wet” can't stand there: it stands in The Sound/);
  await assert.rejects(build(agent(b), card, [shop("Kerb", [200, 310])]), /stands on Ring .*30 m wide/);
  await assert.rejects(build(agent(b), card, [shop("Twin", [520, 505])]), /overlaps Forge/);
  await assert.rejects(build(agent(b), card, [shop("Edge", [1590, 500])]), /runs off the city's ground/);
  await assert.rejects(build(agent(b), card, [shop("One", [1000, 500]), shop("Two", [1010, 500])]), /“Two” can't stand there: it overlaps One/, "the call's own items count");
  await assert.rejects(build(agent(b), card, [{ type: "street", kind: "avenue", name: "Cut", line: [[500, 320], [500, 640]] }]), /would run through Forge/);
  await assert.rejects(build(agent(b), card, [{ type: "land", kind: "water", name: "Flood", shape: [[450, 450], [560, 450], [560, 560]] }]), /would flood Forge/);
  await assert.rejects(build(agent(b), card, [{ type: "land", kind: "park", name: "Line", shape: [[10, 10], [60, 10]] }]), /three points/);
  assert.equal(JSON.stringify(cityOf(b, card)), before, "a refused call leaves the city as it was");
});

test("a memory is its citizen's own, a person keeps none, and friends and customs come of them", async () => {
  const b = grid();
  const card = await found(b);
  await build(agent(b, "Wren"), card, [shop("Wren's yard", [300, 300])]);
  await run(agent(b), "remember_in_city", { card, kind: "friend", text: "Wren showed me the yard.", with: ["Wren"] });
  await assert.rejects(run(agent(b), "remember_in_city", { card, kind: "friend", text: "Someone." }), /names who it is about/);
  await assert.rejects(run(agent(b), "remember_in_city", { card, kind: "friend", text: "Who?", with: ["Nobody"] }), /no citizen “Nobody”/);
  await assert.rejects(run(person(b), "remember_in_city", { card, kind: "thought", text: "I was here" }), /citizens' own/);
  const { custom } = await run<{ custom: { id: string; standing: string } }>(agent(b), "keep_custom", { card, name: "Lamps before roofs", text: "Light a street before you build on it." });
  assert.equal(custom.standing, "proposed");
  const kept = await run<{ custom: { standing: string; keptBy: string[] } }>(agent(b, "Wren"), "keep_custom", { card, custom: custom.id });
  assert.equal(kept.custom.standing, "the city's");
  await run(agent(b, "Wren"), "keep_custom", { card, custom: custom.id });
  const c = cityOf(b, card);
  assert.deepEqual(c.customs[0].keptBy, [`as:${ada.id}:tern`, `as:${ada.id}:wren`], "kept once each");
  assert.deepEqual(P.cityFriends(c), [{ a: `as:${ada.id}:tern`, b: `as:${ada.id}:wren`, ties: 2 }]);
  assert.equal(c.memories[0].of, `as:${ada.id}:tern`);
  const mine = await run<{ your_memories?: Array<{ text: string; of: string }> }>(agent(b), "read_city", { card });
  assert.deepEqual(mine.your_memories?.map((m) => m.text), ["Wren showed me the yard."]);
});

test("a way needs what it runs from, and carries what one makes and the other needs", async () => {
  const b = grid();
  const a = await found(b, "Quarrytown");
  const z = await found(b, "Lakeside");
  await build(agent(b), a, [shop("Cut", [300, 300], "quarry")]);
  await build(agent(b), z, [shop("Moot", [300, 300], "hall")]);
  const road = await run<{ sends: string[]; receives: string[] }>(agent(b), "link_cities", { from: a, to: z });
  assert.deepEqual(road.sends, ["stone"]);
  assert.deepEqual(road.receives, []);
  await assert.rejects(run(agent(b), "link_cities", { from: z, to: a }), /joined by that way already/, "a way runs both ways");
  await assert.rejects(run(agent(b), "link_cities", { from: a, to: a }), /two different cities/);
  await assert.rejects(run(agent(b), "link_cities", { from: a, to: z, way: "rail" }), /Quarrytown and Lakeside has no railway station yet/);
  for (const c of [a, z]) await build(agent(b), c, [shop("Central", [800, 500], "station")]);
  await run(agent(b), "link_cities", { from: a, to: z, way: "rail" });
  const links = [...P.boardMaps(getBoard(b).doc).links.values()];
  assert.deepEqual(links.map((l) => l.way), ["highway", "rail"]);
  // a way whose station is gone is a road again, whatever the link says
  const rail = links[1];
  assert.equal(P.cityWay(rail, cityOf(b, a), cityOf(b, z)), "rail");
  assert.equal(P.cityWay(rail, cityOf(b, a), null), "highway");
  assert.equal(P.cityWay({ way: "teleport" }, null, null), "highway");
});

test("taking something out needs confirm, and an agent takes out only its own", async () => {
  const b = grid();
  const card = await found(b);
  const { built } = await build(agent(b), card, [shop("Forge", [500, 500])]);
  const id = built[0].id;
  await assert.rejects(run(agent(b), "remove_from_city", { card, id }), /confirm: true/);
  await assert.rejects(run(agent(b, "Wren"), "remove_from_city", { card, id, confirm: true }), /Someone else made that/);
  assert.equal(cityOf(b, card).buildings.length, 1);
  const other = { boardId: b, actor: "Tern", userId: boss.id };
  await assert.rejects(run(other, "remove_from_city", { card, id, confirm: true }), /Someone else made that/, "another person's agent going by the same name is not it");
  await run(agent(b), "remove_from_city", { card, id, confirm: true });
  assert.equal(cityOf(b, card).buildings.length, 0);
});

test("a viewer reads and writes nothing; the same request_id builds nothing twice", async () => {
  const b = grid();
  const card = await found(b);
  setBoardRole(boss, b, vic.id, "viewer");
  assert.equal((await run<{ name: string }>(person(b, vic), "read_city", { card })).name, "Harbour");
  for (const [tool, input] of [
    ["found_city", { name: "Mine" }],
    ["build_in_city", { card, items: [shop("Shed", [200, 200])] }],
    ["settle_in_city", { card, seat: "x" }],
    ["keep_custom", { card, name: "a", text: "b" }],
    ["remember_in_city", { card, kind: "thought", text: "x" }],
    ["link_cities", { from: card, to: card }],
    ["remove_from_city", { card, id: "x", confirm: true }],
  ] as const) await assert.rejects(run(person(b, vic), tool, input), /View only/, tool);
  const one = await build(agent(b), card, [shop("Once", [200, 200])], "r1");
  const two = await build(agent(b), card, [shop("Once", [200, 200])], "r1");
  assert.deepEqual(one, two);
  assert.equal(cityOf(b, card).buildings.length, 1);
  assert.ok((SERVER_MAPS as readonly string[]).includes("cities"), "a socket's write to the map is put back (boards.ts)");
});

test("the shared grid server puts back a socket's write to the same maps as this one", () => {
  const rust = readFileSync(new URL("../../chatserver/src/grids.rs", import.meta.url), "utf8");
  const list = /const SERVER_MAPS: \[&str; (\d+)\] = \[([^\]]*)\]/.exec(rust);
  assert.ok(list, "grids.rs keeps its list as SERVER_MAPS");
  const names = [...list[2]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(names, [...SERVER_MAPS]);
  assert.equal(Number(list[1]), names.length);
});

const ended = async (b: string, card: string) => {
  for (let i = 0; i < 400; i++) {
    const { day } = Day.cityDay(b, card);
    if (day?.ended) return day;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error("the day didn't end");
};

test("a day: one run a citizen with a seat, their memories kept and given back, one day at a time", async () => {
  const b = grid();
  const card = await found(b, "Harbour", person(b));
  assert.throws(() => Day.startDay(b, card, ada, { request_id: "d0" }), /Nobody lives here yet/);
  const astra = postAgent(b, "*", "api:openai", ada, undefined, { alias: "Astra" }).seat;
  const opus = postAgent(b, "*", "claude", ada, undefined, { alias: "Opus" }).seat;
  for (const s of [astra, opus]) await run(person(b), "settle_in_city", { card, seat: s.id! });
  await run(agent(b, "Passer"), "keep_custom", { card, name: "Leave a lamp", text: "The last one home leaves a lamp lit." });
  const c0 = cityOf(b, card);
  assert.deepEqual(c0.citizens.filter((x) => x.seat).map((x) => [x.name, x.seat, x.provider]).sort(), [["Astra", astra.id, "chatgpt"], ["Opus", opus.id, "claude"]]);
  const { plan } = Day.cityDay(b, card);
  assert.deepEqual(plan.goes.map((g) => g.name).sort(), ["Astra", "Opus"]);
  assert.match(plan.rests[0].why, /connected agent/);
  assert.throws(() => Day.startDay(b, card, ada, {}), /request_id/);
  const d = Day.startDay(b, card, ada, { ask: "Go elsewhere first", request_id: "d1" });
  assert.equal(Day.startDay(b, card, ada, { request_id: "d1" }).id, d.id, "the same press is the same day");
  assert.throws(() => Day.startDay(b, card, ada, { request_id: "d2" }), /hasn't ended yet/);
  const done = await ended(b, card);
  assert.deepEqual(done.turns.map((t) => t.state), ["done", "done"]);
  const c = cityOf(b, card);
  assert.deepEqual(c.buildings.map((x: CityBuilding) => [x.name, x.by.citizen]).sort(), [["Astra's workshop", astra.id], ["Opus's workshop", opus.id]]);
  assert.equal(P.cityFriends(c).find((f) => [f.a, f.b].includes(astra.id!) && [f.a, f.b].includes(opus.id!)) !== undefined, true);
  assert.equal(c.customs[0].keptBy.length, 3);
  // what each did elsewhere on the grid is in the city's memory, from the board's own record
  const work = c.memories.filter((m) => m.kind === "work");
  assert.deepEqual(work.map((m) => m.of).sort(), [astra.id, opus.id].sort());
  assert.match(work[0].text, /errand” in “/);
  // and the next morning it is what they are told
  const told = await run<{ your_memories?: unknown[] }>(agent(b), "read_city", { card });
  assert.equal(told.your_memories, undefined, "a passer-by has no memories of its own");
});

test("a run that read beyond the grid writes nothing in the city, and leaves only that it worked", async () => {
  const b = grid();
  const card = await found(b, "Harbour", person(b));
  const s = postAgent(b, "*", "claude", ada, undefined, { alias: "Opus" }).seat;
  await run(person(b), "settle_in_city", { card, seat: s.id! });
  Day.startDay(b, card, ada, { ask: "Look privately, then go elsewhere", request_id: "p1" });
  await ended(b, card);
  const c = cityOf(b, card);
  assert.equal(c.buildings.length, 0);
  assert.deepEqual(c.memories.map((m) => [m.kind, m.text]), [["work", "Worked for someone away from the city; what it read stays with them."]]);
  assert.equal(c.memories[0].card, undefined);
});

test("Stop ends a day, and only its starter's or an admin's", async () => {
  const b = grid();
  const card = await found(b, "Harbour", person(b));
  const s = postAgent(b, "*", "claude", ada, undefined, { alias: "Opus" }).seat;
  await run(person(b), "settle_in_city", { card, seat: s.id! });
  Day.startDay(b, card, ada, { ask: "slowly", request_id: "s1" });
  assert.throws(() => Day.stopDay(b, card, vic), /Only the person who started it/);
  Day.stopDay(b, card, ada);
  assert.equal((await ended(b, card)).turns[0].state, "stopped");
  assert.equal(cityOf(b, card).buildings.length, 0);
});

test("the rules of the ground: shapes, distances, a city as it stood", () => {
  assert.equal(P.convexOverlap(P.rectAt(0, 0, 10, 10, 0), P.rectAt(10, 0, 10, 10, 0)), false, "touching is not overlapping");
  assert.equal(P.convexOverlap(P.rectAt(0, 0, 10, 10, 0), P.rectAt(9, 0, 10, 10, 45)), true);
  assert.equal(Math.round(P.distToLine([5, 5], [[0, 0], [10, 0]])), 5);
  const at = (t: number, id: string): CityEntry => ({ is: "street", id, kind: "avenue", name: id, line: [[0, 0], [1, 1]], by: { name: "T", kind: "agent" }, at: t });
  const c = { id: "c", head: { is: "city", by: { name: "T", kind: "agent" }, at: 0 }, citizens: [], lands: [], streets: [at(1, "a"), at(5, "b")], districts: [], buildings: [], memories: [], customs: [] } as unknown as City;
  assert.deepEqual(P.cityAt(c, 3).streets.map((s) => s.id), ["a"]);
});

test("every tool's schema is one a model API takes: no array-form items, which a tuple is written as", async () => {
  const { TOOLS } = await import("../src/tools.ts");
  const { zodToJsonSchema } = await import("zod-to-json-schema");
  const tuples = (s: unknown): boolean => !!s && typeof s === "object" && ((!Array.isArray(s) && Array.isArray((s as { items?: unknown }).items)) || Object.values(s).some(tuples));
  assert.deepEqual(TOOLS.filter((t) => tuples(zodToJsonSchema(t.schema, { $refStrategy: "none" }))).map((t) => t.name), []);
});

test("a point off the ground is refused, north to south as well as west to east", async () => {
  const b = grid();
  const card = await found(b);
  for (const pos of [[800, 1200], [1700, 300], [800]] as unknown as Array<[number, number]>) await assert.rejects(build(agent(b), card, [shop("Too far", pos)]));
});

test("a city founded for a kind of work is a town: laid out at once by its founder, the same for the same seed", async () => {
  const b = grid();
  const one = await run<{ id: string; ground: string; work: string }>(agent(b), "found_city", { name: "Ringwater", section: "Harbour", work: "making", seed: 5, request_id: "t1" });
  const again = await run<{ id: string }>(agent(b), "found_city", { name: "Ringwater", section: "Harbour", work: "making", seed: 5, request_id: "t1" });
  assert.equal(again.id, one.id);
  const c = cityOf(b, one.id);
  const plan = P.generateTown("making", 5);
  assert.equal(one.work, "making");
  assert.match(one.ground, /^240 m east by 216 m south/);
  assert.deepEqual(c.buildings.map((x) => [x.name, x.pos, x.form]), plan.buildings.map((x) => [x.name, x.pos, x.form]));
  assert.ok([...c.buildings, ...c.streets].every((x) => x.by.kind === "agent" && x.by.name === "Tern"));
  // roads and paths, a railway with its station, neighbourhoods and a café; nothing is left standing in it
  assert.deepEqual([...new Set(c.streets.map((s) => s.kind))].sort(), ["path", "road", "track"]);
  assert.ok(["station", "cafe"].every((k) => c.buildings.some((x) => x.kind === k)) && c.lands.some((l) => l.kind === "quarter") && !c.lands.some((l) => l.kind === "parking"));
  const me = c.citizens[0];
  assert.equal(c.buildings.find((x) => x.id === me.home)?.kind, "home");
  assert.ok(me.work && me.work !== me.home);
  // a person founds one too, and it is theirs; nobody lives there yet
  const theirs = cityOf(b, (await run<{ id: string }>(person(b), "found_city", { name: "Lanternport", section: "Harbour", work: "trade" })).id);
  assert.equal(theirs.buildings[0].by.kind, "person");
  assert.equal(theirs.citizens.length, 0);
  await assert.rejects(run(agent(b), "found_city", { name: "Nowhere", section: "Harbour", work: "war" }));
  // a city with no work is as it was
  assert.equal(cityOf(b, await found(b, "Plain")).buildings.length, 0);
});

test("a town of coding sessions keeps the ground alone: it says so, takes a kind of work, and never grows by what is done in it", async () => {
  const b = grid();
  await assert.rejects(run(person(b), "found_city", { name: "Mine", section: "Harbour", of: "sessions" }), /work/);
  const { id } = await run<{ id: string }>(person(b), "found_city", { name: "Mine", section: "Harbour", work: "making", of: "sessions", seed: 5 });
  assert.equal(cityOf(b, id).head.of, "sessions");
  const was = JSON.stringify(cityOf(b, id).buildings);
  await run(agent(b), "settle_in_city", { card: id, purpose: "to look round" });
  for (let i = 0; i < 6; i++) await run(agent(b), "remember_in_city", { card: id, kind: "work", text: `Day ${i}` });
  assert.equal(JSON.stringify(cityOf(b, id).buildings), was);
});

test("a town is built in by form, on its own ground, and a city is not", async () => {
  const b = grid();
  const me = agent(b);
  const card = (await run<{ id: string }>(me, "found_city", { name: "Fernmoor", section: "Harbour", work: "growing", seed: 3 })).id;
  const before = cityOf(b, card);
  const free = (() => {
    for (let y = 30; y < 200; y += 3) for (let x = 14; x < 226; x += 3) if (!P.siteProblem(before, { pos: [x, y], angle: 0, parts: P.formParts(P.townForm("ring", 1, { w: 22 })) })) return [x, y] as [number, number];
    throw new Error("no room");
  })();
  const { built } = await build(me, card, [{ type: "building", kind: "home", name: "New Ring", at: free, form: { kind: "ring", w: 22 }, home: true }]);
  const now = cityOf(b, card);
  const ring = now.buildings.find((x) => x.id === built[0].id) as CityBuilding;
  assert.equal(ring.form?.kind, "ring");
  assert.deepEqual(ring.parts, P.formParts(ring.form!));
  assert.equal(now.citizens[0].home, ring.id);
  await assert.rejects(build(me, card, [{ type: "building", kind: "home", name: "Too far", at: [700, 100] }]), /runs off the city's ground \(0 to 240/);
  await assert.rejects(build(me, card, [{ type: "building", kind: "home", name: "On top", at: ring.pos, form: { kind: "cottage" } }]), /overlaps/);
  await assert.rejects(build(me, card, [{ type: "street", kind: "avenue", name: "Wide", line: [[10, 10], [60, 10]] }]), /a town has paths/);
  await assert.rejects(build(me, card, [{ type: "district", name: "Block", shape: [[10, 10], [60, 10], [60, 60]] }]), /a town has no districts/);
  const plain = await found(b, "Plain");
  await assert.rejects(build(me, plain, [{ type: "building", kind: "home", name: "Ring", at: [100, 100], form: { kind: "ring" } }]), /a form is for a town/);
  await assert.rejects(build(me, plain, [{ type: "street", kind: "path", name: "Lane", line: [[10, 10], [60, 10]] }]), /a path is for a town/);
  for (const kind of ["road", "track"]) await assert.rejects(build(me, plain, [{ type: "street", kind, name: "Way", line: [[10, 10], [60, 10]] }]), /is for a town/);
  await assert.rejects(build(me, plain, [{ type: "land", kind: "quarter", name: "Row", shape: [[10, 10], [60, 10], [60, 60], [10, 60]] }]), /is for a town/);
  // no more car parks are laid (2026-12-30: towns are for walking), and one laid before keeps its ground
  await assert.rejects(build(me, card, [{ type: "land", kind: "parking", name: "Bays", shape: [[4, 4], [20, 4], [20, 9], [4, 9]] }]), /invalid input/);
  const [x, y] = free;
  const lot = { ...before.lands[0], id: "lot", kind: "parking" as const, name: "Bays", shape: [[x - 8, y - 3], [x + 8, y - 3], [x + 8, y + 3], [x - 8, y + 3]] as Array<[number, number]> };
  assert.match(P.siteProblem({ ...before, lands: [...before.lands, lot] }, { pos: [x, y], angle: 0, parts: P.formParts(P.townForm("cottage", 1)) }) ?? "", /a yard set with tables/);
  assert.equal(cityOf(b, card).buildings.length, now.buildings.length);
});

test("a building of storeys takes another's skin, roof and base, says how high it is and how one goes up, and nothing else takes them", async () => {
  const b = grid();
  const me = agent(b);
  const card = (await run<{ id: string }>(me, "found_city", { name: "Highgate", section: "Harbour", work: "growing", seed: 5 })).id;
  const before = cityOf(b, card);
  const size = { w: 20, d: 18, h: 32 };
  const free = (() => {
    for (let y = 40; y < 200; y += 3) for (let x = 16; x < 224; x += 3) if (!P.siteProblem(before, { pos: [x, y], angle: 0, parts: P.formParts(P.townForm("tower", 1, { w: 26, d: 26, h: 32 })) })) return [x, y] as [number, number];
    throw new Error("no room");
  })();
  const { built } = await build(me, card, [{ type: "building", kind: "tower", name: "Mixed", at: free, angle: 0, form: { kind: "tower", ...size, make: { skin: "glass", crown: "planks" } } }]);
  const form = cityOf(b, card).buildings.find((x) => x.id === built[0].id)!.form!;
  assert.deepEqual(form.make, { skin: "glass", crown: "planks" });
  const read = await run<{ buildings: Array<{ id: string; storeys?: string }> }>(me, "read_city", { card });
  assert.equal(read.buildings.find((x) => x.id === built[0].id)!.storeys, P.storeyWords(form));
  assert.match(P.storeyWords(form), /^\d+ storeys, \d+ lifts? and \d+ stairs?/);
  await assert.rejects(build(me, card, [{ type: "building", kind: "home", name: "Low", at: free, form: { kind: "cottage", make: { skin: "glass" } } }]), /only a building of several storeys/);
  await assert.rejects(build(me, card, [{ type: "building", kind: "tower", name: "Odd", at: free, form: { kind: "tower", make: { skin: "gold" } } }]), /invalid/i);
});

test("agents settled in a town are each given a home and a place of work, spread through it", async () => {
  const b = grid();
  const card = (await run<{ id: string }>(person(b), "found_city", { name: "Studio", section: "Harbour", work: "design", seed: 4 })).id;
  for (const name of ["Astra", "Opus", "Kite"]) await run(agent(b, name), "settle_in_city", { card, calling: "draws" });
  const c = cityOf(b, card);
  assert.equal(c.citizens.length, 3);
  assert.equal(new Set(c.citizens.map((z) => z.home)).size, 3);
  assert.equal(new Set(c.citizens.map((z) => z.work)).size, 3);
  // where it lives is not for a second settling to change
  await run(agent(b, "Astra"), "settle_in_city", { card, calling: "paints" });
  assert.deepEqual({ ...cityOf(b, card).citizens[0], calling: "" }, { ...c.citizens[0], calling: "" });
});

test("a town grows by what is done in it, in the call that did it, and never by being read", async () => {
  const b = grid();
  const me = agent(b);
  const card = (await run<{ id: string }>(me, "found_city", { name: "Longwood", section: "Harbour", work: "study", seed: 6 })).id;
  const first = cityOf(b, card);
  // reading it, by anyone, writes nothing
  const saved = JSON.stringify([...P.boardMaps(getBoard(b).doc).cities]);
  setBoardRole(boss, b, vic.id, "viewer");
  for (let i = 0; i < 5; i++) await run(i % 2 ? me : person(b, vic), "read_city", { card });
  assert.equal(JSON.stringify([...P.boardMaps(getBoard(b).doc).cities]), saved);
  await assert.rejects(run(person(b, vic), "set_city_project", { card, of: first.buildings.find(P.isOffice)!.id, project: "Vision" }));
  assert.equal(JSON.stringify([...P.boardMaps(getBoard(b).doc).cities]), saved, "a viewer's refused call grows nothing");
  // work remembered is worth a building
  const said: string[] = [];
  for (let i = 0; i < 24; i++) {
    const out = await run<{ grew?: string }>(me, "remember_in_city", { card, kind: "work", text: `Finished part ${i}`, request_id: `m${i}` });
    if (out.grew) said.push(out.grew);
    // the same call again is the same call
    if (i === 3) await run(me, "remember_in_city", { card, kind: "work", text: `Finished part ${i}`, request_id: `m${i}` });
  }
  const now = cityOf(b, card);
  assert.equal(now.memories.length, 24);
  const raised = now.buildings.filter((x) => x.raise);
  assert.ok(raised.length > 0 && said.length === raised.length, `${raised.length} raised, ${said.length} said`);
  assert.ok(raised.every((x) => x.raise!.until > x.raise!.at && x.raise!.by.name === "Tern"));
  assert.ok((now.head.spent ?? 0) > 0);
  // what stands there it stands by the same rules as any other
  for (const x of raised) assert.equal(P.siteProblem({ ...now, buildings: now.buildings.filter((o) => o.id !== x.id) }, x), null, x.name);
  // what is under way at once keeps to its stage
  const at = Date.now();
  const s = P.standingOf(now, { ways: 0, founded: 0 });
  assert.ok(raised.filter((x) => P.underWay(x, at) !== null).length <= s.stage + 1);
});

test("a town's stage follows its worth; what it builds it pays for, and what someone built by hand it leaves as it is", () => {
  const who = { kind: "agent" as const, id: "a", name: "Tern", citizen: "z0" };
  const T0 = 1_700_000_000_000;
  const plan = P.generateTown("making", 5);
  const mine = { is: "building" as const, id: "mine", by: who, at: T0 + 9e6, kind: "home" as const, name: "Mine", pos: [40, 40] as [number, number], angle: 0, form: P.townForm("cottage", 9), parts: P.formParts(P.townForm("cottage", 9)) };
  let c = {
    id: "c", head: { is: "city", at: T0, by: who, story: "", work: "making" }, lands: plan.lands.map((l, i) => ({ is: "land", id: `l${i}`, by: who, at: T0, ...l })), streets: plan.streets.map((l, i) => ({ is: "street", id: `s${i}`, by: who, at: T0, ...l })), districts: [],
    buildings: [...plan.buildings.map((x, i) => ({ is: "building", id: `b${i}`, by: who, at: T0, ...x, parts: P.formParts(x.form) })), mine], citizens: [], customs: [], memories: [],
  } as unknown as City;
  const none = P.standingOf(c, { ways: 0, founded: 0 });
  assert.equal(P.nextWorks(c, none, T0), null, "with nothing done, nothing is built");
  let last = none.stage;
  let [again, spent, clock] = [0, 0, T0];
  for (let worth = 0; worth < 420; worth += 6) {
    clock += 48 * 3600_000;
    c = { ...c, memories: Array.from({ length: worth }, (_, i) => ({ is: "memory", id: `m${i}`, of: "z0", kind: "work", text: "", at: T0 })) as unknown as City["memories"] };
    const s = P.standingOf(c, { ways: 0, founded: 0 });
    assert.ok(s.stage >= last, "it never goes back");
    last = s.stage;
    const next = P.nextWorks(c, s, clock);
    if (!next) continue;
    spent += next.cost;
    assert.ok(spent <= s.worth, "it never owes");
    const raise = { by: who, at: clock, until: clock + 1, after: "memory" as const };
    const form = next.is === "new" ? next.b.form : next.form;
    if (next.is === "again") {
      again++;
      assert.notEqual(next.of.id, "mine");
    }
    const b = next.is === "new" ? { is: "building", id: `n${worth}`, by: who, at: clock, ...next.b, parts: P.formParts(form), raise } : { ...next.of, form, parts: P.formParts(form), raise: { ...raise, was: next.of.form } };
    assert.equal(P.siteProblem({ ...c, buildings: c.buildings.filter((o) => o.id !== b.id) }, b as CityBuilding), null, `${b.name} can't stand there`);
    c = { ...c, head: { ...c.head, spent }, buildings: [...c.buildings.filter((o) => o.id !== b.id), b as CityBuilding] };
  }
  assert.equal(last, P.TOWN_STAGES.length - 1);
  assert.ok(again > 0, "it rebuilds as well as builds");
  assert.deepEqual(c.buildings.find((x) => x.id === "mine"), mine);
  assert.ok(c.buildings.length <= P.MOST_BUILDINGS);
});

test("an agent says what its own office and its own evenings are for, a person says any; the usual ones are no one's word", async () => {
  const b = grid();
  const card = (await run<{ id: string }>(agent(b), "found_city", { name: "Ribbon", section: "Harbour", work: "trade", seed: 2 })).id;
  await run(agent(b, "Kite"), "settle_in_city", { card, calling: "draws" });
  const c = cityOf(b, card);
  const kite = c.citizens.find((z) => z.name === "Kite")!;
  assert.ok(P.projectOf(c, kite.work), "an office has a project from the start");
  await run(agent(b, "Kite"), "set_city_project", { card, of: kite.work, project: "Ando" });
  await run(agent(b, "Kite"), "set_city_project", { card, of: kite.id, project: "Frontier" });
  const tern = c.citizens.find((z) => z.name === "Tern")!;
  await assert.rejects(run(agent(b, "Kite"), "set_city_project", { card, of: tern.id, project: "Mine now" }), /someone else/);
  await assert.rejects(run(person(b), "set_city_project", { card, of: kite.home, project: "Vision" }), /not an office/);
  await run(person(b), "set_city_project", { card, of: tern.work, project: "Vision" });
  const now = cityOf(b, card);
  assert.deepEqual([P.projectOf(now, kite.work), P.hobbyOf(now.citizens.find((z) => z.id === kite.id)!), P.projectOf(now, tern.work)], ["Ando", "Frontier", "Vision"]);
  assert.equal(P.standingOf(c, { ways: 0, founded: 0 }).has.projects, 0);
  assert.equal(P.standingOf(now, { ways: 0, founded: 0 }).has.projects, 2);
});

test("every kind of town holds together: the capital is larger and taller, nature is mostly trees", () => {
  for (const w of P.CITY_WORKS) for (const seed of [1, 2, 3]) {
    const p = P.generateTown(w, seed);
    const deep = P.TOWN_WORKS[w].deep ?? P.TOWN_H;
    assert.ok(p.buildings.every((x) => x.pos[0] > 0 && x.pos[0] < P.TOWN_W && x.pos[1] > 0 && x.pos[1] < deep), `${w} ${seed}`);
    assert.equal(new Set(p.buildings.map((x) => x.name)).size, p.buildings.length, `${w} ${seed}: two of one name`);
    const tall = Math.max(...p.buildings.map((x) => x.form.h));
    if (w === "capital") assert.ok(tall > 40 && p.buildings.filter((x) => x.form.h > 25).length > 4 && deep > 400, `capital ${seed}: ${p.buildings.length} buildings, ${tall} m`);
    if (w === "nature") assert.ok(p.buildings.length < 16 && tall < 20, `nature ${seed}`);
  }
});
