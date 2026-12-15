/**
 * A table as a spreadsheet, as Josh asked for it on 2026-12-09: the ring round a picked cell sits on the grid lines;
 * whole rows and columns are picked by their numbers and letters (a drag or Shift takes in more); a column's menu
 * lays its types out two to a line and sorts, filters and marks; a row's menu inserts and moves rows; a cell's menu
 * says what it can take; and a card dragged from the grid onto a cell puts what it says there.
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, frame, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-09_table-sheet";
let page: Page;
let table = "";
let board = "";

test.describe.configure({ mode: "serial" });

type Tbl = { id: string; rows: number; cols: number; filters?: unknown[]; marks?: unknown[] };
type St = { tables: Record<string, Tbl>; notes: Record<string, { id: string; name: string }> };
const st = () => page.evaluate(() => (window as unknown as { __foundation: { getState(): unknown } }).__foundation.getState()) as Promise<St>;
const raw = (c: number, r: number) =>
  page.evaluate(([t, c, r]) => (window as unknown as { __foundation: { workbook: { getCell(t: string, c: number, r: number): { raw: string } | undefined } } }).__foundation.workbook.getCell(t as string, c as number, r as number)?.raw ?? "", [table, c, r] as const);
const column = async (c: number, n: number) => Promise.all(Array.from({ length: n }, (_, r) => raw(c, r)));
const snapTo = async (id: string) => {
  await page.evaluate((id) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), id);
  await settle(page, 1400);
};
const add = async (what: RegExp, at = 0.85) => {
  const sec = page.locator(".section-card[data-section-id]").first();
  const b = (await sec.boundingBox())!;
  // a spot of bare paper: nothing on it but the section itself
  const spot = await page.evaluate(
    ([x, y, w, h, at]) => {
      for (const fy of [at, 0.7, 0.5, 0.3, 0.92]) for (const fx of [0.8, 0.6, 0.4, 0.2, 0.9]) {
        const px = x + w * fx;
        const py = y + h * fy;
        const el = document.elementFromPoint(px, py);
        if (el && el.closest(".section-card") && !el.closest(".obj-slot, button, .section-head")) return { px, py };
      }
      return { px: x + w * 0.8, py: y + h * at };
    },
    [b.x, b.y, b.width, b.height, at] as const,
  );
  await page.mouse.click(spot.px, spot.py, { button: "right" });
  await page.locator(".context-menu .menu-page").getByRole("button", { name: what }).click();
  await expect(page.locator(".context-menu")).toHaveCount(0);
  await settle(page, 900);
};
const t = () => page.locator(`.obj-slot[data-obj-id="${table}"]`);
const cell = (c: number, r: number) => t().locator(".cell").nth(r * 4 + c);

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const p = await person(browser, "Ada Test", "ada-sheet@normal.dev");
  page = p.page;
  const made = await p.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Sheet ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
  await page.goto(`/?board=${board}`);
  await page.waitForFunction(() => (window as unknown as { __foundationBoard: () => { status: string } }).__foundationBoard()?.status === "live");
  await frame(page, "all");
  await add(/^.?\s*Note$/); // a note first, for the drag at the end; the table goes beside it
  await add(/^.?\s*Table$/);
  table = Object.keys((await st()).tables)[0];
  await page.evaluate((id) => {
    const wb = (window as unknown as { __foundation: { workbook: { setCell(t: string, c: number, r: number, v: string): void } } }).__foundation.workbook;
    [
      ["Part", "Qty", "Status"],
      ["Hinge", "10", "open"],
      ["Bracket", "4", "done"],
      ["Panel", "2", "open"],
      ["Screw", "200", "done"],
    ].forEach((row, r) => row.forEach((v, c) => wb.setCell(id, c, r, v)));
  }, table);
  await snapTo(table);
});

test("the ring round a picked cell lies on the grid lines, the same on every side", async () => {
  await cell(1, 2).click();
  await settle(page, 450); // its pop in, done
  const ring = (await t().locator(".sel-ring").boundingBox())!;
  const box = (await cell(1, 2).boundingBox())!;
  const left = (await cell(0, 2).boundingBox())!;
  const above = (await cell(1, 1).boundingBox())!;
  // its neighbours draw the left and top lines (their last pixel), the cell its own right and bottom
  const px = (await page.evaluate(() => window.devicePixelRatio)) || 1;
  const k = box.width / (await cell(1, 2).evaluate((el) => (el as HTMLElement).offsetWidth));
  const near = (a: number, b: number) => Math.abs(a - b) <= 0.6 * k + 0.01 / px;
  expect(near(ring.x, left.x + left.width - k), "left edge on the line between the cells").toBe(true);
  expect(near(ring.y, above.y + above.height - k), "top edge on the line above").toBe(true);
  expect(near(ring.x + ring.width, box.x + box.width), "right edge on the cell's own line").toBe(true);
  expect(near(ring.y + ring.height, box.y + box.height), "bottom edge on the cell's own line").toBe(true);
  await expect(t().locator(".cell.is-head")).toHaveCount(4);
  await page.screenshot({ path: `${SHOTS}/01_picked-cell-night.png` });
});

test("whole columns and rows are picked by their letters and numbers; Shift takes in more", async () => {
  await t().locator('.colhead[data-col="B"]').click({ position: { x: 20, y: 14 } });
  await t().locator('.colhead[data-col="C"]').click({ position: { x: 20, y: 14 }, modifiers: ["Shift"] });
  await expect(t().locator(".colhead.is-whole")).toHaveCount(2);
  await expect(t().locator(".rownum.hl"), "columns picked light no row numbers").toHaveCount(0);
  expect(await t().locator(".sel-ring").evaluate((el) => getComputedStyle(el).borderTopLeftRadius), "square").toBe("0px");
  const ring = (await t().locator(".sel-ring").boundingBox())!;
  const head = (await t().locator('.colhead[data-col="B"]').boundingBox())!;
  expect(ring.y, "the ring takes in the letters").toBeLessThanOrEqual(head.y + 1);
  await expect(t().locator(".cell.in-pick")).toHaveCount(2 * (await st()).tables[table].rows);
  await page.screenshot({ path: `${SHOTS}/02_two-columns-night.png` });

  await t().locator('.rownum[data-row="2"]').click();
  await t().locator('.rownum[data-row="3"]').click({ modifiers: ["Shift"] });
  await expect(t().locator(".rownum.is-whole")).toHaveCount(2);
  await expect(t().locator(".colhead.hl"), "rows picked light no column letters").toHaveCount(0);
  await expect(t().locator(".cell.sel"), "no cell set apart in whole rows").toHaveCount(0);
  await t().locator('.rownum[data-row="2"]').click({ button: "right" });
  const menu = page.locator(".context-menu");
  await expect(menu.getByRole("button", { name: "Move rows 2–3 down" })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/03_row-menu-night.png` });
  await menu.getByRole("button", { name: "Move rows 2–3 down" }).click();
  expect(await column(0, 5)).toEqual(["Part", "Panel", "Hinge", "Bracket", "Screw"]);
  await expect(t().locator('.rownum.is-whole[data-row="3"]')).toHaveCount(1);
});

test("a column's menu lays its types out two to a line, and sorts with the header kept on top", async () => {
  await t().locator('.colhead[data-col="B"]').hover();
  await t().locator('.colhead[data-col="B"] [data-col-menu]').click();
  const tiles = page.locator(".context-menu .menu-tiles .menu-tile");
  await expect(tiles).toHaveCount(7);
  await settle(page, 450); // the menu, opened
  const [a, b] = [(await tiles.nth(0).boundingBox())!, (await tiles.nth(1).boundingBox())!];
  expect(Math.abs(a.y - b.y), "two to a line").toBeLessThan(1);
  expect(b.x).toBeGreaterThan(a.x + a.width - 1);
  await page.screenshot({ path: `${SHOTS}/04_column-menu-night.png` });
  await page.locator(".context-menu").getByRole("button", { name: /smallest first/ }).click();
  expect(await column(0, 5)).toEqual(["Part", "Panel", "Bracket", "Hinge", "Screw"]);
});

test("a filter hides the rows that fail it and says how many; a press shows them again", async () => {
  await t().locator('.colhead[data-col="C"]').click({ button: "right" });
  await page.locator(".context-menu").getByRole("button", { name: /^.?\s*Filter…/ }).click();
  const pop = page.locator('[data-table-rules="filter"]');
  await expect(pop).toBeVisible();
  await pop.locator('[data-rule-op="is"]').click();
  await pop.locator("[data-rule-value]").fill("open");
  await expect(t().locator('.rownum[data-row="3"]')).toHaveCount(0);
  await expect(t().locator("[data-table-unfilter]")).toContainText(`${(await st()).tables[table].rows - 3} hidden`); // all but the header and the two open rows
  await expect(t().locator('.colhead[data-col="C"] .colhead-rules')).toHaveCount(1);
  await page.screenshot({ path: `${SHOTS}/05_filter-night.png` });
  // the first Esc lets go of the words, the next leaves (lib/wayBack.ts)
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
  await t().locator("[data-table-unfilter]").click();
  await expect(t().locator(".rownum")).toHaveCount((await st()).tables[table].rows);
});

test("marks tint the cells that pass their test", async () => {
  await t().locator('.colhead[data-col="B"]').click({ button: "right" });
  await page.locator(".context-menu").getByRole("button", { name: /^.?\s*Marks…/ }).click();
  const pop = page.locator('[data-table-rules="marks"]');
  await pop.locator('[data-rule-op="gt"]').click();
  await pop.locator("[data-rule-value]").fill("5");
  await pop.locator('[data-tone="bad"]').click();
  await pop.locator("[data-rule-add]").click();
  await page.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
  await expect(t().locator('.cell[data-mark="bad"]')).toHaveCount(2);
  await page.screenshot({ path: `${SHOTS}/06_marks-night.png` });
});

test("a cell's menu says what it can take; Sum adds the numbers above it", async () => {
  await cell(1, 5).click({ button: "right" });
  const menu = page.locator(".context-menu");
  await expect(menu.locator(".menu-tiles .menu-tile")).toHaveCount(8);
  await page.screenshot({ path: `${SHOTS}/07_cell-menu-night.png` });
  await menu.getByRole("button", { name: /Sum/ }).click();
  expect(await raw(1, 5)).toBe("=SUM(B2:B5)");
  await expect(cell(1, 5)).toHaveText("216");
});

test("a note dragged from the grid onto a cell puts its words there, and stays where it was", async () => {
  const note = Object.values((await st()).notes)[0];
  await page.evaluate(([id]) => {
    const w = window as unknown as { __foundation: { getState(): { notes: Record<string, object> }; setState(p: object): void } };
    const n = w.__foundation.getState().notes[id];
    w.__foundation.setState({ notes: { ...w.__foundation.getState().notes, [id]: { ...n, text: "Ship Friday" } } });
  }, [note.id]);
  await frame(page, "all");
  await settle(page, 900);
  // a note's bar rises when it is picked: a press on its edge picks it without taking its words
  const card = (await page.locator(`.obj-slot[data-obj-id="${note.id}"] .frame-card`).boundingBox())!;
  await page.mouse.click(card.x + card.width - 6, card.y + card.height / 2);
  await settle(page, 700);
  const grip = page.locator(`.obj-slot[data-obj-id="${note.id}"] .frame-header .grip`).first();
  const from = (await grip.boundingBox())!;
  const to = (await cell(2, 6).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 16; i++) await page.mouse.move(from.x + from.width / 2 + ((to.x + to.width / 2 - from.x - from.width / 2) * i) / 16, from.y + from.height / 2 + ((to.y + to.height / 2 - from.y - from.height / 2) * i) / 16);
  await settle(page, 300);
  await page.mouse.up();
  await settle(page, 600);
  expect(await raw(2, 6)).toMatch(/^=.*!text$/);
  await expect(cell(2, 6)).toHaveText("Ship Friday");
  expect((await st()).notes[note.id], "the note is still on the grid").toBeTruthy();
});

test("by day", async ({ browser }) => {
  // a second person by day, on the same grid
  page = (await person(browser, "Ada Test", "ada-sheet@normal.dev", board, { colorScheme: "light" })).page;
  await waitLive(page);
  await snapTo(table);
  await t().locator('.colhead[data-col="B"]').click({ position: { x: 20, y: 14 } });
  await page.screenshot({ path: `${SHOTS}/08_column-day.png` });
  await t().locator('.colhead[data-col="B"]').hover();
  await t().locator('.colhead[data-col="B"] [data-col-menu]').click();
  await settle(page, 450);
  await page.screenshot({ path: `${SHOTS}/09_column-menu-day.png` });
  await page.keyboard.press("Escape");
  await cell(1, 6).click({ button: "right" });
  await settle(page, 450);
  await page.screenshot({ path: `${SHOTS}/10_cell-menu-day.png` });
  await page.keyboard.press("Escape");
});
