/** Buildings of several storeys, put together from parts (protocol townstoreys.ts): their way up is one a person could take, any part goes with any other, and more storeys leave the ones below as they are. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { CORE_D, higher, isHigher, isStack, levelAt, levelsOf, LIFT_W, liftsFor, roomsOn, STAIR_W, stackOf, stairFor, STOREY, storeyWords, TOWN_BASES, TOWN_CROWNS, TOWN_FORM_KINDS, TOWN_FORMS, TOWN_SKINS, townForm, type CityBuilding, type TownForm } from "@foundation/protocol";
import { raiseForm } from "../src/city/town/forms";
import { Solid } from "../src/city/town/kit";
import { floorOf, litOn, openUp } from "../src/city/town/rooms";
import { raiseSite, STEPS } from "../src/city/town/site";

const KINDS = TOWN_FORM_KINDS.filter(isStack);
const SIZES = ["least", "size", "most"] as const;
const all = KINDS.flatMap((k) => SIZES.flatMap((s) => [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => townForm(k, seed * 97, { w: TOWN_FORMS[k][s][0], d: TOWN_FORMS[k][s][1], h: TOWN_FORMS[k][s][2] }))));
const said = (f: TownForm) => `${f.kind} ${f.w} by ${f.d} by ${f.h}, seed ${f.seed}`;
const highOf = (f: (s: { solid: Solid; glass: Solid }) => unknown) => {
  const s = { solid: new Solid(), glass: new Solid() };
  f(s);
  const { position } = s.solid.drawn();
  let [x, y, z] = [0, 0, 0];
  for (let n = 0; n < position.length; n += 3) {
    assert.ok(Number.isFinite(position[n] + position[n + 1] + position[n + 2]), "a number that is none");
    [x, z, y] = [Math.max(x, Math.abs(position[n])), Math.max(z, position[n + 1]), Math.max(y, Math.abs(position[n + 2]))];
  }
  return { x, y, z };
};

test("a stair is one a person climbs: even steps no higher than 175 mm, two flights of the same number, and it fits its shaft", () => {
  for (const h of [2.8, 3.1, STOREY, 4.5]) {
    const s = stairFor(h);
    assert.ok(s.rise <= 0.175 && s.rise > 0.14, `${s.rise}`);
    assert.equal(s.risers % 2, 0);
    assert.ok(Math.abs(s.risers * s.rise - h) < 1e-9);
    // two rises and a tread are a step of 600 to 650 mm, near enough
    assert.ok(2 * s.rise + s.tread > 0.57 && 2 * s.rise + s.tread < 0.65);
    assert.ok(2 * s.landing + s.tread * (s.risers / 2 - 1) <= CORE_D, "it is no longer than the shaft");
  }
  assert.ok(2 * stairFor(STOREY).wide < STAIR_W);
});

test("lifts are as many as the people on its floors need: none for two storeys, two at least from seven", () => {
  assert.equal(liftsFor(2, 400), 0);
  for (let f = 3; f < 19; f++) for (const area of [150, 300, 500]) {
    assert.ok(liftsFor(f, area) >= (f > 6 ? 2 : 1));
    assert.ok(liftsFor(f + 1, area) >= liftsFor(f, area) - 1 && liftsFor(f, area + 200) >= liftsFor(f, area));
    assert.ok(liftsFor(f, area) <= 8, `${f} floors of ${area} m²: ${liftsFor(f, area)}`);
  }
});

test("every storey stands on its ground, and its lifts and stairs are on every floor they serve", () => {
  for (const f of all) {
    const s = stackOf(f)!;
    assert.ok(s.floors >= 3 && levelsOf(f) === s.floors, said(f));
    for (let n = 0; n < s.floors; n++) {
      const on = s.volumes.filter((v) => v.from <= n && n < v.to);
      assert.ok(on.length, `${said(f)}: floor ${n} is there`);
      for (const v of on) assert.ok(Math.abs(v.x0) <= f.w / 2 + 0.01 && Math.abs(v.x1) <= f.w / 2 + 0.01 && Math.abs(v.y0) <= f.d / 2 + 0.01 && Math.abs(v.y1) <= f.d / 2 + 0.01, `${said(f)}: floor ${n} keeps to its ground`);
      for (const c of s.cores.filter((c) => n < c.floors)) assert.ok(on.some((v) => c.x0 >= v.x0 && c.x1 <= v.x1 && c.y0 >= v.y0 && c.y1 <= v.y1), `${said(f)}: floor ${n} holds its lifts`);
      const rooms = roomsOn(s, n);
      assert.ok(rooms.length, `${said(f)}: floor ${n} has a room`);
      for (const r of rooms) for (const c of s.cores.filter((c) => n < c.floors)) assert.ok(r.x1 <= c.x0 || r.x0 >= c.x1 || r.y1 <= c.y0 || r.y0 >= c.y1, `${said(f)}: a room in a shaft`);
    }
    for (const c of s.cores) assert.ok(Math.abs(c.x1 - c.x0 - c.stairs * STAIR_W - c.lifts * LIFT_W) < 0.01, "as wide as what is in it");
    if (s.floors > 6) assert.ok(s.cores.every((c) => c.floors < 7 || c.lifts >= 2), `${said(f)}: ${storeyWords(f)}`);
  }
});

test("any skin goes with any crown and any base", () => {
  for (const skin of TOWN_SKINS) for (const crown of TOWN_CROWNS) for (const base of TOWN_BASES) {
    const f: TownForm = { ...townForm("tower", 11), make: { skin, crown, base } };
    const { x, y, z } = highOf((s) => raiseForm(s, f));
    assert.ok(x < f.w / 2 + 1.7 && y < f.d / 2 + 1.7 && z < f.h * 1.12 + 1.5, `${skin}, ${crown}, ${base}: reaches ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`);
  }
});

test("more storeys go on top of what stands, which stays as it is", () => {
  let grew = 0;
  for (const f of all) {
    const g = higher(f, 3);
    if (!g) continue;
    grew++;
    assert.ok(isHigher(f, g));
    const [a, b] = [stackOf(f)!, stackOf(g)!];
    assert.ok(b.floors > a.floors && g.h <= TOWN_FORMS[f.kind].most[2]);
    assert.deepEqual(b.make, a.make);
    for (let n = 0; n < a.floors; n++) {
      const on = (s: typeof a) => s.volumes.filter((v) => v.from <= n && n < v.to).map(({ x0, x1, y0, y1 }) => [x0, x1, y0, y1]);
      assert.deepEqual(on(b), on(a), `${said(f)}: floor ${n}`);
    }
  }
  assert.ok(grew > 30, `${grew} can grow`);
  assert.equal(higher(townForm("cottage", 1), 2), null);
});

const house = (form: TownForm, raise?: CityBuilding["raise"]): CityBuilding => ({ is: "building", id: "b1", kind: "tower", name: "A tower", pos: [0, 0], angle: 0, parts: [], by: { name: "x" }, at: 0, form, raise } as CityBuilding);

test("a tower on its way up is a storey or more higher at every step, and one that gets more never comes down for them", () => {
  const form = townForm("tower", 3, { h: 54 });
  // the highest thing on a site is its crane, the same at every step: count what is made below that instead
  const many = (b: CityBuilding, step: number) => {
    const s = { solid: new Solid(), glass: new Solid() };
    raiseSite(s, b, step);
    const { position } = s.solid.drawn();
    let n = 0;
    for (let i = 1; i < position.length; i += 3) if (position[i] > 14.9 && position[i] < 15.3) n++;
    return n;
  };
  const by = { by: { name: "x" }, at: 0, until: 100 } as unknown as NonNullable<CityBuilding["raise"]>;
  assert.ok(many(house(form, by), 0) < many(house(form, by), STEPS - 1), "the fourth floor is not there at first");
  const low = townForm("ramp", 3, { h: 30 });
  const more = higher(low, 3)!;
  const at = levelAt(low, levelsOf(low) - 1);
  for (let step = 0; step < STEPS; step++) {
    const s = { solid: new Solid(), glass: new Solid() };
    raiseSite(s, house(more, { ...by, was: low }), step);
    const { position } = s.solid.drawn();
    assert.ok(position.some((v, i) => i % 3 === 1 && Math.abs(v - at) < 0.6), `step ${step}: its old storeys stand`);
  }
});

test("each has a floor of their own, and what runs fills the floors from the first up", () => {
  const b = house(townForm("tower", 5));
  const n = levelsOf(b.form!);
  const floors = new Set(Array.from({ length: 60 }, (_, i) => floorOf(`person-${i}`, b)));
  assert.ok(floors.size > 4 && ![...floors].some((f) => f < 1 || f >= n), "none lives in the hall");
  assert.equal(floorOf("person-1", b), floorOf("person-1", b));
  for (const running of [0, 1, 7, 20, 200]) assert.equal(Array.from({ length: n }, (_, f) => litOn(b, f, running)).reduce((a, x) => a + x, 0), running);
  assert.equal(litOn(b, 0, 9), 0);
  assert.notDeepEqual(openUp(b, 0, 2)!.seats, openUp(b, 0, 3)!.seats, "no floor is furnished as the next is");
});
