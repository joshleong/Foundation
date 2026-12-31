/** Joining and cutting picked shapes through the real drawing engine (vector/tools.ts), and setting them out (vector/edit.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readOutline, vectorPlaces, type VectorNode } from "@foundation/protocol";
import { distribute, pickOf, reflect, rotateCopies } from "../src/vector/edit";
import { startEngine, type Outlined } from "../src/vector/engine/engine";
import { areaIn } from "../src/vector/path";
import { pointActs, targetsOf } from "../src/vector/points";
import { arrangeActions, pathActions, type Engine } from "../src/vector/tools";

const wasm = await startEngine(await WebAssembly.compile(readFileSync(fileURLToPath(new URL("../src/vector/engine/engine.wasm", import.meta.url)))), []);
const engine: Engine = { outline: async (ask) => wasm.ask<Outlined>({ op: "outline", ...ask }), lettersOf: async () => ({ node: null, missing: 0 }) };
let count = 0;
const fresh = () => `new${count++}`;
const ink = (color: string) => ({ fills: [{ kind: "solid" as const, color }] });
const BACK = "#111111", FRONT = "#eeeeee";
const pair = (): VectorNode[] => [
  { id: "a", type: "rect", at: 0, x: 0, y: 0, w: 100, h: 100, ...ink(BACK) },
  { id: "b", type: "rect", at: 1, x: 50, y: 50, w: 100, h: 100, ...ink(FRONT) },
];
const run = async (nodes: VectorNode[], id: string, picked: string[], by?: number) => {
  const act = [...pathActions, ...arrangeActions].find((a) => a.id === id)!;
  assert.ok(act.enabled(nodes, picked), `${id} can be done`);
  const got = (await act.run(nodes, picked, { engine, fresh, by }))!;
  const by_ = new Map(nodes.map((n) => [n.id, n]));
  for (const n of got.put) by_.set(n.id, n);
  for (const d of got.drop ?? []) by_.delete(d);
  return { ...got, after: [...by_.values()] };
};
/** how much of the sheet a shape covers, its holes out: read as short straight steps, so a curve comes out a little small */
const area = (nodes: VectorNode[], id: string) => {
  const t = targetsOf(nodes, vectorPlaces(nodes), [id])[0]!;
  const all = t.loops.map(areaIn).sort((a, b) => b - a);
  return all[0]! - all.slice(1).reduce((s, v) => s + v, 0);
};
const color = (n: VectorNode) => (n.fills![0] as { color: string }).color;
const box = (nodes: VectorNode[], id: string) => { const b = vectorPlaces(nodes).get(id)!.box; return [b.x, b.y, b.w, b.h].map((v) => Math.round(v * 100) / 100); };
const about = (a: number, b: number, by = 0.5) => assert.ok(Math.abs(a - b) <= by, `${a} is not about ${b}`);

test("unite, minus front and intersect: one shape, in Illustrator's look, in one change", async () => {
  for (const [id, size, look, keeps] of [["unite", 17500, FRONT, "b"], ["minus", 7500, BACK, "a"], ["intersect", 2500, FRONT, "b"]] as const) {
    const got = await run(pair(), id, ["a", "b"]);
    assert.deepEqual([got.after.length, got.ids], [1, [keeps]], id);
    about(area(got.after, keeps), size);
    assert.equal(color(got.after[0]!), look, id);
    assert.equal(got.after[0]!.radius, undefined);
  }
  const apart = await run(pair(), "exclude", ["b", "a"]);
  about(readOutline(apart.after[0]!.d!)!.reduce((s, l) => s + areaIn(l), 0), 15000);
  assert.equal(color(apart.after[0]!), FRONT);
  await assert.rejects(run([pair()[0]!, { ...pair()[1]!, x: 500 }], "intersect", ["a", "b"]), /no part in common/);
});

test("divide makes every region a shape, the shared one in the front look, far pieces apart", async () => {
  const got = await run(pair(), "divide", ["a", "b"]);
  assert.deepEqual(got.after.map((n) => [color(n), Math.round(area(got.after, n.id))]).sort((x, y) => Number(x[1]) - Number(y[1])), [[FRONT, 2500], [BACK, 7500], [FRONT, 7500]]);
  // a bar across a square leaves the bar's middle, its two ends and two halves
  const cross: VectorNode[] = [pair()[0]!, { ...pair()[1]!, x: -20, y: 40, w: 140, h: 20 }];
  assert.equal((await run(cross, "divide", ["a", "b"])).after.length, 5);
});

test("it works through a group's turn and size, and leaves the result where it was drawn", async () => {
  const nodes: VectorNode[] = [
    { id: "g", type: "group", at: 0, x: 200, y: 0, w: 0, h: 0, m: [0, 2, -2, 0] },
    { id: "a", in: "g", type: "ellipse", at: 0, x: 0, y: 0, w: 50, h: 50, ...ink(BACK) },
    { id: "b", type: "rect", at: 1, x: 150, y: 0, w: 100, h: 100, ...ink(FRONT) },
  ];
  assert.deepEqual(box(nodes, "a"), [100, 0, 100, 100]);
  const got = await run(nodes, "minus", ["a", "b"]);
  const left = got.after.find((n) => n.id === "a")!;
  assert.equal(left.in, "g");
  assert.deepEqual(box(got.after, "a"), [100, 0, 50, 100]);
  about(area(got.after, "a"), (Math.PI * 2500) / 2, 15);
  // a group is one shape: its parts together, standing where it stood
  const two = await run([...nodes, { id: "c", in: "g", type: "rect", at: 1, x: 0, y: 0, w: 50, h: 50, ...ink(BACK) }], "unite", ["g", "b"]);
  assert.deepEqual([two.after.length, two.after[0]!.id], [1, "b"]);
  assert.deepEqual(box(two.after, "b"), [100, 0, 150, 100]);
});

test("offset, outline a line, simplify", async () => {
  const out = await run([pair()[0]!], "offset", ["a"], 10);
  assert.deepEqual([out.after.length, box(out.after, out.ids[0]!)], [2, [-10, -10, 120, 120]]);
  assert.ok(out.put[0]!.at < 0, "the larger one is behind");
  assert.deepEqual(box((await run([pair()[0]!], "offset", ["a"], -10)).put, "new" + (count - 1)), [10, 10, 80, 80]);
  await assert.rejects(run([pair()[0]!], "offset", ["a"], -60), /Nothing is left/);
  const line: VectorNode = { id: "l", type: "path", at: 0, x: 0, y: 0, w: 100, h: 0, d: "M0 0L100 0", stroke: { paints: [{ kind: "solid", color: FRONT }], w: 10 } };
  const drawn = await run([line], "outline-line", ["l"]);
  assert.deepEqual([drawn.after.length, box(drawn.after, "l"), color(drawn.after[0]!), drawn.after[0]!.stroke], [1, [0, -5, 100, 10], FRONT, undefined]);
  const both = await run([{ ...pair()[0]!, stroke: { ...line.stroke!, align: "inside" } }], "outline-line", ["a"]);
  assert.equal(both.after.length, 2, "its fill stays a shape");
  about(area(both.after, both.ids[1]!), 100 * 100 - 80 * 80);
  const many: VectorNode = { ...line, d: `M0 0${Array.from({ length: 60 }, (_, i) => `L${i * 2} ${(20 * Math.sin(i / 12)).toFixed(3)}`).join("")}` };
  const few = await run([many], "simplify", ["l"], 1);
  assert.ok(readOutline(few.after[0]!.d!)![0]!.points.length < 8, few.said);
  await assert.rejects(run([{ ...line, d: "M0 0L50 50L100 0" }], "simplify", ["l"], 1), /no point to spare/, "corners are not spare");
});

test("a corner is rounded by name, the others stay", async () => {
  const nodes = [pair()[0]!];
  const t = targetsOf(nodes, vectorPlaces(nodes), ["a"]);
  const got = (await pointActs.find((a) => a.id === "round")!.run(nodes, t, [{ id: "a", loop: 0, point: 2 }], { fresh, engine, by: 20 }))!;
  about(area(got.change.put, "a"), 10000 - 400 * (1 - Math.PI / 4), 1);
  assert.equal(readOutline(got.change.put[0]!.d!)![0]!.points.length, 5);
});

test("a mirror, copies all round, and even spaces", async () => {
  const row: VectorNode[] = [0, 15, 90].map((x, i) => ({ id: "abc"[i]!, type: "rect", at: i, x, y: 0, w: 10, h: 10 }));
  const after = (put: VectorNode[]) => row.map((n) => put.find((k) => k.id === n.id) ?? n);
  assert.deepEqual(row.map((n) => box(after(distribute(row, ["a", "b", "c"], "across")), n.id)[0]), [0, 45, 90]);
  assert.deepEqual(row.map((n) => box(after(distribute(row, ["a", "b", "c"], "across", 5)), n.id)[0]), [0, 15, 30]);
  assert.deepEqual(distribute(row, ["a", "b"], "across"), [], "two are already even");
  const mirrored = after(reflect(row, ["a", "b", "c"], "across"));
  assert.deepEqual(row.map((n) => box(mirrored, n.id)[0]), [90, 75, 0]);
  const round = rotateCopies(row, ["a"], 4, [50, 5], fresh);
  assert.deepEqual([round.ids.length, round.put.map((n) => box(round.put, n.id).slice(0, 2))], [4, [[45, -45], [90, 0], [45, 45]]]);
});

test("what a plugin made is picked whole, however it is pressed", () => {
  const nodes: VectorNode[] = [
    { id: "o", type: "group", at: 0, x: 0, y: 0, w: 0, h: 0 },
    { id: "m", in: "o", type: "group", at: 0, x: 0, y: 0, w: 0, h: 0, made: { by: "foundation.menu", v: 1, with: {} } },
    { id: "g", in: "m", type: "group", at: 0, x: 0, y: 0, w: 0, h: 0 },
    { id: "a", in: "g", type: "rect", at: 0, x: 0, y: 0, w: 10, h: 10 },
  ];
  assert.deepEqual([pickOf(nodes, "a", undefined), pickOf(nodes, "a", "o"), pickOf(nodes, "a", "m"), pickOf(nodes, "a", "g"), pickOf(nodes, "a", undefined, true)], ["o", "m", "m", "m", "m"]);
});
