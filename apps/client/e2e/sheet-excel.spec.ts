/**
 * The full-size table as a spreadsheet (2026-12-31, Josh: "let's get it up to excel level of functionality and
 * capabilties … there is no redo or undo … formatting options needed, conditional formatting, title is too big"). In a
 * real browser, on its own server: the keyboard, the pointer, the clipboard, the ribbon, the panel, and what a viewer
 * can't do.
 */
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, selectCard, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-31_sheet-excel";
const MOD = process.platform === "darwin" ? "Meta" : "Control";
let page: Page;
let ctx: BrowserContext;
let board = "";
let id = "";

const tool = async <T = unknown>(name: string, data: object): Promise<T> => {
  const r = await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data: { request_id: `${name}-${Math.random()}`, ...data } });
  if (!r.ok()) throw new Error(`${name}: ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { result: T }).result;
};
const cell = (ref: string, p = page) => p.locator(`.sheet-page [data-cell="${ref}"]`);
const bar = () => page.locator("[data-sheet-bar]");
const nameBox = () => page.locator(".sheet-name-box");
const meta = () => page.evaluate((t) => (window as unknown as { __foundation: { getState(): { tables: Record<string, Record<string, unknown>> } } }).__foundation.getState().tables[t], id);
const key = (k: string) => page.keyboard.press(k);
const toolBtn = async (k: string) => {
  const b = page.locator(`[data-sheet-tool="${k}"]`);
  if (!(await b.count())) await page.locator(".sheet-ribbon [data-rich-more]").click();
  return b;
};
const shot = async (name: string, p = page) => {
  await settle(p, 250);
  await p.screenshot({ path: `${SHOTS}/${name}.png` });
};
async function open(p: Page) {
  await p.goto(`/?board=${encodeURIComponent(board)}`);
  await p.waitForFunction(() => document.querySelectorAll(".table-card").length >= 1, undefined, { timeout: 30_000 });
  const pill = await selectCard(p.locator(`.obj-slot[data-obj-id="${id}"]`));
  await pill.locator("[data-table-sheet]").click();
  await expect(p.locator(".sheet-page")).toBeVisible();
}

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const a = await person(browser, "Ada Test", "ada@normal.dev");
  ctx = a.context;
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  board = ((await (await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `Excel ${Date.now().toString(36)}` } })).json()) as { id: string }).id;
  await tool("add_section", { name: "Report" });
  id = (await tool<{ id: string }>("add_table", {
    section: "Report",
    name: "Sales",
    columns: ["Region", "Plan", "Sold", "Share", "Status"],
    rows: [["North", 1200, 1380, "", "Ahead"], ["South", 900, 610, "", "Behind"], ["East", 1500, 1490, "", "On plan"], ["West", 700, 910, "", "Ahead"]],
  })).id;
  await tool("add_table", { section: "Report", name: "Costs", columns: ["Item", "Cost"], rows: [["Steel", 40]] });
  page = await ctx.newPage();
  await page.setViewportSize({ width: 1600, height: 900 });
  await open(page);
});

test("it opens slim: a small title, a ribbon, no panel, and undo and redo that know whether they can", async () => {
  await expect(page.locator(".sheet-title")).toHaveCSS("font-size", "14px");
  await expect(page.locator(".sheet-side")).toHaveCount(0);
  await expect(page.locator("[data-sheet-grid]")).toBeFocused();
  await cell("A6").click();
  await page.keyboard.type("Total");
  await key("Tab");
  await page.keyboard.type("=sum(");
  // arrows point while a formula wants a cell
  await key("ArrowUp");
  await key("Shift+ArrowUp");
  await key("Shift+ArrowUp");
  await key("Shift+ArrowUp");
  await expect(page.locator("[data-sheet-editor]")).toHaveValue("=sum(B2:B5");
  // the bracket left open is closed for them
  await key("Enter");
  await expect(cell("B6")).toHaveText("4,300");
  // a run of Tab goes back under where it began
  await expect(nameBox()).toHaveText("A7");
  await key(`${MOD}+z`);
  await expect(cell("B6")).toHaveText("");
  await expect(nameBox()).toHaveText("B6");
  await (await toolBtn("redo")).click();
  await expect(cell("B6")).toHaveText("4,300");
  await (await toolBtn("undo")).click();
  await expect(cell("B6")).toHaveText("");
  await key(`${MOD}+y`);
  await expect(cell("B6")).toHaveText("4,300");
});

test("the keyboard moves as a spreadsheet's does", async () => {
  await cell("A1").click();
  await key(`${MOD}+ArrowDown`);
  await expect(nameBox()).toHaveText("A6");
  await key(`${MOD}+Home`);
  await expect(nameBox()).toHaveText("A1");
  await key("End");
  await expect(nameBox()).toHaveText("E1");
  await key(`${MOD}+Space`);
  await expect(nameBox()).toHaveText("E:E");
  await cell("B3").click();
  await key("Shift+Space");
  await expect(nameBox()).toHaveText("3:3");
  await key(`${MOD}+g`);
  await page.locator("[data-sheet-goto]").fill("b2:c4");
  await key("Enter");
  await expect(nameBox()).toHaveText("B2:C4");
  await expect(page.locator(".sheet-status")).toContainText("Sum 7,080");
  await key("Escape");
  await expect(nameBox()).toHaveText("B2");
});

test("the corner fills: a formula down a column by two presses, a series by pulling", async () => {
  await cell("D2").click();
  await page.keyboard.type("=C2/B2");
  await key("Enter");
  await cell("D2").click();
  await page.locator("[data-sheet-fill]").last().dblclick();
  // as far as the column beside it is filled
  await expect(nameBox()).toHaveText("D2:D5");
  await key("Delete");
  await cell("D2").click();
  await page.keyboard.type("=C2/B2");
  await key("Enter");
  await cell("D2").click();
  await cell("D5").click({ modifiers: ["Shift"] });
  await key(`${MOD}+d`);
  await cell("D4").click();
  await expect(bar()).toHaveValue("=C4/B4");
  // past the table's edge: a series, and the table grows for it
  await cell("G2").click();
  await page.keyboard.type("Mon");
  await key("Enter");
  await expect.poll(async () => (await meta()).cols).toBe(7);
  await cell("G2").click();
  const h = (await page.locator("[data-sheet-fill]").last().boundingBox())!;
  const to = (await cell("G5").boundingBox())!;
  await page.mouse.move(h.x + 3, h.y + 3);
  await page.mouse.down();
  await page.mouse.move(to.x + 30, to.y + 10, { steps: 6 });
  await page.mouse.up();
  await expect(cell("G4")).toHaveText("Wed");
  await expect(cell("G5")).toHaveText("Thu");
});

test("the ribbon: money, decimals, percent, size, lines, borders, and a look carried to other cells", async () => {
  await cell("B2").click();
  await cell("C6").click({ modifiers: ["Shift"] });
  await (await toolBtn("currency")).click();
  await page.locator(".context-menu").getByText("USD").click();
  await expect(cell("B2")).toHaveText("$1,200.00");
  await (await toolBtn("less")).click();
  await (await toolBtn("less")).click();
  await expect(cell("B2")).toHaveText("$1,200");
  await cell("D2").click();
  await cell("D6").click({ modifiers: ["Shift"] });
  await (await toolBtn("num-percent")).click();
  await expect(cell("D2")).toHaveText(/^115%?$/);
  await cell("A6").click();
  await cell("E6").click({ modifiers: ["Shift"] });
  await key(`${MOD}+b`);
  await (await toolBtn("borders")).click();
  await page.locator(".context-menu").getByText("Top", { exact: true }).click();
  await expect(cell("B6")).toHaveAttribute("data-edges", "t");
  await expect(cell("B6")).toHaveAttribute("data-bold", "true");
  await cell("A2").click();
  await key(`${MOD}+u`);
  await expect(cell("A2")).toHaveAttribute("data-line", "under");
  await (await toolBtn("paint")).click();
  await cell("A4").click();
  await expect(cell("A4")).toHaveAttribute("data-line", "under");
  await key(`${MOD}+z`);
  await expect(cell("A4")).not.toHaveAttribute("data-line", "under");
});

test("conditional formatting: a bar, a scale and a word's colour, listed, changed and taken off", async () => {
  const OPS: Record<string, string> = { bar: "Data bars", scale: "Colour scale", is: "Is exactly" };
  const add = async (place: string, op: string, value?: string, tone?: string) => {
    if (!(await page.locator("[data-sheet-rule-form]").count())) await page.locator("[data-sheet-rule-new]").click();
    await page.locator("[data-sheet-rule-place]").fill(place);
    await page.locator("[data-sheet-rule-op]").click();
    await page.locator(".context-menu").getByText(OPS[op]!, { exact: true }).click();
    await expect(page.locator("[data-sheet-rule-op]")).toHaveAttribute("data-sheet-rule-op", op);
    if (value) await page.locator("[data-sheet-rule-value]").fill(value);
    if (tone) await page.locator(`.sheet-rule-form [data-tone="${tone}"]`).click();
    await page.locator("[data-sheet-rule-save]").click();
  };
  await cell("C2").click();
  await (await toolBtn("rules")).click();
  await expect(page.locator("[data-sheet-rule-place]")).toHaveValue("C:C");
  await add("C2:C5", "bar", undefined, "info");
  await add("D2:D5", "scale", undefined, "good");
  await add("E", "is", "Ahead", "good");
  await add("E", "is", "Behind", "bad");
  await expect(page.locator("[data-sheet-rule]")).toHaveCount(4);
  await expect(cell("C2")).toHaveAttribute("data-bar", "true");
  await expect(cell("D2")).toHaveAttribute("data-scale", "true");
  await expect(cell("E2")).toHaveAttribute("data-mark", "good");
  await expect(cell("E3")).toHaveAttribute("data-mark", "bad");
  await shot("01_rules-night");
  await page.locator("[data-sheet-rule]").nth(3).locator("[data-sheet-rule-off]").click();
  await expect(cell("E3")).not.toHaveAttribute("data-mark", "bad");
  await key(`${MOD}+z`);
});

test("the functions open in a panel, and one pressed goes into the cell", async () => {
  await cell("C6").click();
  await page.locator("[data-sheet-fx]").click();
  await page.locator(".sheet-side .sheet-find").fill("largest");
  await page.locator('[data-sheet-function="MAX"]').click();
  await expect(bar()).toHaveValue("=MAX(");
  const a = (await cell("C2").boundingBox())!;
  const b = (await cell("C5").boundingBox())!;
  await page.mouse.move(a.x + 20, a.y + 10);
  await page.mouse.down();
  await page.mouse.move(b.x + 20, b.y + 10, { steps: 4 });
  await page.mouse.up();
  await expect(bar()).toHaveValue("=MAX(C2:C5");
  await page.locator(".sheet-side .sheet-find").fill("");
  await page.locator("[data-sheet-bar]").focus();
  await shot("02_functions-writing-night");
  await bar().press("Enter");
  await expect(cell("C6")).toHaveText("$1,490");
  await page.locator("[data-sheet-panel-close]").click();
  await expect(page.locator(".sheet-side")).toHaveCount(0);
});

test("copy, cut and paste: looks go along, values alone when asked, a large paste makes room", async () => {
  await cell("B2").click();
  await cell("D3").click({ modifiers: ["Shift"] });
  await key(`${MOD}+c`);
  await expect(page.locator(".sheet-ants").first()).toBeVisible();
  await cell("B9").click();
  await key(`${MOD}+v`);
  await expect(cell("B9")).toHaveText("$1,200");
  await cell("D10").click();
  await expect(bar()).toHaveValue("=C10/B10");
  await cell("B12").click();
  await key(`${MOD}+Shift+v`);
  await cell("D12").click();
  await expect(bar()).toHaveValue("1.15");
  // five hundred rows, past where the table ended
  await page.evaluate(() => navigator.clipboard.writeText(Array.from({ length: 500 }, (_, i) => `row ${i}\t${i}`).join("\n")));
  await cell("A15").click();
  await key(`${MOD}+v`);
  await expect.poll(async () => (await meta()).rows).toBe(514);
  await key(`${MOD}+End`);
  await key("Home");
  await expect(nameBox()).toHaveText("A514");
  await expect(cell("A514")).toHaveText("row 499");
  await expect(cell("A1")).toBeVisible();
  await key(`${MOD}+z`);
  await expect(page.locator(".sheet-size")).not.toContainText("514");
});

test("find and replace, a filter of ticked values, and the column's menu", async () => {
  await key(`${MOD}+Home`);
  await key(`${MOD}+f`);
  await page.locator("[data-sheet-find-what]").fill("ahead");
  await expect(page.locator("[data-sheet-find] .find-count")).toHaveText("– of 2");
  await key("Enter");
  await expect(nameBox()).toHaveText("E2");
  await page.locator("[data-sheet-find-with]").fill("Leading");
  await shot("03_find-night");
  await page.locator("[data-sheet-replace-all]").click();
  await expect(cell("E5")).toHaveText("Leading");
  await page.locator("[data-sheet-find-what]").press("Escape");
  await key(`${MOD}+z`);
  await expect(cell("E5")).toHaveText("Ahead");

  await page.locator('[data-sheet-col="4"]').hover();
  await page.locator('[data-sheet-col-menu="4"]').click();
  await shot("04_column-menu-night");
  await page.locator(".context-menu").getByText("Filter…").click();
  await page.locator('[data-rule-pick="ahead"]').click();
  await expect(cell("A2")).toHaveCount(0);
  await expect(cell("A3")).toBeVisible();
  await shot("05_filter-values-night");
  await page.locator("[data-rule-done]").click();
  await page.locator("[data-sheet-unfilter]").click();
  await expect(cell("A2")).toBeVisible();
});

test("columns are sized and frozen, and a long table keeps its header in view", async () => {
  const grip = (await page.locator('[data-sheet-grip-col="0"]').boundingBox())!;
  const was = (await cell("A2").boundingBox())!.width;
  await page.mouse.move(grip.x + 3, grip.y + 8);
  await page.mouse.down();
  await page.mouse.move(grip.x + 63, grip.y + 8, { steps: 4 });
  await page.mouse.up();
  expect((await cell("A2").boundingBox())!.width - was).toBeCloseTo(60, 0);
  await cell("B3").click();
  await (await toolBtn("freeze")).click();
  await page.locator(".context-menu").getByText("Everything above and left of B3").click();
  const x = (await cell("A1").boundingBox())!.x;
  await page.locator("[data-sheet-grid]").evaluate((el) => el.scrollTo(400, 300));
  await settle(page, 200);
  expect((await cell("A1").boundingBox())!.x).toBeCloseTo(x, 0);
  await shot("06_frozen-night");
  await page.locator("[data-sheet-grid]").evaluate((el) => el.scrollTo(0, 0));
});

test("by day, narrow, on the card, and as a viewer", async ({ browser }) => {
  await cell("D4").click();
  const day = await person(browser, "Ada Test", "ada@normal.dev", board, { colorScheme: "light" });
  await day.page.setViewportSize({ width: 1600, height: 900 });
  await open(day.page);
  await cell("D4", day.page).click();
  await day.page.locator("[data-sheet-panel-open]").click();
  await shot("07_functions-day", day.page);
  await day.page.locator('[data-sheet-panel-tab="rules"]').click();
  await shot("08_rules-day", day.page);
  await day.page.setViewportSize({ width: 390, height: 844 });
  await day.page.locator("[data-sheet-panel-close]").click();
  await shot("09_phone-day", day.page);
  // nothing wider than the phone
  expect(await day.page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await day.page.setViewportSize({ width: 1600, height: 900 });
  await day.page.locator("[data-way-back]").click();
  await expect(day.page.locator(`.obj-slot[data-obj-id="${id}"] .cell[data-bar]`).first()).toBeAttached();
  // the card draws the same bars and scale
  const looks = await day.page.locator(`.obj-slot[data-obj-id="${id}"] .cell:is([data-bar], [data-scale])`).evaluateAll((els) => els.map((el) => [el.getAttribute("style"), getComputedStyle(el).backgroundImage, getComputedStyle(el).backgroundColor].join(" | ")));
  expect(looks.filter((l) => l.includes("linear-gradient")).length, looks.join("\n")).toBe(4);
  expect(new Set(looks.filter((l) => l.includes("--scale-at")).map((l) => l.split(" | ")[2])).size, looks.join("\n")).toBe(4);
  await shot("10_card-day", day.page);
  await day.context.close();
  // someone who may only look: the cells, and nothing that writes
  const kai = await person(browser, "Kai Test", "kai@normal.dev");
  const people = ((await (await ctx.request.get(`${CLIENT}/api/boards/${board}/people`)).json()) as { people: Array<{ id: string; email: string }> }).people;
  const admin = await person(browser, "Admin Test", "admin@normal.dev");
  const seat = await admin.context.request.post(`${CLIENT}/api/boards/${board}/people`, { data: { userId: people.find((p) => p.email === "kai@normal.dev")!.id, role: "viewer" } });
  expect(seat.ok(), await seat.text()).toBe(true);
  await admin.context.close();
  await open(kai.page);
  await expect(kai.page.locator(".sheet-ribbon")).toHaveCount(0);
  await cell("A2", kai.page).click();
  await kai.page.keyboard.type("x");
  await expect(kai.page.locator("[data-sheet-editor]")).toHaveCount(0);
  await expect(kai.page.locator(".sheet-status")).toContainText("You can read this table");
  await kai.context.close();
});
