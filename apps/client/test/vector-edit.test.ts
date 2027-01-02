/** What the drawing editor does to shapes (vector/edit.ts), and how words break into lines (vector/text.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { vectorPlaces, type VectorNode, type VectorText } from "@foundation/protocol";
import { alignTo, angleOf, colorsOf, copyOf, flip, group, moveBy, ownBox, pickOf, recolor, reorder, resizeAll, resizeTo, snapOf, topmost, turnBy, ungroup, unionOf } from "../src/vector/edit";
import { readHex, readNumber, toHex, toHsv } from "../src/vector/read";
import { alongOf, breakLines, caretAt, dress, fontsOf, indexAt, layText, lookOf, refit, refont, retype, textOf, wordAt } from "../src/vector/text";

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

const each = (s: string, t: VectorText) => s.length * t.size;
const words = (chars: string, more: Partial<VectorText> = {}): VectorText => ({ chars, size: 10, line: 12, ...more });
const lines = (t: VectorText, w: number) => breakLines(t, w, each).map(([a, b]) => t.chars.slice(a, b).trim());
const box10 = (text: VectorText, more: Partial<VectorNode> = {}): VectorNode => ({ id: "t", type: "text", at: 0, x: 100, y: 100, w: 200, h: 72, text, ...more });
/** where the first line's words start, in the drawing */
const stands = (n: VectorNode) => {
  const l = layText(n.text!, n.w, n.h, each)[0]!;
  return [n.x + alongOf(n.text!, l, l.from, n.w, each), n.y + l.y].map((v) => Math.round(v * 100) / 100);
};

test("words wrap at the width, and carry their styles", () => {
  const t = words("one two three", { wrap: true });
  assert.deepEqual(lines(t, 80), ["one two", "three"]);
  assert.deepEqual(lines({ ...t, breaks: [4] }, 80), ["one", "two three"]);
  assert.deepEqual(lines({ ...t, breaks: [] }, 80), ["one two three"], "an import that stood on one line stays on it");
  assert.deepEqual(lines(words("a\n\nb"), 1), ["a", "", "b"]);
  const laid = layText(words("one two", { runs: [{ n: 4 }, { n: 3, weight: 700 }] }), 200, 20, each);
  assert.deepEqual(laid[0]!.runs.map((x) => [x.chars, x.style?.weight]), [["one ", undefined], ["two", 700]]);
  // a larger stretch is measured at its own size, and makes its own line taller when the text names no height
  assert.deepEqual(lines(words("one two", { wrap: true, runs: [{ n: 4 }, { n: 3, size: 20 }] }), 80), ["one", "two"]);
  assert.deepEqual(layText({ chars: "a\nb", size: 10, runs: [{ n: 2 }, { n: 1, size: 20 }] }, 99, 99, each).map((l) => Math.round(l.h * 10)), [121, 242]);
  // the space a line broke at moves nothing
  assert.equal(alongOf({ ...t, align: "right" }, layText({ ...t, align: "right" }, 80, 24, each)[0]!, 7, 80, each), 80);
});

test("a letter typed keeps every stretch's look, and breaks again only the paragraph it is in", () => {
  const t = words("Rated 4000 kg", { runs: [{ n: 6 }, { n: 4, weight: 700, color: "#c8452f" }] });
  assert.deepEqual(retype(t, "Rated 40000 kg", { caret: 11 }).runs, [{ n: 6 }, { n: 5, weight: 700, color: "#c8452f" }], "it wears what the letter before it does");
  assert.deepEqual(retype(t, "Max Rated 4000 kg", { caret: 4 }).runs, [{ n: 10 }, { n: 4, weight: 700, color: "#c8452f" }]);
  assert.deepEqual(retype(t, "Rated kg", { caret: 6 }).runs, undefined);
  assert.deepEqual(retype(t, "Rated 4000! kg", { caret: 11, look: { weight: 400 } }).runs, [{ n: 6 }, { n: 4, weight: 700, color: "#c8452f" }, { n: 1, color: "#c8452f" }], "unless it is told to wear another");
  const two = words("one two\nthree four", { wrap: true, breaks: [4, 14] });
  const now = retype(two, "one two\nthree fours", { caret: 19, w: 300, measure: each });
  assert.deepEqual(lines(now, 300), ["one", "two", "three fours"]);
  assert.deepEqual(lines(retype(two, "ones two\nthree four", { caret: 4, w: 300, measure: each }), 300), ["ones two", "three", "four"]);
});

test("a look is put on some of the letters, or on all of them", () => {
  const t = words("Rated 4000 kg", { runs: [{ n: 6 }, { n: 4, weight: 700, color: "#c8452f" }] });
  assert.deepEqual(dress(t, 0, 5, { italic: true }, 0).runs, [{ n: 5, italic: true }, { n: 1 }, { n: 4, weight: 700, color: "#c8452f" }]);
  assert.deepEqual(dress(t, 0, 13, { weight: 500 }, 0), { ...t, weight: 500, runs: [{ n: 6 }, { n: 4, color: "#c8452f" }] }, "the colour stays when the weight is made one");
  const big = dress(t, 0, 13, { size: 20 }, 0);
  assert.deepEqual([big.size, big.line], [20, 24]);
  const { look, mixed } = lookOf(t);
  assert.deepEqual([look.weight, [...mixed].sort()], [400, ["color", "weight"]]);
  assert.equal(lookOf(t, 6, 10).mixed.size, 0);
  assert.equal(lookOf(t, 10, 10).look.weight, 700, "a caret writes as the letter before it");
});

test("words stay where they stand while they are typed, however they are set", () => {
  // the button: words in the middle of a box that keeps its height
  const button = box10(words("Start lift", { align: "center", valign: "middle", wrap: true }));
  assert.equal(textOf(button, each).fixed, true, "an older drawing's box is told by its height");
  const typed = refit(button, { ...textOf(button, each), chars: "Start lifts" }, each);
  assert.deepEqual([typed.x, typed.y, typed.w, typed.h], [100, 100, 200, 72]);
  assert.equal(stands(typed)[1], stands(button)[1]);
  assert.equal(stands(typed)[0], stands(button)[0]! - 5);
  // a box as wide as its words grows away from the side they stand on
  for (const [align, still] of [[undefined, 0], ["center", 0.5], ["right", 1]] as const) {
    const n = box10(words("abcd", { align }), { w: 40, h: 12 });
    const after = refit(n, { ...n.text!, chars: "abcdef" }, each);
    assert.deepEqual([after.w, after.x + after.w * still], [60, 100 + 40 * still]);
  }
  // turned a quarter, it grows along its own line
  const turned = box10(words("ab", { align: "right" }), { w: 20, h: 12, m: [0, 1, -1, 0] });
  assert.deepEqual((({ x, y }) => [x, y])(refit(turned, { ...turned.text!, chars: "abc" }, each)), [100, 90]);
  // as tall as its lines, or not
  const para = box10(words("one two", { wrap: true, fixed: false }), { w: 80, h: 12 });
  assert.equal(refit(para, { ...para.text!, chars: "one two three" }, each).h, 24);
  assert.equal(textOf(para, each).fixed, false);
});

test("the caret goes to the letter nearest, by line, and never into the middle of one", () => {
  const t = words("one two three", { wrap: true, align: "center" });
  const laid = layText(t, 80, 24, each);
  assert.deepEqual([caretAt(t, laid, 0, 80, each), caretAt(t, laid, 8, 80, each)], [{ line: 0, x: 5 }, { line: 1, x: 15 }]);
  assert.equal(indexAt(t, laid, 26, 3, 80, each), 2);
  assert.equal(indexAt(t, laid, 200, 3, 80, each), 7, "past the end of a line is its end, not the next one's start");
  assert.equal(indexAt(t, laid, 0, 99, 80, each), 8);
  const face = words("a👍🏽b");
  assert.equal(indexAt(face, layText(face, 99, 12, each), 22, 5, 99, each), 1);
  assert.deepEqual([wordAt("one two", 5), wordAt("one two", 7), wordAt("", 0)], [[4, 7], [4, 7], [0, 0]]);
});

test("words pulled by a side are as tall as their lines; pulled down, they keep the height they are given", () => {
  const n = { ...box10({ chars: "one two three four five six", size: 10, wrap: true, fixed: false }), w: 400, h: 12.1 };
  const narrow = resizeTo([n], n, { x: 0, y: 0, w: 60, h: 12.1 })[0]!;
  assert.ok(narrow.h > 12.1 && narrow.text!.fixed === false);
  const tall = resizeTo([n], n, { x: 0, y: 0, w: 400, h: 90 })[0]!;
  assert.deepEqual([tall.h, tall.text!.fixed], [90, true]);
});

test("a flip turns a shape over where it stands, and twice is nothing", () => {
  const was = [box("a", 10, 20, { w: 30 }), box("b", 100, 40, { at: 1, m: [0, 1, -1, 0] }), box("g", 50, 50, { type: "group", m: [0, 1, -1, 0] }), box("c", 5, 5, { in: "g" })];
  for (const way of ["across", "down"] as const)
    for (const id of ["a", "b", "c"]) {
      const once = after(was, flip(was, [id], way));
      assert.deepEqual(where(once, id), where(was, id));
      assert.notDeepEqual(once.find((n) => n.id === id)!.m, was.find((n) => n.id === id)!.m);
      assert.deepEqual(where(after(once, flip(once, [id], way)), id), where(was, id));
    }
  const both = after(was, flip(was, ["a", "b"], "across"));
  assert.deepEqual([where(both, "a")[0], where(both, "b")[0]], [90 + 10 - 30, 10], "two together change places");
  // a shape turned 30° and flipped still says 30°
  const c = Math.cos(Math.PI / 6);
  assert.equal(angleOf(box("t", 0, 0, { m: [c, 0.5, -0.5, c] })), 30);
  assert.equal(angleOf(box("t", 0, 0, { m: [-c, -0.5, -0.5, c] })), 30);
  assert.equal(angleOf(box("t", 0, 0, { m: [-1, 0, 0, 1] })), 0);
});

test("a colour is changed wherever it is worn, and shapes without it are left as they are", () => {
  const red = "#c8452f";
  const list = [
    box("fill", 0, 0, { fills: [{ kind: "solid", color: red, a: 0.5 }] }),
    box("line", 0, 0, { stroke: { w: 2, paints: [{ kind: "linear", stops: [{ at: 0, color: red }, { at: 1, color: "#ffffff" }] }] } }),
    box("words", 0, 0, { type: "text", text: { chars: "Hot tap", size: 10, runs: [{ n: 3, color: red }] } }),
    box("shade", 0, 0, { effects: [{ kind: "shadow", x: 0, y: 1, r: 2, color: red, a: 0.2 }, { kind: "blur", r: 1 }] }),
    box("other", 0, 0, { fills: [{ kind: "solid", color: "#ffffff" }] }),
  ];
  assert.deepEqual(colorsOf(list), [red, "#ffffff"]);
  const next = list.map((n) => recolor(n, (c) => (c === red ? "#325bb4" : c)));
  assert.deepEqual(colorsOf(next), ["#325bb4", "#ffffff"]);
  assert.equal(next[4], list[4]);
  assert.deepEqual(next[0]!.fills, [{ kind: "solid", color: "#325bb4", a: 0.5 }], "how much shows stays");
});

test("a font is replaced wherever a text wears it, and nowhere else", () => {
  const t: VectorText = { chars: "Rated 40 kg", font: "Lufga", size: 10, breaks: [6], runs: [{ n: 6 }, { n: 2, font: "Georgia", weight: 700 }] };
  assert.deepEqual(fontsOf(t), ["Lufga", "Georgia"]);
  assert.deepEqual(refont(t, "Lufga", "Inter"), { chars: "Rated 40 kg", font: "Inter", size: 10, runs: [{ n: 6 }, { n: 2, font: "Georgia", weight: 700 }] });
  assert.deepEqual(refont(t, "Georgia", "Lufga").runs, [{ n: 6 }, { n: 2, weight: 700 }]);
  // back to the app's own face: the text by saying nothing, a stretch of one that has another by name
  assert.equal(refont(t, "Lufga", undefined).font, undefined);
  assert.equal(refont(t, "Georgia", undefined).runs![1]!.font, "Hanken Grotesk");
});

test("what is typed in the panel is read as a person means it", () => {
  assert.deepEqual(["120", "120/2", " 40 + 8 ", "1,5", "−12", "50%", "90°", "24px", "10-4", "3*-2"].map(readNumber), [120, 60, 48, 1.5, -12, 50, 90, 24, 6, -6]);
  assert.deepEqual(["", "Auto", "12/0", "1.2.3", "4 5"].map(readNumber), [null, null, null, null, null]);
  assert.deepEqual(["fc3", "#325BB4", "#12", "red"].map(readHex), ["#ffcc33", "#325bb4", null, null]);
  for (const hex of ["#000000", "#ffffff", "#325bb4", "#c8452f", "#2f7d4f", "#7f7f7f"]) assert.equal(toHex(toHsv(hex)), hex);
});
