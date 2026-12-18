/**
 * Merged cells, the coordinate system and pictures in a table (2026-12-14, Josh: "I'd like the ability to merge rows
 * and have traditional spreadsheet functions, and the right coordinate system to back that up for references, I'd
 * like to have the ability to move an image from one row to the other, right now when you move an image into the
 * table it copies, it should just move it in there, and be copyable so that I can copy an image and paste it in a
 * table cell or in the section again").
 *
 *   npm run e2e -w @foundation/client -- table-merge
 */
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, frame } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-14_table-scale-merge";
type M = { c0: number; r0: number; c1: number; r1: number };
type St = { tables: Record<string, { id: string; rows: number; cols: number; merges?: M[] }>; media: Record<string, { id: string; name: string; src: string }>; sections: Record<string, { id: string }> };
type W = { __foundation: { getState(): St; setState(p: object): void; workbook: { getCell(t: string, c: number, r: number): { raw: string; value: unknown } | undefined; setCell(t: string, c: number, r: number, v: string): void } } };

let page: Page;
let table = "";
test.describe.configure({ mode: "serial" });

const st = () => page.evaluate(() => (window as unknown as W).__foundation.getState()) as Promise<St>;
const raw = (c: number, r: number) => page.evaluate(([t, c, r]) => (window as unknown as W).__foundation.workbook.getCell(t as string, c as number, r as number)?.raw ?? "", [table, c, r] as const);
const value = (c: number, r: number) => page.evaluate(([t, c, r]) => (window as unknown as W).__foundation.workbook.getCell(t as string, c as number, r as number)?.value, [table, c, r] as const);
const slot = () => page.locator(`.obj-slot[data-obj-id="${table}"]`);
const cellAt = (c: number, r: number) => slot().locator(`[data-cell-drop="${table}:${c}:${r}"]`);
const snapTo = async (id: string) => {
  await page.mouse.move(4, 450);
  await page.evaluate((id) => (window as unknown as W).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), id);
  await settle(page, 1400);
};
/** a picture card in the section, its picture drawn here (a data: picture, so nothing is uploaded) */
const putPicture = (name: string) =>
  page.evaluate(([name, table]) => {
    const w = window as unknown as W;
    const cv = document.createElement("canvas");
    cv.width = 160;
    cv.height = 100;
    const g = cv.getContext("2d")!;
    const grad = g.createLinearGradient(0, 0, 160, 100);
    grad.addColorStop(0, "#3b82f6");
    grad.addColorStop(1, "#f59e0b");
    g.fillStyle = grad;
    g.fillRect(0, 0, 160, 100);
    const s = w.__foundation.getState();
    const sec = (s.tables[table] as unknown as { sectionId: string }).sectionId;
    const id = `media-${Math.random().toString(36).slice(2, 8)}`;
    w.__foundation.setState({ media: { ...s.media, [id]: { id, sectionId: sec, name, x: 0, y: 0, w: 240, h: 150, src: cv.toDataURL("image/png"), media: "image", autoplay: false, muted: true, float: false, bornAt: Date.now() } } });
    return id;
  }, [name, table] as const);
const dragTo = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 16; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 16, from.y + ((to.y - from.y) * i) / 16);
  await settle(page, 300);
  await page.mouse.up();
  await settle(page, 600);
};
const mid = (b: { x: number; y: number; width: number; height: number }) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const p = await person(browser, "Ada Test", "ada-merge@normal.dev", "company", { colorScheme: "light", deviceScaleFactor: 2 });
  page = p.page;
  const made = await p.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Merge ${Date.now().toString(36)}` } });
  const board = ((await made.json()) as { id: string }).id;
  const tool = (name: string, data: object) => p.context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
  await tool("add_section", { name: "Parts" });
  await tool("add_table", {
    section: "Parts",
    name: "Kit",
    columns: ["Group", "Part", "Qty", "Picture"],
    rows: [
      ["Frame", "Rail", "4", ""],
      ["Frame", "Bracket", "8", ""],
      ["Drive", "Motor", "1", ""],
      ["Drive", "Belt", "2", ""],
    ],
  });
  await page.goto(`/?board=${board}`);
  await expect.poll(async () => Object.keys((await st()).tables).length, { timeout: 30_000 }).toBe(1);
  table = Object.keys((await st()).tables)[0];
  await snapTo(table);
});

test("two rows' cells merged into one: the top keeps its words, the block is drawn once, and comes apart again", async () => {
  await cellAt(0, 1).click();
  await cellAt(0, 2).click({ modifiers: ["Shift"] });
  await cellAt(0, 2).click({ button: "right" });
  await settle(page, 400);
  await page.screenshot({ path: `${SHOTS}/07_merge-menu-day.png` });
  await page.locator(".context-menu").getByRole("button", { name: /^.?\s*Merge rows$/ }).click();
  await expect.poll(async () => (await st()).tables[table].merges).toEqual([{ c0: 0, r0: 1, c1: 0, r1: 2 }]);
  expect(await raw(0, 1)).toBe("Frame");
  expect(await raw(0, 2), "the cell under it is emptied, as a spreadsheet does").toBe("");
  await expect(cellAt(0, 2)).toHaveCount(0);
  const merged = (await cellAt(0, 1).boundingBox())!;
  const one = (await cellAt(1, 1).boundingBox())!;
  expect(merged.height).toBeGreaterThan(one.height * 1.9);
  // the next pair, by the row numbers this time: rows 4 and 5, each column down
  await slot().locator('.rownum[data-row="4"]').click();
  await slot().locator('.rownum[data-row="5"]').click({ modifiers: ["Shift"] });
  await slot().locator('.rownum[data-row="5"]').click({ button: "right" });
  await page.locator(".context-menu").getByRole("button", { name: /Merge rows in each column/ }).click();
  await expect.poll(async () => (await st()).tables[table].merges?.length).toBe(5);
  // the keyboard steps out of a merged block from its far side
  await cellAt(0, 1).click();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.type("x");
  await page.keyboard.press("Escape");
  expect(await raw(0, 3), "Esc leaves the cell as it was").toBe("Drive");
  await page.mouse.move(4, 450);
  await settle(page, 400);
  await page.screenshot({ path: `${SHOTS}/08_merged-day.png` });
  // and apart: one block from its cell's menu, then the rest from their rows' menu
  await cellAt(1, 3).click({ button: "right" });
  await page.locator(".context-menu").getByRole("button", { name: /^.?\s*Unmerge$/ }).click();
  await expect.poll(async () => (await st()).tables[table].merges?.length).toBe(4);
  await slot().locator('.rownum[data-row="4"]').click({ button: "right" });
  await page.locator(".context-menu").getByRole("button", { name: /^.?\s*Unmerge$/ }).click();
  await expect.poll(async () => (await st()).tables[table].merges).toEqual([{ c0: 0, r0: 1, c1: 0, r1: 2 }]);
});

test("references hold with $, and ROW and COLUMN say where a cell is", async () => {
  // a running total in E: the top of the range is held, the foot follows the row when it is filled down
  await slot().locator('[data-table-add="col"]').evaluate((el) => (el as HTMLButtonElement).click());
  await expect.poll(async () => (await st()).tables[table].cols).toBe(5);
  await cellAt(4, 1).dblclick();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("=SUM(C$2:C2)");
  await page.keyboard.press("Enter");
  await cellAt(4, 1).click();
  await cellAt(4, 4).click({ modifiers: ["Shift"] });
  await page.keyboard.press("Control+d");
  await expect.poll(() => raw(4, 4)).toBe("=SUM(C$2:C5)");
  expect(await value(4, 4), "4 + 8 + 1, and C5 was emptied by its merge").toBe(13);
  await cellAt(4, 0).dblclick();
  await page.keyboard.press("Control+a");
  await page.keyboard.type('=ADDRESS(ROW(), COLUMN(), 4)&" total"');
  await page.keyboard.press("Enter");
  await expect.poll(() => value(4, 0)).toBe("E1 total");
});

test("a picture card dropped on a cell moves into it: the card is gone, the cell has the picture", async () => {
  const pic = await putPicture("Rail photo");
  await frame(page, "all");
  await settle(page, 900);
  await snapTo(table);
  const card = page.locator(`.obj-slot[data-obj-id="${pic}"]`);
  await expect(card).toHaveCount(1);
  const box = (await card.locator(".frame-card, .media-card").first().boundingBox())!;
  await page.mouse.click(box.x + box.width - 6, box.y + box.height / 2);
  await settle(page, 500);
  const grip = card.locator(".frame-header .grip, .grip").first();
  const from = (await grip.boundingBox()) ?? { x: box.x + 20, y: box.y + 10, width: 0, height: 0 };
  await dragTo(mid(from), mid((await cellAt(3, 1).boundingBox())!));
  await expect.poll(async () => (await st()).media[pic], { message: "the card went into the cell" }).toBeUndefined();
  expect(await raw(3, 1)).toMatch(/^img::Rail photo::data:image\/png/);
  await expect(cellAt(3, 1).locator("img.cell-img")).toHaveCount(1);
});

test("a picture pulled from one row's cell to another's moves there", async () => {
  const from = mid((await cellAt(3, 1).locator("img.cell-img").boundingBox())!);
  const to = mid((await cellAt(3, 3).boundingBox())!);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 12, from.y + ((to.y - from.y) * i) / 12);
  await settle(page, 250);
  await expect(page.locator(".cell-pic-ghost")).toHaveCount(1);
  await expect(cellAt(3, 3)).toHaveClass(/is-carry-target/);
  await page.screenshot({ path: `${SHOTS}/09_picture-carried-day.png` });
  await page.mouse.up();
  await settle(page, 400);
  expect(await raw(3, 1)).toBe("");
  expect(await raw(3, 3)).toMatch(/^img::Rail photo::/);
  await expect(page.locator(".cell-pic-ghost")).toHaveCount(0);
});

test("a picture copied from a cell pastes into another cell, and onto the section as a card", async () => {
  await cellAt(3, 3).click();
  await page.keyboard.press("Control+c");
  await cellAt(3, 4).click();
  await page.keyboard.press("Control+v");
  await expect.poll(() => raw(3, 4)).toMatch(/^img::Rail photo::/);
  expect(await raw(3, 3), "a copy leaves it where it was").toMatch(/^img::Rail photo::/);
  // onto the section: the pointer on its bare paper, the grid holding the keys
  const sec = (await page.locator(".section-card[data-section-id]", { has: slot() }).boundingBox())!;
  const spot = await page.evaluate(([x, y, w, h]) => {
    for (const fy of [0.85, 0.7, 0.5]) for (const fx of [0.85, 0.65, 0.4, 0.2]) {
      const el = document.elementFromPoint(x + w * fx, y + h * fy);
      if (el && el.closest(".section-card") && !el.closest(".obj-slot, button, .section-head")) return { x: x + w * fx, y: y + h * fy };
    }
    return { x: x + w * 0.85, y: y + h * 0.85 };
  }, [sec.x, sec.y, sec.width, sec.height] as const);
  await page.mouse.click(spot.x, spot.y);
  await settle(page, 300);
  await page.keyboard.press("Control+v");
  await expect.poll(async () => Object.values((await st()).media).filter((m) => m.name === "Rail photo").length).toBe(1);
  await settle(page, 600);
  await page.mouse.move(4, 450);
  await page.screenshot({ path: `${SHOTS}/10_picture-pasted-on-section-day.png` });
});

test("a picture pulled out of a cell onto the section becomes a card there, and its cell is emptied", async () => {
  const before = Object.keys((await st()).media).length;
  const from = mid((await cellAt(3, 4).locator("img.cell-img").boundingBox())!);
  const sec = (await page.locator(".section-card[data-section-id]", { has: slot() }).boundingBox())!;
  const tb = (await slot().boundingBox())!;
  // bare paper beside or under the table
  // bare paper of the table's section, in sight: below the table, or beside it
  const to = await page.evaluate(([x, y, w, h, tx, ty, tw, th]) => {
    const x0 = Math.max(x, 0), y0 = Math.max(y, 0), x1 = Math.min(x + w, innerWidth), y1 = Math.min(y + h, innerHeight);
    for (let py = y1 - 20; py > y0; py -= 24) for (let px = x0 + 20; px < x1; px += 24) {
      if (px > tx - 10 && px < tx + tw + 10 && py > ty - 10 && py < ty + th + 10) continue;
      const el = document.elementFromPoint(px, py);
      if (el && el.closest(".section-card") && !el.closest(".obj-slot, button, .section-head, .section-header")) return { x: px, y: py };
    }
    return null;
  }, [sec.x, sec.y, sec.width, sec.height, tb.x, tb.y, tb.width, tb.height] as const);
  expect(to, "bare paper in sight").not.toBeNull();
  if (!to) return;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 16; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 16, from.y + ((to.y - from.y) * i) / 16);
  await settle(page, 300);
  await page.screenshot({ path: `${SHOTS}/11_picture-out-to-section-day.png` });
  await expect(page.locator(".section-card.is-carry-target"), "the section it would land in is marked").toHaveCount(1);
  await page.mouse.up();
  await settle(page, 600);
  await expect.poll(async () => Object.keys((await st()).media).length).toBe(before + 1);
  expect(await raw(3, 4)).toBe("");
});
