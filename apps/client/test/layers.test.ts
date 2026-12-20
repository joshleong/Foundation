/**
 * The layer order's ratchet (DESIGN.md §8). A layer of the page (a place, the floor, a sheet, a menu, the sign-in
 * page) takes its z-index from a `--z-*` token in packages/ui/src/tokens.css, where the order is written once, lowest
 * first. A number left in a component is local to its own card or pane; those are counted, and the count may only
 * fall. A number of 35 or more is page height: each one left is listed with its reason.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const CLIENT = fileURLToPath(new URL("../src", import.meta.url));
const UI = fileURLToPath(new URL("../../../packages/ui/src", import.meta.url));

/** z-index declarations that are a number, not a layer token; may only go down */
const CEILING = 194;

/** numbers at page height that stay, each with its reason; an entry that matches nothing fails (take it out) */
const HIGH: Array<{ file: string; selector: string; why: string }> = [
  { file: "App.css", selector: ".cell-drop-highlight", why: "inside the zoomed world: over the cards of its own section, under the floor" },
  { file: "App.css", selector: ".section-card.section-dragging", why: "inside the world: the section in the hand rides over its neighbours" },
  { file: "characters/council.css", selector: ".section-card[data-council]", why: "inside the world: the council's section over the others" },
  { file: "App.css", selector: ".obj-slot[data-free] > :is(.frame-anchor, .map-anchor, .table-anchor):is(:has(> .ctx-active)", why: "inside the world: a free card that is picked, asked about or resized clears every card's own order (cards count up from 2)" },
  { file: "App.css", selector: ".obj-slot[data-free] > :is(.frame-anchor, .map-anchor, .table-anchor).dragging", why: "the same card while it is carried" },
  { file: "components/section-layout.css", selector: ".sec-mode-chip", why: "inside the world: a section's mode chip over its free cards" },
];
const PAGE_HEIGHT = 35;

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const blank = (m: string) => m.replace(/[^\n]/g, " ");

interface Decl {
  file: string;
  line: number;
  selector: string;
  value: string;
}

function declarations(root: string): Decl[] {
  const out: Decl[] = [];
  for (const path of walk(root).filter((f) => f.endsWith(".css"))) {
    const src = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, blank);
    for (const m of src.matchAll(/z-index:\s*([^;}]+)/g)) {
      const open = src.lastIndexOf("{", m.index);
      const from = Math.max(src.lastIndexOf("}", open), src.lastIndexOf(";", open), src.lastIndexOf("{", open - 1));
      out.push({
        file: relative(root, path).split(sep).join("/"),
        line: src.slice(0, m.index).split("\n").length,
        selector: src.slice(from + 1, open).trim().replace(/\s+/g, " "),
        value: m[1].trim(),
      });
    }
  }
  return out;
}

const all = [...declarations(CLIENT), ...declarations(UI)];
const tokens = [...readFileSync(join(UI, "tokens.css"), "utf8").matchAll(/^\s*--z-([\w-]+):\s*(\d+);/gm)].map((m) => ({ name: m[1], value: Number(m[2]) }));

test("the layer tokens are written once, lowest first", () => {
  assert.ok(tokens.length > 0, "tokens.css has no --z-* tokens");
  assert.equal(new Set(tokens.map((t) => t.name)).size, tokens.length, "a --z-* token is written twice");
  for (let i = 1; i < tokens.length; i++)
    assert.ok(tokens[i].value >= tokens[i - 1].value, `--z-${tokens[i].name} (${tokens[i].value}) is written after --z-${tokens[i - 1].name} (${tokens[i - 1].value}): the list is the order`);
});

test("every layer token a stylesheet names exists, and every token is used", () => {
  const known = new Set(tokens.map((t) => t.name));
  const used = new Set<string>();
  for (const d of all)
    for (const m of d.value.matchAll(/var\(--z-([\w-]+)\)/g)) {
      used.add(m[1]);
      assert.ok(known.has(m[1]), `${d.file}:${d.line} ${d.selector} names --z-${m[1]}, which tokens.css does not have`);
    }
  for (const t of tokens) assert.ok(used.has(t.name), `--z-${t.name} is used by nothing: take it out`);
});

test("a number at page height is a token or is listed with its reason", () => {
  const raw = all.filter((d) => !d.value.includes("var(--z-") && parseInt(d.value, 10) >= PAGE_HEIGHT);
  const matched = new Set<number>();
  for (const d of raw) {
    const i = HIGH.findIndex((h) => h.file === d.file && d.selector.startsWith(h.selector));
    assert.ok(i >= 0, `${d.file}:${d.line} ${d.selector} { z-index: ${d.value} } is a layer of the page: give it a --z-* token (packages/ui/src/tokens.css)`);
    matched.add(i);
  }
  HIGH.forEach((h, i) => assert.ok(matched.has(i), `the exception for ${h.file} ${h.selector} matches nothing: take it out`));
});

test("the count of local z-index numbers only falls", () => {
  const raw = all.filter((d) => !d.value.includes("var(--z-") && d.value !== "auto");
  assert.ok(raw.length <= CEILING, `${raw.length} z-index numbers, over the ceiling of ${CEILING}: a new layer of the page takes a --z-* token, and a local order is rarely needed`);
  assert.equal(raw.length, CEILING, `${raw.length} z-index numbers, under the ceiling of ${CEILING}: lower CEILING to ${raw.length}`);
});
