/** What a town is besides its houses (docs/cities.md): roads one crosses, cars that keep to them and park, trains that call at its station, roofs that open onto rooms, and a picture put together as a map is. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { baysOf, CITY_STREET_W, CITY_WORKS, crossingsOf, distToLine, doorstep, footways, parkingOf, pointAlong, ROAD, roadsOf, turned, type City, type Pt } from "@foundation/protocol";
import { lay } from "../src/city/routes";
import { cutOf, doesWords, opens, openUp } from "../src/city/town/rooms";
import { cellKey, cellsIn, DEEPEST, levelFor, partOf, piecesFor, type Cell, type Part } from "../src/city/town/tiles";
import { coaches, DWELL, railOf, trafficOf, trainAt, trainsOf } from "../src/city/town/traffic";
import { SEEN, SLANT } from "../src/city/town/view";
import { TRAIN } from "../src/city/town/wheels";
import { modelTown } from "../src/design/townModel";

const towns = CITY_WORKS.flatMap((w) => [1, 2, 3].map((s) => modelTown(w, s)));
const far = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test("a town has roads and paths, a station on its railway, car parks on its roads and neighbourhoods", () => {
  const plans = new Set<string>();
  for (const c of towns) {
    const roads = roadsOf(c.streets);
    assert.ok(roads.length >= 1 && c.streets.some((s) => s.kind === "path") && c.streets.filter((s) => s.kind === "track").length === 1, c.id);
    const hall = c.buildings.find((b) => b.kind === "station")!;
    const track = c.streets.find((s) => s.kind === "track")!;
    assert.ok(distToLine(hall.pos, track.line) < 24, `${c.id}: the station is by the track`);
    assert.ok(parkingOf(c).length >= 1, `${c.id}: somewhere to park`);
    for (const l of parkingOf(c)) {
      const bays = baysOf(l);
      assert.ok(bays.length >= 3);
      for (const b of bays) assert.ok(Math.min(...roads.map((r) => distToLine(b.mouth, r.line))) < CITY_STREET_W.road / 2 + 0.6, `${c.id}: a bay opens off a road`);
    }
    assert.ok(c.lands.filter((l) => l.kind === "quarter").length >= 2, `${c.id}: neighbourhoods`);
    plans.add(c.streets.map((s) => s.line.map((p) => p.map(Math.round)).join(";")).join("|"));
  }
  assert.equal(plans.size, towns.length, "no two are laid out alike");
});

test("no one walks in the road: a sidewalk is beside it, and every crossing is on one", () => {
  for (const c of towns) {
    const roads = roadsOf(c.streets);
    for (const x of crossingsOf(c.streets)) assert.ok(roads.some((r) => distToLine(x.p, r.line) < 0.2));
    // straight on, a walk keeps to its sidewalk
    for (const r of roads) for (const l of footways([r])) for (let s = 4; s < 60; s += 4) assert.ok(distToLine(pointAlong(l, s).p, r.line) > ROAD.drive / 2 - 0.4);
  }
});

test("cars keep to the roads and the bays, never jump, stand in bays of their own, and wait for whoever is in front", () => {
  for (const c of towns.filter((_, i) => i % 4 === 0)) {
    const roads = roadsOf(c.streets).map((r) => r.line);
    const bays = parkingOf(c).flatMap(baysOf);
    const cars = trafficOf(c);
    let had = cars.at(1000);
    assert.ok(had.length > 3, `${c.id}: there are cars`);
    let moved = 0;
    for (let i = 1; i < 3000; i++) {
      const now = cars.at(1000 + i * 0.1);
      const parked = now.filter((x) => !x.going);
      for (const [n, x] of parked.entries()) {
        assert.ok(bays.some((b) => far(b.p, x.p) < 0.1), `${c.id}: one stands outside a bay`);
        for (const y of parked.slice(n + 1)) assert.ok(far(x.p, y.p) > 2, `${c.id}: two in one bay`);
      }
      for (const x of now.filter((y) => y.going)) {
        const on = Math.min(...roads.map((r) => distToLine(x.p, r)));
        assert.ok(on < ROAD.drive / 2 + 0.6 || bays.some((b) => far(b.p, x.p) < 9), `${c.id}: a car ${on.toFixed(1)} m off its road`);
        if (had.some((y) => far(y.p, x.p) > 0 && far(y.p, x.p) < 0.9)) moved++;
      }
      if (had.length === now.length) now.forEach((x, n) => assert.ok(far(x.p, had[n].p) < 0.95, `${c.id}: a car jumped ${far(x.p, had[n].p).toFixed(1)} m`));
      had = now;
    }
    assert.ok(moved > 300, `${c.id}: they drive`);
  }
  // someone in front of a car holds it where it is
  const after = (t: number, inWay?: Pt[]) => {
    const l = trafficOf(towns[0]);
    let now = l.at(t);
    for (let i = 1; i <= 20; i++) now = l.at(t + i / 10, inWay);
    return now;
  };
  let tried = 0;
  for (let t = 0; t < 400 && tried < 5; t += 7) {
    const was = trafficOf(towns[0]).at(t);
    const on = after(t);
    if (was.length !== on.length) continue;
    // one that is well under way, straight on
    const n = was.findIndex((x, i) => x.going && far(on[i].p, x.p) > 13 && Math.abs(on[i].a - x.a) < 0.05);
    if (n < 0) continue;
    tried++;
    const ahead: Pt = [was[n].p[0] + Math.cos(was[n].a) * 6, was[n].p[1] + Math.sin(was[n].a) * 6];
    const held = after(t, [ahead]).map((x) => x.p);
    assert.ok(held.some((p) => far(p, was[n].p) < 5.5), "it stops short of them");
  }
  assert.ok(tried > 0);
});

test("a train leaves a station, stops at the other, comes back, and is on the rails all the way", () => {
  const run = { a: 110, between: 400, b: 120 };
  const total = run.a + run.between + run.b;
  let last = trainAt("w", run, 0).s;
  let [low, high, still] = [Infinity, 0, 0];
  for (let t = 0.1; t < 200; t += 0.1) {
    const { s, going } = trainAt("w", run, t);
    assert.ok(Math.abs(s - last) < 2.8, "it never jumps");
    if (!going) still++;
    [low, high, last] = [Math.min(low, s), Math.max(high, s), s];
  }
  assert.ok(low < 0.01 && high > total - 0.01 && still > DWELL * 10 * 2);
  assert.equal(coaches(0).length, TRAIN.cars);
  for (const c of towns) {
    const track = c.streets.find((s) => s.kind === "track")!;
    const [e, w] = [railOf(c, "e")!, railOf(c, "w")!];
    assert.ok(e.line[e.line.length - 1][0] > e.line[0][0] && w.line[w.line.length - 1][0] < w.line[0][0]);
    const waiting = trainsOf(c)(0);
    assert.equal(waiting.length, TRAIN.cars, `${c.id}: one waits where no way leads on`);
    for (const x of waiting) assert.ok(distToLine(x.p, track.line) < CITY_STREET_W.track / 2, "on its track");
  }
});

test("every building with a door opens onto rooms that stay within its walls, with somewhere to be in them", () => {
  for (const c of towns.filter((_, i) => i % 3 === 0))
    for (const b of c.buildings) {
      const o = openUp(b);
      assert.equal(Boolean(o), opens(b));
      if (!o) continue;
      assert.equal(o.cut, cutOf(b));
      assert.ok(o.solid.position.every(Number.isFinite), `${b.name}: a number that is none`);
      assert.ok(o.seats.length >= 2, `${c.id}: ${b.name} (${b.form!.kind}) has nowhere to be`);
      for (const s of o.seats) {
        const [x, y] = turned(s.x - b.pos[0], s.y - b.pos[1], -b.angle);
        assert.ok(Math.abs(x) < b.form!.w / 2 && Math.abs(y) < b.form!.d / 2, `${b.name}: a seat outside it`);
        assert.ok(doesWords(s.is));
      }
      // cut, it is lower than a head over the floor it is cut at, but for the trees in its court
      let high = 0;
      for (let n = 1; n < o.glass?.position.length!; n += 3) high = Math.max(high, o.glass!.position[n]);
      assert.ok(high <= o.cut + 0.05, `${b.name}: glass left standing at ${high}`);
      assert.deepEqual(openUp(b)!.seats, o.seats, "the same each time");
    }
});

test("a picture is put together from tiles: a level that suits the size, only what is seen, and never a hole once the whole is there", () => {
  assert.equal(levelFor(1), 0);
  assert.equal(levelFor(1000), DEEPEST);
  for (let k = 1; k < 60; k++) assert.ok(levelFor(k + 1) >= levelFor(k));
  const part: Part = { x0: 0.3, y0: 0.4, x1: 0.45, y1: 0.6 };
  const near = cellsIn(part, 3);
  assert.ok(near.length < 12 && near.length >= 4);
  for (let x = part.x0; x < part.x1; x += 0.01) for (let y = part.y0; y < part.y1; y += 0.01) assert.ok(near.some((c) => { const p = partOf(c); return x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1; }));
  // with only the whole tile, each cell shows its part of that; with its own, that; with nothing, nothing
  const kept = new Map<string, string>([["0/0/0", "whole"]]);
  const has = (c: Cell) => kept.get(cellKey(c));
  for (const c of near) assert.deepEqual(piecesFor(c, has), [{ tile: "whole", of: { z: 0, x: 0, y: 0 }, at: partOf(c) }]);
  kept.set(cellKey(near[0]), "own");
  assert.equal(piecesFor(near[0], has)[0].tile, "own");
  // zooming out, four that are there stand in for the one that is not yet
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) kept.set(`2/${x}/${y}`, "part");
  assert.equal(piecesFor({ z: 1, x: 0, y: 0 }, has).length, 4);
  assert.deepEqual(piecesFor(near[0], () => undefined), []);
});

test("between two towns a road leaves by a road of each and stays off both; a railway goes on from their tracks", () => {
  const k = 8;
  const box = (x: number, y: number) => ({ x, y, w: SEEN.w * k, h: SEEN.h * k });
  const within = (p: { x: number; y: number }, r: ReturnType<typeof box>) => p.x > r.x + r.w * 0.1 && p.x < r.x + r.w * 0.9 && p.y > r.y + r.h * 0.12 && p.y < r.y + r.h * 0.9;
  const pairs: Array<[City, City]> = [[towns[0], towns[7]], [towns[4], towns[11]], [towns[9], towns[14]]];
  for (const [a, b] of pairs)
    for (const at of [box(2300, 0), box(0, 1700)]) {
      const home = box(0, 0);
      const road = lay("highway", home, at, a, b, () => [])!;
      assert.ok(road.ground, "it lies as their ground does");
      assert.ok(road.pts.filter((p) => within(p, home) || within(p, at)).length <= road.pts.length * 0.35, `${a.id} to ${b.id}: over the houses`);
      const rail = lay("rail", home, at, a, b, () => [])!;
      const flat = (l: Array<{ x: number; y: number }>) => Math.abs(l[1].y - l[0].y) / SLANT < Math.abs(l[1].x - l[0].x);
      assert.ok(flat(rail.pts), "level with the track as it leaves");
    }
  // something in the way: another road is looked for, and with none it is left to the wires
  assert.equal(lay("highway", box(0, 0), box(2300, 0), towns[0], towns[7], () => [{ x: -5000, y: -5000, w: 20000, h: 20000 }]), null);
});

test("the way from a street to a door goes through no other building", () => {
  for (const w of CITY_WORKS)
    for (let seed = 1; seed <= 20; seed++) {
      const c = modelTown(w, seed);
      const foot = footways(c.streets);
      for (const b of c.buildings) {
        const step = doorstep(b, foot);
        if (!step) continue;
        const n = Math.ceil(far(step[0], step[1]) * 2);
        for (let i = 0; i <= n; i++) {
          const p: Pt = [step[0][0] + ((step[1][0] - step[0][0]) * i) / n, step[0][1] + ((step[1][1] - step[0][1]) * i) / n];
          for (const o of c.buildings) {
            if (o === b || !o.form) continue;
            const [x, y] = turned(p[0] - o.pos[0], p[1] - o.pos[1], -(o.angle ?? 0));
            assert.ok(Math.abs(x) > o.form.w / 2 - 0.2 || Math.abs(y) > o.form.d / 2 - 0.2, `${c.id}: the way to ${b.name} goes through ${o.name}`);
          }
        }
      }
    }
});
