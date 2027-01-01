/** What the drawing editor does to shapes (vector/edit.ts), and how words break into lines (vector/text.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { vectorPlaces, type VectorNode } from "@foundation/protocol";
import { alignTo, copyOf, group, moveBy, ownBox, pickOf, reorder, resizeAll, resizeTo, snapOf, topmost, turnBy, ungroup, unionOf } from "../src/vector/edit";
import { breakLines, layText, retype } from "../src/vector/text";

const box = (id: string, x: number, y: number, more: Partial<VectorNode> = {}): VectorNode => ({ id, type: "rect", at: 0, x, y, w: 10, h: 10, ...more });
const after = (was: VectorNode[], put: VectorNode[], drop: string[] = []) => {
  const by = new Map(was.map((n) => [n.id, n]));
  for (const n of put) by.set(n.id, n);
  for (const d of drop) by.delete(d);
  return [...by.values()];
};
const where = (nodes: VectorNode[], id: string) => {
  const b = vectorPlaces(nodes).get(id)!.box;
  return [b.x, b.y, b.w, b.h].map((v) => Math.round(v * 100) / 100);
};

test("grouping and ungrouping move nothing", () => {
  const was = [box("a", 10, 20), box("b", 50, 60, { at: 1, m: [0, 1, -1, 0] }), box("c", 0, 0, { at: 2 })];
  const g = group(was, ["a", "b"], "g")!;
  const one = after(was, g.put);
  for (const id of ["a", "b", "c"]) assert.deepEqual(where(one, id), where(was, id));
  assert.equal(pickOf(one, "a", undefined), "g");
  assert.equal(pickOf(one, "a", "g"), "a");
  assert.deepEqual(topmost(one, ["g", "a"]).map((n) => n.id), ["g"]);
  const u = ungroup(one, ["g"]);
  const two = after(one, u.put, u.drop);
  assert.ok(!two.some((n) => n.id === "g"));
  for (const id of ["a", "b", "c"]) assert.deepEqual(where(two, id), where(was, id));
});

test("a shape in a turned group moves the way the pointer goes", () => {
  const was = [box("g", 100, 100, { type: "group", m: [0, 1, -1, 0] }), box("a", 0, 0, { in: "g" })];
  const [x, y] = where(was, "a") as [number, number];
  assert.deepEqual(where(after(was, moveBy(was, ["a"], 7, 3)), "a").slice(0, 2), [x + 7, y + 3]);
});

test("a resize keeps the far edge where it was, for one shape, a group and several", () => {
  const was = [box("a", 10, 10), box("b", 30, 30)];
  assert.deepEqual(where(after(was, resizeTo(was, was[0]!, { x: -10, y: 0, w: 20, h: 10 })), "a"), [0, 10, 20, 10]);
  const all = unionOf([{ x: 10, y: 10, w: 10, h: 10 }, { x: 30, y: 30, w: 10, h: 10 }])!;
  const both = after(was, resizeAll(was, ["a", "b"], all, { ...all, w: 60, h: 60 }));
  assert.deepEqual([where(both, "a"), where(both, "b")], [[10, 10, 20, 20], [50, 50, 20, 20]]);
  const g = after(was, group(was, ["a", "b"], "g")!.put);
  const node = g.find((n) => n.id === "g")!;
  const big = after(g, resizeTo(g, node, { ...ownBox(g, node), w: 60, h: 60 }));
  assert.deepEqual([where(big, "a"), where(big, "b")], [[10, 10, 20, 20], [50, 50, 20, 20]]);
});

test("a turn goes about its middle, and four quarter turns come home", () => {
  let nodes = [box("a", 10, 10, { w: 20 })];
  for (let i = 0; i < 4; i++) nodes = after(nodes, turnBy(nodes, ["a"], Math.PI / 2, [20, 15]));
  assert.deepEqual(where(nodes, "a"), [10, 10, 20, 10]);
});

test("line up, order, copy and snap", () => {
  const was = [box("a", 0, 0), box("b", 50, 5, { at: 1 }), box("c", 90, 9, { at: 2 })];
  const right = after(was, alignTo(was, ["a", "b", "c"], "right", { w: 200, h: 200 }));
  assert.deepEqual(["a", "b", "c"].map((id) => where(right, id)[0]), [90, 90, 90]);
  assert.equal(where(after(was, alignTo(was, ["a"], "right", { w: 200, h: 200 })), "a")[0], 190);
  const order = (n: VectorNode[]) => [...n].sort((x, y) => x.at - y.at).map((x) => x.id).join("");
  assert.equal(order(after(was, reorder(was, ["a"], "front"))), "bca");
  assert.equal(order(after(was, reorder(was, ["a"], "forward"))), "bac");
  assert.equal(order(after(was, reorder(was, ["c"], "back"))), "cab");
  assert.deepEqual(reorder(was, ["c"], "front"), []);
  let n = 0;
  const twin = copyOf(was, ["a"], () => `n${n++}`, 12);
  assert.deepEqual([twin.ids, twin.put.length, twin.put[0]!.x], [["n0"], 1, 12]);
  assert.deepEqual(snapOf({ x: 48, y: 100, w: 10, h: 10 }, [{ x: 50, y: 0, w: 10, h: 10 }], 5).dx, 2);
  assert.equal(snapOf({ x: 70, y: 100, w: 10, h: 10 }, [{ x: 50, y: 0, w: 10, h: 10 }], 5).lines.length, 0);
});

test("words wrap at the width, keep an import's own breaks until they are retyped, and carry their styles", () => {
  const each = (s: string) => s.length * 10;
  const t = { chars: "one two three", size: 10, wrap: true };
  const lines = (x: Parameters<typeof breakLines>[0], w: number) => breakLines(x, w, each).map(([a, b]) => x.chars.slice(a, b).trim());
  assert.deepEqual(lines(t, 80), ["one two", "three"]);
  assert.deepEqual(lines({ ...t, breaks: [4] }, 80), ["one", "two three"]);
  assert.equal(retype({ ...t, breaks: [4] }, "one two").breaks, undefined);
  assert.deepEqual(lines({ chars: "a\n\nb", size: 10 }, 1), ["a", "", "b"]);
  const laid = layText({ chars: "one two", size: 10, runs: [{ n: 4 }, { n: 3, weight: 700 }] }, 200, 20, each);
  assert.deepEqual(laid[0]!.runs.map((x) => [x.chars, x.style?.weight]), [["one ", undefined], ["two", 700]]);
});
