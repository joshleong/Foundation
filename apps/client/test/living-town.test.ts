/** What a town is besides its houses (docs/cities.md): roads one crosses, pods that keep to them, trains that call at its station, roofs that open onto rooms, and a picture put together as a map is. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { CITY_STREET_W, CITY_WORKS, deepOf, distToLine, doorstep, footways, inPolygon, levelAt, levelName, levelsOf, lineLength, pointAlong, projectOf, spursOf, townForm, turned, type City, type Pt } from "@foundation/protocol";
import { layAll, type Box, type Way } from "../src/city/routes";
import { heightOf, netsOf } from "../src/city/town/between";
import { seatComputers } from "../src/city/town/computers";
import { Solid } from "../src/city/town/kit";
import { outlineOf, pathOf } from "../src/city/town/outline";
import { cutOf, doesWords, opens, openUp } from "../src/city/town/rooms";
import { raiseSite, stepOf, STEPS } from "../src/city/town/site";
import { cellKey, cellsIn, cutOf as tilesOf, levelFor, partOf, piecesFor, type Cell, type Part } from "../src/city/town/tiles";
import { barrier, coaches, DWELL, podsOn, railOf, setHolds, trainAt, trainsOf } from "../src/city/town/traffic";
import { frameOf, sightOf, SLANT } from "../src/city/town/view";
import { TRAIN } from "../src/city/town/wheels";
import { modelTown } from "../src/design/townModel";

const towns = CITY_WORKS.flatMap((w) => [1, 2, 3].map((s) => modelTown(w, s)));
const far = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test("a town is for walking: paths, a station on its railway, neighbourhoods, and roads that stop near its edge", () => {
  const plans = new Set<string>();
  for (const c of towns) {
    assert.ok(c.streets.some((s) => s.kind === "path" || s.kind === "avenue") && c.streets.filter((s) => s.kind === "track").length === 1, c.id);
    const hall = c.buildings.find((b) => b.kind === "station")!;
    const track = c.streets.find((s) => s.kind === "track")!;
    assert.ok(distToLine(hall.pos, track.line) < 24, `${c.id}: the station is by the track`);
    assert.ok(c.lands.every((l) => l.kind !== "parking"), `${c.id}: nothing is left standing in it`);
    const spurs = spursOf(c.streets, deepOf(c));
    assert.ok(spurs.length >= 2, `${c.id}: more than one road in`);
    for (const s of spurs) assert.ok(lineLength(s.line) < 62, `${c.id}: a road goes ${lineLength(s.line).toFixed(0)} m in`);
    assert.ok(c.buildings.some((b) => b.kind === "cafe"), `${c.id}: a café`);
    plans.add(c.streets.map((s) => s.line.map((p) => p.map(Math.round)).join(";")).join("|"));
  }
  assert.equal(plans.size, towns.length, "no two are laid out alike");
});

test("a pod waits at its stop, opens there and nowhere else, keeps to its road and never jumps", () => {
  const run = { a: 40, between: 300, b: 40 };
  let had = podsOn("test-way", run, 1000);
  let [open, moved] = [0, 0];
  for (let i = 1; i < 3000; i++) {
    const now = podsOn("test-way", run, 1000 + i * 0.1);
    for (const [n, p] of now.entries()) {
      assert.ok(p.s >= -0.01 && p.s <= 380.01);
      if (p.kind !== "pod") {
        open++;
        assert.ok(!p.going && Math.min(p.s, 380 - p.s) < 0.01, "its doors are open on the way");
      }
      assert.ok(Math.abs(p.s - had[n].s) < 1.2, `it jumped ${Math.abs(p.s - had[n].s).toFixed(1)} m`);
      if (p.s !== had[n].s) moved++;
    }
    had = now;
  }
  assert.ok(open > 200 && moved > 1000);
});

test("a barrier is down before a train is there and while it passes, and a pod stops short of it", () => {
  // a train over the way between 100 s and 106 s of every 200
  const bar = barrier({ key: "k", s: 0, p: [0, 0], a: 0 }, (t) => t % 200 >= 100 && t % 200 < 106);
  assert.equal(bar.shut(50), 0);
  for (let t = 96; t < 106; t += 0.5) assert.equal(bar.shut(t), 1, `up at ${t}`);
  assert.equal(bar.shut(120), 0);
  const run = { a: 40, between: 300, b: 40 };
  setHolds("held-way", [{ s: 190, shut: bar.shut }]);
  for (let t = 1000; t < 1600; t += 0.1) for (const p of podsOn("held-way", run, t)) if (bar.shut(t) === 1 && bar.shut(t - 5) === 1) assert.ok(Math.abs(p.s - 190) > 3, `one is on the rails at ${t.toFixed(1)}`);
  setHolds("held-way", []);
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
      // and so does every floor over it: the same walls, cut higher
      for (let n = 1; n < levelsOf(b.form!); n++) {
        const up = openUp(b, 0, n)!;
        assert.equal(up.level, n);
        assert.ok(up.cut > levelAt(b.form!, n) + 2 && up.cut < levelAt(b.form!, n) + 3, `${b.name}: cut at a head`);
        assert.ok(up.seats.length >= 1 && up.seats.every((s) => Math.abs(s.z - levelAt(b.form!, n)) < 0.2), `${c.id}: ${b.name}, ${levelName(n)}: seats on it`);
        for (let k = 1; k < up.solid.position.length; k += 3) if (up.solid.position[k] > up.cut + 0.7) assert.fail(`${b.name}, ${levelName(n)}: something stands at ${up.solid.position[k]}`);
      }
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
  const { base, deepest } = tilesOf(frameOf(towns[0]));
  const level = (k: number) => levelFor(k, base, deepest);
  assert.equal(level(1), 0);
  assert.equal(level(1000), deepest);
  for (let k = 1; k < 60; k++) assert.ok(level(k + 1) >= level(k));
  const part: Part = { x0: 0.3, y0: 0.4, x1: 0.45, y1: 0.6 };
  const near = cellsIn(part, 3);
  assert.ok(near.length < 12 && near.length >= 4);
  for (let x = part.x0; x < part.x1; x += 0.01) for (let y = part.y0; y < part.y1; y += 0.01) assert.ok(near.some((c) => { const p = partOf(c); return x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1; }));
  // with only the whole tile, each cell shows its part of that; with its own, that; with nothing, nothing
  const kept = new Map<string, string>([["0/0/0", "whole"]]);
  const has = (c: Cell) => kept.get(cellKey(c));
  for (const c of near) assert.deepEqual(piecesFor(c, has, deepest), [{ tile: "whole", of: { z: 0, x: 0, y: 0 }, at: partOf(c) }]);
  kept.set(cellKey(near[0]), "own");
  assert.equal(piecesFor(near[0], has, deepest)[0].tile, "own");
  // zooming out, four that are there stand in for the one that is not yet
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) kept.set(`2/${x}/${y}`, "part");
  assert.equal(piecesFor({ z: 1, x: 0, y: 0 }, has, deepest).length, 4);
  assert.deepEqual(piecesFor(near[0], () => undefined, deepest), []);
});

const K = 8;
const boxOf = (c: City, x: number, y: number) => ({ x, y, w: frameOf(c).w * K, h: frameOf(c).h * K });
const between = (id: string, way: "highway" | "rail", [ca, a]: [City, Box], [cb, b]: [City, Box]): Way => ({ id, way, a, b, ca, cb });

test("between two towns a road leaves by a road of each and stays off both; a railway goes on from their tracks", () => {
  const within = (p: { x: number; y: number }, r: Box) => p.x > r.x + r.w * 0.1 && p.x < r.x + r.w * 0.9 && p.y > r.y + r.h * 0.12 && p.y < r.y + r.h * 0.9;
  const pairs: Array<[City, City]> = [[towns[0], towns[7]], [towns[4], towns[11]], [towns[9], towns[14]]];
  for (const [a, b] of pairs)
    for (const at of [boxOf(b, 2300, 0), boxOf(b, 0, 1700)]) {
      const home = boxOf(a, 0, 0);
      const all = layAll([between("h", "highway", [a, home], [b, at]), between("r", "rail", [a, home], [b, at])], []);
      const [road, rail] = [all.get("h")!.route, all.get("r")!.route];
      assert.ok(road.ground, "it lies as their ground does");
      assert.ok(road.pts.filter((p) => within(p, home) || within(p, at)).length <= road.pts.length * 0.35, `${a.id} to ${b.id}: over the houses`);
      const flat = (l: Array<{ x: number; y: number }>) => Math.abs(l[1].y - l[0].y) / SLANT < Math.abs(l[1].x - l[0].x);
      assert.ok(flat(rail.pts), "level with the track as it leaves");
    }
});

test("where two ways cross, one goes over on a bridge or stops at a barrier, and a bridge is as high as what is under it", () => {
  const [a, b, c, d] = [towns[0], towns[4], towns[7], towns[13]];
  const at: Array<[City, Box]> = [[a, boxOf(a, 0, 0)], [b, boxOf(b, 2300, 1500)], [c, boxOf(c, 2300, 0)], [d, boxOf(d, 0, 1500)]];
  const ways = [between("1", "highway", at[0], at[1]), between("2", "highway", at[2], at[3]), between("3", "rail", at[0], at[1]), between("4", "rail", at[2], at[3])];
  const all = layAll(ways, []);
  assert.equal(all.size, 4);
  const nets = netsOf(ways, all, []);
  assert.equal(nets.length, 1, "towns of one size share one ground");
  const grounds = nets[0].ways;
  assert.ok(grounds.some((g) => g.over.length), "one goes over another");
  assert.equal(grounds.reduce((n, g) => n + g.over.length, 0), grounds.reduce((n, g) => n + g.under.length, 0), "whatever is gone over is gone under");
  for (const g of grounds) {
    const [z, len] = [heightOf(g), lineLength(g.line)];
    for (const o of g.over) assert.ok(z(o.s) >= 3.4, `${g.id}: ${z(o.s).toFixed(1)} m is no room for a pod`);
    assert.ok(z(0) < 0.05 && z(len) < 0.05, `${g.id}: it comes down before the towns`);
    // it never turns on the spot
    for (let s = 6; s < len - 6; s += 3) {
      const [p, q] = [pointAlong(g.line, s - 3).dir, pointAlong(g.line, s + 3).dir];
      const turn = Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1]));
      assert.ok(turn < 6 / 11, `${g.id}: a bend of ${(6 / turn).toFixed(0)} m`);
    }
  }
  assert.deepEqual([...layAll(ways, [])].map(([id, l]) => [id, l.route.d]), [...all].map(([id, l]) => [id, l.route.d]), "the same each time");
});

test("the line round a town goes round all it is made of, and is one line", () => {
  for (const c of towns.filter((_, i) => i % 2 === 0)) {
    const f = frameOf(c);
    const [line, ...more] = outlineOf(c, [], f);
    assert.equal(more.length, 0, `${c.id}: ${more.length + 1} lines`);
    const sight = sightOf(f);
    for (const b of c.buildings) {
      const q = sight(b.pos[0], b.pos[1], 0);
      assert.ok(inPolygon([q.x * f.w, q.y * f.h], line), `${c.id}: ${b.name} is left out`);
    }
    assert.match(pathOf([line]), /^M[\d. -]+(Q[\d. -]+)+Z$/);
  }
});

test("a building goes up a step at a time: it is a site until it is up, and what stood there comes down first", () => {
  const c = towns[4];
  const b = c.buildings.find((x) => x.kind === "home" && x.form)!;
  const raised = (was: boolean) => ({ ...b, raise: { by: b.by, at: 0, until: 1000, after: "town" as const, ...(was ? { was: townForm("cottage", 3) } : {}) } });
  const up = (now: number) => stepOf(raised(false), now);
  assert.equal(stepOf(b, 500), null, "what was always there is no site");
  assert.deepEqual([0, 500, 999, 1000].map((t) => up(t) === null), [false, false, false, true]);
  assert.ok(up(900)! > up(100)!);
  for (let step = 0; step < STEPS; step++) for (const was of [false, true]) {
    const site = { solid: new Solid(), glass: new Solid() };
    raiseSite(site, raised(was), step);
    const d = site.solid.drawn();
    assert.ok(d.position.length > 0 && d.position.every(Number.isFinite), `step ${step}: a number that is none`);
  }
});

test("a computer that runs stands in an office of its project, and two offices share them out", () => {
  const c = towns[0];
  const all = ["Foundation", "foundation", "Foundation", "Nothing here"].map((project, i) => ({ id: `s${i}`, is: "session" as const, project, name: `Made up ${i}`, says: "running", on: i > 0 }));
  const seats = seatComputers(c, all);
  assert.deepEqual([...seats.values()].flat().map((x) => x.id).sort(), ["s0", "s1", "s2"], "one on no project of theirs is in no office");
  for (const id of seats.keys()) assert.equal(projectOf(c, id), "Foundation");
  const offices = c.buildings.filter((b) => projectOf(c, b.id) === "Foundation").length;
  assert.equal(seats.size, Math.min(3, offices));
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
            const round = o.form.kind === "ring" || o.form.kind === "well" || o.form.kind === "roundel";
            assert.ok(round ? Math.hypot(x, y) > o.form.w / 2 - 0.5 : Math.abs(x) > o.form.w / 2 - 0.2 || Math.abs(y) > o.form.d / 2 - 0.2, `${c.id}: the way to ${b.name} goes through ${o.name}`);
          }
        }
      }
    }
});
