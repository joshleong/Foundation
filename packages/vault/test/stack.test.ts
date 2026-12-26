import assert from "node:assert/strict";
import { test } from "node:test";
import { HEAD, lay, letGo, PILE_ROOM } from "../src/stack.ts";

test("the stack fans down with the front card whole at its foot", () => {
  const { places, height } = lay(5, 230, 900, null);
  assert.deepEqual(places.map((p) => p.y), [0, 1, 2, 3, 4].map((i) => i * HEAD));
  assert.equal(height, 4 * HEAD + 230);
  assert.deepEqual(lay(1, 230, 900, null).places, [{ y: 0, scale: 1 }]);
  assert.equal(lay(0, 230, 900, null).height, 0);
});

test("a short window closes the stack up, but never past what a press can find", () => {
  const { places } = lay(8, 230, 230 + 7 * 50, null);
  assert.equal(places[1].y, 50);
  const tight = lay(20, 230, 400, null);
  assert.equal(tight.places[1].y, 48);
  assert.ok(tight.height > 400, "it scrolls");
});

test("a card drawn out stands at the top and the rest pile up under its lines", () => {
  for (const open of [0, 3, 6]) {
    const { places } = lay(7, 230, 800, open);
    assert.deepEqual(places[open], { y: 0, scale: 1 });
    const rest = places.filter((_, i) => i !== open);
    assert.ok(rest.every((p) => p.y >= 800 - PILE_ROOM && p.y < 800));
    // later in the stack is nearer the front: never above one behind it, never smaller
    for (let i = 1; i < rest.length; i++) assert.ok(rest[i].y >= rest[i - 1].y && rest[i].scale >= rest[i - 1].scale);
  }
});

test("a pull counts when it goes far or fast, the way the card can go", () => {
  assert.equal(letGo(-80, 0, false), true);
  assert.equal(letGo(-20, -0.9, false), true);
  assert.equal(letGo(-20, 0, false), false);
  assert.equal(letGo(90, 1, false), false, "down doesn't draw one out");
  assert.equal(letGo(90, 0, true), true);
  assert.equal(letGo(-90, -1, true), false);
});
