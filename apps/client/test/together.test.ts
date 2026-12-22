import { test } from "node:test";
import assert from "node:assert/strict";
import { DROPS, HAIRS, PEOPLE_HUES, firstName, togetherLooks } from "../src/panels/togetherLooks";

const NAMES = ["Ada Lovelace", "Kai Moreno", "Ivo Sato", "Lea Okafor", "Noa Berg", "Tom Reyes", "Mira Chen", "Zoe Grove"];

test("a person's look is steady for their name, whatever its case or spacing", () => {
  assert.deepEqual(togetherLooks(["Ada Lovelace"]), togetherLooks(["  ada lovelace "]));
});

test("no one shares a colour with either of the two people before them", () => {
  for (let n = 1; n <= NAMES.length; n++) {
    const looks = togetherLooks(NAMES.slice(0, n));
    looks.forEach((look, i) => {
      assert.ok(look.hue >= 0 && look.hue < PEOPLE_HUES);
      assert.ok(look.hair >= 0 && look.hair < HAIRS);
      assert.ok(DROPS.includes(look.drop));
      if (i > 0) assert.notEqual(look.hue, looks[i - 1].hue);
      if (i > 1) assert.notEqual(look.hue, looks[i - 2].hue);
    });
  }
  const same = togetherLooks(["Sam", "Sam", "Sam", "Sam"]);
  assert.equal(new Set(same.slice(0, 3).map((l) => l.hue)).size, 3);
});

test("neighbours stand at different heights and heads lean toward the middle", () => {
  const looks = togetherLooks(NAMES);
  looks.forEach((look, i) => i > 0 && assert.notEqual(look.drop, looks[i - 1].drop));
  assert.equal(looks[0].lean, 1);
  assert.equal(looks[NAMES.length - 1].lean, -1);
  assert.equal(togetherLooks(["a", "b", "c"])[1].lean, 0);
  assert.equal(togetherLooks(["solo"])[0].lean, 0);
});

test("the name under a figure is the first name", () => {
  assert.equal(firstName("Kai Moreno"), "Kai");
  assert.equal(firstName("  Wren "), "Wren");
});
