/**
 * A download in the built-in browser, held for a person's press (server browserdownloads.ts), as the person sees it:
 * on a page card, Export STL is held until Keep, and then goes on the grid beside it; Export CSV is a table wired to
 * the card and nothing is held; in the Browser tool, which has no card for the data, the same CSV is held, and Throw
 * away ends it. The page is a stand-in (slack-standin.mjs). The browser is the real one on this computer.
 *
 * Pictures, day and night: docs/evidence/2026-12-25_browser-downloads/.
 */

import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-25_browser-downloads";
const EXPORTS = `http://127.0.0.1:${process.env.E2E_SLACK_PORT ?? 4440}/e2e/exports.html`;

type Panel = { id: string; name: string; panel: string; fileId?: string; sectionId: string };
type Store = { getState(): { panels: Record<string, Panel>; media: Record<string, { name?: string; src: string }>; links: Record<string, { from: { panel: string }; to: { panel: string } }> } };
const state = (p: Page) => p.evaluate(() => (window as unknown as { __foundation: Store }).__foundation.getState());

let ada: Page;
let ctx: BrowserContext;
test.beforeAll(async ({ browser }) => {
  const a = await person(browser, "Ada", "admin@normal.dev");
  ada = a.page;
  ctx = a.context;
  await ada.evaluate(() => localStorage.setItem("foundation-night", "0"));
  await ada.reload();
  await waitLive(ada);
});
test.afterAll(() => ctx?.close());

const tool = async <T,>(name: string, input: object) => ((await (await ctx.request.post(`/api/boards/company/tools/${name}`, { data: input })).json()) as { result: T }).result;
/** a press at a place on the page itself, wherever and however large it is drawn */
async function pressPage(box: ReturnType<Page["locator"]>, x: number, y: number) {
  const r = (await box.boundingBox())!;
  const w = await box.evaluate((el: HTMLElement) => el.offsetWidth);
  await ada.mouse.click(r.x + (x * r.width) / w, r.y + (y * r.width) / w);
}
/** skipped only where there is no browser to drive (503): a refusal of the person is this check's own fault, and fails */
async function browserHere() {
  const asked = await ctx.request.post("/api/host-browser", { data: {} });
  test.skip(asked.status() === 503, "no Edge, Chrome or Chromium on this computer for the server to drive");
  expect(asked.ok(), await asked.text()).toBe(true);
}
const night = async (on: boolean) => {
  await ada.evaluate((n) => localStorage.setItem("foundation-night", n ? "1" : "0"), on);
};

test("the sheet on the design page, in day and night", async () => {
  for (const [on, name] of [[false, "day"], [true, "night"]] as const) {
    await night(on);
    await ada.goto("/#/design");
    await ada.reload();
    const demo = ada.locator("[data-design-downloads]");
    await demo.scrollIntoViewIfNeeded({ timeout: 30_000 });
    await settle(ada, 800);
    for (const row of await demo.locator(".btool-dl").all()) {
      expect(await row.evaluate((el) => el.scrollWidth - el.clientWidth), "nothing of a row is cut off").toBeLessThanOrEqual(1);
      expect(await row.evaluate((el) => getComputedStyle(el).opacity), "a row waiting for a press doesn't look switched off").toBe("1");
    }
    await demo.screenshot({ path: `${SHOTS}/01-design-${name}.png` });
  }
  await night(false);
});

test("a page card: a model waits for Keep and goes on the grid; a CSV is a table and is not held", async () => {
  test.setTimeout(150_000);
  await browserHere();
  await tool("add_section", { name: "CAD" });
  const { id } = await tool<{ id: string }>("add_panel", { section: "CAD", panel: "app", name: "CAD", url: EXPORTS });
  await ada.goto("/?board=company");
  await ada.reload();
  await waitLive(ada);
  await expect.poll(async () => Boolean((await state(ada)).panels[id])).toBe(true);
  await ada.evaluate((card) => {
    const doc = (window as unknown as { __foundationBoard(): { doc: { getMap(n: string): { get(k: string): object; set(k: string, v: object): void } } } }).__foundationBoard().doc;
    const m = doc.getMap("objects");
    m.set(card, { ...m.get(card), via: "browser" });
  }, id);
  await ada.goto(`/?board=company&focus=${id}`);
  await waitLive(ada);
  const page = ada.locator(`[data-host-page="${id}"]`);
  await page.locator("[data-host-page-live]").click({ timeout: 30_000 });
  await expect(page).toHaveAttribute("data-host-page-state", "live", { timeout: 60_000 });
  await settle(ada, 1200);
  const live = page.locator(".host-page-live");

  // Export STL: held, and in no grid's files, until Keep
  await pressPage(live, 120, 105);
  const row = page.locator("[data-browser-download]");
  await expect(row).toHaveAttribute("data-browser-download", "held", { timeout: 20_000 });
  await expect(row).toContainText("Fan hub.stl");
  await expect(row).toContainText("unless kept");
  // it asks a question, so it reads from here, with the whole section in view: its words at their size on the screen
  const name = row.locator(".btool-dl-words b");
  expect((await name.boundingBox())!.height, "the file's name, on the screen").toBeGreaterThan(12);
  expect(await name.evaluate((el) => getComputedStyle(el).webkitTextFillColor)).toBe(await name.evaluate((el) => getComputedStyle(el).color));
  const inside = async () => {
    const [s, c] = [(await page.locator("[data-browser-downloads]").boundingBox())!, (await live.boundingBox())!];
    return s.x >= c.x && s.x + s.width <= c.x + c.width && s.y >= c.y && s.y + s.height <= c.y + c.height;
  };
  expect(await inside(), "within its card").toBe(true);
  await settle(ada, 500);
  await ada.screenshot({ path: `${SHOTS}/02-card-held-day.png` });
  await row.locator("[data-browser-download-keep]").click();
  await expect(row).toHaveAttribute("data-browser-download", "kept", { timeout: 15_000 });
  await expect(row).toContainText("In this grid's files, kept by");
  await settle(ada, 300);
  await ada.screenshot({ path: `${SHOTS}/03-card-kept-day.png` });
  await row.locator("[data-browser-download-place]").click();
  await expect(row).toHaveCount(0);
  const placed = async () => Object.values((await state(ada)).panels).filter((p) => p.name === "Fan hub.stl");
  await expect.poll(async () => (await placed()).length).toBe(1);
  const card = (await placed())[0];
  expect(card.sectionId, "in the section its page is in").toBe((await state(ada)).panels[id].sectionId);
  const file = await ctx.request.get(`/files/${card.fileId}`);
  expect((await file.body()).length).toBe(134);

  // a picture is kept as one, and shows on the grid
  await ada.goto(`/?board=company&focus=${id}`);
  await waitLive(ada);
  await expect(page).toHaveAttribute("data-host-page-state", "live", { timeout: 60_000 });
  await settle(ada, 1200);
  await pressPage(live, 560, 105);
  await row.locator("[data-browser-download-keep]").click({ timeout: 20_000 });
  await row.locator("[data-browser-download-place]").click({ timeout: 15_000 });
  const pictures = async () => Object.values((await state(ada)).media).filter((m) => m.name === "Fan hub.png" || /^\/files\//.test(m.src));
  await expect.poll(async () => (await pictures()).length).toBe(1);
  expect((await ctx.request.get((await pictures())[0].src)).headers()["content-type"]).toBe("image/png");

  // Export CSV: the card's data, as a table wired from it, and nothing is held besides
  await ada.goto(`/?board=company&focus=${id}`);
  await waitLive(ada);
  await expect(page).toHaveAttribute("data-host-page-state", "live", { timeout: 60_000 });
  await settle(ada, 1200);
  await pressPage(live, 340, 105);
  await expect.poll(async () => Object.values((await state(ada)).links).some((l) => l.from.panel === id), { timeout: 20_000 }).toBe(true);
  await settle(ada, 1000);
  await expect(page.locator("[data-browser-download]")).toHaveCount(0);
});

test("the Browser tool: a CSV with no card to go to is held, and Throw away ends it", async () => {
  test.setTimeout(120_000);
  await browserHere();
  await night(true);
  await ada.goto("/?board=company");
  await ada.reload();
  await waitLive(ada);
  await ada.locator('[data-tool-open="browser"]').click();
  const addr = ada.locator("[data-browser-addr]");
  await expect(addr).toBeEnabled({ timeout: 60_000 });
  await addr.fill(EXPORTS);
  await addr.press("Enter");
  const live = ada.locator("[data-browser-page]");
  await expect(live).toHaveAttribute("aria-label", "The page: CAD (stand-in)", { timeout: 30_000 });
  await settle(ada, 1200);
  await pressPage(live, 340, 105);
  const row = live.locator("[data-browser-download]");
  await expect(row).toHaveAttribute("data-browser-download", "held", { timeout: 20_000 });
  await expect(row).toContainText("bom.csv");
  await settle(ada, 500);
  await ada.screenshot({ path: `${SHOTS}/04-tool-held-night.png` });
  await row.locator("[data-browser-download-drop]").click();
  await expect(row).toHaveCount(0);
});
