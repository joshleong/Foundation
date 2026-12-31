/**
 * The neuron view's flow (2026-12-30): what is on a wire whatever its source, where data goes next, the subject drawn in
 * small with its gates, the ground's lattice, and the terminal's screen.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildNeuron, type NeuronSnapshot } from "../src/neuron/model.ts";
import { planGates, planLayout, planWire, PLAN_EDGE } from "../src/neuron/plan.ts";
import { bedOf, latticeNear, PITCH, REST } from "../src/neuron/ground.ts";
import { curvePath } from "../src/neuron/roads.ts";
import { keepSession, keptSession, laneBlocks, plain, rowsOf, Screen, turnBlocks, widthOf } from "../src/neuron/terminalScreen.ts";
import type { TrailLane } from "../src/trail/model.ts";
import { amountWords, lookOf, rowsLook } from "../src/neuron/dataLook.ts";

const rect = (x: number, y: number, w = 100, h = 60) => ({ x, y, w, h });
const snap: NeuronSnapshot = {
  board: "b",
  sections: { s: { id: "s", name: "S", rect: rect(0, 0) }, t: { id: "t", name: "T", rect: rect(200, 0) }, tt: { id: "tt", name: "T in T", parent: "t" } },
  objects: [
    { id: "up", sectionId: "t", name: "Up", kind: "note", text: "far" },
    { id: "note", sectionId: "t", name: "Note", kind: "note", text: "six words of a brief here" },
    { id: "table", sectionId: "s", name: "Table", kind: "table", rect: rect(0, 0) },
    { id: "empty", sectionId: "s", name: "Empty", kind: "note", text: "", rect: rect(300, 100) },
    { id: "app", sectionId: "tt", name: "App", kind: "panel", panel: "app", url: "https://x.test/", ports: [{ id: "i", name: "in", dir: "in" }] },
    { id: "last", sectionId: "t", name: "Last", kind: "note" },
  ],
  links: [
    { id: "a", from: { panel: "up", port: "text" }, to: { panel: "note", port: "in" } },
    { id: "b", from: { panel: "note", port: "text" }, to: { panel: "table", port: "rows" } },
    { id: "c", from: { panel: "table", port: "rows" }, to: { panel: "empty", port: "in" } },
    { id: "d", from: { panel: "table", port: "B2" }, to: { panel: "app", port: "i" } },
    { id: "e", from: { panel: "empty", port: "text" }, to: { panel: "app", port: "i" } },
    { id: "f", from: { panel: "app", port: "o" }, to: { panel: "last", port: "in" } },
  ],
  rowsOf: (id) => (id === "table" ? [["Part", "Qty"], ["Rim", "4"]] : []),
};

test("a wire carries what is at its source, whatever stands there; an empty note or table carries nothing", () => {
  const m = buildNeuron(snap, { kind: "section", id: "s" });
  assert.deepEqual(m.inputs.map((l) => [l.id, l.value, l.at]), [["b", "six words of a brief here", "rows"]]);
  assert.deepEqual(m.outputs.map((l) => [l.id, l.value]), [["d", "4"], ["e", undefined]], "one cell; an empty note");
  assert.deepEqual(m.wires.map((w) => [w.id, w.from, w.to, w.value]), [["c", "table", "empty", [["Part", "Qty"], ["Rim", "4"]]]]);
});

test("one step further: what feeds the card that feeds it, and where it goes on to; never back into the subject", () => {
  const m = buildNeuron(snap, { kind: "section", id: "s" });
  assert.deepEqual(m.inputs[0].beyond.map((e) => e.name), ["Up"]);
  assert.deepEqual(m.outputs[0].beyond.map((e) => e.name), ["Last"]);
});

test("a grid in small is its own sections, one wire between two of them however many cross", () => {
  const m = buildNeuron(snap, { kind: "grid" });
  assert.deepEqual(m.plan.map((i) => i.end.id), ["s", "t"]);
  assert.deepEqual(m.wires.map((w) => `${w.from}>${w.to}`), ["t>s", "s>t"]);
  assert.equal(m.inside, 6);
  assert.equal(m.face("note")?.primitive.kind, "note");
  assert.equal(m.face("gone"), undefined);
});

test("the plan keeps the grid's own arrangement, inside its box; without places it runs the way the data does", () => {
  const items = [{ id: "a", rect: rect(1000, 500, 400, 300) }, { id: "b", rect: rect(1500, 900, 200, 100) }];
  const { h, at } = planLayout(items, [], { w: 500, maxH: 300 });
  const [a, b] = [at.get("a")!, at.get("b")!];
  assert.ok(b.x > a.x + a.w && b.y > a.y + a.h, "right of it and below it, as on the grid");
  assert.ok(Math.abs(a.w / b.w - 2) < 0.02, "one scale for all");
  for (const r of at.values()) assert.ok(r.x >= PLAN_EDGE - 0.1 && r.x + r.w <= 500 - PLAN_EDGE + 0.1 && r.y >= 0 && r.y + r.h <= h + 0.1);
  const close = planLayout([{ id: "a", rect: rect(0, 0) }, { id: "b", rect: rect(100, 0) }], [{ from: "a", to: "b" }], { w: 500, maxH: 300 }).at;
  assert.ok(close.get("b")!.x - close.get("a")!.x - close.get("a")!.w > 16, "edge to edge on the grid, but the wire between them has room");
  const flow = planLayout([{ id: "z" }, { id: "y" }, { id: "x" }], [{ from: "x", to: "y" }, { from: "y", to: "z" }], { w: 500, maxH: 300 });
  assert.ok(flow.at.get("x")!.x < flow.at.get("y")!.x && flow.at.get("y")!.x < flow.at.get("z")!.x);
  // a loop still has a layout
  assert.equal(planLayout([{ id: "p" }, { id: "q" }], [{ from: "p", to: "q" }, { from: "q", to: "p" }], { w: 400, maxH: 200 }).at.size, 2);
  assert.match(planWire(a, b), /^M[\d.]+ [\d.]+ C/);
});

test("each gate stands level with its card, apart from its neighbours, and inside the edge", () => {
  const at = new Map([["a", rect(40, 0, 80, 20)], ["b", rect(40, 30, 80, 20)]]);
  const gates = planGates(["1", "2", "3", "4"].map((id, i) => ({ id, side: "in" as const, item: i < 3 ? "a" : "b" })), at, { w: 300, h: 60 });
  const ys = ["1", "2", "3", "4"].map((id) => gates.get(id)!.y);
  for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= 14, String(ys));
  assert.ok(ys.at(-1)! <= 60);
  assert.match(gates.get("4")!.d, /^M0 .* 40 40$/, "carried on to the card's own edge");
  assert.equal(planGates([{ id: "x", side: "out", item: "gone" }], at, { w: 300, h: 60 }).get("x")!.d, "");
});

test("the ground: a five-on-a-die lattice; a road that carries more has a wider bed, a bare one a faint one, its words clear", () => {
  for (const p of latticeNear(100, 100, 40)) assert.ok((p.x % PITCH === 0 && p.y % PITCH === 0) || (p.x % PITCH === 8 && p.y % PITCH === 8), JSON.stringify(p));
  const d = curvePath({ x: 0, y: 100 }, { x: 400, y: 160 }).d;
  const n = (amount: 1 | 2 | 3) => bedOf({ id: "r", d, live: true, amount }).length;
  assert.ok(n(1) < n(2) && n(2) < n(3));
  const most = (live: boolean) => Math.max(...bedOf({ id: "r", d, live, amount: 1 }).map((x) => x.r));
  assert.ok(most(true) > most(false) && most(false) > REST);
  const clear = { x: 200, y: 100, w: 200, h: 80 };
  assert.ok(bedOf({ id: "r", d, live: true, amount: 3, clear }).every((q) => !(q.x > 200 && q.x < 400 && q.y > 100 && q.y < 180)));
});

// ---- the terminal

/** just enough of a terminal to read what a person would see */
function tty(cols: number) {
  let rows: string[] = [""];
  let [r, c] = [0, 0];
  const write = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      const esc = /^\x1b\[(\d*)([A-Za-z])/.exec(s.slice(i));
      if (esc) {
        const n = Number(esc[1] || 0);
        if (esc[2] === "A") r = Math.max(0, r - n);
        else if (esc[2] === "H") [r, c] = [0, 0];
        else if (esc[2] === "J") rows = n ? (n === 2 ? rows.map(() => "") : rows) : [...rows.slice(0, r), (rows[r] ?? "").slice(0, c)];
        i += esc[0].length - 1;
      } else if (s[i] === "\r") c = 0;
      else if (s[i] === "\n") {
        r++;
        rows[r] ??= "";
      } else {
        if (c >= cols) {
          c = 0;
          r++;
          rows[r] ??= "";
        }
        rows[r] = rows[r].slice(0, c).padEnd(c) + s[i] + rows[r].slice(c + 1);
        c++;
      }
    }
  };
  return { write, text: () => rows.join("\n").trimEnd() };
}

test("the screen: an answer grows above the line being typed, which stays whole, even past one row", () => {
  const t = tty(20);
  const s = new Screen();
  const put = (rows: string[], line: string) => t.write(s.write(rows, `W › ${line}`, 4 + line.length, { cols: 20, rows: 24 }));
  put(["one"], "");
  put(["one", "two"], "hel");
  put(["one", "two and"], "hello there, a line longer than a row");
  put(["one", "two and more", "three"], "hello");
  assert.equal(t.text(), "one\ntwo and more\nthree\nW › hello");
  assert.match(s.write(Array.from({ length: 40 }, (_, i) => `x${i}`), "", 1, { cols: 20, rows: 24 }), /x39/);
  assert.match(s.write(["new"], "", 1, { cols: 20, rows: 24 }), /\[2J/, "a change that has scrolled away is written again whole");
});

test("rows fit the width, and nothing an agent wrote can move the cursor", () => {
  const rows = rowsOf([{ ink: "plain", text: "a long line of plain words 漢字漢字漢字漢字漢字漢字 averyveryverylongwordindeed" }], 16);
  for (const r of rows) assert.ok(widthOf(r) <= 16, r);
  assert.equal(plain("a\x1b[2Jb\x07c\rd\x9b1m"), "abcd1m");
});

test("a run on the terminal: the person's words, steps in words, a failure, how it ended", () => {
  const b = turnBlocks([
    { prompt: "In the “Supply” section: pull it", status: "stopped", events: [{ type: "tool", name: "pull_outlet", input: { name: "Costs" } }, { type: "tool_result", name: "pull_outlet", ok: false, summary: "offline" }, { type: "thinking", text: "hm" }, { type: "text", text: "It is offline." }] },
  ]);
  assert.deepEqual(b.map((x) => `${x.mark ?? ""}${x.text}`), ["› pull it", "· Pulled a list into a table “Costs”", "  offline", "It is offline.", "stopped"]);
});

test("someone else's agent: its steps, and that the rest is its asker's", () => {
  const lane: TrailLane = { crew: "c", name: "Wren", hue: 0, via: "claude", kind: "council", askerName: "Ada", mine: false, task: "", status: "working", doing: "reading", started: 0, ended: null, private: true, home: null, sections: [], cards: [], files: [], thread: null, plan: null, steps: [{ kind: "tool", at: 0, tool: "x", label: "Read the board", read: true, section: null, card: null }] };
  assert.deepEqual(laneBlocks(lane).map((x) => x.text), ["Wren, asked by Ada", "Read the board", "reading…", "It read beyond this grid, so what it did there is shown to its asker only."]);
});

test("a node's conversation is kept by node and agent, and let go", () => {
  let v: string | null = "not json";
  const st = { getItem: () => v, setItem: (_: string, x: string) => void (v = x) };
  assert.equal(keptSession("b/section:s/Wren", st), undefined);
  keepSession("b/section:s/Wren", "s1", st);
  keepSession("b/section:s/Lark", "s2", st);
  keepSession("b/section:s/Wren", "s3", st);
  assert.deepEqual([keptSession("b/section:s/Wren", st), keptSession("b/section:s/Lark", st)], ["s3", "s2"]);
  keepSession("b/section:s/Wren", null, st);
  assert.equal(keptSession("b/section:s/Wren", st), undefined);
});

// ---- the data, drawn small

test("rows: what a row is, then its numbers, each bar against the largest in its column; an empty cell is empty", () => {
  const l = lookOf({ summary: "x", rows: [{ code: "A", stage: "testing", open: 32, total: "64" }, { code: "B", stage: "sent", open: 0, total: "8" }, { code: "C", stage: "sent", open: null, total: "16" }] });
  assert.ok(l.kind === "rows");
  assert.deepEqual(l.columns, [{ name: "code", number: false }, { name: "open", number: true }, { name: "total", number: true }]);
  assert.deepEqual(l.rows.map((r) => r.map((c) => c.bar)), [[undefined, 1, 1], [undefined, 0, 0.125], [undefined, undefined, 0.25]]);
  assert.equal(l.rows[2][1].text, "");
  assert.equal(amountWords(l), "3 rows × 4 columns");
});

test("a sample says how many there are in all; part numbers and dates are not amounts; a kept picture reads by its name", () => {
  const l = rowsLook(["part", "ref", "when", "pic"], [["05506", "05506-10254", "2026-12-30", "img::rim.png::/files/1"]], 1240);
  assert.ok(l.kind === "rows");
  assert.ok(l.rows[0].every((c) => c.bar === undefined));
  assert.equal(amountWords(l), "1,240 rows × 4 columns");
  const pic = rowsLook(["part", "pic"], [["a", "img::rim.png::/files/1"]]);
  assert.equal(pic.kind === "rows" && pic.rows[0][1].text, "rim.png");
});

test("every other value has a look, and nothing has none", () => {
  assert.deepEqual(["", null, undefined, [], {}, "  "].map((v) => lookOf(v).kind), Array(6).fill("none"));
  assert.equal(lookOf(12.5).kind, "figure");
  assert.equal(amountWords(lookOf("six words\nof a brief here")), "6 words");
  assert.deepEqual(lookOf({ name: "hub.step", url: "/files/f1" }), { kind: "file", name: "hub.step", ext: "step", url: "/files/f1", image: false });
  assert.equal(lookOf({ a: 1, b: "two" }).kind, "fields");
  assert.equal(lookOf([["Part", "Qty"], ["Rim", "4"]]).kind, "rows");
});
