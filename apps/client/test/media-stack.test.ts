/**
 * A picture card's stack, fit and crop (lib/mediaStack.ts; protocol MediaDoc.stack, .stackAt, .fit, .crop).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addToStack,
  applyPatch,
  canStack,
  clampCrop,
  dragCrop,
  MAX_STACK,
  MIN_CROP,
  pictures,
  placePicture,
  setView,
  showPicture,
  stackIndex,
  stepStack,
  takeOut,
  type StackCard,
} from "../src/lib/mediaStack.ts";

const pic = (name: string, more: Partial<StackCard> = {}): StackCard => ({ src: `/files/${name}`, name, w: 400, h: 300, media: "image", ...more });
const names = (c: StackCard) => pictures(c).map((p) => p.name);

test("a picture dropped on another joins its stack, on top, and is the one that shows", () => {
  const a = pic("a");
  const b = pic("b", { fit: "contain", crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 } });
  assert.ok(canStack(b, a));
  const next = applyPatch(a, addToStack(a, b));
  assert.deepEqual(names(next), ["a", "b"]);
  assert.equal(stackIndex(next), 1);
  // the dropped picture keeps its own fit and crop, and its card's size for when it is a card again
  assert.deepEqual(next.stack![0], { src: "/files/b", name: "b", w: 400, h: 300, fit: "contain", crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 } });
  // the target's own picture is untouched
  assert.equal(next.src, "/files/a");
  assert.equal(next.fit, undefined);
});

test("a stack dropped on a stack brings all of its pictures, in order, showing the one it showed", () => {
  const a = applyPatch(pic("a"), addToStack(pic("a"), pic("a2")));
  let b = applyPatch(pic("b"), addToStack(pic("b"), pic("b2")));
  b = applyPatch(b, addToStack(b, pic("b3")));
  b = applyPatch(b, showPicture(b, 1)); // b2 shows
  const next = applyPatch(a, addToStack(a, b));
  assert.deepEqual(names(next), ["a", "a2", "b", "b2", "b3"]);
  assert.equal(pictures(next)[stackIndex(next)].name, "b2");
});

test("only finished pictures stack: no video, note, embed, upload in flight, or a stack past its limit", () => {
  const a = pic("a");
  assert.equal(canStack(pic("v", { media: "video" }), a), false);
  assert.equal(canStack(a, pic("v", { media: "video" })), false);
  assert.equal(canStack(pic("n", { note: { by: "u", byName: "U", at: 1, ms: 1, fileId: "f", mime: "video/webm" } }), a), false);
  assert.equal(canStack(pic("y", { embed: { site: "youtube", id: "x" } }), a), false);
  assert.equal(canStack(pic("up", { src: "blob:http://x/1" }), a), false);
  const big: StackCard = { ...a, stack: Array.from({ length: MAX_STACK - 1 }, (_, i) => ({ src: `/files/s${i}`, name: `s${i}`, w: 1, h: 1 })) };
  assert.equal(canStack(pic("b"), big), false);
});

test("taking a picture out leaves the rest, and the stack's own picture can go too", () => {
  let s = pic("a");
  for (const n of ["b", "c", "d"]) s = applyPatch(s, addToStack(s, pic(n)));
  s = applyPatch(s, showPicture(s, 2)); // c
  const outB = takeOut(s, 1)!;
  assert.equal(outB.out.name, "b");
  const s1 = applyPatch(s, outB.patch);
  assert.deepEqual(names(s1), ["a", "c", "d"]);
  assert.equal(pictures(s1)[stackIndex(s1)].name, "c", "the one showing still shows");

  const own = takeOut(s1, 0)!;
  assert.equal(own.out.name, "a");
  assert.equal(own.out.src, "/files/a");
  const s2 = applyPatch(s1, own.patch);
  assert.deepEqual(names(s2), ["c", "d"]);
  assert.equal(s2.src, "/files/c");

  const last = applyPatch(s2, takeOut(s2, 1)!.patch);
  assert.deepEqual(names(last), ["c"]);
  assert.equal("stack" in last, false, "an emptied stack leaves no trace");
  assert.equal("stackAt" in last, false);
  assert.equal(takeOut(last, 0), null, "a lone picture is already a card");
});

test("the next and the one before go round the stack", () => {
  let s = pic("a");
  for (const n of ["b", "c"]) s = applyPatch(s, addToStack(s, pic(n)));
  s = applyPatch(s, showPicture(s, 0));
  assert.equal(stackIndex(s), 0);
  s = applyPatch(s, stepStack(s, -1));
  assert.equal(stackIndex(s), 2);
  s = applyPatch(s, stepStack(s, 1));
  assert.equal(stackIndex(s), 0);
  assert.equal("stackAt" in s, false, "the first showing is the default, not written");
});

test("fit and crop are each picture's own", () => {
  let s = applyPatch(pic("a"), addToStack(pic("a"), pic("b")));
  s = applyPatch(s, setView(s, 1, { fit: "contain", crop: { x: 0.2, y: 0, w: 0.5, h: 1 } }));
  assert.equal(s.fit, undefined);
  assert.deepEqual(s.stack![0].crop, { x: 0.2, y: 0, w: 0.5, h: 1 });
  s = applyPatch(s, setView(s, 0, { fit: "contain" }));
  assert.equal(s.fit, "contain");
  // back to the defaults: fill, and the whole picture
  s = applyPatch(s, setView(s, 1, { fit: "cover", crop: null }));
  assert.equal(s.stack![0].fit, undefined);
  assert.equal(s.stack![0].crop, undefined);
  s = applyPatch(s, setView(s, 0, { crop: { x: 0, y: 0, w: 1, h: 1 } }));
  assert.equal(s.crop, undefined, "a crop that cuts nothing is no crop");
});

test("a stack read off the board is read as untrusted", () => {
  const bad = { ...pic("a"), stack: [null, 3, { name: "x" }, { src: "blob:x", name: "b" }, { src: "/files/ok", name: "ok", w: -1, crop: { x: "1" } }], stackAt: 99 } as unknown as StackCard;
  const all = pictures(bad);
  assert.deepEqual(all.map((p) => p.name), ["a", "ok"]);
  assert.ok(all[1].w > 0 && all[1].crop === undefined);
  assert.equal(stackIndex(bad), 1, "an index past the end shows the last");
});

test("a crop stays inside the picture and is never cut to nothing", () => {
  assert.deepEqual(clampCrop({ x: -0.2, y: 0.9, w: 0.5, h: 0.5 }), { x: 0, y: 0.5, w: 0.5, h: 0.5 });
  const c = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 };
  assert.deepEqual(dragCrop(c, "move", 0.5, 0.5), { x: 0.6, y: 0.6, w: 0.4, h: 0.4 }, "moved, it keeps its size against the edge");
  assert.deepEqual(dragCrop(c, "se", 0.1, 0.2), { x: 0.2, y: 0.2, w: 0.5, h: 0.6 });
  const nw = dragCrop(c, "nw", 0.9, 0.9);
  assert.equal(nw.w, MIN_CROP);
  assert.ok(Math.abs(nw.x + nw.w - 0.6) < 1e-9, "the opposite corner holds still");
  assert.deepEqual(dragCrop(c, "w", -1, 0), { x: 0, y: 0.2, w: 0.6, h: 0.4 });
});

test("a crop fills the frame (cover) or shows whole in it (contain), in the picture's own proportions", () => {
  // a 2:1 picture in a 1:1 frame, no crop: cover cuts the sides, contain bands top and bottom
  const cover = placePicture({ w: 100, h: 100 }, { w: 200, h: 100 }, undefined, "cover");
  assert.deepEqual(cover.image, { left: -0, top: -0, width: 200, height: 100 });
  assert.deepEqual(cover.clip, { left: -50, top: 0, width: 200, height: 100 });
  const contain = placePicture({ w: 100, h: 100 }, { w: 200, h: 100 }, undefined, "contain");
  assert.deepEqual(contain.clip, { left: 0, top: 25, width: 100, height: 50 });
  // the right half of a 2:1 picture, cropped, fills a 1:1 frame exactly
  const half = placePicture({ w: 100, h: 100 }, { w: 200, h: 100 }, { x: 0.5, y: 0, w: 0.5, h: 1 }, "cover");
  assert.deepEqual(half.clip, { left: 0, top: 0, width: 100, height: 100 });
  assert.deepEqual(half.image, { left: -100, top: -0, width: 200, height: 100 });
  // proportions unknown: the frame's are assumed, so it fills without stretching
  const plain = placePicture({ w: 300, h: 200 }, null, undefined, undefined);
  assert.deepEqual(plain.clip, { left: 0, top: 0, width: 300, height: 200 });
});

test("a pile is physical: each picture has a small tilt of its own, and the ones under the top are the next round the stack", async () => {
  const { STACK_TILTS, stackTilt, pileUnder } = await import("../src/lib/mediaStack");
  for (let i = 0; i < 12; i++) {
    assert.ok(Math.abs(stackTilt(i)) <= 4 && Math.abs(stackTilt(i)) >= 1, `picture ${i} lies at a small tilt`);
    assert.notEqual(stackTilt(i), stackTilt(i + 1), "two neighbours never lie alike");
    assert.equal(stackTilt(i), stackTilt(i + STACK_TILTS.length), "a picture keeps its tilt");
  }
  assert.deepEqual(pileUnder(2, 0), [1]);
  assert.deepEqual(pileUnder(5, 3), [4, 0, 1], "three at most, the nearest first, round the stack");
  assert.deepEqual(pileUnder(1, 0), []);
});
