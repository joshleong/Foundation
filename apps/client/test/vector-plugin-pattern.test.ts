// The pattern plugin (src/vector/plugins/pattern.rhai) in the drawing engine: it reads as a plugin, every look and every
// dial's ends draw, what crosses one edge of the repeat is there at the other, and a sheet of it fits in a drawing.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { dialShown, dialValues, pluginAboutFrom, vectorNodesFrom, VECTOR_CHARS_MAX, VECTOR_NODES_MAX, VECTOR_PATH_CHARS, type MadeValues, type VectorNode } from "@foundation/protocol";
import { startEngine, type Drawn } from "../src/vector/engine/engine.ts";

const src = join(import.meta.dirname, "..", "src", "vector");
const source = readFileSync(join(src, "plugins", "pattern.rhai"), "utf8");
const engine = await startEngine(await WebAssembly.compile(readFileSync(join(src, "engine", "engine.wasm"))), []);
const about = pluginAboutFrom(engine.ask({ op: "about", source }))!;

const ask = (set: Record<string, unknown>, w = 900, h = 900) => engine.ask<Drawn>({ op: "draw", source, root: "made", with: { ...dialValues(about, set as MadeValues), w, h } });
const OFF = { a_kind: "off", b_kind: "off", c_kind: "off" };
const look = (name: string) => about.looks.find((l) => l.name === name)!.set;

/** draws, and holds what every drawing of it must be */
function drawn(set: Record<string, unknown>, what: string, w = 900, h = 900): Drawn {
  const got = ask(set, w, h);
  const read = vectorNodesFrom(got.nodes);
  assert.equal(read.length, got.nodes.length, `${what}: every shape can be read`);
  assert.ok(read.length <= VECTOR_NODES_MAX, `${what}: ${read.length} shapes`);
  const longest = Math.max(0, ...got.nodes.map((n) => n.d?.length ?? 0));
  assert.ok(longest <= VECTOR_PATH_CHARS, `${what}: an outline of ${longest} characters`);
  const all = JSON.stringify(got.nodes).length;
  assert.ok(all <= VECTOR_CHARS_MAX, `${what}: ${all} characters in all`);
  return got;
}

test("it says what it is", () => {
  assert.equal(about.name, "Pattern");
  assert.equal(about.kind, "make");
  assert.equal(about.shelf, "Patterns");
  assert.ok(about.mark);
  const said = engine.ask<{ dials: unknown[]; looks: Array<{ set: object }> }>({ op: "about", source });
  assert.equal(about.dials.length, said.dials.length, "no dial was refused");
  assert.ok(about.looks.length >= 10 && about.looks.length <= 14);
  assert.ok(about.dials.find((d) => d.id === "a_pick" && d.kind === "picks" && d.of.length >= 30));
  const ids = new Set(about.dials.map((d) => d.id));
  for (const [i, l] of about.looks.entries()) {
    for (const id of ids) if (!id.endsWith("_art")) assert.ok(id in l.set, `${l.name} leaves ${id} as another look had it`);
    for (const id of Object.keys(l.set)) assert.ok(ids.has(id), `${l.name} sets ${id}, which is no dial`);
    assert.deepEqual(dialValues(about, l.set), l.set, `${l.name}: every value fits its dial (${i})`);
  }
  assert.deepEqual(dialValues(about), about.looks[0]!.set, "a new one is the first look");
});

test("a layer that is nothing shows only what it is", () => {
  const shown = about.dials.filter((d) => d.id.startsWith("b_") && dialShown(d, { ...dialValues(about), b_kind: "off" }));
  assert.deepEqual(shown.map((d) => d.id), ["b_kind"]);
});

test("every look draws, in tens of shapes, the same each time", () => {
  for (const l of about.looks) {
    const t = performance.now();
    const got = drawn(l.set, l.name);
    // 90 ms at most on the machine it was made on
    assert.ok(performance.now() - t < 3000, `${l.name} took ${Math.round(performance.now() - t)} ms`);
    assert.ok(got.nodes.length < 60, `${l.name}: ${got.nodes.length} shapes`);
    assert.deepEqual(got.notes, [], `${l.name} is drawn as it was asked`);
    assert.deepEqual(ask(l.set), got);
  }
  assert.notDeepEqual(ask({ seed: 2 }).nodes, ask({ seed: 1 }).nodes, "a shuffle is another cloth");
});

// ---------------------------------------------------------------- the seam
type P = [number, number];
/** an outline as short straight lines, in the sheet's own space */
function lines(d: string, m: number[]): Array<[P, P]> {
  const out: Array<[P, P]> = [];
  const at = (x: number, y: number): P => [m[0]! * x + m[2]! * y + m[4]!, m[1]! * x + m[3]! * y + m[5]!];
  let now: P = [0, 0];
  let start: P = [0, 0];
  for (const [, c, rest] of d.matchAll(/([MLCQZ])([^MLCQZ]*)/g)) {
    const n = rest!.trim() ? rest!.trim().split(/[\s,]+/).map(Number) : [];
    const pts: P[] = [];
    for (let i = 0; i < n.length; i += 2) pts.push(at(n[i]!, n[i + 1]!));
    if (c === "M") start = now = pts[0]!;
    else if (c === "Z") {
      out.push([now, start]);
      now = start;
    } else {
      const curve = [now, ...pts];
      const steps = c === "L" ? 1 : 24;
      for (let k = 1; k <= steps; k++) {
        let row = curve;
        while (row.length > 1) row = row.slice(1).map((p, i): P => [row[i]![0] + ((p[0] - row[i]![0]) * k) / steps, row[i]![1] + ((p[1] - row[i]![1]) * k) / steps]);
        out.push([now, row[0]!]);
        now = row[0]!;
      }
    }
  }
  return out;
}
const times = (a: number[], b: number[]) => [a[0]! * b[0]! + a[2]! * b[1]!, a[1]! * b[0]! + a[3]! * b[1]!, a[0]! * b[2]! + a[2]! * b[3]!, a[1]! * b[2]! + a[3]! * b[3]!, a[0]! * b[4]! + a[2]! * b[5]! + a[4]!, a[1]! * b[4]! + a[3]! * b[5]! + a[5]!];
/** what crosses the line `axis` = `where`: its ink, how far along, and whether it only grazes it */
function crossings(nodes: VectorNode[], axis: 0 | 1, where: number, long: number) {
  const by = new Map(nodes.map((n) => [n.id, n]));
  const placed = (n: VectorNode): number[] => {
    const own = [...(n.m ?? [1, 0, 0, 1]), n.x, n.y];
    const up = n.in ? by.get(n.in) : undefined;
    return up ? times(placed(up), own) : own;
  };
  const out: Array<{ ink: string; at: number; grazes: boolean }> = [];
  for (const n of nodes) {
    if (n.type !== "path") continue;
    const ink = `${n.name} ${JSON.stringify(n.fills ?? null)} ${JSON.stringify(n.stroke?.paints ?? null)}`;
    for (const [a, b] of lines(n.d!, placed(n))) {
      if (a[axis] < where === b[axis] < where) continue;
      const t = (where - a[axis]) / (b[axis] - a[axis]);
      const at = a[1 - axis]! + (b[1 - axis]! - a[1 - axis]!) * t;
      if (at > -5 && at < long + 5) out.push({ ink, at, grazes: Math.abs(b[1 - axis]! - a[1 - axis]!) > 30 * Math.abs(b[axis] - a[axis]) });
    }
  }
  return out;
}
/** One repeat on its own: just inside its first edge is just what is beyond its last one. */
function meets(set: Record<string, unknown>, what: string) {
  const got = drawn({ ...set, lay: "count", across: 1, down: 1, seam: false }, what);
  const size = [got.w!, got.h!];
  let seen = 0;
  for (const axis of [0, 1] as const) {
    const [near, far] = [0.637, size[axis]! + 0.637].map((x) => crossings(got.nodes, axis, x, size[1 - axis]!)) as [ReturnType<typeof crossings>, ReturnType<typeof crossings>];
    seen += near.length;
    for (const [from, to, side] of [[near, far, "first"], [far, near, "last"]] as const) {
      for (const c of from) {
        if (c.grazes || c.at < 0 || c.at > size[1 - axis]!) continue;
        assert.ok(to.some((o) => o.ink === c.ink && Math.abs(o.at - c.at) < 0.1), `${what}: at the ${side} ${axis ? "row" : "column"}, ${c.at.toFixed(2)} along, ${c.ink} has nothing to meet`);
      }
    }
  }
  return seen;
}

test("every look meets itself at its edges", () => {
  for (const l of about.looks) assert.ok(meets(l.set, l.name) > 0, `${l.name} has something at its edges`);
});

test("every arrangement, lattice and line meets itself, whatever the repeat's size", () => {
  const kinds = about.dials.find((d) => d.id === "a_kind")!;
  assert.ok(kinds.kind === "choice");
  for (const { id } of kinds.of) {
    if (id === "off") continue;
    // sides that no cell divides, wavering edges, and every ink in turn
    const set = { ...OFF, a_kind: id, a_pick: ["monstera", "pebble", "moon"], a_size: 71, a_space: -10, a_loose: 40, a_hand: 60, a_way: "slant", a_filled: true, a_ink: [], a_halo: 3, a_line: 2, inks: ["#112233", "#445566", "#778899"], wide: 310, tall: 270 };
    // a dot in a row stands in the middle of its cell, so it never crosses
    assert.ok(meets(set, id) > 0 || id === "dots", id);
    assert.ok(meets({ ...set, a_way: "across", a_second: "cut", a_frame: false }, `${id}, the other way`) > 0 || id === "dots", id);
  }
  meets({ ...OFF, a_kind: "scatter", a_pick: ["leaf", "star"], a_size: 80, wide: 200, tall: 200, vary: "1" }, "one repeat");
});

test("varied over a block, the block is what comes round", () => {
  const set = { ...OFF, a_kind: "scatter", a_pick: ["leaf", "star"], a_size: 80, wide: 200, tall: 200, vary: "2", lay: "count", across: 2, down: 2 };
  const got = drawn(set, "2 by 2");
  assert.deepEqual([got.w, got.h], [400, 400]);
  const half = (at: number) => crossings(got.nodes, 0, at, 400).map((c) => c.at);
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.some((y) => Math.abs(x - y) < 0.1));
  assert.ok(same(half(0.137), half(400.137)), "the block meets itself");
  assert.ok(!same(half(0.137), half(200.137)), "one repeat isn't the next");
});

// ---------------------------------------------------------------- every dial, and the most it can be asked for
test("every dial at its ends draws", () => {
  const base = { ...OFF, a_size: 60, a_space: 5, a_pick: ["leaf", "circle"] };
  for (const kind of ["scatter", "drop", "linked", "seigaiha", "yae", "stripes", "waves", "polka"]) {
    const set = { ...base, a_kind: kind };
    for (const d of about.dials) {
      // the layers are alike, so one stands for the three; the cloth's own dials are asked with scattered pieces
      if (/^[bc]_/.test(d.id) || !dialShown(d, { ...dialValues(about), ...set, lay: "count" }) || (!d.id.startsWith("a_") && kind !== "scatter")) continue;
      const ends: unknown[] =
        d.kind === "number" ? [d.min, d.max] : d.kind === "toggle" ? [true, false] : d.kind === "choice" ? d.of.map((o) => o.id) : d.kind === "picks" ? [[], d.of.map((o) => o.id)]
        : d.kind === "seed" ? [0, 99999, -5] : d.kind === "colors" ? [["#000000"], ["#000001", "#000002", "#000003", "#000004", "#000005", "#000006"]] : [];
      for (const v of ends) drawn({ ...set, ...(d.id === "across" || d.id === "down" ? { lay: "count" } : {}), [d.id]: v }, `${kind}, ${d.id} ${JSON.stringify(v)}`);
    }
  }
});

test("each piece draws, no longer than the script reckons", () => {
  const picks = about.dials.find((d) => d.id === "a_pick")!;
  assert.ok(picks.kind === "picks");
  const reckoned = new Map([...source.matchAll(/\["(\w+)", "[^"]+", [\d.]+, (\d+)\]/g)].map((m) => [m[1]!, Number(m[2])]));
  for (const { id } of picks.of) {
    for (const second of ["none", "parts", "cut"]) {
      const got = drawn({ ...OFF, a_kind: "grid", a_pick: [id], a_size: 90, a_space: 10, a_up: "any", a_second: second, a_ink: ["1"], wide: 100, tall: 100 }, `${id}, ${second}`);
      // ten by ten repeats of one piece, the ones over the sheet's edge as well
      const each = got.nodes.reduce((n, x) => n + (x.d?.length ?? 0), 0) / 100;
      assert.ok(each > 20 && each <= (second === "cut" ? reckoned.get(id)! * 1.7 + 250 : reckoned.get(id)!) * 1.35, `${id}, ${second}: about ${Math.round(each)} characters each, reckoned ${reckoned.get(id)}`);
    }
  }
});

test("the most that can be asked for still fits, and says what it left out", () => {
  const layer = (k: string, set: Record<string, unknown>) => Object.fromEntries(Object.entries(set).map(([id, v]) => [`${k}_${id}`, v]));
  const all = (set: Record<string, unknown>) => ({ ...layer("a", set), ...layer("b", set), ...layer("c", set) });
  const pieces = { pick: ["hibiscus", "palm", "seven"], size: 10, variety: 100, dense: 100, space: -60, even: 100, ink: [], second: "cut", halo: 5 };
  const asked: Array<[string, Record<string, unknown>]> = [
    ["scattered", all({ ...pieces, kind: "scatter" })],
    ["scattered over a block", { ...all({ ...pieces, kind: "scatter" }), vary: "3", wide: 1200, tall: 1200 }],
    ["a tiny repeat", { ...all({ ...pieces, kind: "scatter", size: 400 }), wide: 60, tall: 60, scale: 10 }],
    ["a tiny repeat in rows", { ...all({ ...pieces, kind: "diamond" }), wide: 60, tall: 60 }],
    ["linked", { ...all({ ...pieces, kind: "linked" }), wide: 60, tall: 60 }],
    ["lattices", { ...layer("a", { kind: "yae", size: 10, filled: true }), ...layer("b", { kind: "seigaiha", size: 10, rings: 7, filled: true }), ...layer("c", { kind: "shippo", size: 10, filled: true }) }],
    ["lines", { ...layer("a", { kind: "waves", size: 10, hand: 100, long: 20 }), ...layer("b", { kind: "checks", size: 10, hand: 100 }), ...layer("c", { kind: "stripes", size: 10, hand: 100, way: "slant" }) }],
  ];
  for (const [what, set] of asked) {
    const t = performance.now();
    const got = drawn(set, what);
    // 540 ms at most on the machine it was made on
    assert.ok(performance.now() - t < 6000, `${what} took ${Math.round(performance.now() - t)} ms`);
    assert.ok(got.notes.length > 0, `${what} says it held back`);
  }
  drawn({}, "a long sheet", 4000, 300);
  drawn({}, "a label", 60, 40);
});

test("art given in is scattered whole, in the inks, and beside the pieces", () => {
  const nodes: VectorNode[] = [{ id: "g", type: "group", at: 0, x: 0, y: 0, w: 40, h: 60 }, { id: "a", in: "g", type: "ellipse", at: 0, x: 0, y: 0, w: 40, h: 40, fills: [{ kind: "solid", color: "#325bb4" }] }, { id: "b", in: "g", type: "rect", at: 1, x: 16, y: 20, w: 8, h: 40, fills: [{ kind: "solid", color: "#d9a441" }] }];
  // as the page hands it over: the shapes, and what they cover
  const art = { nodes, w: 40, h: 60, outline: [["M20 0C31 0 40 9 40 20C40 31 31 40 20 40C9 40 0 31 0 20C0 9 9 0 20 0Z", false], ["M16 20L24 20L24 60L16 60Z", false]] };
  const base = { ...OFF, a_pick: ["leaf"], a_size: 80, a_space: 10 };
  for (const kind of ["scatter", "grid", "drop", "diamond", "linked"]) {
    const got = drawn({ ...base, a_kind: kind, a_art: art }, `art, ${kind}`);
    assert.ok(got.nodes.some((n) => n.type === "ellipse" && JSON.stringify(n.fills).includes("#325bb4")), "it keeps its colours");
    assert.ok(!got.nodes.some((n) => n.type === "path"), "in place of the pieces");
    assert.ok(drawn({ ...base, a_kind: kind, a_art: art, a_art_too: true, a_second: "cut" }, "with the pieces").nodes.some((n) => n.type === "path"));
    const inked = drawn({ ...base, a_kind: kind, a_art: art, a_art_ink: true }, "in the inks");
    assert.ok(inked.nodes.some((n) => n.type === "path") && !inked.nodes.some((n) => n.type === "ellipse"));
  }
  meets({ ...base, a_kind: "scatter", a_art: art, a_art_ink: true, a_second: "cut" }, "art in the inks");
  const picture = drawn({ ...base, a_kind: "grid", a_art: { src: "/files/a.png", w: 80, h: 50 }, a_art_ink: true }, "a picture");
  assert.ok(picture.nodes.some((n) => n.type === "image"));
});
