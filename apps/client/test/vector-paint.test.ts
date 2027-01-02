/**
 * Paint in a drawing (protocol paint.ts, vector/paint/), and what an ask of the image model is about (vector/ai/): the
 * parts that need no screen. What the brushes look like and the presses are e2e/vector-paint.spec.ts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { packStroke, paintSizeFor, paintStrokeFrom, PAINT_AREA_MAX, PAINT_SIDE_MAX, readStroke, scaleVector, strokesOf, vectorNodeFrom, vectorNodesFrom, vectorPlaces, vectorTree, vectorWithin, type PaintPoint, type VectorNode } from "@foundation/protocol";
import { chance, thinned } from "../src/vector/paint/brush";
import { brushSetFrom, widthOf, WIDTHS, withWidth } from "../src/vector/paint/settings";
import { foundAt, inRing } from "../src/vector/ai/area";
import { groupFor, layerFor, onSheet, type Subject } from "../src/vector/ai/place";
import { copyOf, moveBy, placeIn } from "../src/vector/edit";

const rect = (id: string, more: Partial<VectorNode> = {}): VectorNode => ({ id, type: "rect", at: 0, x: 0, y: 0, w: 10, h: 10, fills: [{ kind: "solid", color: "#325bb4" }], ...more });
const layer = (id: string, more: Partial<VectorNode> = {}): VectorNode => ({ id, type: "paint", at: 5, x: 0, y: 0, w: 100, h: 50, paint: { w: 2000, h: 1000 }, ...more });
const stroke = (id: string, on: string, at: number): VectorNode => ({ id, type: "stroke", in: on, at, x: 0, y: 0, w: 0, h: 0, ink: { brush: "ink", size: 20, color: "#201e19", pts: packStroke([[10, 10, 1], [60, 30, 0.5]]) } });

test("a stroke goes out and comes back where it was, to a quarter of a pixel", () => {
  const pts: PaintPoint[] = [[12.34, -5.5, 0.333], [1999.9, 1000, 1], [0, 0, 0]];
  const back = readStroke(packStroke(pts));
  assert.equal(back.length, 3);
  back.forEach((p, i) => {
    assert.ok(Math.abs(p[0] - pts[i]![0]) <= 0.126 && Math.abs(p[1] - pts[i]![1]) <= 0.126 && Math.abs(p[2] - pts[i]![2]) <= 0.006, `${p}`);
  });
});

test("a stroke and a layer are read as untrusted, and a picture on a layer is a file of ours", () => {
  const ok = stroke("s", "p", 1);
  assert.deepEqual(vectorNodeFrom({ ...ok, ink: { ...ok.ink, onload: "x" }, fills: [{ kind: "solid", color: "#ffffff" }] }), ok);
  for (const ink of [null, {}, { ...ok.ink, pts: "1 2 url(#x)" }, { ...ok.ink, brush: "toString" }, { ...ok.ink, size: 1e9 }, { ...ok.ink, color: "red" }, { ...ok.ink, pts: "1".repeat(70_000) }]) assert.equal(paintStrokeFrom(ink), null);
  for (const paint of [undefined, { w: 0, h: 10 }, { w: 1.5, h: 10 }, { w: PAINT_SIDE_MAX + 1, h: 1 }, { w: 4096, h: 4096 }]) assert.equal(vectorNodeFrom({ ...layer("p"), paint }), null);
  assert.equal(vectorNodeFrom({ ...layer("p"), fills: [{ kind: "image", src: "https://elsewhere.example/x.png", fit: "cover" }] })?.fills, undefined);
  assert.equal(vectorNodesFrom([layer("p"), ok, { ...ok, id: "t", ink: 3 }]).length, 2);
});

test("a layer is as fine as it may be, and never more than it may", () => {
  for (const [w, h] of [[640, 400], [10, 9000], [5000, 5000], [1, 1], [0.5, 300]] as const) {
    const s = paintSizeFor(w, h);
    assert.ok(s.w >= 1 && s.h >= 1 && s.w <= PAINT_SIDE_MAX && s.h <= PAINT_SIDE_MAX && s.w * s.h <= PAINT_AREA_MAX, `${w}x${h}`);
  }
  assert.deepEqual(paintSizeFor(640, 400), { w: 2048, h: 1280 });
});

test("strokes are their layer's: not in the list, carried and dropped with it, and untouched when it is moved or made larger", () => {
  const nodes = [rect("a"), layer("p"), stroke("s2", "p", 2), stroke("s1", "p", 1), stroke("lost", "gone", 1)];
  assert.deepEqual(vectorTree(nodes).map((b) => [b.node.id, b.kids.length]), [["a", 0], ["p", 0]]);
  assert.deepEqual(strokesOf(nodes, "p").map((s) => s.id), ["s1", "s2"]);
  assert.deepEqual([...vectorWithin(nodes, ["p"])].sort(), ["p", "s1", "s2"]);
  assert.ok(!vectorPlaces(nodes).has("s1"));
  assert.deepEqual(moveBy(nodes, ["p"], 5, 5).map((n) => n.id), ["p"]);
  assert.deepEqual(scaleVector(nodes, "p", 2, 2).map((n) => [n.id, n.w, n.paint!.w]), [["p", 200, 2000]], "stretched, not painted again");
  let n = 0;
  const twin = copyOf(nodes, ["p"], () => `new${n++}`, 0);
  assert.equal(twin.put.length, 3);
  assert.equal(strokesOf(twin.put, twin.ids[0]!).length, 2, "a copy has strokes of its own");
});

test("a line keeps its bends, its ends and where it was pressed harder, in far fewer points", () => {
  const wave: PaintPoint[] = Array.from({ length: 400 }, (_, i) => [i, Math.sin(i / 30) * 40, 0.5 + 0.5 * Math.sin(i / 50)]);
  const thin = thinned(wave);
  assert.ok(thin.length < 120, `${thin.length} points`);
  assert.deepEqual([thin[0], thin.at(-1)], [wave[0], wave.at(-1)]);
  for (const p of wave) {
    const i = thin.findIndex((t) => t[0] >= p[0]);
    const [a, b] = [thin[Math.max(0, i - 1)]!, thin[i]!];
    const t = b[0] === a[0] ? 0 : (p[0] - a[0]) / (b[0] - a[0]);
    assert.ok(Math.abs(a[1] + (b[1] - a[1]) * t - p[1]) < 1.2);
  }
  const [x, y] = [chance("stroke"), chance("stroke")];
  assert.deepEqual([x(), x(), x()], [y(), y(), y()], "chance is the stroke's own");
});

test("a brush set kept badly, or by someone else, is a brush all the same", () => {
  const plain = brushSetFrom(null);
  assert.deepEqual(brushSetFrom({ brush: "constructor", color: "javascript:", of: { ink: { size: "9", a: 7 } }, rub: -1 }), plain);
  assert.equal(widthOf({ ...plain, ...withWidth(plain, false, 99) }, false), WIDTHS[1]);
  assert.equal(widthOf({ ...plain, ...withWidth(plain, true, 0.2) }, true), 0.2);
  assert.equal(widthOf({ ...plain, ...withWidth(plain, true, 0.2) }, false), widthOf(plain, false), "the rubber's width is its own");
});

test("a row let go of goes there, stays where it is on the sheet, and never goes into itself", () => {
  const nodes = [rect("a", { at: 0 }), rect("b", { at: 1 }), rect("g", { type: "group", at: 2, x: 50, y: 20 }), rect("k", { in: "g", at: 0, x: 3, y: 4 }), rect("c", { at: 3, x: 70, y: 70 })];
  const after = (put: VectorNode[]) => nodes.map((n) => put.find((p) => p.id === n.id) ?? n);
  const order = (l: VectorNode[]) => vectorTree(l).map((b) => b.node.id).join("");
  assert.equal(order(after(placeIn(nodes, ["a"], { by: "b", way: "front" }))), "bagc");
  assert.equal(order(after(placeIn(nodes, ["c"], { by: "a", way: "behind" }))), "cabg");
  const inside = after(placeIn(nodes, ["c"], { by: "g", way: "in" }));
  assert.deepEqual(vectorTree(inside).find((b) => b.node.id === "g")!.kids.map((b) => b.node.id), ["k", "c"]);
  assert.deepEqual(vectorPlaces(inside).get("c")!.box, vectorPlaces(nodes).get("c")!.box);
  assert.deepEqual(placeIn(nodes, ["g"], { by: "k", way: "front" }), []);
});

test("the thing under a press is the smallest there, and what is found lies on the sheet where it was in the picture", () => {
  const box = (x: number, y: number, w: number): Array<[number, number]> => [[x, y], [x + w, y], [x + w, y + w], [x, y + w]];
  assert.ok(inRing(box(0, 0, 10), [5, 5]) && !inRing(box(0, 0, 10), [15, 5]));
  assert.equal(foundAt([{ name: "table", pts: box(0, 0, 100) }, { name: "cup", pts: box(40, 40, 10) }], [45, 45])?.name, "cup");
  const s: Subject = { ids: [], name: "", box: { x: 100, y: 0, w: 200, h: 100 }, nodes: [] };
  const [a, b] = onSheet(s, { ratio: "1:1", w: 1000, h: 1000, at: { x: 0, y: 250, w: 1000, h: 500 } }, [{ name: "cup", box: { x: 0.5, y: 0.5, w: 0.1, h: 0.1 } }, { name: "cup", box: { x: 0, y: 0.25, w: 0.1, h: 0.1 } }]);
  assert.deepEqual([a!.name, a!.pts[0], b!.name, b!.pts[0]], ["cup", [200, 50], "cup 2", [100, 0]]);
});

test("a change stands in front of what it was made from, in what holds that; a split hides what it was made from and loses nothing", () => {
  const nodes = [rect("f", { type: "frame", at: 0, x: 10, y: 10, w: 100, h: 100 }), rect("pic", { in: "f", at: 0, x: 5, y: 5, w: 50, h: 50 }), rect("over", { in: "f", at: 1 })];
  const n = layerFor(nodes, ["pic"], { x: 20, y: 30, w: 8, h: 8 }, "/files/f_1", "Evening", "new");
  assert.equal(n.in, "f");
  assert.ok(n.at > 0 && n.at < 1, "under what was over it");
  assert.deepEqual([n.x, n.y], [10, 20]);
  let i = 0;
  const g = groupFor(nodes, ["pic"], { x: 15, y: 15, w: 50, h: 50 }, [{ src: "/files/f_1", box: { x: 15, y: 15, w: 50, h: 50 }, name: "Background" }, { src: "/files/f_2", box: { x: 20, y: 20, w: 5, h: 5 }, name: "Layer 1" }], "In layers", () => `n${i++}`);
  const after = [...nodes.map((k) => g.put.find((p) => p.id === k.id) ?? k), ...g.put.filter((p) => !nodes.some((k) => k.id === p.id))];
  assert.deepEqual(g.hid, ["pic"]);
  assert.equal(after.find((k) => k.id === "pic")!.hidden, true);
  const places = vectorPlaces(after);
  assert.deepEqual(places.get(after.find((k) => k.name === "Layer 1")!.id)!.box, { x: 20, y: 20, w: 5, h: 5 });
  assert.equal(vectorNodesFrom(after).length, after.length, "every layer is one the board keeps");
});
