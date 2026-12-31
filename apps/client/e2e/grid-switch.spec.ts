/**
 * From one grid to another (2026-12-31, Josh: "we need loaders, or silhouettes to progressively load and make loading
 * more smooth and snappy between grids"): the grid asked for stands as the shapes of its cards before the server has
 * said anything, framed as it will stay, and the cards take their places. A grid made again on the server is never mixed
 * with this device's copy of the old one.
 */
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";
import type { AppState } from "../src/state/store";

const SHOTS = "../../docs/evidence/2026-12-31_colour-and-pace";
type Win = { __foundation: { getState(): AppState }; __foundationBoard(): { boardId: string; status: string } | null };
let page: Page;
let ctx: BrowserContext;
const ids: string[] = [];
const errors: string[] = [];

const tool = async (board: string, name: string, data: object) => {
  const r = await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data: { request_id: `${name}-${Math.random()}`, ...data } });
  if (!r.ok()) throw new Error(`${name}: ${r.status()} ${await r.text()}`);
};
const go = (id: string) => page.evaluate((to) => window.dispatchEvent(new CustomEvent("foundation:board", { detail: to })), id);
const view = () => page.evaluate(() => getComputedStyle(document.querySelector(".world")!).transform);

test.setTimeout(180_000);
test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  ({ page, context: ctx } = await person(browser, "Pace Test", "pace@normal.dev", "company", { colorScheme: "light" }));
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [name, sections] of [["First", 2], ["Second", 4]] as const) {
    const id = (await (await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `${name} ${Date.now()}` } })).json()).id as string;
    ids.push(id);
    for (let s = 1; s <= sections; s++) {
      await tool(id, "add_section", { name: `${name} ${s}` });
      for (let n = 1; n <= 3; n++) await tool(id, "add_note", { section: `${name} ${s}`, title: `Note ${n}`, markdown: "The strut needs a 2 mm fillet." });
      await tool(id, "add_table", { section: `${name} ${s}`, name: `Orders ${s}`, columns: ["Part", "Qty"], rows: [["bolt", 4], ["nut", 9]] });
    }
    await page.goto(`/?board=${id}`);
    await waitLive(page);
    await settle(page);
  }
});
test.afterEach(() => expect(errors.splice(0), "nothing threw on the page").toEqual([]));
test.afterAll(async () => ctx?.close());

test("the next grid stands as its shapes at once, framed, whatever the server is doing", async () => {
  // the server takes its time over everything
  await page.route(/\/api\/(me|boards)(\/|$|\?)/, async (r) => {
    await new Promise((k) => setTimeout(k, 1500));
    await r.continue().catch(() => {}); // (the test may be over by then)
  });
  const t0 = Date.now();
  await go(ids[0]);
  await expect(page.locator(`.world [data-obj-id]`)).toHaveCount(8, { timeout: 1200 });
  expect(Date.now() - t0, "before the server has answered").toBeLessThan(1400);
  const framed = await view();
  await expect(page.locator(".silhouette")).toHaveCount(0, { timeout: 5000 });
  expect(await view(), "it doesn't move as the cards come in").toBe(framed);
  await expect(page.locator(".world .note-rendered").first()).toContainText("The strut needs");
  await page.unroute(/\/api\/(me|boards)(\/|$|\?)/);
  await expect.poll(() => page.evaluate(() => (window as unknown as Win).__foundationBoard()?.status), { timeout: 15_000 }).toBe("live");
});

test("shapes say what each card is, by day and by night", async () => {
  for (const when of ["day", "night"]) {
    await page.evaluate((n) => localStorage.setItem("foundation-night", n), when === "day" ? "0" : "1");
    await page.goto(`/?board=${ids[0]}`);
    await waitLive(page);
    await settle(page);
    // the frames are held, so the moment before the cards come in can be looked at
    await page.evaluate(() => {
      const real = window.requestAnimationFrame.bind(window);
      const held: FrameRequestCallback[] = [];
      let open = false;
      Object.assign(window, { __let: () => { open = true; held.splice(0).forEach((f) => real(f)); } });
      window.requestAnimationFrame = (f) => (open ? real(f) : (held.push(f), 9e6));
    });
    await go(ids[1]);
    await expect(page.locator(".silhouette.is-note")).toHaveCount(12);
    await expect(page.locator(".silhouette.is-table")).toHaveCount(4);
    await expect(page.locator(".silhouette-name").filter({ hasText: "Note 1" })).toHaveCount(4);
    await page.screenshot({ path: `${SHOTS}/silhouettes-${when}.png` });
    await page.evaluate(() => (window as unknown as { __let(): void }).__let());
    await expect(page.locator(".silhouette"), "and none is left standing").toHaveCount(0);
  }
});

test("cards sent to another section while they are still shapes are seen to go there, all of them", async () => {
  await page.goto(`/?board=${ids[0]}`);
  await waitLive(page);
  await settle(page);
  // the frames are held: no card comes in by itself
  await page.evaluate(() => {
    const real = window.requestAnimationFrame.bind(window);
    const held: FrameRequestCallback[] = [];
    let open = false;
    Object.assign(window, { __let: () => { open = true; held.splice(0).forEach((f) => real(f)); } });
    window.requestAnimationFrame = (f) => (open ? real(f) : (held.push(f), 9e6));
  });
  await go(ids[1]);
  await expect(page.locator(".silhouette.is-note")).toHaveCount(12);
  const sent = await page.evaluate(async () => {
    const { gatherCards, getState, seeMoved } = (await import(/* @vite-ignore */ "/src/state/store.ts" as string)) as typeof import("../src/state/store");
    const s = getState();
    const [from, to] = ["Second 1", "Second 2"].map((name) => Object.values(s.sections).find((x) => x.name === name)!);
    const cards = Object.values(s.notes).filter((n) => n.sectionId === from.id).map((n) => n.id);
    seeMoved(cards, () => void gatherCards(cards, to.id, "grid"));
    return { cards: cards.length, flying: document.querySelectorAll(".flying > *").length };
  });
  expect(sent).toEqual({ cards: 3, flying: 3 });
  await page.evaluate(() => (window as unknown as { __let(): void }).__let());
  await expect(page.locator(".silhouette, .flying")).toHaveCount(0);
});

test("a grid the server has made again starts afresh: the old copy is put aside, not merged or offered to it", async () => {
  await page.goto(`/?board=${ids[1]}`);
  await waitLive(page);
  const before = await page.evaluate(() => Object.keys((window as unknown as Win).__foundation.getState().notes).length);
  await page.route(/\/epoch$/, (r) => r.fulfill({ json: { epoch: "made-again" } }));
  await go(ids[0]);
  await expect(page.locator(".toast", { hasText: "older copy was set aside" })).toBeVisible();
  await page.unroute(/\/epoch$/);
  await expect.poll(() => page.evaluate(() => (window as unknown as Win).__foundationBoard()?.status), { timeout: 15_000 }).toBe("live");
  // what it shows is the server's, once
  await expect.poll(() => page.evaluate(() => Object.keys((window as unknown as Win).__foundation.getState().notes).length)).toBe(6);
  expect(before).toBe(12);
});
