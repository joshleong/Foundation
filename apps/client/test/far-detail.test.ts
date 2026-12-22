/**
 * What a section draws when it is too small to read (lib/farDetail.ts): when the words give way to bars, that a zoom
 * resting at the threshold doesn't flicker, and how much larger a name is drawn to stay readable.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FAR_NAME_MAX, FAR_STEPS, FAR_WORDS, FAR_WORDS_BACK, isFar, nameStep } from "../src/lib/farDetail";

test("words give way under half size and come back a little above it", () => {
  assert.equal(isFar(0.6, false), false);
  assert.equal(isFar(FAR_WORDS, false), false);
  assert.equal(isFar(0.49, false), true);
  // far already: it stays far through the gap
  assert.equal(isFar(0.53, true), true);
  assert.equal(isFar(FAR_WORDS_BACK, true), false);
});

test("a zoom resting at the threshold doesn't flip the mark back and forth", () => {
  let far = false;
  let flips = 0;
  for (let i = 0; i < 200; i++) {
    const next = isFar(FAR_WORDS + (i % 2 ? 0.02 : -0.02), far);
    if (next !== far) flips++;
    far = next;
  }
  assert.equal(flips, 1);
});

test("a name is drawn larger in a few steps, never smaller than written and never past its cap", () => {
  const seen = new Set<number>();
  let last = Infinity;
  for (let z = 0.02; z <= 1.5; z += 0.005) {
    const k = nameStep(z);
    assert.ok(k >= 1 && k <= FAR_NAME_MAX, `step ${k} at ${z}`);
    assert.ok(k <= last, "it only shrinks as the zoom grows");
    last = k;
    seen.add(k);
  }
  assert.ok(seen.size <= 7, `${seen.size} steps`);
  assert.equal(nameStep(1), 1);
  assert.equal(nameStep(0.05), FAR_NAME_MAX);
  // between the cap and full size a 14 px name stays between 9 and 15 px on screen
  for (let z = 0.25; z < FAR_WORDS; z += 0.01) {
    const px = 14 * nameStep(z) * z;
    assert.ok(px > 9 && px < 15, `${px.toFixed(1)} px at ${z.toFixed(2)}`);
  }
});

test("each step has its number in the styles, set on the names and never on the section", () => {
  const css = readFileSync(new URL("../src/components/far-detail.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const set = (prop: string) => [...css.matchAll(new RegExp(`([^{}]+)\\{\\s*--${prop}:\\s*([\\d.]+);\\s*\\}`, "g"))].map((m) => ({ on: m[1].trim(), k: Number(m[2]) }));
  for (const [prop, wears] of [["far-hk", "> .section-header"], ["far-k", ":is(.table-header, .far-name)"]] as const) {
    const rules = set(prop);
    assert.deepEqual(rules.map((r) => r.k), FAR_STEPS.filter((k) => k !== 1), prop);
    // on the section itself the number would be inherited: every step of a zoom would restyle every card on the grid
    for (const r of rules) assert.equal(r.on, `[data-${prop}="${r.k}"] ${wears}`);
  }
});
