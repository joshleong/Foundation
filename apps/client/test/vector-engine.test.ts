/** The drawing engine that ships (vector/engine/engine.wasm): that it is this source's, what it reaches, and every plugin that comes with it. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { dialShown, dialValues, pluginAboutFrom, vectorNodesFrom, type MadeValues } from "@foundation/protocol";
import { engineSource } from "../../../scripts/vector-engine.mjs";
import { ScriptTrouble, type Drawn, type Outlined } from "../src/vector/engine/engine";
import { standFrom } from "../src/vector/stand/stand";
import { engine, PLUGINS, sourceOf } from "./vector-kit";

const DIR = join(import.meta.dirname, "../src/vector/engine");

test("the engine checked in is the one crates/foundation-vector says (npm run vector:build)", () => {
  assert.equal((JSON.parse(readFileSync(join(DIR, "engine.json"), "utf8")) as { source: string }).source, engineSource());
});

test("the engine asks the page for nothing: no files, no network, no clock", async () => {
  assert.deepEqual(WebAssembly.Module.imports(await WebAssembly.compile(readFileSync(join(DIR, "engine.wasm")))), []);
});

test("outlines join, cut and grow as the editor asks", async () => {
  const e = await engine();
  const sq = (x: number, y: number) => `M${x} ${y}L${x + 10} ${y}L${x + 10} ${y + 10}L${x} ${y + 10}Z`;
  const both = e.ask<Outlined>({ op: "outline", do: "unite", a: sq(0, 0), b: sq(5, 5) });
  assert.equal(both.evenodd, true);
  assert.equal((both.d.match(/M/g) ?? []).length, 1);
  assert.equal(e.ask<Outlined>({ op: "outline", do: "common", a: sq(0, 0), b: sq(50, 50) }).d, "", "nothing in common is nothing");
  assert.throws(() => e.ask({ op: "outline", do: "unite", a: "nonsense", b: "" }), ScriptTrouble);
});

test("a script that goes wrong says where; one that never ends is stopped", async () => {
  const e = await engine();
  const head = 'fn about() { #{ name: "T", kind: "make", dials: [] } }\n';
  assert.throws(() => e.ask({ op: "draw", source: `${head}fn draw(p) {\n  nothing_here(1)\n}`, root: "g", with: {} }), (x: ScriptTrouble) => x.line === 3 && /nothing_here/.test(x.message));
  assert.throws(() => e.ask({ op: "draw", source: `${head}fn draw(p) { loop {} }`, root: "g", with: {} }), /too long/);
  // and the next one runs as if nothing had happened
  assert.equal(e.ask<Drawn>({ op: "draw", source: `${head}fn draw(p) { [rect(0,0,1,1)] }`, root: "g", with: {} }).nodes.length, 1);
});

const LOGO = { w: 40, h: 40, nodes: [{ id: "a", type: "ellipse", at: 0, x: 0, y: 0, w: 40, h: 40, fills: [{ kind: "solid", color: "#325bb4" }] }], outline: [["M0 0L40 0L40 40L0 40Z", false]] };
for (const file of PLUGINS)
  test(`${file}: it says what it is, and every look and every dial at its ends draws`, async () => {
    const e = await engine();
    const source = sourceOf(file);
    const about = pluginAboutFrom(e.ask({ op: "about", source }));
    assert.ok(about, "about() reads");
    assert.ok(about.about && about.by && about.mark, "it has its words and its mark");
    const names = new Set(about.dials.map((d) => d.id));
    for (const d of about.dials) if (d.when) assert.ok(names.has(d.when.id), `${d.id} waits on ${d.when.id}`);
    const size = about.size ?? { w: 300, h: 200 };
    const run = (set: MadeValues, art = false) => {
      const values = { ...dialValues(about, set), ...(art ? Object.fromEntries(about.dials.filter((d) => d.kind === "art").map((d) => [d.id, LOGO])) : {}), w: size.w, h: size.h, mm: !!size.mm, ...(about.kind === "change" ? { picked: LOGO } : {}) };
      if (about.kind === "stand") return assert.ok(standFrom(e.ask({ op: "stand", source, with: values })), "it answers a thing to stand on");
      const got = e.ask<Drawn>({ op: "draw", source, root: "g", with: values });
      assert.ok(got.nodes.length > 0, "it draws something");
      assert.equal(vectorNodesFrom(got.nodes).length, got.nodes.length, "every shape is one a drawing keeps");
      const ids = new Set(got.nodes.map((n) => n.id));
      for (const n of got.nodes) {
        assert.ok(n.in === "g" || ids.has(n.in!), `${n.id} is in ${n.in}`);
        if (n.edits) assert.ok(names.has(n.edits.split(".")[0]!), `${n.edits} is a dial`);
      }
    };
    run({});
    run({}, true);
    for (const l of about.looks) {
      for (const k of Object.keys(l.set)) assert.ok(names.has(k), `${l.name} sets ${k}`);
      run(l.set);
    }
    for (const d of about.dials) {
      const ends = d.kind === "number" ? [d.min, d.max] : d.kind === "toggle" ? [true, false] : d.kind === "choice" ? d.of.map((o) => o.id) : d.kind === "text" ? ["", "A very long line of made-up words that goes on, and on, past where anyone would have stopped"] : d.kind === "rows" ? [[]] : d.kind === "picks" ? [[], d.of.map((o) => o.id)] : [];
      for (const v of ends) {
        const set: MadeValues = { [d.id]: v };
        // the dial it waits on is turned to where it shows
        if (d.when && !dialShown(d, dialValues(about, set))) set[d.when.id] = d.when.any[0]!;
        run(set);
      }
    }
  });
