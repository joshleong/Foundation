/**
 * A chart card in a real browser against the real server (packages/protocol/src/charts.ts, src/panels/ChartView.tsx):
 *
 *  - the design page draws every kind from made-up tables, day and night;
 *  - an agent's tools make a table and a chart of it; a cell is edited in the table and the bar moves, on this screen
 *    and on a second person's, while the wire from the table to the chart stands;
 *  - the pointer and the arrow keys bring up the values, and Escape puts them away; a wide card is still sharp;
 *  - scrubbed back, the chart is the one the table drew then, not the one today's numbers draw;
 *  - with its table gone, it says so.
 *
 * Made-up numbers. Evidence: docs/evidence/2026-12-22_chart-card/.
 */

import { test, expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-22_chart-card";
test.describe.configure({ mode: "serial" });
test.beforeAll(() => void mkdirSync(SHOTS, { recursive: true }));

let board = "";
let ada: Page;
let ctx: BrowserContext;
let table = "";
let chart = "";
const live = (p: Page, id = chart) => p.locator(`.obj-slot[data-obj-id="${id}"]`);
const bar = (at: Locator, i: number) => at.locator(`.chart-plot .chart-bar[data-i="${i}"]`);
/** a bar's height in the chart's own px: getBBox, so the grid's zoom is not in it */
const tall = (l: Locator) => l.evaluate((el) => (el as SVGPathElement).getBBox().height);
const tool = async (name: string, data: object) => {
  const r = await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
  expect(r.ok(), await r.text()).toBe(true);
  return ((await r.json()) as { result: { id: string; shows?: string } }).result;
};
const snapTo = async (id: string, page: Page = ada) => {
  await page.evaluate((id) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), id);
  await settle(page, 1400);
};

test("the design page draws charts from made-up tables, day and night", async ({ browser }) => {
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({ viewport: { width: 1600, height: 2600 }, colorScheme: scheme });
    await context.request.post(`${CLIENT}/auth/dev`, { data: { name: "Ada Test", email: "ada@normal.dev" } });
    const p = await context.newPage();
    await p.goto("/#/design/cards");
    const demos = p.locator("[data-chart-demo]");
    await expect(demos).toHaveCount(12, { timeout: 30_000 });
    await demos.first().scrollIntoViewIfNeeded();
    await settle(p, 500);
    // what each says, and that what isn't measured says the word
    await expect(demos.nth(0).locator("[data-chart]")).toHaveAttribute("data-chart", "stacked");
    await expect(demos.nth(1)).toContainText("projected");
    await expect(demos.nth(2)).toContainText("simulated");
    await expect(demos.nth(4).locator("[data-chart-note]")).toContainText(/n\/a|about 80/);
    await expect(demos.nth(9).locator("[data-chart-why]")).toHaveAttribute("data-chart-why", "no-table");
    // no words in a chart run out of it, or under 11 px
    const bad = await demos.evaluateAll((els) =>
      els.flatMap((el, n) => {
        const box = el.getBoundingClientRect();
        return [...el.querySelectorAll("svg text")].flatMap((t) => {
          const r = t.getBoundingClientRect();
          const out = r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1;
          return out || parseFloat(getComputedStyle(t).fontSize) < 11 ? [`${n}: ${t.textContent}`] : [];
        });
      }),
    );
    expect(bad).toEqual([]);
    await p.locator("[data-chart-demo]").first().locator("xpath=../..").screenshot({ path: `${SHOTS}/01_design-${scheme === "light" ? "day" : "night"}.png` });
    await context.close();
  }
});

test("a cell is edited in the table and the bar moves, for everyone on the grid", async ({ browser }) => {
  const a = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: "light" });
  ctx = a.context;
  ada = a.page;
  const page = ada;
  board = ((await (await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `Charts ${Date.now().toString(36)}` } })).json()) as { id: string }).id;
  await page.goto(`/?board=${board}`);
  await waitLive(page);
  await settle(page, 2500);
  table = (await tool("add_table", { name: "Sample revenue", columns: ["Year", "Total"], rows: [["2026", "$10M"], ["2027", "$20M"], ["2028", "$40M"]], request_id: "t1" })).id;
  const made = await tool("add_chart", { name: "Sample revenue doubles each year", table: "Sample revenue", type: "bar", x: "Year", series: ["Total"], request_id: "c1" });
  chart = made.id;
  expect(made.shows).toContain("max $40,000,000 at 2028");
  await snapTo(chart);
  const at = live(page);
  await expect(bar(at, 2)).toBeVisible();
  const before = [await tall(bar(at, 0)), await tall(bar(at, 2))];
  expect(before[1] / before[0]).toBeCloseTo(4, 1);
  // its line from the table is drawn by itself
  await expect(page.locator(`[data-from="${table}"][data-to="${chart}"]`).first()).toBeAttached();

  // a second person watches the same chart
  const b = await person(browser, "Bo Test", "bo@normal.dev", board, { colorScheme: "dark" });
  await expect(bar(live(b.page), 0)).toBeAttached();

  // the moment before: what the past has to show
  await settle(page, 6000);
  await page.evaluate((id) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), table);
  await settle(page, 1400);
  const cell = live(page, table).getByText("$10M", { exact: true });
  await cell.dblclick();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("$30M");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await tall(bar(at, 0))) / (await tall(bar(at, 2))), { timeout: 8000 }).toBeCloseTo(0.75, 1);
  await expect(at.locator(".chart-mark").first()).toHaveText("$30M");
  await expect.poll(async () => tall(bar(live(b.page), 0)), { timeout: 8000 }).toBeGreaterThan(before[0] * 2.5);
  await b.context.close();
  await page.keyboard.press("Escape");
  await snapTo(chart);
  // at rest: nothing selected, so its bar is away
  await page.mouse.click(4, 700);
  await settle(page, 700);
  await page.screenshot({ path: `${SHOTS}/02_on-the-grid-day.png` });
});

test("the pointer and the arrow keys bring up the values", async () => {
  const page = ada;
  const at = live(page);
  const plot = at.locator(".chart-plot");
  const readout = at.locator("[data-chart-readout]");
  const b = (await plot.boundingBox())!;
  await page.mouse.move(b.x + b.width - 30, b.y + b.height / 2);
  await expect(readout).toContainText("2028");
  await expect(readout).toContainText("$40,000,000");
  await page.mouse.move(5, 5);
  await expect(readout).toHaveCount(0);
  // the label says it in words, and there is a table for a reader who can't see it
  await expect(plot).toHaveAttribute("aria-label", /Sample revenue doubles each year\. .*\$40,000,000 at 2028/);
  await expect(at.locator(".chart table tbody tr")).toHaveCount(3);
  await plot.focus();
  await page.keyboard.press("Home");
  await expect(readout).toContainText("2026");
  await expect(readout).toContainText("$30,000,000");
  await page.keyboard.press("ArrowRight");
  await expect(readout).toContainText("2027");
  await page.keyboard.press("Escape");
  await expect(readout).toHaveCount(0);
});

test("scrubbed back, the chart draws the table as it was", async () => {
  const page = ada;
  await page.mouse.click(4, 500);
  await page.locator("[data-tab-time]").click();
  const track = page.locator('[data-tl-track="grid"]');
  await expect(track).toBeVisible();
  type Ev = { kind: string; at: number; object?: string };
  const events = () => page.evaluate(() => ((window as unknown as { __timeline: { get(k: string): { slice: { events: Ev[] } | null } | null } }).__timeline.get("grid")?.slice?.events ?? []).map((e) => ({ kind: e.kind, at: e.at, object: e.object })));
  await expect.poll(async () => (await events()).filter((e) => e.object === chart || e.object === table).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
  const es = await events();
  const made = es.find((e) => e.object === chart)!.at;
  const edited = Math.max(...es.filter((e) => e.object === table).map((e) => e.at));
  expect(edited - made).toBeGreaterThan(3000);
  const t = made + (edited - made) * 0.6;
  const [from, to] = [Number(await track.getAttribute("data-tl-from")), Number(await track.getAttribute("data-tl-to"))];
  const b = (await track.boundingBox())!;
  const x = b.x + ((t - from) / (to - from)) * b.width;
  const y = b.y + b.height / 2;
  await page.mouse.move(x - 12, y);
  await page.mouse.down();
  await page.mouse.move(x - 6, y, { steps: 2 });
  await page.mouse.move(x, y, { steps: 2 });
  await page.mouse.up();
  const past = page.locator('[data-rp-card="Sample revenue doubles each year"]').first();
  await expect(past).toBeVisible({ timeout: 10_000 });
  await expect(past.locator(".chart-mark").first()).toHaveText("$10M");
  expect((await tall(bar(past, 2))) / (await tall(bar(past, 0)))).toBeCloseTo(4, 1);
  await settle(page, 700);
  await page.screenshot({ path: `${SHOTS}/03_the-grid-as-it-was.png` });
  // back now: today's number again
  await page.getByRole("button", { name: /Back to now/ }).first().click();
  await expect(live(page).locator(".chart-mark").first()).toHaveText("$30M");
  await page.locator("[data-tab-time]").click();
});

test("a wide card keeps its type and its lines, and a chart whose table left says so", async ({ browser }) => {
  const { page, context } = await person(browser, "Bo Test", "bo@normal.dev", board, { colorScheme: "dark", viewport: { width: 1600, height: 900 } });
  const hours = Array.from({ length: 24 }, (_, h) => [`${h}:00`, `${5000 + Math.round(1800 * Math.exp(-((h - 18) ** 2) / 12))} MW`, `${5000 + Math.round(1100 * Math.exp(-((h - 18) ** 2) / 12))} MW`]);
  const day = (await tool("add_table", { name: "Sample day", columns: ["Hour", "Load", "With storage"], rows: hours, request_id: "t2" })).id;
  const wide = (await tool("add_chart", { name: "Storage takes the top off the evening peak", table: day, type: "line", x: "Hour", series: ["Load", { column: "With storage", status: "simulated" }], w: 1200, h: 560, request_id: "c2" })).id;
  await expect(live(page, wide)).toBeAttached();
  // the whole grid first: a card is framed from its section's measured cards, and this page has only just opened
  await page.evaluate(() => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { kind: "all", nonce: Math.random() } }));
  await settle(page, 1200);
  await snapTo(wide, page);
  const at = live(page, wide);
  await expect(at.locator(".chart-stroke[data-s]")).toHaveCount(2);
  await expect(at).toContainText("simulated");
  const size = await at.locator(".chart-tick").first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeGreaterThanOrEqual(12);
  await settle(page, 600);
  const p = (await at.locator(".chart-plot").boundingBox())!;
  await page.mouse.move(p.x + p.width * 0.74, p.y + p.height * 0.6);
  await expect(at.locator("[data-chart-readout]")).toContainText("MW");
  await page.screenshot({ path: `${SHOTS}/04_wide-night.png` });
  await tool("delete_card", { id: day, confirm: true });
  await expect(at.locator("[data-chart-why]")).toHaveText("The table this chart reads is not on this grid.");
  await context.close();
});
