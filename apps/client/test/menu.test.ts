/**
 * A right-click menu's layout and its arrow keys (components/menuLayout.ts,
 * 2026-11-17): a section's menu is the council across the top, Add and Live
 * as two columns, and the grid's own actions as a row of icons with the
 * dangerous one last; a plain menu stays a list.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MENU_CLEAR, MENU_OFF, layoutMenu, menuLines, nextLine, nextSpot, placeMenu, type Counts, type MenuGroup, type MenuItem, type Spot } from "../src/components/menuLayout";

const tag = (group: MenuGroup, items: MenuItem[]): MenuItem[] => items.map((it) => ({ ...it, group }));
const SECTION: MenuItem[] = [
  { label: "Council: ask this section's agents…", agent: true },
  ...tag("add", [{ heading: "Add" }, { label: "Note" }, { label: "Table" }]),
  ...tag("live", [{ heading: "Live" }, { label: "Agents card" }, { label: "Huddle" }]),
  ...tag("grid", [{ label: "Open as its own grid" }, { label: "Remove section…", danger: true }, { label: "Insert section left" }, { label: "Split column" }]),
];

test("a menu with groups is laid out in zones; the dangerous action goes last in the icon row", () => {
  const l = layoutMenu(SECTION);
  assert.equal(l.grouped, true);
  assert.deepEqual(l.top.map((i) => i.label), ["Council: ask this section's agents…"]);
  assert.deepEqual(l.add.map((i) => i.label), ["Note", "Table"]);
  assert.deepEqual(l.live.map((i) => i.label), ["Agents card", "Huddle"]);
  assert.deepEqual(l.grid.map((i) => i.label), ["Open as its own grid", "Insert section left", "Split column", "Remove section…"]);
  assert.deepEqual(l.captions, { add: "Add", live: "Live" });
});

test("a menu with no groups stays a list (an empty cell's, a table cell's)", () => {
  const items: MenuItem[] = [{ label: "Create section at B2" }, { divider: true }, { heading: "More" }, { label: "Create it and ask an agent to build it…", agent: true }];
  const l = layoutMenu(items);
  assert.equal(l.grouped, false);
  assert.deepEqual(l.top.map((i) => i.label), ["Create section at B2", "Create it and ask an agent to build it…"]);
  assert.deepEqual([l.add, l.live, l.grid], [[], [], []]);
});

test("the section's own list says where each thing sits, and leaves nothing out (2026-12-11: its names are short, a table menu's size)", () => {
  // read as text: the module itself pulls in the whole store and the app's styles
  const src = readFileSync(new URL("../src/components/sectionMenu.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const between = (a: string, b: string) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  const add = between('...tag("add", [', '...tag("live", [');
  const live = between('...tag("live", [', 'tag("grid", [');
  // the section's own actions: a row of icons where there is no bar to right-click (Rune), and the bar's menu in words
  const grid = src.slice(src.indexOf('tag("grid", ['));
  for (const l of ["Note", "Table", "Map", "Media", "App or page"]) assert.ok(add.includes(`"${l}"`), `Add has ${l}`);
  for (const l of ["Agents card", "Huddle", "Slack channel", "Docker VM", "Kiri VM", "QEMU VM", "3D character", "Mesh", "Pipeline", "Agents"]) assert.ok(live.includes(`"${l}"`), `Live has ${l}`);
  for (const l of ["Back up a level", "Open its grid", "Open as its own grid", "Fill the screen with it", "Insert section left", "Insert section right", "Insert section above", "Insert section below", "Split column", "Split row", "fill the section", "as a card", "Remove section…"])
    assert.ok(grid.includes(l), `the icon row has ${l}`);
  // 2026-12-09: Ping reaches people and agents, so the council is no longer a row of the menu
  assert.ok(!src.includes("Council: ask this section's agents…"), "no council row");
  assert.ok(src.indexOf('label: "Ping…"') < src.indexOf('...tag("add", ['), "Ping leads");
  assert.doesNotMatch(src, /heading: "Sections"/, "the icon row has no caption");
});

const N: Counts = { top: 1, add: 6, live: 7, grid: 8 };
const go = (at: Spot | null, key: Parameters<typeof nextSpot>[2], col: "add" | "live" = "add", n = N) => nextSpot(n, at, key, col);

test("arrows: down from nowhere starts at the top; up from nowhere at the bottom", () => {
  assert.deepEqual(go(null, "ArrowDown"), { zone: "top", i: 0 });
  assert.deepEqual(go(null, "ArrowUp"), { zone: "grid", i: 0 });
  assert.deepEqual(go(null, "Home"), { zone: "top", i: 0 });
  assert.deepEqual(go({ zone: "add", i: 2 }, "End"), { zone: "grid", i: 7 });
});

test("arrows: down and up move within a column and on to the zone above or below", () => {
  assert.deepEqual(go({ zone: "top", i: 0 }, "ArrowDown"), { zone: "add", i: 0 });
  assert.deepEqual(go({ zone: "add", i: 0 }, "ArrowDown"), { zone: "add", i: 1 });
  assert.deepEqual(go({ zone: "add", i: 5 }, "ArrowDown"), { zone: "grid", i: 0 });
  assert.deepEqual(go({ zone: "live", i: 6 }, "ArrowDown", "live"), { zone: "grid", i: 0 });
  assert.deepEqual(go({ zone: "add", i: 0 }, "ArrowUp"), { zone: "top", i: 0 });
  assert.deepEqual(go({ zone: "live", i: 0 }, "ArrowUp", "live"), { zone: "top", i: 0 });
  assert.deepEqual(go({ zone: "grid", i: 3 }, "ArrowDown"), { zone: "top", i: 0 }, "off the end: round to the top");
  assert.deepEqual(go({ zone: "top", i: 0 }, "ArrowUp"), { zone: "grid", i: 0 }, "and off the top: round to the bottom");
});

test("arrows: left and right cross between the columns keeping the row, and walk the icon row", () => {
  assert.deepEqual(go({ zone: "add", i: 3 }, "ArrowRight"), { zone: "live", i: 3 });
  assert.deepEqual(go({ zone: "live", i: 6 }, "ArrowLeft", "live"), { zone: "add", i: 5 }, "a longer column's last row lands on the shorter one's last");
  assert.deepEqual(go({ zone: "add", i: 3 }, "ArrowLeft"), { zone: "add", i: 3 }, "nothing further left");
  assert.deepEqual(go({ zone: "live", i: 1 }, "ArrowRight", "live"), { zone: "live", i: 1 });
  assert.deepEqual(go({ zone: "grid", i: 0 }, "ArrowRight"), { zone: "grid", i: 1 });
  assert.deepEqual(go({ zone: "grid", i: 7 }, "ArrowRight"), { zone: "grid", i: 7 });
  assert.deepEqual(go({ zone: "grid", i: 0 }, "ArrowLeft"), { zone: "grid", i: 0 });
  assert.deepEqual(go({ zone: "top", i: 0 }, "ArrowRight"), { zone: "top", i: 0 });
});

test("arrows: up from the icon row returns to the column the keyboard was last in", () => {
  assert.deepEqual(go({ zone: "grid", i: 4 }, "ArrowUp", "add"), { zone: "add", i: 5 });
  assert.deepEqual(go({ zone: "grid", i: 4 }, "ArrowUp", "live"), { zone: "live", i: 6 });
  assert.deepEqual(go({ zone: "top", i: 0 }, "ArrowDown", "live"), { zone: "live", i: 0 });
});

test("arrows in a plain list: up and down through it, round at the ends; an empty menu goes nowhere", () => {
  const list: Counts = { top: 3, add: 0, live: 0, grid: 0 };
  assert.deepEqual(go(null, "ArrowDown", "add", list), { zone: "top", i: 0 });
  assert.deepEqual(go({ zone: "top", i: 0 }, "ArrowDown", "add", list), { zone: "top", i: 1 });
  assert.deepEqual(go({ zone: "top", i: 2 }, "ArrowDown", "add", list), { zone: "top", i: 0 });
  assert.deepEqual(go({ zone: "top", i: 0 }, "ArrowUp", "add", list), { zone: "top", i: 2 });
  assert.deepEqual(go(null, "ArrowUp", "add", list), { zone: "top", i: 2 });
  assert.equal(go(null, "ArrowDown", "add", { top: 0, add: 0, live: 0, grid: 0 }), null);
  // only a Live column (no Add): the keyboard still finds it
  assert.deepEqual(go({ zone: "top", i: 0 }, "ArrowDown", "add", { top: 1, add: 0, live: 2, grid: 0 }), { zone: "live", i: 0 });
});

// ---------- a plain menu's lines of buttons (2026-12-04, Josh: "the formatting right context menu for notes is too long") ----------

const NOTE: MenuItem[] = [
  { row: "marks", label: "Bold" },
  { row: "marks", label: "Italic" },
  { row: "marks", label: "Link", disabled: true },
  { row: "blocks", label: "Body" },
  { row: "blocks", label: "Title" },
  { row: "clip", label: "Cut" },
  { divider: true },
  { label: "Frame it" },
  { row: "card", label: "Full screen" },
  { row: "card", label: "Remove", danger: true },
];

test("a plain menu's rows gather into lines: a row's buttons on one, a list item on a line of its own", () => {
  const lines = menuLines(NOTE).map((l) => l.map((i) => i.label));
  assert.deepEqual(lines, [["Bold", "Italic", "Link"], ["Body", "Title"], ["Cut"], ["Frame it"], ["Full screen", "Remove"]]);
  // the same row name either side of a divider is two lines
  assert.equal(menuLines([{ row: "a", label: "1" }, { divider: true }, { row: "a", label: "2" }]).length, 2);
});

test("in a plain menu, up and down move a line, left and right walk along it", () => {
  const lens = [3, 2, 1, 1, 2];
  assert.deepEqual(nextLine(lens, null, "ArrowDown"), { r: 0, c: 0 });
  assert.deepEqual(nextLine(lens, null, "ArrowUp"), { r: 4, c: 0 });
  assert.deepEqual(nextLine(lens, { r: 0, c: 0 }, "ArrowRight"), { r: 0, c: 1 });
  assert.deepEqual(nextLine(lens, { r: 0, c: 2 }, "ArrowRight"), { r: 0, c: 2 }, "the end of a line holds");
  assert.deepEqual(nextLine(lens, { r: 0, c: 2 }, "ArrowDown"), { r: 1, c: 1 }, "as near the same place as the next line has");
  assert.deepEqual(nextLine(lens, { r: 4, c: 1 }, "ArrowDown"), { r: 0, c: 1 }, "round the end to the top");
  assert.deepEqual(nextLine(lens, { r: 0, c: 0 }, "ArrowUp"), { r: 4, c: 0 }, "round the top to the end");
  assert.deepEqual(nextLine(lens, { r: 2, c: 0 }, "End"), { r: 4, c: 1 });
  assert.deepEqual(nextLine([0, 2, 0, 1], { r: 1, c: 1 }, "ArrowDown"), { r: 3, c: 0 }, "an empty line (all disabled) is skipped");
  assert.equal(nextLine([0, 0], null, "ArrowDown"), null);
});

// ---------- where a menu opens (2026-12-20, Josh: "too close to the primitives, they should be further to the right and down") ----------

const VIEW = { w: 1440, h: 900 };
const SIZE = { w: 240, h: 400 };

test("a menu with no card opens at its point, kept inside the window", () => {
  assert.deepEqual(placeMenu({ x: 300, y: 200 }, SIZE, VIEW), { x: 300, y: 200 });
  assert.deepEqual(placeMenu({ x: 1400, y: 880 }, SIZE, VIEW), { x: 1440 - 240 - 8, y: 900 - 400 - 8 });
});

test("over a tall card (a picture, a note) the menu steps right of the pointer and below it", () => {
  const picture = { left: 100, top: 100, right: 700, bottom: 600 };
  assert.deepEqual(placeMenu({ x: 300, y: 200 }, SIZE, VIEW, picture), { x: 300 + MENU_OFF, y: 200 + MENU_OFF });
});

test("over a small card (a Text) the menu goes clear of it: under it, else over it, else beside it", () => {
  const text = { left: 400, top: 300, right: 760, bottom: 370 };
  assert.deepEqual(placeMenu({ x: 500, y: 330 }, SIZE, VIEW, text), { x: 500 + MENU_OFF, y: 370 + MENU_CLEAR }, "under it");
  const low = { left: 400, top: 600, right: 760, bottom: 670 };
  assert.deepEqual(placeMenu({ x: 500, y: 630 }, SIZE, VIEW, low), { x: 500 + MENU_OFF, y: 600 - MENU_CLEAR - 400 }, "no room under: over it");
  const tallMenu = { w: 240, h: 700 };
  const mid = { left: 400, top: 400, right: 760, bottom: 470 };
  assert.deepEqual(placeMenu({ x: 500, y: 430 }, tallMenu, VIEW, mid), { x: 760 + MENU_CLEAR, y: 900 - 700 - 8 }, "no room under or over: beside it");
  const wide = { left: 300, top: 400, right: 1400, bottom: 470 };
  const p = placeMenu({ x: 500, y: 430 }, { w: 400, h: 700 }, VIEW, wide);
  assert.deepEqual(p, { x: 500 + MENU_OFF, y: 900 - 700 - 8 }, "no room anywhere: by the pointer, inside the window");
});
