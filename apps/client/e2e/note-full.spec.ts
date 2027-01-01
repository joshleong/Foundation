/**
 * A note full size (2026-12-31, Josh: "the same level of effort to notes as we are doing on tables in terms of design and
 * functionality"). In a real browser, on its own server: the ribbon with its undo and redo, tables written in place,
 * find and replace, the contents, markdown in and out, the keys, what an empty note can begin as, and what a viewer
 * can't do.
 */
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { CLIENT, person, selectCard, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-31_note-full";
const MOD = process.platform === "darwin" ? "Meta" : "Control";
let page: Page;
let ctx: BrowserContext;
let note = "";

const words = (p = page) => p.locator(".note-page .note-rendered");
const ribbon = () => page.locator(".note-ribbon");
const key = (k: string) => page.keyboard.press(k);
const markdown = async () => {
  const r = await ctx.request.post(`${CLIENT}/api/boards/${note}/tools/read_card`, { data: { id: "body" } });
  return ((await r.json()) as { result: { markdown: string } }).result.markdown;
};
const keeps = (want: string | RegExp) => expect.poll(markdown, { timeout: 8000 })[typeof want === "string" ? "toContain" : "toMatch"](want as never);
const press = async (name: string) => {
  const b = ribbon().getByRole("button", { name, exact: true });
  if (!(await b.count())) await ribbon().locator("[data-rich-more]").click();
  await b.click();
};
const shot = async (name: string, p = page) => {
  await settle(p, 250);
  await p.screenshot({ path: `${SHOTS}/${name}.png` });
};
const open = async (p: Page) => {
  await p.goto(`/?board=${note}`);
  await expect(words(p)).toBeVisible({ timeout: 30_000 });
};

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const a = await person(browser, "Ada Test", "ada@normal.dev");
  ctx = a.context;
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const made = await ctx.request.post(`${CLIENT}/api/boards`, { data: { kind: "note", name: "Rotor plan" } });
  expect(made.ok(), await made.text()).toBe(true);
  note = ((await made.json()) as { id: string }).id;
  page = await ctx.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
});

test("an empty note offers what it can begin as, and a step back takes that away again", async () => {
  await expect(page.locator(".note-page-title")).toHaveCSS("font-size", "24px");
  await expect(page.locator("[data-note-panel]")).toHaveCount(0);
  await expect(ribbon().getByRole("button", { name: "Undo" })).toBeDisabled();
  await shot("01_empty");
  await words().click();
  await page.locator('[data-note-start="meeting"]').click();
  await expect(words().locator("h2")).toHaveText(["Who was there", "What we said", "What we decided", "To do"]);
  await expect(page.locator("[data-note-start]")).toHaveCount(0);
  await press("Undo");
  await expect(words().locator("h2")).toHaveCount(0);
  await expect(page.locator('[data-note-start="meeting"]')).toBeVisible();
});

test("the keys say what a line is, the ribbon takes a step back and forward", async () => {
  await words().click();
  await page.keyboard.type("Specs");
  await key(`${MOD}+Alt+Digit2`);
  await expect(words().locator("h2")).toHaveText("Specs");
  await key("End");
  await key("Enter");
  await page.keyboard.type("Balance the rotor");
  await key(`${MOD}+Shift+Digit9`);
  await key("End");
  await key("Enter");
  await page.keyboard.type("Ask Acme");
  await press("A level in");
  await keeps("## Specs\n\n- [ ] Balance the rotor\n  - [ ] Ask Acme");
  await press("Undo");
  await keeps(/^- \[ \] Ask Acme/m);
  await press("Redo");
  await keeps("  - [ ] Ask Acme");
});

test("a table is put in from the ribbon and written with the keyboard alone", async () => {
  await words().locator("li").last().click();
  await key("End");
  await ribbon().locator("[data-note-insert]").click();
  await page.locator(".context-menu").getByRole("button", { name: /^Table/ }).click();
  await expect(words().locator("table")).toHaveCount(1);
  for (const w of ["Part", "Weight", "Who", "Hub", "120 g", "Ada", "Blades", "86 g", "Kai"]) {
    await page.keyboard.type(w);
    await key("Tab");
  }
  // past the last cell is a new row
  await expect(words().locator("tr")).toHaveCount(4);
  await page.keyboard.type("Nut");
  await keeps("| Part | Weight | Who |\n| --- | --- | --- |\n| Hub | 120 g | Ada |\n| Blades | 86 g | Kai |\n| Nut |  |  |");
  // a slash in a cell is a slash; a heading has no place there
  await page.keyboard.type(" m/s");
  await expect(page.locator(".note-slash")).toHaveCount(0);
  await key(`${MOD}+Alt+Digit2`);
  await expect(words().locator("table h2")).toHaveCount(0);
  await shot("02_table");
  await page.locator('[data-note-table="column"]').click();
  await expect(words().locator("th")).toHaveCount(4);
  await page.locator('[data-note-table="column-off"]').click();
  await page.locator('[data-note-table="row-off"]').click();
  await expect(words().locator("tr")).toHaveCount(3);
  await expect(words().locator("th")).toHaveText(["Part", "Weight", "Who"]);
  // the header is what a markdown table begins with: it stays
  await words().locator("th").first().click();
  await expect(page.locator('[data-note-table="row-off"]')).toBeDisabled();
  // Enter goes down, and out of the last row on to the words
  for (let i = 0; i < 3; i++) await key("Enter");
  await page.keyboard.type("After the table, the rotor runs.");
  await keeps("| Blades | 86 g | Kai |\n\nAfter the table, the rotor runs.");
});

test("find goes from one to the next, and replaces one or all of them as typing would", async () => {
  await words().click();
  await key(`${MOD}+f`);
  const count = page.locator("[data-note-find] .find-count");
  await page.locator("[data-note-find-what]").fill("ROTOR");
  await expect(count).toHaveText("1 of 2");
  await key("Enter");
  await expect(count).toHaveText("2 of 2");
  await shot("03_find");
  await page.locator("[data-note-find-with]").fill("motor");
  await page.locator("[data-note-replace-all]").click();
  await keeps("Balance the motor");
  await keeps("the motor runs");
  await expect(count).toHaveText("None");
  await key("Escape");
  await expect(page.locator("[data-note-find]")).toHaveCount(0);
  await press("Undo");
  await keeps("the rotor runs");
});

test("the contents list its headings and go to them; the line at the top says the title once it is out of sight", async () => {
  await words().locator("p").last().click();
  await key(`${MOD}+End`);
  for (let i = 0; i < 24; i++) {
    await key("Enter");
    await page.keyboard.type(`Line ${i}`);
  }
  await key("Enter");
  await page.keyboard.type("## Later");
  await key("Enter");
  await page.keyboard.type("A second one in carbon.");
  await page.locator("[data-note-panel-open]").click();
  await expect(page.locator("[data-note-heading]")).toHaveText(["Specs", "Later"]);
  await expect(page.locator("[data-note-panel]")).toContainText("0 of 2 done");
  await expect(page.locator(".note-page-head .is-here")).toHaveText("Rotor plan");
  await page.locator('[data-note-heading="0"]').click();
  await expect(words().locator("h2").first()).toBeInViewport();
  await expect(page.locator('[data-note-heading="0"]')).toHaveAttribute("aria-current", "location");
  await expect(page.locator(".note-page-counts")).toContainText("0 of 2 done");
  await shot("04_contents-night");
});

test("it goes out as markdown and markdown comes in, after what is here", async () => {
  await page.locator("[data-note-more]").click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.locator(".context-menu").getByRole("button", { name: /Download as markdown/ }).click()]);
  expect(file.suggestedFilename()).toBe("Rotor plan.md");
  const said = readFileSync((await file.path())!, "utf8");
  expect(said).toContain("# Rotor plan\n\n## Specs");
  await page.locator('.note-page input[type="file"]').setInputFiles({ name: "more.md", mimeType: "text/markdown", buffer: Buffer.from("## Brought in\r\n\r\n- one\r\n<script>alert(1)</script>") });
  await expect(words().locator("h2").last()).toHaveText("Brought in");
  await expect(words().locator("script")).toHaveCount(0);
  await keeps("## Specs");
});

test("by day, on a phone, and as a viewer", async ({ browser }) => {
  const day = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: "light" });
  await open(day.page);
  await shot("05_day", day.page);
  await day.page.setViewportSize({ width: 393, height: 852 });
  await settle(day.page, 600);
  expect(await day.page.evaluate(() => [".note-page", ".note-page-scroll"].every((s) => document.querySelector(s)!.scrollWidth <= document.querySelector(s)!.clientWidth))).toBe(true);
  await shot("06_phone", day.page);
  await day.context.close();
  // someone who may only look: its words, its contents and find, and nothing that writes
  const kai = await person(browser, "Kai Test", "kai@normal.dev");
  const people = ((await (await ctx.request.get(`${CLIENT}/api/boards/${note}/people`)).json()) as { people: Array<{ id: string; email: string }> }).people;
  const admin = await person(browser, "Admin Test", "admin@normal.dev");
  const seat = await admin.context.request.post(`${CLIENT}/api/boards/${note}/people`, { data: { userId: people.find((p) => p.email === "kai@normal.dev")!.id, role: "viewer" } });
  expect(seat.ok(), await seat.text()).toBe(true);
  await admin.context.close();
  await open(kai.page);
  await expect(kai.page.locator(".note-ribbon")).toHaveCount(0);
  await expect(words(kai.page)).toHaveAttribute("contenteditable", "false");
  await expect(kai.page.locator("[data-note-put]")).toHaveCount(0);
  await kai.page.locator("[data-note-find-open]").click();
  await kai.page.locator("[data-note-find-what]").fill("rotor");
  await expect(kai.page.locator("[data-note-find] .find-count")).toHaveText("1 of 2");
  await expect(kai.page.locator("[data-note-find-with]")).toHaveCount(0);
  await kai.context.close();
});

test("a grid's own note stands in the same frame; #/design shows it, day and night", async () => {
  const made = await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `Note frame ${Date.now().toString(36)}` } });
  const grid = ((await made.json()) as { id: string }).id;
  const tool = (name: string, data: object) => ctx.request.post(`${CLIENT}/api/boards/${grid}/tools/${name}`, { data: { request_id: `${name}-${Math.random()}`, ...data } });
  await tool("add_section", { name: "Motors" });
  const id = ((await (await tool("add_note", { title: "Torque", section: "Motors", markdown: "## At the hub\n\n**12 Nm**, measured twice." })).json()) as { result: { id: string } }).result.id;
  await page.goto(`/?board=${grid}`);
  await page.waitForFunction((n) => (window as unknown as { __foundation?: { getState(): { notes: Record<string, unknown> } } }).__foundation?.getState().notes[n], id, { timeout: 30_000 });
  const pill = await selectCard(page.locator(`.obj-slot[data-obj-id="${id}"]`));
  await pill.locator(".fs-open").click();
  const full = page.locator(`.note-page[data-grid-note="${id}"]`);
  await expect(full.locator("[data-way-back]")).toBeVisible();
  await expect(full.locator(".note-ribbon .rich-bar")).toBeVisible();
  // its name is written here too
  await full.locator(".note-page-title").fill("Torque, measured");
  await key("Enter");
  await expect(words()).toBeFocused();
  await expect.poll(() => page.evaluate((n) => (window as unknown as { __foundation: { getState(): { notes: Record<string, { name: string }> } } }).__foundation.getState().notes[n].name, id)).toBe("Torque, measured");
  await shot("07_grid-note-night");
  await key("Escape");
  await key("Escape");
  await expect(full).toHaveCount(0);

  await page.goto("/?rafshim#/design/floor");
  await page.getByRole("searchbox", { name: "Search the design language" }).fill("Note pages and blocks");
  for (const when of ["day", "night"] as const) {
    await page.locator(".design-head").getByRole("button", { name: `Switch to ${when}` }).click();
    const box = page.locator("[data-design-note]");
    await box.scrollIntoViewIfNeeded();
    await settle(page, 400);
    await box.screenshot({ path: `${SHOTS}/08_design-${when}.png` });
  }
});
