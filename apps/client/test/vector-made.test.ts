/** What a plugin made, kept and drawn again (vector/made.ts); what a drawing goes out as (laser, DXF, a mail draft); what it stands on. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { dialValues, pluginAboutFrom, vectorArtFrom, vectorFiles, vectorNodeFrom, vectorPlaces, withVectorFiles, type VectorNode } from "@foundation/protocol";
import type { Outlined } from "../src/vector/engine/engine";
import { drawingAsHanded, handedOf, madeChange, putIn, rowsFromTable, takeApart } from "../src/vector/made";
import { laserDxf, laserOf, laserSvg, straightened, type Work } from "../src/vector/laser";
import { draftMail } from "../src/vector/mail";
import { bagAt, faceRoom, onFront, radiusAt, standFrom } from "../src/vector/stand/stand";
import { engine } from "./vector-kit";

const ink = [{ kind: "solid" as const, color: "#201e19" }];
const box = (id: string, x: number, y: number, more: Partial<VectorNode> = {}): VectorNode => ({ id, type: "rect", at: 0, x, y, w: 10, h: 10, fills: ink, ...more });
const made = { by: "foundation.repeat", v: 1, with: { count: 3 } };
const after = (was: readonly VectorNode[], c: { put: VectorNode[]; drop?: string[] }) => {
  const by = new Map(was.map((n) => [n.id, n]));
  for (const n of c.put) by.set(n.id, n);
  for (const d of c.drop ?? []) by.delete(d);
  return [...by.values()];
};

test("picked shapes are handed over from where they stand, out of what holds them", () => {
  const nodes = [box("g", 100, 50, { type: "group", fills: undefined }), box("a", 5, 5, { in: "g" }), box("b", 25, 5, { in: "g" })];
  const h = handedOf(nodes, ["b"])!;
  assert.deepEqual([h.w, h.h, h.nodes.length, h.nodes[0]!.x, h.nodes[0]!.in], [10, 10, 1, 0, undefined]);
  assert.equal(handedOf(nodes, []), null);
  // a whole drawing leaves the sheet it was drawn on behind
  const sheet = box("s", 0, 0, { w: 200, h: 100 });
  assert.deepEqual(drawingAsHanded([sheet, box("a", 50, 20)], { w: 200, h: 100 })!.nodes.map((n) => n.id), ["a"]);
});

test("a dial turned writes only what changed, and drops what is no longer drawn", () => {
  const drawn = (n: number, color = "#201e19") => ({ notes: [], nodes: Array.from({ length: n }, (_, i): VectorNode => ({ ...box(`m.${i}`, i * 20, 0, { in: "m", at: i }), fills: [{ kind: "solid", color: i ? "#201e19" : color }] })) });
  const first = madeChange([box("other", 0, 0)], "m", made, drawn(3), { at: [30, 40], name: "Repeat" });
  let nodes = after([box("other", 0, 0)], first);
  const g = nodes.find((n) => n.id === "m")!;
  assert.deepEqual([g.x, g.y, g.w, g.h, g.made?.by], [30, 40, 50, 10, "foundation.repeat"]);
  // moved by hand, then turned: it stays where it was put
  nodes = nodes.map((n) => (n.id === "m" ? { ...n, x: 99 } : n));
  const next = madeChange(nodes, "m", made, drawn(2, "#ffffff"), { at: [0, 0], name: "" });
  assert.deepEqual(next.put.map((n) => n.id).sort(), ["m", "m.0"]);
  assert.deepEqual(next.drop, ["m.2"]);
  assert.equal(after(nodes, next).find((n) => n.id === "m")!.x, 99);
  // a change takes the place of what it was given
  assert.deepEqual(madeChange([box("a", 0, 0)], "m", made, drawn(1), { at: [0, 0], name: "", over: ["a"] }).drop, ["a"]);
  assert.equal(takeApart(nodes, "m").put[0]!.made, undefined);
});

test("shapes put in get names of their own and keep what holds what", () => {
  let n = 0;
  const h = { w: 20, h: 10, nodes: [box("g", 0, 0, { type: "group", fills: undefined }), box("a", 5, 0, { in: "g" })] };
  const got = putIn([box("g", 0, 0, { at: 7 })], h, [100, 100], () => `f${n++}`);
  assert.deepEqual(got.ids, ["f0"]);
  assert.deepEqual(got.put.map((x) => [x.id, x.in, x.x]), [["f0", undefined, 100], ["f1", "f0", 5]]);
  assert.ok(got.put[0]!.at > 7);
});

test("a table feeds a menu by its headings, or in order when it has none", () => {
  const of = [{ id: "section", name: "Section" }, { id: "name", name: "Name" }, { id: "price", name: "Price" }];
  assert.deepEqual(rowsFromTable([["Price", "Name"], ["4", "Espresso"], ["", ""]], of), [{ section: "", name: "Espresso", price: "4" }]);
  assert.deepEqual(rowsFromTable([["Coffee", "Espresso", "4"]], of), [{ section: "Coffee", name: "Espresso", price: "4" }]);
});

test("what a stranger wrote about a plugin, a dial or a made group is rebuilt or refused", () => {
  assert.equal(pluginAboutFrom({ name: "x", kind: "explode" }), null);
  const about = pluginAboutFrom({ name: "x", kind: "make", mark: "M0 0<script>", dials: [{ id: "a", kind: "number", min: 0, max: 10, value: 99 }, { id: "a", kind: "toggle" }, { id: "__proto__", kind: "toggle" }, { id: "b", kind: "choice", of: [] }] })!;
  assert.deepEqual(about.dials.map((d) => [d.id, d.value]), [["a", 10]]);
  assert.equal(about.mark, undefined);
  assert.deepEqual(dialValues(about, { a: "nine", zz: 1 }), { a: 10 });
  const g = (m: unknown) => vectorNodeFrom({ id: "g", type: "group", at: 0, x: 0, y: 0, w: 1, h: 1, made: m })!.made;
  assert.equal(g({ by: "https://elsewhere", with: {} }), undefined);
  assert.deepEqual(g({ by: "foundation.menu", v: 2, with: { ok: 1, art: { src: "https://x/y.png", w: 1, h: 1 }, deep: { nodes: [{ id: "q", type: "group", at: 0, x: 0, y: 0, w: 1, h: 1, made }], w: 1, h: 1 } } })!.with, { ok: 1, deep: { nodes: [{ id: "q", type: "group", at: 0, x: 0, y: 0, w: 1, h: 1 }], w: 1, h: 1 } });
  // only a group is made by a plugin
  assert.equal(vectorNodeFrom({ ...box("r", 0, 0), made })!.made, undefined);
  assert.deepEqual(vectorArtFrom({ w: 90, h: 60, mm: true, on: { ...made, by: "foundation.coffee-bag", shown: true } }), { w: 90, h: 60, mm: true, on: { by: "foundation.coffee-bag", v: 1, with: { count: 3 }, shown: true } });
});

test("a picture given to a plugin is one of the drawing's files, and is renamed with them", () => {
  const n: VectorNode = { ...box("g", 0, 0, { type: "group", fills: undefined }), made: { ...made, with: { logo: { src: "/files/one", w: 1, h: 1 } } } };
  assert.deepEqual(vectorFiles([n]), ["one"]);
  assert.deepEqual(vectorFiles(withVectorFiles([n], (f) => `${f}-b`)), ["one-b"]);
});

test("a laser file: each job its own colour, white takes away, nothing is cut unasked", async () => {
  const e = await engine();
  const work: Work = async (a) => e.ask<Outlined>({ op: "outline", ...a });
  const line = { paints: ink, w: 0.4 };
  const nodes: VectorNode[] = [
    box("edge", 0, 0, { w: 90, h: 50, fills: undefined, stroke: line, job: "cut" }),
    box("dark", 10, 10, { at: 1, w: 20, h: 20 }),
    box("hole", 15, 15, { at: 2, fills: [{ kind: "solid", color: "#ffffff" }] }),
    box("rule", 10, 40, { at: 3, type: "path", d: "M0 0L50 0", w: 50, h: 0, fills: undefined, stroke: line }),
    box("ground", 0, 0, { at: 4, w: 90, h: 50, job: "skip" }),
  ];
  const f = await laserOf(nodes, { w: 90, h: 50, mm: true }, work);
  assert.deepEqual(f.jobs.map((j) => [j.id, j.pieces]), [["engrave", 2], ["score", 1], ["cut", 1]]);
  const svg = laserSvg('A "menu" <1>', f);
  assert.match(svg, /^<svg [^>]*width="90mm" height="50mm" viewBox="0 0 90 50"><title>A &quot;menu&quot; &lt;1&gt;<\/title>/);
  assert.ok(svg.indexOf('id="Engrave"') < svg.indexOf('id="Score"') && svg.indexOf('id="Score"') < svg.indexOf('id="Cut"'), "what is cut free is cut last");
  // twice the width: everything twice the size
  const big = await laserOf(nodes, { w: 90, h: 50, mm: true }, work, 180);
  assert.match(big.jobs.find((j) => j.id === "cut")!.d, /180 0/);
  const dxf = laserDxf(f);
  assert.match(dxf, /^0\nSECTION\n/);
  assert.equal(dxf.trimEnd().split("\n").length % 2, 0, "every code has its value");
  // the page's top is the drawing's top: up is up in a DXF
  assert.match(dxf, /VERTEX\n8\nCUT\n10\n0\n20\n50\n/);
  const undone = await laserOf([box("a", 0, 0, { fills: undefined, stroke: line })], { w: 10, h: 10 }, work);
  assert.deepEqual(undone.jobs.map((j) => j.id), ["score"]);
});

test("a curve is straightened no further off than it is told", () => {
  const [ring] = straightened("M10 0C10 5.523 5.523 10 0 10C-5.523 10 -10 5.523 -10 0C-10 -5.523 -5.523 -10 0 -10C5.523 -10 10 -5.523 10 0Z", 0.03);
  assert.equal(ring!.closed, true);
  ring!.points.forEach(([x, y], i) => {
    const [u, v] = ring!.points[(i + 1) % ring!.points.length]!;
    assert.ok(Math.abs(Math.hypot((x + u) / 2, (y + v) / 2) - 10) < 0.05);
  });
});

test("a mail draft opens to be written on, and a name can't add a header", async () => {
  const text = await (await draftMail("Menu\r\nBcc: someone@example.com", [new File(["hello"], 'a"\r\nX: 1.svg', { type: "image/svg+xml" })], "Here it is")).text();
  assert.match(text, /\r\nX-Unsent: 1\r\n/);
  assert.ok(!/^Bcc:/m.test(text) && !/^X: /m.test(text));
  assert.ok(text.includes(btoa("hello")));
});

test("a label lies on the outside of what it is on", () => {
  assert.equal(standFrom({ parts: [], face: { on: 0 } }), null);
  const s = standFrom({ parts: [{ kind: "turned", profile: [[0, 0], [40, 0], [40, 100], [15, 150], [15, 200], [13, 200], [13, 10]] }], face: { on: 0, w: 80, h: 50, up: 20 } })!;
  const p = s.parts[0]!;
  assert.ok(p.kind === "turned" && radiusAt(p.profile, 50) === 40 && radiusAt(p.profile, 180) === 15);
  for (const u of [-60, 0, 45]) {
    const [x, , z] = onFront(p, u, 50, 1);
    assert.ok(Math.abs(Math.hypot(x, z) - 41) < 1e-6);
  }
  assert.ok(Math.abs(faceRoom(p, 20, 50) - 2 * Math.PI * 40) < 1e-6);
  const bag = { kind: "bag" as const, w: 100, h: 230, d: 60, top: "fold" as const };
  assert.ok(bagAt(bag, 10).d > 50 && bagAt(bag, 225).d < 5, "full at its foot, flat at its seam");
});
