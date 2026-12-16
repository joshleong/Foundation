/** What Rune draws, the DOM owns and a press can reach must agree. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyRemote, getState, gridSized, objectWorldRect, sectionRestRect, setActiveObject, type NoteMeta, type Section, type TableMeta } from "../src/state/store";
import { TOKEN_VARS, buildScene, hitWorld, isIsland, type SceneTokens } from "../src/rune/scene";

const section = (id: string, c: number, rest: Partial<Section> = {}): Section => ({ id, name: id, c0: c, c1: c, r0: 0, r1: 0, ...rest });
const note = (id: string, rest: Partial<NoteMeta> = {}): NoteMeta => ({ id, sectionId: id, name: id, x: 0, y: 0, float: false, bornAt: 1, w: 420, h: 300, text: id, ...rest });
const table: TableMeta = { id: "sheet", sectionId: "pin", name: "Sheet", x: 0, y: 0, float: false, bornAt: 2, cols: 3, rows: 3, pinned: true };
const tokens = Object.fromEntries(Object.keys(TOKEN_VARS).map((k) => [k, [0, 0, 0, 1]])) as SceneTokens;
const opts = { insets: { left: 0, top: 0, right: 0 }, readOnly: false, tokens, paper: true };

applyRemote({
  grids: { "": { cols: Array(8).fill(1560), rows: [1160] } },
  allSections: {
    plain: section("plain", 0),
    flow: section("flow", 1, { mode: "flow" }),
    free: section("free", 2, { mode: "free" }),
    pin: section("pin", 3),
    cells: section("cells", 4),
    nested: section("nested", 5),
    child: section("child", 0, { parent: "nested" }),
    custom: section("custom", 6, { layout: { columns: 4 } }),
  },
  notes: {
    plain: note("plain"),
    flow: note("flow", { side: "right" }),
    free: note("free"),
    cells: note("cells", { cell: { c: 1, r: 0 } }),
    child: note("child"),
    custom: note("custom"),
  },
  tables: { sheet: table },
  maps: {},
  media: {},
  panels: {},
  links: {},
});

test("a web section leaves its cell occupied and takes all its own presses", () => {
  const st = getState();
  const scene = buildScene(st, opts);
  assert.deepEqual(scene.sections.map((s) => s.id), ["plain"]);
  assert.deepEqual(scene.cards.map((c) => c.id), ["plain"]);
  assert.deepEqual(scene.empties.map((e) => e.label), ["H1"]);
  for (const s of Object.values(st.sections)) {
    if (s.id === "plain") continue;
    const rect = sectionRestRect(st.grid, s);
    assert.deepEqual(hitWorld(st, rect.x + 40, rect.y + 80), { section: null, object: null }, s.id);
  }
});

test("a resting note, its wire and its hit area match the editor's snapped grid cells", () => {
  const st = getState();
  const card = buildScene(st, opts).cards[0];
  const drawn = gridSized(st.notes.plain);
  const world = objectWorldRect(st.notes.plain)!;
  assert.equal(drawn.w, 464);
  assert.equal(card.w, drawn.w);
  assert.equal(card.h, drawn.h);
  assert.equal(world.w, drawn.w * card.s);
  assert.equal(hitWorld(st, card.x + world.w - 1, card.y + 10).object, card.id);
  assert.equal(hitWorld(st, card.x + world.w + 1, card.y + 10).object, null);
});

test("a press leaves the note draggable until writing starts, and release or lost selection returns it to Rune", () => {
  setActiveObject("plain");
  const st = getState();
  const card = buildScene(st, opts).cards[0];
  assert.ok(card.active);
  const writing = { ...opts, engaged: card.id };
  assert.deepEqual(buildScene(st, writing).cards, []);
  assert.equal(hitWorld(st, card.x + 10, card.y + 10, writing).object, null);
  assert.deepEqual(buildScene(st, opts).cards, [card]);
  assert.equal(buildScene(st, { ...writing, readOnly: true }).cards[0].id, card.id);
  setActiveObject("flow");
  assert.equal(buildScene(getState(), writing).cards[0].id, card.id);
});

test("cards whose content or controls need the full view remain web cards", () => {
  const st = getState();
  for (const extra of [{ line: true }, { ref: "page" }, { folded: true }, { bare: true }]) {
    assert.ok(isIsland(st, note("plain", extra)));
  }
  assert.ok(isIsland(st, { ...table, pinned: false, colWidths: [180] }));
  assert.ok(isIsland(st, { ...note("photo"), src: "/files/one", media: "image", muted: false, autoplay: false, invert: true }));
});
