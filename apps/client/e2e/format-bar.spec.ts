/**
 * Formatting, folded (2026-12-15, Josh: "please provide notes some level of top level formatting options for the
 * notes, as well as the tables, you can make that menu collapsible to maintain the minimal look of the interface"):
 *
 *  1. Folded (the default), a note is written in with nothing under it; ⌘B still bolds. The bar's one button opens
 *     the row, which formats the note as markdown.
 *  2. A table's cells take the same row while picked: bold, a fill, currency, and ⌘I; what is kept is the table's
 *     `cellFormat`, and the cells' words don't change.
 *  3. A second person sees both as they were left; the fold is each person's own, and stays across a reload.
 *
 *   npm run e2e -w @foundation/client -- format-bar
 */

import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, frame, person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-15_format-bar";

type Store = {
  getState(): { notes: Record<string, { text: string }>; tables: Record<string, { cellFormat?: Record<string, Record<string, unknown>> }> };
  workbook: { getCell(t: string, c: number, r: number): { raw: string } | undefined };
};
const st = (p: Page) => p.evaluate(() => (window as unknown as { __foundation: Store }).__foundation.getState());
const noteText = async (p: Page, id: string) => (await st(p)).notes[id]?.text ?? "";
/** pick `word` in the note's words, as a double-click would */
const pick = (p: Page, id: string, word: string) =>
  p.evaluate(
    ([id, word]) => {
      const host = document.querySelector<HTMLElement>(`[data-rich-note="${id}"]`)!;
      host.focus();
      const walk = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const at = n.textContent!.indexOf(word);
        if (at < 0) continue;
        const r = document.createRange();
        r.setStart(n, at);
        r.setEnd(n, at + word.length);
        getSelection()!.removeAllRanges();
        getSelection()!.addRange(r);
        return true;
      }
      return false;
    },
    [id, word] as const,
  );
const night = (p: Page, on: boolean) => p.evaluate((n) => document.documentElement.classList.toggle("is-night", n), on);
const MOD = process.platform === "darwin" ? "Meta" : "Control";
/** a close-up at 2×: the box and what hangs under it (the row is drawn below the card, outside its box) */
async function closeUp(p: Page, el: ReturnType<Page["locator"]>, path: string, below = 64) {
  const b = (await el.boundingBox())!;
  await p.screenshot({ path, clip: { x: b.x - 16, y: b.y - 16, width: b.width + 32, height: b.height + 32 + below }, scale: "device" });
}
const prefs = async (c: BrowserContext) => ((await (await c.request.get(`${CLIENT}/api/prefs`)).json()) as { prefs: Record<string, string> }).prefs;

test.describe.configure({ mode: "serial" });

let ada: { context: BrowserContext; page: Page };
let kai: { context: BrowserContext; page: Page };
let board = "";
let note = "";
let table = "";
const tableSlot = (p: Page) => p.locator(`.obj-slot[data-obj-id="${table}"]`);
const cell = (p: Page, c: number, r: number) => tableSlot(p).locator(".cell").nth(r * 3 + c);

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  ada = await person(browser, "Ada Test", "ada-format@normal.dev");
  kai = await person(browser, "Kai Test", "kai-format@normal.dev");
  for (const p of [ada.page, kai.page]) await p.setViewportSize({ width: 1280, height: 860 });
  const made = await ada.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Formatting ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
  // a new grid is the company's: Kai, a member, writes in it too
  const tool = (name: string, data: object) => ada.context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
  await tool("add_section", { name: "Work" });
  await tool("add_note", { section: "Work", title: "Plan", markdown: "The fan shroud goes to the printer on Monday." });
  await tool("add_table", { section: "Work", name: "Costs", columns: ["Part", "Cost", "Due"], rows: [["Rim", 1234.5, "Mon"], ["Hub", 310, "Tue"]] });
  // Ada starts folded, as everyone does (the suite's helper opens it for the older specs)
  await ada.context.request.post(`${CLIENT}/api/prefs`, { headers: { origin: CLIENT }, data: { key: "format.bar", value: "folded" } });
  for (const p of [ada.page, kai.page]) {
    await p.goto(`/?board=${board}`);
    await expect.poll(async () => Object.keys((await st(p)).tables).length, { timeout: 30_000 }).toBe(1);
    await frame(p, "all");
    await settle(p, 1200);
  }
  const s = await st(ada.page);
  const work = Object.entries((s as unknown as { sections: Record<string, { name: string }> }).sections).find(([, x]) => x.name === "Work")![0];
  for (const p of [ada.page, kai.page]) await frame(p, "section", work);
  note = Object.keys(s.notes)[0];
  table = Object.keys(s.tables)[0];
});

test("1 · folded, a note is written in with nothing under it and ⌘B still bolds; its one button opens the row", async () => {
  const p = ada.page;
  await p.locator(`[data-rich-note="${note}"]`).click();
  await pick(p, note, "fan");
  const card = p.locator(".frame-card.note-card", { has: p.locator(`[data-rich-note="${note}"]`) });
  const toggle = card.locator("[data-format-toggle]");
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await settle(p, 400);
  await expect(card.locator(".rich-bar")).toHaveCount(0);
  await p.screenshot({ path: `${SHOTS}/01_note-folded-night.png` });
  await p.keyboard.press(`${MOD}+b`);
  await expect.poll(() => noteText(p, note)).toContain("**fan**");
  // opened: the row slides out under the note, with the caret still in its words
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(card.locator(".rich-bar")).toBeVisible();
  await pick(p, note, "printer");
  await card.locator('.rich-bar button[aria-label="Italic"]').click();
  await expect.poll(() => noteText(p, note)).toContain("_printer_");
  await settle(p, 500);
  await p.screenshot({ path: `${SHOTS}/02_note-open-night.png` });
  await night(p, false);
  await settle(p, 1200);
  await p.screenshot({ path: `${SHOTS}/03_note-open-day.png` });
  await closeUp(p, card, `${SHOTS}/04_note-open-day-2x.png`);
  await night(p, true);
  // it is Ada's, on the server
  expect((await prefs(ada.context))["format.bar"]).toBe("open");
});

test("2 · a table's picked cells take the row: bold, a fill, currency, ⌘I; the words stay", async () => {
  const p = ada.page;
  await cell(p, 1, 1).click();
  const row = tableSlot(p).locator("[data-table-format]");
  await expect(row).toBeVisible();
  await row.locator('[data-fmt="bold"]').click();
  await row.locator('[data-fmt="num"]').click();
  await p.locator('.fmt-pop [data-num="currency"]').click();
  await row.locator('[data-fmt="colour"]').click();
  await p.locator('.fmt-pop .fmt-swatch.is-fill[data-tone="good"]').click();
  await p.keyboard.press("Escape");
  await tableSlot(p).locator(".sheet").focus();
  await p.keyboard.press(`${MOD}+i`);
  await expect.poll(async () => (await st(p)).tables[table].cellFormat?.["1,1"]).toEqual({ bold: true, num: "currency", fill: "good", italic: true });
  // the row is still out for the picked cells
  await expect(row).toBeVisible();
  await expect(cell(p, 1, 1)).toHaveText("$1,234.50");
  await expect(cell(p, 1, 1)).toHaveAttribute("data-fill", "good");
  expect(await cell(p, 1, 1).evaluate((el) => getComputedStyle(el).fontWeight)).toBe("600");
  // the cell's words are as they were typed
  expect(await p.evaluate(([t]) => (window as unknown as { __foundation: Store }).__foundation.workbook.getCell(t, 1, 1)?.raw, [table])).toBe("1234.5");
  await settle(p, 500);
  await p.screenshot({ path: `${SHOTS}/05_table-open-night.png` });
  await closeUp(p, tableSlot(p).locator(".table-card"), `${SHOTS}/06_table-open-night-2x.png`);
  await night(p, false);
  await settle(p, 1200);
  await p.screenshot({ path: `${SHOTS}/07_table-open-day.png` });
  await closeUp(p, tableSlot(p).locator(".table-card"), `${SHOTS}/08_table-open-day-2x.png`);
  await row.locator('[data-fmt="num"]').click();
  await p.locator(".fmt-pop").screenshot({ path: `${SHOTS}/09_number-menu-day-2x.png`, scale: "device" });
  await p.keyboard.press("Escape");
  await night(p, true);
});

test("3 · Kai sees the note and the cell as Ada left them; the fold is each person's own, and stays", async () => {
  const p = kai.page;
  await expect.poll(() => noteText(p, note)).toContain("_printer_");
  await expect(p.locator(`[data-rich-note="${note}"] strong`)).toHaveText("fan");
  await expect(cell(p, 1, 1)).toHaveText("$1,234.50");
  await expect(cell(p, 1, 1)).toHaveAttribute("data-bold", "true");
  await expect(cell(p, 1, 1)).toHaveAttribute("data-italic", "true");
  await p.screenshot({ path: `${SHOTS}/10_kai-sees-it-night.png` });
  // Ada folds hers; Kai's stays as he left it (open, from the suite's helper)
  const toggle = ada.page.locator(`.obj-slot[data-obj-id="${table}"] [data-format-toggle]`);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect.poll(async () => (await prefs(ada.context))["format.bar"]).toBe("folded");
  expect((await prefs(kai.context))["format.bar"]).toBe("open");
  await expect(ada.page.locator("[data-table-format]")).toHaveCount(0);
  // and across a reload it is still folded, from the server
  await ada.page.evaluate(() => localStorage.removeItem("foundation.format-bar"));
  await ada.page.reload();
  await expect.poll(async () => Object.keys((await st(ada.page)).tables).length, { timeout: 30_000 }).toBe(1);
  await frame(ada.page, "all");
  await settle(ada.page, 1000);
  await expect(ada.page.locator(`.obj-slot[data-obj-id="${table}"] [data-format-toggle]`)).toHaveAttribute("aria-pressed", "false");
});
