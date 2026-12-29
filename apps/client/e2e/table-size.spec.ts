/**
 * A table's size and its shape on the grid (2026-12-14, Josh: "Resizing the table should resize the whole table, not
 * reveal more columns and rows or empty space, hovering over the edges between rows and columns should have a small
 * insert telegraph animation if you want to create a column or row in between. The add row or add column should
 * extend from the grey interface as a bump"). It replaces the 2026-12-06 rule, where the corner sized the card and
 * the cells scrolled inside it.
 *
 *   - the corner scales every column and row by the same share: the card is its cells, nothing hidden or blank;
 *     a double-click gives back the standard sizes;
 *   - the line between two letters (near its top) or two numbers (near its left end) shows a pip and a line where a
 *     column or row would go, and a press puts one there;
 *   - a bump out of the letters' strip adds a column, one out of the numbers' strip a row.
 *
 *   npm run e2e -w @foundation/client -- table-size
 */
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-14_table-scale-merge";
type T = { id: string; w?: number; h?: number; cols: number; rows: number; colWidths?: (number | null)[]; rowHeights?: (number | null)[] };
type Store = { getState(): { tables: Record<string, T> }; setState(p: object): void };

const tables = (p: Page) => p.evaluate(() => Object.values((window as unknown as { __foundation: Store }).__foundation.getState().tables));
const snap = async (p: Page, id: string) => {
  await p.mouse.move(4, 450);
  await p.evaluate((i) => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: "object", id: i, nonce: Math.random() } }), id);
  await settle(p, 1500);
};
/** a close-up of the table's top-left, at the page's own 2× */
const closeUp = async (p: Page, path: string, w = 520, h = 260) => {
  const b = (await p.locator(".table-anchor .table-card").first().boundingBox())!;
  await p.screenshot({ path, clip: { x: Math.max(0, b.x - 30), y: Math.max(0, b.y - 10), width: w, height: h } });
};

for (const scheme of ["dark", "light"] as const) {
  const tone = scheme === "dark" ? "night" : "day";
  test(`the corner scales the whole table; edges telegraph an insert; bumps add a column and a row (${tone})`, async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    const { page, context } = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: scheme, deviceScaleFactor: 2 });
    const made = await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Size ${tone} ${Date.now().toString(36)}` } });
    const board = ((await made.json()) as { id: string }).id;
    const tool = (name: string, data: object) => context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
    await tool("add_section", { name: "Stock" });
    const rows = Array.from({ length: 6 }, (_, i) => [`Part ${i + 1}`, String(10 + i), "bin " + (i % 4)]);
    await tool("add_table", { section: "Stock", name: "On hand", columns: ["Part", "Count", "Where"], rows });
    await page.goto(`/?board=${board}`);
    await expect.poll(async () => (await tables(page)).length, { timeout: 30_000 }).toBe(1);
    const id = (await tables(page))[0].id;
    await snap(page, id);

    const anchor = page.locator(".table-anchor").first();
    const card = anchor.locator(".table-card");
    const sheet = anchor.locator(".sheet");
    const before = (await card.boundingBox())!;
    const colB = (await anchor.locator('.colhead[data-col="B"]').boundingBox())!;

    // ---- the corner: larger, then smaller; the columns and rows follow, and the card stays its cells ----
    await card.hover();
    const corner = anchor.locator(".table-resize");
    await expect(corner).toBeVisible();
    let c = (await corner.boundingBox())!;
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    await page.mouse.down();
    await page.mouse.move(c.x + before.width * 0.5, c.y + before.height * 0.3, { steps: 10 });
    await page.mouse.up();
    await settle(page, 400);
    const big = (await tables(page))[0];
    expect(big.w, "no card size is kept: the cells are the size").toBeUndefined();
    expect(big.colWidths?.length).toBe(3);
    expect(new Set(big.colWidths).size, "every column by the same share").toBe(1);
    const grown = (await card.boundingBox())!;
    expect(grown.width).toBeGreaterThan(before.width * 1.3);
    const colB2 = (await anchor.locator('.colhead[data-col="B"]').boundingBox())!;
    expect(colB2.width, "a column itself grew, rather than more of the sheet showing").toBeGreaterThan(colB.width * 1.3);
    expect(await sheet.evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1), "nothing hidden inside").toBe(true);
    // the card ends where the cells end: no blank below or beside them
    const lastCell = (await anchor.locator(".cell").last().boundingBox())!;
    const sheetBox = (await sheet.boundingBox())!;
    expect(Math.abs(lastCell.x + lastCell.width - (sheetBox.x + sheetBox.width))).toBeLessThan(2);
    expect(Math.abs(lastCell.y + lastCell.height - (sheetBox.y + sheetBox.height))).toBeLessThan(2);
    await page.mouse.move(4, 450);
    await settle(page, 300);
    await page.screenshot({ path: `${SHOTS}/01_scaled-up-${tone}.png` });

    c = (await corner.boundingBox())!;
    await card.hover();
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    await page.mouse.down();
    await page.mouse.move(c.x - grown.width * 0.55, c.y - grown.height * 0.4, { steps: 10 });
    await page.mouse.up();
    await settle(page, 400);
    const small = (await tables(page))[0];
    expect(small.colWidths![0]!).toBeLessThan(148);
    expect(await sheet.evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1), "smaller, every cell still in sight").toBe(true);
    await expect(anchor.locator(".cell")).toHaveCount(3 * 7);
    await page.mouse.move(4, 450);
    await settle(page, 300);
    await page.screenshot({ path: `${SHOTS}/02_scaled-down-${tone}.png` });

    await card.hover();
    await corner.dblclick();
    await expect.poll(async () => (await tables(page))[0].colWidths).toBeUndefined();
    await settle(page, 400);

    // ---- an insert, told on the line between B and C, then made ----
    const ins = anchor.locator('[data-table-insert="col:2"]');
    await ins.hover();
    await settle(page, 260);
    const pip = ins.locator(".table-insert-pip");
    expect(Number(await pip.evaluate((el) => getComputedStyle(el).opacity))).toBeGreaterThan(0.95);
    expect(await ins.evaluate((el) => getComputedStyle(el, "::after").opacity)).toBe("1");
    await closeUp(page, `${SHOTS}/03_insert-column-telegraph-${tone}.png`, 520, 330);
    await ins.click();
    await expect.poll(async () => (await tables(page))[0].cols).toBe(4);
    await expect(anchor.locator('.colhead[data-col="C"].is-whole'), "the new column is picked").toHaveCount(1);
    expect(await page.evaluate((i) => (window as unknown as { __foundation: { workbook: { getCell(t: string, c: number, r: number): { raw: string } | undefined } } }).__foundation.workbook.getCell(i, 3, 1)?.raw, id)).toMatch(/^bin /);

    const rowIns = anchor.locator('[data-table-insert="row:3"]');
    await rowIns.hover();
    await settle(page, 260);
    expect(Number(await rowIns.locator(".table-insert-pip").evaluate((el) => getComputedStyle(el).opacity))).toBeGreaterThan(0.95);
    await closeUp(page, `${SHOTS}/04_insert-row-telegraph-${tone}.png`, 640, 300);
    await rowIns.click();
    await expect.poll(async () => (await tables(page))[0].rows).toBe(8);

    // ---- the bumps: out of the strips while the table is picked (2026-12-18, the corner tools) ----
    await page.mouse.move(4, 450);
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      (window as unknown as { __foundation: Store }).__foundation.setState({ activeObjectId: null });
    });
    await settle(page, 300);
    const colBump = anchor.locator('[data-table-add="col"]');
    expect(Number(await colBump.evaluate((el) => getComputedStyle(el).opacity)), "tucked away at rest").toBe(0);
    await card.click({ position: { x: 60, y: 120 } });
    await settle(page, 300);
    expect(Number(await colBump.evaluate((el) => getComputedStyle(el).opacity))).toBe(1);
    const bump = (await colBump.boundingBox())!;
    const strip = (await anchor.locator(".colhead").last().boundingBox())!;
    const cardNow = (await card.boundingBox())!;
    expect(Math.abs(bump.x - (strip.x + strip.width)), "it starts where the letters' strip ends: no gap").toBeLessThan(1.5);
    expect(bump.x + bump.width, "and reaches past the card's grey rim").toBeGreaterThan(cardNow.x + cardNow.width + 12);
    expect(Math.abs(bump.y - strip.y), "level with the letters' strip").toBeLessThan(3);
    const rowBump = anchor.locator('[data-table-add="row"]');
    const rb = (await rowBump.boundingBox())!;
    expect(rb.y + rb.height).toBeGreaterThan(cardNow.y + cardNow.height + 12);
    await page.screenshot({ path: `${SHOTS}/05_bumps-${tone}.png` });
    await colBump.hover();
    await settle(page, 250);
    const b = (await card.boundingBox())!;
    await page.screenshot({ path: `${SHOTS}/06_column-bump-close-${tone}.png`, clip: { x: b.x + b.width - 220, y: b.y + 20, width: 300, height: 140 } });
    await colBump.click();
    await expect.poll(async () => (await tables(page))[0].cols).toBe(5);
    await card.hover({ position: { x: 60, y: 120 } });
    await rowBump.click();
    await expect.poll(async () => (await tables(page))[0].rows).toBe(9);
    await context.close();
  });
}
