import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { frames, sheet, styles } from "../src/panels/figureRig";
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

test("the name over a figure is the first name", () => {
  assert.equal(firstName("Kai Moreno"), "Kai");
  assert.equal(firstName("  Wren "), "Wren");
});

test("the clay parts fit the rendered map with space to sample them separately", () => {
  const png = readFileSync(new URL("../src/panels/huddle-clay.png", import.meta.url));
  const scale = png.readUInt32BE(16) / sheet[0];
  assert.ok(Number.isInteger(scale) && scale >= 2);
  assert.equal(png.readUInt32BE(20), sheet[1] * scale);
  assert.equal(styles.length, HAIRS);
  const parts = Object.values(frames);
  for (const [index, [x,y,w,h,px,py]] of parts.entries()) {
    assert.ok(x >= 0 && y >= 0 && x + w <= sheet[0] && y + h <= sheet[1]);
    assert.ok(px >= 0 && px <= w && py >= 0 && py <= h);
    for (const [u,v,a,b] of parts.slice(index + 1)) {
      // Without gutters, a small head can pick up a line from another part.
      assert.ok(x + w + 4 <= u || u + a + 4 <= x || y + h + 4 <= v || v + b + 4 <= y);
    }
  }
});
