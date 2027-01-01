/** A city's picture is worked out from what its citizens built (city/plan.ts), and the ways between two follow their roads. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { CITY_H, CITY_PART_SHAPES, CITY_W, siteProblem, type City, type CityWay, type Pt } from "@foundation/protocol";
import { MODEL_CITIES, modelCity } from "../src/design/cityModel";
import { footOf } from "../src/city/draw";
import { eased, planCity } from "../src/city/plan";
import { gate, layAll, type Box } from "../src/city/routes";
import { baysRound } from "../src/city/scene3d";

const cities = MODEL_CITIES.map((m, i) => modelCity(m, `c${i}`));
const inside = ([x, y]: Pt, poly: readonly Pt[]) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
};
const toLine = (p: Pt, l: readonly Pt[]) =>
  Math.min(...l.slice(1).map((b, i) => {
    const a = l[i];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
  }));

test("every landmark of the model cities stands where the server would let it", () => {
  for (const c of cities) assert.deepEqual(c.buildings.map((b) => siteProblem(c, b)).filter(Boolean), []);
});

test("one city is one picture: planned twice, it is the same to the house", () => {
  for (const c of cities) assert.deepEqual(planCity(c), planCity(structuredClone(c)));
});

test("no house stands in water or on a street", () => {
  for (const c of cities) {
    const plan = planCity(c);
    const houses = plan.masses.filter((m) => !m.mark && m.z === 0);
    assert.ok(houses.length > 200, `${houses.length} houses`);
    // drawn as eased shapes, so held to them; a river is a line as wide as it is
    const water = c.lands.filter((l) => l.kind === "water").map((l) => ({ line: eased(l.shape, !l.width), width: l.width }));
    for (const m of houses) {
      const at: Pt = [m.x, m.y];
      for (const w of water) assert.ok(w.width ? toLine(at, w.line) > w.width / 2 : !inside(at, w.line), `a house in the water at ${at}`);
      for (const r of plan.roads) assert.ok(toLine(at, r.line) > r.width / 2, `a house on a ${r.kind} at ${at}`);
      for (const p of footOf(m)) assert.ok(Number.isFinite(p[0]) && Number.isFinite(p[1]));
    }
  }
});

test("a way leaves a city where its own road runs off the ground, and gives way to a card between", () => {
  const [meridian, , highfield] = cities;
  const [x, y] = gate(meridian, "highway", "e");
  assert.equal(x, CITY_W);
  assert.ok(meridian.streets.some((s) => s.kind === "highway" && toLine([x, y], s.line) < 1));
  const a = { x: 0, y: 0, w: CITY_W, h: CITY_H };
  const b = { x: CITY_W + 900, y: 300, w: CITY_W, h: CITY_H };
  const lay = (way: CityWay, cards: Box[]) => layAll([{ id: "w", way, a, b, ca: meridian, cb: highfield }], cards).get("w");
  const between = { x: CITY_W + 300, y: -500, w: 200, h: 3000 };
  const road = lay("highway", [])?.route;
  assert.ok(road);
  assert.deepEqual([road.pts[0].x, road.pts[road.pts.length - 1].x], [CITY_W, CITY_W + 900]);
  assert.ok(Math.abs(road.pts[0].y - y) < 1);
  // it goes under what stands between, and is not drawn there
  assert.deepEqual(lay("highway", [between])?.cut, [between]);
  // a plane flies over it
  assert.deepEqual(lay("air", [between])?.cut, []);
});

test("open ground plans to nothing, and a shape too small to hold a house breaks nothing", () => {
  const bare: City = { ...cities[0], lands: [], streets: [], districts: [], buildings: [] };
  assert.equal(planCity(bare).masses.length, 0);
  const d = cities[0].districts[0];
  assert.doesNotThrow(() => planCity({ ...bare, districts: [{ ...d, shape: [[10, 10], [12, 10], [11, 12]] }] }));
});

test("a round wall has whole windows, as wide as a flat wall's, wherever it stands; a flat wall is not wrapped", () => {
  for (const c of cities)
    for (const m of planCity(c).masses) {
      const n = baysRound(m);
      if (m.shape !== "round" && m.shape !== "dome") assert.equal(n, 0);
      else {
        assert.ok(Number.isInteger(n) && n >= 3);
        const wide = (Math.PI * (m.w + m.d)) / 2 / n;
        assert.ok(n === 3 || (wide > 3.4 && wide < 5), `${wide} m a window on a drum ${m.w} m wide`);
      }
    }
});

test("every form a citizen can build with stands on its own ground, no higher than it was given", () => {
  const bare: City = { ...cities[0], lands: [], streets: [], districts: [], buildings: [] };
  const from = cities[0].buildings[0];
  for (const shape of CITY_PART_SHAPES)
    for (const [w, d, h] of [[60, 30, 50], [24, 24, 140], [90, 20, 12], [6, 6, 4]]) {
      const { masses, trees } = planCity({ ...bare, buildings: [{ ...from, pos: [800, 500], angle: 0, parts: [{ shape, x: 0, y: 0, z: 0, w, d, h, turn: 0 }] }] });
      const what = `${shape} ${w} by ${d}, ${h} high`;
      assert.ok(masses.length > 0, `${what} raised nothing`);
      for (const m of masses) {
        assert.ok([m.x, m.y, m.w, m.d, m.z, m.h].every(Number.isFinite) && m.w > 0 && m.d > 0 && m.h > 0, `${what}: ${JSON.stringify(m)}`);
        for (const [x, y] of footOf(m)) assert.ok(Math.abs(x - 800) <= w / 2 + 0.6 && Math.abs(y - 500) <= d / 2 + 0.6, `${what}: a ${m.shape} reaches ${(x - 800).toFixed(1)}, ${(y - 500).toFixed(1)}`);
        assert.ok(m.z + m.h <= h * 1.02 + 4, `${what}: a ${m.shape} stands ${(m.z + m.h).toFixed(1)} m high`);
      }
      // what grows on it grows on one of its roofs
      for (const t of trees) if (t.z !== undefined) assert.ok(masses.some((m) => Math.abs(m.z + m.h - t.z!) < 1.2), `${what}: a tree at ${t.z} m on nothing`);
    }
});
