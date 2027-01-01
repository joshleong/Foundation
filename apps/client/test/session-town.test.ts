/** A town of coding sessions (protocol sessiontown.ts): every session is someone in it, a project keeps its place, the building has room for them, and no word of it is the grid's. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { cityGround, dressTown, houseFor, isOffice, levelsOf, settle, townProjects, type City, type CodeSession } from "@foundation/protocol";
import { floorIn, openUp, seating } from "../src/city/town/rooms";
import { walkersOf } from "../src/city/town/walk";
import { joined, rowsOf } from "../src/lib/codeRows";
import { madeUpTalk, madeUpTownSessions, modelSessionTowns } from "../src/design/sessionTownModel";
import { modelTown } from "../src/design/townModel";

const NOW = Date.UTC(2026, 11, 31, 12);
const sessions = madeUpTownSessions(NOW);
const bare = (work: "capital" | "making", seed: number): City => {
  const t = modelTown(work, seed, 0);
  return { ...t, head: { ...t.head, of: "sessions" } };
};
const towns = [bare("capital", 11), bare("making", 12)];

test("every session is one person in one of the towns, at work in the building of its project", () => {
  const dressed = modelSessionTowns(NOW);
  const people = dressed.flatMap((t) => t.citizens.map((z) => ({ z, t })));
  assert.deepEqual(people.map(({ z }) => z.id).sort(), sessions.map((s) => `${s.tool}/${s.id}`).sort());
  for (const { z, t } of people) {
    const b = t.buildings.find((x) => x.id === z.work)!;
    assert.equal(b.name, z.session!.project);
    assert.ok(z.desk!.floor < levelsOf(b.form!), `${z.id} is on a floor there is`);
  }
  // the most worked on are the city's, and the smallest the suburb's
  assert.ok(dressed[0].buildings.some((b) => b.name === "Greenhouse") && dressed[1].buildings.some((b) => b.name === "Star chart"));
  // an office no project has taken is not there
  for (const t of dressed) for (const b of t.buildings.filter(isOffice)) assert.ok(b.project, `${b.name} stands empty`);
});

test("two folders of one project are one building, and those at work come first", () => {
  const s = (id: string, more: Partial<CodeSession>): CodeSession => ({ tool: "claude", id, title: id, project: "Loom", root: "B:/Loom", working: false, at: NOW, ...more });
  const [p, ...rest] = townProjects([s("a", {}), s("b", { root: "C:/loom", project: "loom" }), s("c", { working: true, at: NOW - 9e6 }), s("d", { waiting: true, at: NOW - 9e6 })]);
  assert.equal(rest.length, 0);
  assert.deepEqual(p.sessions.map((x) => x.id), ["c", "d", "a", "b"]);
});

test("a project stays where it settled, whatever the others do, and never two in one place", () => {
  const all = townProjects(sessions);
  const first = settle(towns, all);
  assert.equal(new Set(Object.values(first)).size, all.length);
  const later = settle(towns, townProjects([...sessions, ...Array.from({ length: 90 }, (_, i) => ({ ...sessions[0], id: `new-${i}`, project: "Newcomer" }))]), first);
  for (const p of all) assert.equal(later[p.key], first[p.key], p.name);
  assert.ok(later.newcomer && !Object.values(first).includes(later.newcomer));
  // more projects than places: as many as there are, and no one is put on another
  const crowd = settle(towns, Array.from({ length: 60 }, (_, i) => ({ key: `p${i}`, name: `p${i}`, sessions: [sessions[0]] })));
  assert.equal(new Set(Object.values(crowd)).size, Object.values(crowd).length);
});

test("more sessions make a building higher and never lower, and everyone on a floor has a place of their own", () => {
  for (const t of towns)
    for (const b of t.buildings.filter(isOffice)) {
      let had = 0;
      for (const n of [1, 6, 13, 30, 60, 110]) {
        const f = houseFor(b.form!, n);
        assert.ok(levelsOf(f) >= had, `${b.form!.kind} with ${n}`);
        had = levelsOf(f);
      }
    }
  const [city] = modelSessionTowns(NOW);
  for (const b of city.buildings.filter((x) => x.project).slice(0, 3)) {
    const level = Math.min(...city.citizens.filter((z) => z.work === b.id).map((z) => floorIn(z, b)));
    const o = openUp(b, 2, level)!;
    const at = seating(city, o);
    const here = city.citizens.filter((z) => z.work === b.id && z.desk!.floor === level);
    const places = here.map((z) => at.get(z.id)!);
    assert.ok(here.length > 0 && places.every(Boolean), `${b.name}: ${places.filter(Boolean).length} of ${here.length}`);
    assert.equal(new Set(places.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`)).size, places.length, `${b.name}: two in one place`);
  }
});

test("one that waits stands at its door, one put down lately goes about, and the rest are in", () => {
  const [city, suburb] = modelSessionTowns(NOW);
  for (const t of [city, suburb]) {
    const w = walkersOf(t);
    const ground = cityGround(t);
    for (const z of t.citizens) {
      const at = w.at(z.id, 1000);
      if (!z.stays) continue;
      assert.ok(at, z.id);
      assert.equal(at.walking, false);
      assert.equal(at.indoors, z.stays === "in");
      assert.equal(z.stays === "door", Boolean(z.session!.waiting));
      assert.ok(at.p[0] > 0 && at.p[1] > 0 && at.p[0] < ground.w && at.p[1] < ground.h);
      assert.deepEqual(w.at(z.id, 5000), at, "it stays");
    }
  }
  assert.ok(city.citizens.some((z) => !z.stays) && city.citizens.some((z) => z.stays === "door"));
});

test("dressing a town leaves the grid's own as it was", () => {
  const was = JSON.stringify(towns);
  const p = townProjects(sessions);
  dressTown(towns[0], p, settle(towns, p), NOW);
  assert.equal(JSON.stringify(towns), was);
});

test("a session read again goes on from what was held, and keeps what came before it", () => {
  const all = madeUpTalk(sessions[0]);
  const held = { ...all, items: all.items.slice(0, 8), before: 400 };
  const page = { ...all, items: all.items.slice(5).map((x, i) => (i === 2 ? { ...x, ok: true } : x)), before: 900 };
  const now = joined(held, page);
  assert.equal(now.items.length, all.items.length);
  assert.equal(now.before, 400);
  assert.equal(now.items[7].ok, true, "a step takes how it ended");
  assert.equal(joined({ ...held, items: all.items.slice(0, 2) }, page).before, 900, "after a gap it begins again");
  assert.deepEqual(rowsOf(all.items, "thoughts").map((r) => (r.is === "item" ? r.item.kind : "steps")), ["user", "reasoning", "reasoning"]);
  assert.ok(rowsOf(all.items, "talk").every((r) => r.is === "item" && (r.item.kind === "user" || r.item.kind === "assistant")));
});
