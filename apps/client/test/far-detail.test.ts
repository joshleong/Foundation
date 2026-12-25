/**
 * What a section draws when it is too small to read (lib/farDetail.ts): when the words give way to bars, that a zoom
 * resting at the threshold doesn't flicker, and how much larger a name is drawn to stay readable.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { publishCamera } from "../src/state/camera";

// the page's observer, answered by hand: `see(el, on)` says a section came onto the screen or left it
let tell: (list: { target: unknown; isIntersecting: boolean }[]) => void = () => {};
(globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
  constructor(fn: typeof tell) { tell = fn; }
  observe() {}
  unobserve() {}
};
const see = (el: unknown, on: boolean) => tell([{ target: el, isIntersecting: on }]);
let reduced = false;
(globalThis as { matchMedia?: unknown }).matchMedia = () => ({ matches: reduced });

const { FAR_NAME_MAX, FAR_WORDS, FAR_WORDS_BACK, NAME_STEPS, TURN_IN_MS, TURN_OUT_MS, farFit, isFar, nameScale, nameStep, watchFar } = await import("../src/lib/farDetail");

/** a section's card as the module writes it: its marks, and every change to them */
function card() {
  const marks = new Map<string, string>();
  const log: string[] = [];
  return {
    marks,
    log,
    style: { setProperty() {}, removeProperty() {} },
    setAttribute(k: string, v: string) { if (marks.get(k) !== v) log.push(`${k}=${v}`); marks.set(k, v); },
    removeAttribute(k: string) { if (marks.delete(k)) log.push(`-${k}`); },
  };
}
const zoom = (s: number) => publishCamera(0, 0, s, null);
/** a section on the screen at full size */
function watched(on = true) {
  zoom(1);
  const el = card();
  const off = watchFar("s", el as unknown as HTMLElement, 1);
  see(el, on);
  return { el, off };
}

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

test("a name is drawn larger in small steps, never smaller than written and never past its cap", () => {
  let last = Infinity;
  for (let z = 0.02; z <= 1.5; z += 0.005) {
    const n = nameStep(z);
    assert.ok(n >= 0 && n <= NAME_STEPS, `step ${n} at ${z}`);
    assert.ok(n <= last, "it only shrinks as the zoom grows");
    last = n;
  }
  assert.equal(nameStep(1), 0);
  assert.equal(nameScale(0), 1);
  assert.equal(nameScale(nameStep(0.05)), FAR_NAME_MAX);
  // between the cap and full size a 14 px name holds its size on screen, within 7 %
  for (let z = 0.22; z < FAR_WORDS; z += 0.005) {
    const px = 14 * nameScale(nameStep(z)) * z;
    assert.ok(Math.abs(px / (14 * 0.86) - 1) < 0.07, `${px.toFixed(1)} px at ${z.toFixed(3)}`);
  }
});

test("the styles have the numbers the module counts on: every step, and how long the words take to go and come", () => {
  const css = readFileSync(new URL("../src/components/far-detail.css", import.meta.url), "utf8");
  for (let n = 1; n <= NAME_STEPS; n++) {
    assert.match(css, new RegExp(`\\[data-far-hk="${n}"\\] > \\.section-header > \\.section-name \\{ --far-hk: ${nameScale(n)}; \\}`), `section names, step ${n}`);
    assert.match(css, new RegExp(`\\[data-far-k="${n}"\\] \\.table-header\\[data-far-name\\]::after \\{ --far-k: ${nameScale(n)}; \\}`), `cards' names, step ${n}`);
  }
  const tokens = readFileSync(new URL("../../../packages/ui/src/tokens.css", import.meta.url), "utf8");
  assert.match(tokens, new RegExp(`--dur-press: ${TURN_OUT_MS}ms`));
  assert.match(tokens, new RegExp(`--dur-quick: ${TURN_IN_MS}ms`));
});

test("across the threshold the words go, the look changes while nothing shows, and the bars come", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { el, off } = watched();
  zoom(0.45);
  assert.equal(el.marks.get("data-far-turn"), "out");
  assert.equal(el.marks.has("data-far"), false, "still its words while they go");
  t.mock.timers.tick(TURN_OUT_MS);
  assert.equal(el.marks.get("data-far"), "1");
  assert.equal(el.marks.get("data-far-turn"), "in");
  t.mock.timers.tick(TURN_IN_MS);
  assert.equal(el.marks.has("data-far-turn"), false, "at rest it carries no trace of the change");
  // and back
  zoom(0.7);
  assert.equal(el.marks.get("data-far-turn"), "out");
  assert.equal(el.marks.get("data-far"), "1");
  t.mock.timers.tick(TURN_OUT_MS); t.mock.timers.tick(TURN_IN_MS);
  assert.deepEqual([...el.marks.keys()], []);
  off();
});

test("a change of mind on the way fades back from where it is: the look never changes", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { el, off } = watched();
  zoom(0.45);
  t.mock.timers.tick(TURN_OUT_MS / 2);
  zoom(0.7);
  assert.equal(el.marks.get("data-far-turn"), "in");
  t.mock.timers.tick(TURN_OUT_MS); t.mock.timers.tick(TURN_IN_MS);
  assert.equal(el.log.includes("data-far=1"), false);
  assert.equal(el.marks.has("data-far-turn"), false);
  // asked again and again it ends as the zoom ends
  for (const s of [0.45, 0.7, 0.45, 0.7, 0.45]) { zoom(s); t.mock.timers.tick(30); }
  t.mock.timers.tick(TURN_OUT_MS); t.mock.timers.tick(TURN_IN_MS);
  assert.equal(el.marks.get("data-far"), "1");
  assert.equal(el.marks.has("data-far-turn"), false);
  off();
});

test("a zoom shaking at the threshold turns once", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { el, off } = watched();
  for (let i = 0; i < 100; i++) { zoom(FAR_WORDS + (i % 2 ? 0.02 : -0.02)); t.mock.timers.tick(16); }
  assert.equal(el.log.filter((x) => x === "data-far-turn=out").length, 1);
  assert.equal(el.log.filter((x) => x === "data-far=1").length, 1);
  off();
});

test("with less motion asked for it changes at once, with no fade", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  reduced = true;
  const { el, off } = watched();
  zoom(0.45);
  assert.equal(el.marks.get("data-far"), "1");
  zoom(0.7);
  assert.equal(el.marks.has("data-far"), false);
  assert.equal(el.log.some((x) => x.startsWith("data-far-turn")), false);
  reduced = false;
  off();
});

test("a section off the screen does nothing while the camera moves, is right as it comes in, and is marked at rest", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { el, off } = watched(false);
  for (let s = 0.9; s > 0.2; s -= 0.05) { zoom(s); t.mock.timers.tick(16); }
  assert.deepEqual(el.log, []);
  see(el, true);
  assert.equal(el.marks.get("data-far"), "1");
  assert.equal(el.marks.has("data-far-turn"), false, "it arrives as it should be: nothing to watch change");
  see(el, false);
  zoom(0.9);
  assert.equal(el.marks.get("data-far"), "1");
  t.mock.timers.tick(1000);
  assert.equal(el.marks.has("data-far"), false, "the zoom rested: it is marked too");
  off();
});

test("the section's own fit turns it as the zoom does, and taking it away leaves nothing behind", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { el, off } = watched();
  farFit("s", 0.4);
  assert.equal(el.marks.get("data-far-turn"), "out");
  assert.equal(el.marks.has("data-far-head"), false, "its own name goes by the camera alone");
  off();
  t.mock.timers.tick(1000);
  assert.deepEqual([...el.marks.keys()], []);
});
