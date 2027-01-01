/** A town is laid out from its work and a number (protocol towns.ts), raised in its forms (city/town/build.ts), and its people go about in it by its paths (city/town/walk.ts). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { CITY_WORKS, deepOf, distToLine, generateTown, partAt, placeCitizen, ROAD, siteProblem, TOWN_FORM_KINDS, TOWN_FORMS, TOWN_W, TOWN_WORKS, townForm, turned, type City, type Pt } from "@foundation/protocol";
import { groundPoint, layAll } from "../src/city/routes";
import { buildTown, type TownModel } from "../src/city/town/build";
import { raiseForm } from "../src/city/town/forms";
import { Solid } from "../src/city/town/kit";
import { frameOf } from "../src/city/town/view";
import { netOf, PACE, route, walkersOf } from "../src/city/town/walk";
import { modelTown } from "../src/design/townModel";

const SEEDS = [1, 2, 3, 11, 271828];
const towns = CITY_WORKS.flatMap((w) => SEEDS.map((s) => modelTown(w, s)));
const built = (c: City): TownModel => {
  const steps = buildTown(c);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
};
const inRect = (c: City, id: string, p: Pt, pad: number) => {
  const b = c.buildings.find((x) => x.id === id)!;
  const f = partAt(b, b.parts[0]);
  const [x, y] = turned(p[0] - f.x, p[1] - f.y, -f.turn);
  return b.form!.kind === "ring" || b.form!.kind === "well" ? Math.hypot(x, y) < b.form!.w / 2 + pad : Math.abs(x) < b.form!.w / 2 + pad && Math.abs(y) < b.form!.d / 2 + pad;
};

test("the same work and number is the same town; another number is another", () => {
  for (const w of CITY_WORKS) {
    assert.deepEqual(generateTown(w, 7), generateTown(w, 7));
    assert.notDeepEqual(generateTown(w, 7), generateTown(w, 8));
  }
});

test("every building of a town stands where the server would let it, near a path", () => {
  for (const c of towns) {
    for (const b of c.buildings) {
      assert.equal(siteProblem(c, b), null, `${c.id}: ${b.name}`);
      assert.ok(Math.min(...c.streets.map((s) => distToLine(b.pos, s.line))) < 45, `${c.id}: ${b.name} is far from any path`);
    }
    const kinds = c.buildings.map((b) => b.form!.kind);
    // one left to nature has a few houses and its stop
    const wild = c.head.work === "nature";
    assert.ok(wild || kinds.includes("ring") || kinds.includes("quad"), `${c.id} has a ring house`);
    assert.ok(kinds.filter((k) => k === "well").length >= (wild ? 1 : 2), `${c.id} has tree wells`);
    assert.ok(c.buildings.filter((b) => b.kind === "home").length >= (wild ? 3 : 7), `${c.id} has homes`);
    // and only the city has towers
    assert.equal(c.buildings.filter((b) => b.form!.h > 34).length > 3, c.head.work === "capital", `${c.id}: how high it is built`);
    assert.ok(c.buildings.some((b) => b.name === TOWN_WORKS[c.head.work!].heart.names[0]), `${c.id} has its heart`);
  }
});

test("a form stays on its ground and under its height, at every size, in numbers", () => {
  for (const kind of TOWN_FORM_KINDS)
    for (const [i, size] of [TOWN_FORMS[kind].least, TOWN_FORMS[kind].size, TOWN_FORMS[kind].most].entries()) {
      const f = townForm(kind, 40 + i, { w: size[0], d: size[1], h: size[2] });
      const site = { solid: new Solid(), glass: new Solid() };
      raiseForm(site, f);
      for (const d of [site.solid.drawn(), site.glass.drawn()]) {
        assert.ok(d.position.every(Number.isFinite) && d.normal.every(Number.isFinite), `${kind}: a number that is none`);
        let [x, y, z] = [0, 0, 0];
        for (let n = 0; n < d.position.length; n += 3) {
          x = Math.max(x, Math.abs(d.position[n]));
          z = Math.max(z, d.position[n + 1]);
          y = Math.max(y, Math.abs(d.position[n + 2]));
        }
        // eaves and a kerb may stand out a little, and a leaning plate leans out over its foot
        const out = kind === "lean" ? 1.3 + f.h * 0.04 : 1.6;
        assert.ok(x <= f.w / 2 + out && y <= f.d / 2 + 1.6, `${kind} ${f.w} by ${f.d} reaches ${x.toFixed(1)}, ${y.toFixed(1)}`);
        assert.ok(z <= f.h * 1.12 + 0.6, `${kind} ${f.h} m high reaches ${z.toFixed(1)}`);
      }
    }
});

test("a town is the same to the leaf, built a part at a time, and no tree stands on a path", () => {
  const c = towns[0];
  const a = built(c);
  assert.deepEqual(a.trees, built(structuredClone(c)).trees);
  assert.deepEqual(new Set(a.parts.map((p) => p.id)), new Set(["corners", ...[...c.streets, ...c.buildings].map((x) => x.id)]));
  for (const t of a.trees) if (t.kind !== "shrub" && t.at === 0) assert.ok(c.streets.every((s) => distToLine([t.x, t.y], s.line) > (s.kind === "road" ? ROAD.drive / 2 : 1.2)), `a tree on a path at ${t.x}, ${t.y}`);
});

test("everyone in a town has a home and a place of work, and the ring houses fill first", () => {
  for (const c of towns) {
    for (const z of c.citizens) {
      assert.equal(c.buildings.find((b) => b.id === z.home)?.kind, "home");
      assert.notEqual(c.buildings.find((b) => b.id === z.work)?.kind, "home");
    }
    if (c.head.work !== "nature" && c.head.work !== "capital") assert.ok(["ring", "quad"].includes(c.buildings.find((b) => b.id === c.citizens[0].home)!.form!.kind));
  }
  assert.deepEqual(placeCitizen({ ...towns[0], buildings: [] }), { home: undefined, work: undefined });
});

test("every door is reached from every other by the paths", () => {
  for (const c of towns) {
    const net = netOf(c);
    const [first, ...rest] = [...net.door.values()];
    for (const d of rest) assert.ok(route(net, first, d), `${c.id}: a door no path reaches`);
  }
});

test("people walk at one pace by the paths, through no building but the two they go between", () => {
  for (const c of towns.filter((_, i) => i % 3 === 0)) {
    const w = walkersOf(c);
    assert.equal(w.ids.length, c.citizens.length);
    let walked = 0;
    for (const id of w.ids) {
      let had = w.at(id, 0)!;
      let from = "";
      for (let t = 1; t < 900; t++) {
        const now = w.at(id, t)!;
        assert.ok(Math.hypot(now.p[0] - had.p[0], now.p[1] - had.p[1]) <= PACE * 1.02 + 1.7, `${c.id}: ${id} jumped at ${t}`);
        assert.ok(now.p[0] > 0 && now.p[1] > 0 && now.p[0] < TOWN_W && now.p[1] < deepOf(c));
        if (now.place !== had.place) from = had.place;
        if (now.walking && from) {
          walked++;
          assert.ok(now.ahead.length > 1 && now.left > 0);
          for (const b of c.buildings) assert.ok(b.id === now.place || b.id === from || !inRect(c, b.id, now.p, -0.2), `${c.id}: ${id} walks through ${b.name}`);
        }
        had = now;
      }
    }
    assert.ok(walked > 900, `${c.id}: they are out and about`);
  }
});

test("a citizen whose run is at work goes to its place of work and stays; done, its day goes on", () => {
  // one town of each work: in some, someone is called on the last steps to a door
  for (const c of towns.filter((_, i) => i % SEEDS.length === 2)) {
    const w = walkersOf(c);
    for (const z of c.citizens) {
      const from = w.at(z.id, 5000)!;
      const start = w.at(z.id, 5000, true)!;
      assert.ok(Math.hypot(start.p[0] - from.p[0], start.p[1] - from.p[1]) < 0.1, "it sets out from where it was");
      let at = start;
      for (let t = 5001; t < 5600; t++) at = w.at(z.id, t, true)!;
      assert.equal(at.place, z.work);
      assert.equal(at.walking, false);
      const after = w.at(z.id, 5601)!;
      assert.ok(Math.hypot(after.p[0] - at.p[0], after.p[1] - at.p[1]) < PACE + 0.1, "it leaves from there");
    }
  }
});

test("a way between two towns goes on from the end of a path of each", () => {
  const [a, b] = [towns[0], towns[6]];
  const box = (c: City, x: number) => ({ x, y: 0, w: frameOf(c).w * 8, h: frameOf(c).h * 8 });
  const r = layAll([{ id: "w", way: "highway", a: box(a, 0), b: box(b, 2400), ca: a, cb: b }], []).get("w")!.route;
  const ends = (c: City, x: number) => c.streets.flatMap((s) => [s.line[0], s.line[s.line.length - 1]]).map((p) => groundPoint(box(c, x), p, c));
  const near = (p: { x: number; y: number }, l: Array<{ x: number; y: number }>) => Math.min(...l.map((q) => Math.hypot(p.x - q.x, p.y - q.y)));
  assert.ok(near(r.pts[0], ends(a, 0)) < 0.1);
  assert.ok(near(r.pts[r.pts.length - 1], ends(b, 2400)) < 0.1);
});
