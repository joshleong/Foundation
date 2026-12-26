/**
 * Follow me (screens/view.ts): what a window shows is one rectangle of the grid, and a screen of any
 * shape shows all of it, centred. A view from someone's presence is outside data.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fitView, openView, pictureOf, viewOf } from "../src/screens/view.ts";

const seen = (cam: { x: number; y: number; scale: number }, width: number, height: number) => openView({ ...cam, width, height }, { left: 0, top: 0, right: 0, bottom: 0 });

test("what shows is the open paper, between the panes and the bars", () => {
  assert.deepEqual(openView({ x: 100, y: 50, scale: 0.5, width: 1000, height: 700 }, { left: 200, top: 50, right: 300, bottom: 50 }), { x: 200, y: 0, w: 1000, h: 1200 });
});

test("a screen of the same shape shows exactly that part; a wider or taller one shows all of it, centred", () => {
  const v = { x: 200, y: 100, w: 800, h: 450 };
  const same = seen(fitView(v, 1600, 900), 1600, 900);
  for (const k of ["x", "y", "w", "h"] as const) assert.ok(Math.abs(same[k] - v[k]) < 1e-6, k);
  for (const [w, h] of [[3840, 1000], [900, 1600]] as const) {
    const s = seen(fitView(v, w, h), w, h);
    assert.ok(s.x <= v.x + 1e-6 && s.y <= v.y + 1e-6 && s.x + s.w >= v.x + v.w - 1e-6 && s.y + s.h >= v.y + v.h - 1e-6);
    assert.ok(Math.abs(s.x + s.w / 2 - 600) < 1e-6 && Math.abs(s.y + s.h / 2 - 325) < 1e-6);
  }
});

test("a presence that carries no real rectangle is no view", () => {
  for (const bad of [undefined, null, "x", {}, { x: 0, y: 0, w: 0, h: 5 }, { x: 0, y: 0, w: -1, h: 5 }, { x: "0", y: 0, w: 5, h: 5 }, { x: NaN, y: 0, w: 5, h: 5 }, { x: 0, y: 0, w: Infinity, h: 5 }]) assert.equal(viewOf(bad), null);
  assert.deepEqual(viewOf({ x: 1, y: 2, w: 3, h: 4, extra: 1 }), { x: 1, y: 2, w: 3, h: 4 });
});

test("a presence that names no real picture has none open", () => {
  for (const bad of [undefined, null, "x", {}, { id: "", i: 0 }, { id: "a" }, { id: "a", i: -1 }, { id: "a", i: 1.5 }, { id: 3, i: 0 }, { id: "a".repeat(200), i: 0 }]) assert.equal(pictureOf(bad), null);
  assert.deepEqual(pictureOf({ id: "a", i: 2, extra: 1 }), { id: "a", i: 2 });
});
