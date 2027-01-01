/**
 * The print plugins (menu, drink card, label): whatever is written on them, at every size and look, what they answer is a
 * printed sheet. The ink of every line is measured from its letters: none lies on another, on a hairline or off the sheet.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { dialValues, outlineOf, pluginAboutFrom, vectorNodesFrom, type MadeValues, type PluginAbout, type PluginDial, type VectorNode } from "@foundation/protocol";
import { startEngine, type Drawn } from "../src/vector/engine/engine.ts";

const src = join(fileURLToPath(new URL("..", import.meta.url)), "src", "vector");
const fonts = join(fileURLToPath(new URL("../../..", import.meta.url)), "apps", "rune", "fonts");
const face = (n: string, italic: boolean) => ({ bytes: readFileSync(join(fonts, `HankenGrotesk-${n}.ttf`)), italic });
const engine = await startEngine(await WebAssembly.compile(readFileSync(join(src, "engine", "engine.wasm"))), [face("Latin", false), face("LatinExt", false), face("Latin-Italic", true), face("LatinExt-Italic", true)]);

// ---------- where the ink is

type Point = [number, number];
type Matrix = [number, number, number, number, number, number];
interface Ink {
  said: string;
  /** the ink's corners on the sheet, in order round it */
  at: Point[];
  holder: string | undefined;
}
const times = (a: Matrix, b: Matrix): Matrix => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const put = (m: Matrix, [x, y]: Point): Point => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const corners = (m: Matrix, x: number, y: number, w: number, h: number): Point[] => ([[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as Point[]).map((p) => put(m, p));

const measured = new Map<string, { w: number; box: [number, number, number, number] | null }>();
function letters(chars: string, t: { size: number; weight?: number; italic?: boolean; letter?: number }) {
  const key = JSON.stringify([chars, t.size, t.weight, t.italic, t.letter]);
  let got = measured.get(key);
  if (!got) {
    const { d, w } = engine.ask<{ d: string; w: number }>({ op: "letters", chars, size: t.size, weight: t.weight, italic: t.italic, letter: t.letter });
    const n = (d.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number);
    const [xs, ys] = [n.filter((_, i) => i % 2 === 0), n.filter((_, i) => i % 2 === 1)];
    got = { w, box: n.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : null };
    measured.set(key, got);
  }
  return got;
}

function inkOf(nodes: VectorNode[]) {
  const by = new Map(nodes.map((n) => [n.id, n]));
  const place = (n: VectorNode): Matrix => {
    const own: Matrix = [...(n.m ?? [1, 0, 0, 1]), n.x, n.y] as Matrix;
    const up = n.in ? by.get(n.in) : undefined;
    return up ? times(place(up), own) : own;
  };
  const words: Ink[] = [];
  const rules: Ink[] = [];
  for (const n of nodes) {
    const m = place(n);
    if (n.name === "Hairline") rules.push({ said: "a hairline", at: corners(m, 0, 0, n.w, n.h), holder: n.in });
    if (n.type !== "text") continue;
    const t = n.text!;
    const line = t.line ?? t.size * 1.21;
    t.chars.split("\n").forEach((said, i) => {
      const { w, box } = letters(said, t);
      if (!box) return;
      const x = t.align === "center" ? (n.w - w) / 2 : t.align === "right" ? n.w - w : 0;
      const y = line * (i + 0.5) + t.size * 0.364;
      words.push({ said, at: corners(m, x + box[0], y + box[1], box[2] - box[0], box[3] - box[1]), holder: n.in });
    });
  }
  return { words, rules };
}
/** two turned boxes lie over each other unless a line along one of their sides parts them */
function over(a: Point[], b: Point[]) {
  for (const box of [a, b])
    for (let i = 0; i < 2; i++) {
      const [p, q] = [box[i]!, box[i + 1]!];
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const [ux, uy] = long > 1e-9 ? [(q[0] - p[0]) / long, (q[1] - p[1]) / long] : i ? [0, 1] : [1, 0];
      const on = (pts: Point[]) => pts.map(([x, y]) => x * ux + y * uy);
      const [s, t] = [on(a), on(b)];
      if (Math.max(...s) <= Math.min(...t) + 0.01 || Math.max(...t) <= Math.min(...s) + 0.01) return false;
    }
  return true;
}

// ---------- what is written on them

const LONG = "Two farms on one hillside, a slow natural drying on raised beds, and a roast that stops just before the sugars turn; it is best on its own, a little cooler than you think";
const WORD = "Extraordinarily-uninterrupted-Übergrößenträgeröffnung";
/** every text dial and row the same length of made-up words, so any place is tried with short, long and very long ones */
const LENGTHS: Record<string, { text(d: PluginDial, i: number): string; cell(col: string, row: number): string; rows: number }> = {
  none: { text: () => "", cell: () => "", rows: 0 },
  short: { text: (_, i) => ["Ay", "Tea", "Jug 4"][i % 3]!, cell: (c, r) => (c === "section" ? (r % 4 ? "" : "Hot") : c === "price" ? `${r + 1}` : r % 2 ? "Égg" : "Jam"), rows: 3 },
  long: { text: () => LONG.slice(0, 74), cell: (c, r) => (c === "section" ? (r % 6 ? "" : `Something for the table ${r}`) : c === "price" ? "14.50 / 52.00" : c === "tag" ? "new this week" : LONG.slice(r % 9, 60 + (r % 40))), rows: 24 },
  "very long": { text: (_, i) => (i % 3 ? `${LONG}. ${LONG}` : WORD + WORD), cell: (c, r) => (c === "price" ? "Market price, please ask" : r % 5 ? `${LONG}. ${LONG}` : WORD + WORD), rows: 90 },
};
function said(about: PluginAbout, how: keyof typeof LENGTHS): MadeValues {
  const l = LENGTHS[how]!;
  const out: MadeValues = {};
  about.dials.forEach((d, i) => {
    if (d.kind === "text" && d.id !== "font" && d.id !== "sign") out[d.id] = l.text(d, i);
    if (d.kind === "rows") out[d.id] = Array.from({ length: l.rows }, (_, r) => Object.fromEntries(d.of.map((o) => [o.id, l.cell(o.id, r)])));
  });
  return out;
}
const shapes: VectorNode[] = [
  { id: "a", type: "ellipse", at: 0, x: 0, y: 0, w: 40, h: 40, fills: [{ kind: "solid", color: "#325bb4" }] },
  { id: "b", type: "rect", at: 1, x: 14, y: 4, w: 12, h: 32, fills: [{ kind: "solid", color: "#d9a441" }] },
];
const art = { nodes: shapes, w: 40, h: 40, outline: shapes.map((n) => [outlineOf(n), false]) };

// ---------- the checks

const slow: Array<[number, string, Parameters<typeof engine.ask>[0]]> = [];
function held(name: string, source: string, about: PluginAbout, set: Record<string, unknown>, what: string) {
  const dials = new Set(about.dials.map((d) => d.id));
  const { art: withArt, sheet, ...rest } = set as { art?: boolean; sheet?: [number, number] } & Record<string, unknown>;
  const given = withArt ? Object.fromEntries(about.dials.filter((d) => d.kind === "art").map((d) => [d.id, art])) : {};
  const values = { ...dialValues(about, rest as MadeValues), ...given, w: sheet?.[0] ?? about.size!.w, h: sheet?.[1] ?? about.size!.h };
  const ask = { op: "draw", source, root: "made", with: values } as const;
  const start = performance.now();
  const got = engine.ask<Drawn>(ask);
  slow.push([performance.now() - start, `${name}: ${what}`, ask]);
  // twice for some of them: the rest cost the time
  if (slow.length % 9 === 1) assert.deepEqual(engine.ask<Drawn>(ask), got, `${what}: the same dials draw the same`);
  const nodes = vectorNodesFrom(got.nodes);
  assert.equal(nodes.length, got.nodes.length, `${what}: every shape can be read`);
  const known = new Set(nodes.map((n) => n.id)).add("made");
  assert.ok(nodes.every((n) => known.has(n.in!)), `${what}: every shape is held by one that is there`);
  for (const n of nodes) if (n.edits) assert.ok(dials.has(n.edits.split(".")[0]!), `${what}: ${n.edits} opens no dial`);
  const [w, h] = [got.w ?? values.w, got.h ?? values.h];
  const { words, rules } = inkOf(nodes);
  for (const one of words) for (const [x, y] of one.at) assert.ok(x > -0.02 && y > -0.02 && x < w + 0.02 && y < h + 0.02, `${what}: “${one.said}” leaves the sheet (${x.toFixed(1)}, ${y.toFixed(1)} of ${w} × ${h})`);
  const cut = nodes.filter((n) => n.job === "cut");
  // a round label is cut round: its words stand inside the circle, not only on the sheet
  const ring = cut.find((n) => n.name === "Cut" && n.type === "ellipse");
  if (ring) for (const one of words) for (const [x, y] of one.at) assert.ok(Math.hypot(x - ring.x - ring.w / 2, y - ring.y - ring.h / 2) < ring.w / 2, `${what}: “${one.said}” is cut off by the circle`);
  words.forEach((a, i) => {
    // the letters of words set round a circle stand in a group of their own
    for (const b of words.slice(i + 1)) if (!(a.holder !== "made" && a.holder === b.holder)) assert.ok(!over(a.at, b.at), `${what}: “${a.said}” is printed over “${b.said}”`);
    for (const r of rules) assert.ok(!over(a.at, r.at), `${what}: a hairline runs through “${a.said}”`);
  });
  return { nodes, cut, words, notes: got.notes };
}

for (const name of ["menu", "drink-card", "label"]) {
  const file = join(src, "plugins", `${name}.rhai`);
  const source = readFileSync(file, "utf8");
  const raw = engine.ask<{ dials: unknown[]; looks: unknown[] }>({ op: "about", source });
  const about = pluginAboutFrom(raw)!;

  test(`${name} says what it is`, () => {
    assert.ok(about && about.kind === "make" && about.size?.mm);
    assert.equal(about.dials.length, raw.dials.length, "every dial is read");
    assert.equal(about.looks.length, raw.looks.length);
    for (const l of about.looks)
      for (const [k, v] of Object.entries(l.set)) assert.deepEqual(dialValues(about, l.set)[k], v, `the look ${l.name} sets ${k} to something the dial doesn't take`);
  });

  const sizes = about.dials.find((d) => d.id === (name === "label" ? "for_what" : "size"))! as Extract<PluginDial, { kind: "choice" }>;
  test(`${name}: every look, at every size, with few words and with many`, () => {
    for (const look of about.looks) {
      held(name, source, about, look.set, look.name);
      held(name, source, about, { ...look.set, art: true }, `${look.name}, with pictures`);
      held(name, source, about, { ...look.set, ...said(about, "none") }, `${look.name}, nothing written`);
      for (const size of sizes.of)
        for (const how of ["short", "long", "very long"]) for (const art of how === "long" ? [false, true] : [false]) held(name, source, about, { ...look.set, ...said(about, how), [sizes.id]: size.id, art }, `${look.name}, ${size.id}, ${how}${art ? ", with pictures" : ""}`);
    }
  });

  test(`${name}: on a sheet of any shape`, () => {
    for (const look of about.looks)
      for (const sheet of [[40, 40], [30, 200], [300, 40], [900, 640]] as Array<[number, number]>)
        for (const how of ["short", "long"]) held(name, source, about, { ...look.set, ...said(about, how), size: "sheet", sheet }, `${look.name} on ${sheet.join(" × ")}, ${how}`);
  });

  test(`${name}: every dial from end to end`, () => {
    // each dial on one of the looks, a different one from dial to dial; on all of them with PLUGINS_FULL=1 (over a minute)
    for (const [at, look] of about.looks.entries())
      for (const [i, d] of about.dials.entries()) {
        if (!process.env.PLUGINS_FULL && i % about.looks.length !== at) continue;
        const ends = d.kind === "number" ? [d.min, d.max] : d.kind === "toggle" ? [true, false] : d.kind === "choice" ? d.of.map((o) => o.id) : d.kind === "color" ? ["#000000", "#ffffff"] : d.kind === "seed" ? [1, 2, 3] : [];
        for (const v of ends) held(name, source, about, { ...look.set, [d.id]: v }, `${look.name}, ${d.id} ${v}`);
      }
  });
}

test("cards to cut are cut, scored and engraved, and nothing else is", () => {
  const source = readFileSync(join(src, "plugins", "menu.rhai"), "utf8");
  const about = pluginAboutFrom(engine.ask({ op: "about", source }))!;
  const look = about.looks.find((l) => l.set.how === "cut")!;
  const { nodes, cut, notes } = held("menu", source, about, look.set, look.name);
  const jobs = (j: string) => nodes.filter((n) => n.job === j).length;
  assert.equal(cut.length, jobs("score"), "a hairline before the price on every card");
  assert.equal(jobs("engrave"), nodes.filter((n) => n.type === "text").length);
  assert.equal(jobs("skip"), 1, "the ground is only on the screen");
  assert.ok(cut.every((n) => n.x > 0 && n.y > 0) && notes.some((n) => /sheet 1 of 2/.test(n)));
  const all = (look.set.items as Array<{ name: string }>).map((r) => r.name);
  const next = held("menu", source, about, { ...look.set, cut_sheet: 2 }, "the second sheet");
  assert.equal(cut.length + next.cut.length, all.length, "every line has its card on one of the sheets");
});

test("words that don't go in are said to be cut, and what is left out is said", () => {
  for (const name of ["menu", "drink-card", "label"]) {
    const source = readFileSync(join(src, "plugins", `${name}.rhai`), "utf8");
    const about = pluginAboutFrom(engine.ask({ op: "about", source }))!;
    const { notes } = held(name, source, about, { ...about.looks[0]!.set, ...said(about, "very long") }, `${name}, far too much`);
    assert.ok(notes.some((n) => /^Cut short/.test(n)), notes.join(" | "));
    if (name === "menu") assert.ok(notes.some((n) => /lines were left out/.test(n)), notes.join(" | "));
  }
});

after(() => {
  // the slowest again, in the processor's time: a busy computer makes any one of them late
  const again = slow.sort((a, b) => b[0] - a[0]).slice(0, 5).map(([, what, ask]) => {
    const took = [1, 2, 3].map(() => {
      const start = process.cpuUsage();
      engine.ask(ask);
      const { user, system } = process.cpuUsage(start);
      return (user + system) / 1000;
    });
    return { what, ms: Math.round(Math.min(...took)) };
  });
  console.log(`${slow.length} sheets; the slowest: ${again.map((a) => `${a.ms} ms (${a.what})`).join(", ")}`);
  for (const a of again) assert.ok(a.ms < 400, `${a.what} took ${a.ms} ms`);
});
