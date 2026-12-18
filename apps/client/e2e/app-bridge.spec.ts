/**
 * A real app on the bridge (2026-12-04; SPEC §2.1). Until now nothing in the repo sent `foundation:output`: the
 * flow checks put values on an app's port with a tool. Here the example app (examples/stock-count, run as a
 * person would run it, on its own origin) is opened by its address and does the talking itself:
 *
 *  1. its manifest (/.well-known/foundation.json) gives the card its name and its two ports
 *  2. unsaved, it runs without an origin of its own, and its counts still reach its port (the grid hears it)
 *  3. wired to a table, a press of + inside the app changes the table's rows, and the wire's packets run
 *  4. unsaved, it is sent nothing: a wire into it changes nothing in it
 *  5. Save on its card (two presses; the second is trust) makes it a saved app: it loads again with its own
 *     origin, the grid's number reaches it, and what it sends back says so in the table
 */

import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, STOCK, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-16_app-controls";

type Port = { id: string; name: string; dir: "in" | "out" };
type Panel = { id: string; name: string; url?: string; sectionId: string; ports: Port[]; outputs?: Record<string, unknown> };
type Store = { getState(): { panels: Record<string, Panel>; sections: Record<string, { id: string; name: string }>; links: Record<string, { to: { panel: string } }> }; setState(p: object): void };

let ada: Page;
let ctx: BrowserContext;
let board = "";
let TABLE = "";
let LEVEL = "";
let APP = "";

/** the checks' own calls say they come from the client's page, as the page's do (the server refuses a cookie change from any other) */
const FROM = { origin: CLIENT };
const tool = async <T = unknown>(name: string, data: object): Promise<T> => {
  const r = await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { headers: FROM, data: { request_id: `${name}-${Math.random()}`, ...data } });
  if (!r.ok()) throw new Error(`${name}: ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { result: T }).result;
};
const panels = (p: Page) => p.evaluate(() => Object.values((window as unknown as { __foundation: Store }).__foundation.getState().panels));
const app = async () => (await panels(ada)).find((x) => x.url === STOCK);
const slot = (id: string) => ada.locator(`.obj-slot[data-obj-id="${id}"]`);
const sheetText = (id: string) => slot(id).locator(".sheet").innerText();
const inside = () => slot(APP).frameLocator(".live-frame iframe");
const frameSection = (id: string) => ada.evaluate((i) => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: "section", id: i, nonce: Math.random() } }), id);

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  // this page sends what a browser sends: the suite's forced `origin` header (playwright.config.ts) would ride on the
  // app's own calls to its own server too, and the browser refuses those (net::ERR_INVALID_ARGUMENT)
  const a = await person(browser, "Ada Test", "ada@normal.dev", "company", { extraHTTPHeaders: {} });
  ada = a.page;
  ctx = a.context;
  const made = await ctx.request.post(`${CLIENT}/api/boards`, { headers: FROM, data: { name: `Bridge ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
  await tool("add_section", { name: "Stock" });
  TABLE = (await tool<{ id: string }>("add_table", { section: "Stock", name: "On hand", columns: ["", "", ""], rows: [] })).id;
  LEVEL = (await tool<{ id: string }>("add_panel", { section: "Stock", panel: "app", name: "Reorder level", text: "the count at which a part is low", ports: [{ name: "level", dir: "out", type: "number" }] })).id;
  await ada.goto(`/?board=${board}`);
  await expect.poll(async () => (await panels(ada)).some((x) => x.id === LEVEL)).toBe(true);
});

test("1 · the app's manifest answers the probe: its name and its ports", async () => {
  const r = await ctx.request.post(`${CLIENT}/api/apps/probe`, { headers: FROM, data: { url: STOCK } });
  expect(r.ok()).toBe(true);
  const probe = (await r.json()) as { name?: string; embeddable: boolean; ports?: Array<{ name: string; dir: string }> };
  expect(probe.name).toBe("Stock count");
  expect(probe.embeddable).toBe(true);
  expect(probe.ports?.map((p) => `${p.dir}:${p.name}`).sort()).toEqual(["in:reorder at", "out:counts"]);
});

test("2 · opened by its address, unsaved: no origin of its own, and its counts still reach its port", async () => {
  const stock = await ada.evaluate(() => {
    const f = (window as unknown as { __foundation: Store }).__foundation;
    const s = Object.values(f.getState().sections).find((x) => x.name === "Stock")!;
    f.setState({ activeSectionId: s.id });
    return s.id;
  });
  await ada.keyboard.press("Control+k");
  await ada.keyboard.type(STOCK);
  await ada.locator(".cmd-row", { hasText: "as a live app" }).first().click();
  await expect.poll(async () => (await app())?.name, { timeout: 15_000 }).toBe("Stock count");
  APP = (await app())!.id;
  await frameSection(stock);
  await expect(slot(APP).locator("[data-save-app]")).toHaveText("Save");
  await slot(APP).locator(".frame-card").hover();
  await slot(APP).locator("[data-card-more]").click();
  const menu = ada.getByRole("menu");
  for (const label of ["Open in a browser tab", "Frame it", "Neuron view"]) {
    await expect(menu.locator(".menu-item", { hasText: label })).toBeVisible();
  }
  await ada.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  const iframe = slot(APP).locator(".live-frame iframe");
  await expect(iframe).toHaveCount(1, { timeout: 15_000 });
  expect(await iframe.getAttribute("sandbox"), "an address on this computer nobody saved runs opaque").not.toContain("allow-same-origin");
  // the app said its ports too (foundation:ports): the manifest's two are not doubled
  await expect(inside().locator("tbody tr")).toHaveCount(4);
  await expect
    .poll(async () => {
      const p = (await app())!;
      const out = p.ports.find((x) => x.name === "counts");
      return [p.ports.length, ((out && p.outputs?.[out.id]) as unknown[] | undefined)?.length ?? 0];
    })
    .toEqual([2, 4]);
});

test("3 · wired to a table: a press inside the app changes the table's rows, and the wire's packets run", async () => {
  await tool("connect", { from_panel: APP, from_port: "counts", to_panel: TABLE, to_port: "rows" });
  await expect.poll(() => sheetText(TABLE)).toContain("Expansion valve");
  const feed = ada.locator(`[data-table-feed="${TABLE}"]`);
  await expect(feed).toContainText("Live from Stock count"); await expect(feed.locator("[data-feed-count]")).toHaveText("4 of 4 rows");
  await settle(ada, 3000); // the first delivery's packets run out
  const link = await ada.evaluate((t) => Object.entries((window as unknown as { __foundation: Store }).__foundation.getState().links).find(([, l]) => l.to.panel === t)![0], TABLE);
  const pipe = ada.locator(`.port-layer .pipe:has(#clip-${link})`);
  await expect(pipe).not.toHaveClass(/is-sending/, { timeout: 5000 });

  // a person uses the app (⌘/Ctrl-click puts the card in use), and counts one more valve: 3 → 4
  await slot(APP).locator(".frame-engage").click({ modifiers: ["ControlOrMeta"] });
  await expect(slot(APP).locator(".live-frame")).toHaveClass(/is-engaged/);
  await inside().locator('[data-step="1:1"]').click();
  await expect(pipe).toHaveClass(/is-sending/);
  await ada.screenshot({ path: `${SHOTS}/01_a-press-in-the-app-is-on-the-wire-night.png` });
  await expect.poll(() => sheetText(TABLE)).toMatch(/Expansion valve\s+A2\s+4/);
  await expect(feed.locator("[data-feed-when]")).toHaveText("just now");
  await expect(pipe).not.toHaveClass(/is-sending/, { timeout: 5000 });
  await ada.screenshot({ path: `${SHOTS}/02_the-table-has-the-apps-rows-night.png` });
});

test("4 · unsaved, the app is sent nothing: a wire into it changes nothing in it", async () => {
  await tool("connect", { from_panel: LEVEL, from_port: "level", to_panel: APP, to_port: "reorder at" });
  await tool("send_to_port", { panel: LEVEL, port: "level", value: 5 });
  await settle(ada, 1500);
  await expect(inside().locator("#say")).toContainText("Press − or + as you count each bin.");
  expect(await sheetText(TABLE)).not.toContain("reorder");
});

test("5 · Save, then trust: the app loads with its own origin, the grid's number reaches it, and its rows say so", async () => {
  await ada.mouse.click(30, 450); // out of use
  await slot(APP).locator(".frame-card").hover();
  const save = slot(APP).locator("[data-save-app]");
  await expect(save).toHaveText("Save to receive");
  await expect(save).toHaveAttribute("data-tip", /reorder at/);
  await save.click();
  const notice = ada.locator("[data-app-trust]");
  await expect(save).toHaveText("Trust app?");
  await expect(notice.locator("strong")).toHaveText(new URL(STOCK).origin);
  await save.press("Escape");
  await expect(notice).toHaveCount(0);
  await expect(save).toHaveText("Save to receive");
  await expect(inside().locator("#say")).toContainText("Press − or + as you count each bin.");
  await save.press("Enter");
  await expect(notice).toBeVisible();
  await save.press("Tab");
  await expect(notice).toHaveCount(0);
  await expect(save).toHaveText("Save to receive");
  await save.click();
  await expect(notice).toBeInViewport({ ratio: 1 });
  await ada.screenshot({ path: `${SHOTS}/03_save-asks-for-trust-night.png` });
  await save.click();
  await expect(save).toHaveCount(0);
  const apps = (await (await ctx.request.get(`${CLIENT}/api/apps`)).json()) as { apps: Array<{ url?: string; name: string; ports: Array<{ name: string }> }> };
  const saved = apps.apps.find((x) => x.url === STOCK);
  expect(saved?.name).toBe("Stock count");
  expect(saved?.ports.map((p) => p.name).sort()).toEqual(["counts", "reorder at"]);

  const iframe = slot(APP).locator(".live-frame iframe");
  await expect.poll(() => iframe.getAttribute("sandbox")).toContain("allow-same-origin");
  // the number that was already on its wire reaches it once it has loaded as a saved app
  await expect(inside().locator("#say")).toHaveText("The grid says to reorder at 5 or fewer.", { timeout: 15_000 });
  await expect(inside().locator("tr.low")).toHaveCount(2); // the valve (4) and the drain pan (0)
  await expect.poll(() => sheetText(TABLE)).toMatch(/Expansion valve\s+A2\s+4\s+yes/);
  expect(await sheetText(TABLE)).toMatch(/Fan hub\s+A1\s+12\s*\n/);
  await settle(ada, 2800);
  await ada.screenshot({ path: `${SHOTS}/04_saved-both-ways-night.png` });

  // counted in the saved app as in the unsaved one: its own server keeps it
  await slot(APP).locator(".frame-engage").click({ modifiers: ["ControlOrMeta"] });
  await inside().locator('[data-step="1:1"]').click();
  await expect.poll(async () => ((await (await ctx.request.get(`${STOCK}api/counts`)).json()) as Array<{ count: number }>)[1].count).toBe(5);
  await ada.mouse.click(30, 450);

  // a new level from the grid: the app and the table follow
  await tool("send_to_port", { panel: LEVEL, port: "level", value: 7 });
  await expect(inside().locator("tr.low")).toHaveCount(3);
  await expect.poll(() => sheetText(TABLE)).toMatch(/Vane set\s+B1\s+7\s+yes/);

  await ada.emulateMedia({ colorScheme: "light" });
  // day: the theme is read when the page loads
  await ada.reload();
  await waitLive(ada);
  await frameSection(await ada.evaluate(() => Object.values((window as unknown as { __foundation: Store }).__foundation.getState().sections).find((s) => s.name === "Stock")!.id));
  await expect(inside().locator("#say")).toHaveText("The grid says to reorder at 7 or fewer.", { timeout: 15_000 });
  await settle(ada, 1500);
  await slot(APP).locator(".frame-card").hover();
  const wires = slot(APP).locator("[data-app-wires]");
  await expect(wires).toHaveText("2 wires");
  await ada.screenshot({ path: `${SHOTS}/05_saved-both-ways-day.png` });
  await wires.click();
  const view = ada.locator(".neuron:not(.is-inline)");
  await expect(view).toHaveAttribute("data-neuron", "card");
  await expect(view.locator('[data-neuron-side="in"] .neuron-node.is-lane')).toHaveCount(1);
  await expect(view.locator('[data-neuron-side="out"] .neuron-node.is-lane')).toHaveCount(1);
  await ada.keyboard.press("Escape");
  await expect(view).toHaveCount(0);
  await expect(inside().locator("#say")).toHaveText("The grid says to reorder at 7 or fewer.");
});

test("6 · #/design shows Save and the question it asks, day and night", async () => {
  test.setTimeout(150_000);
  for (const when of ["day", "night"] as const) {
    await ada.evaluate((t) => localStorage.setItem("foundation-night", t === "night" ? "1" : "0"), when);
    await ada.emulateMedia({ colorScheme: when === "day" ? "light" : "dark" });
    await ada.goto(`/?rafshim&look=${when}#/design`, { waitUntil: "domcontentloaded" });
    const cell = ada.locator("[data-design-save-app]");
    await cell.waitFor({ state: "visible", timeout: 55_000 });
    await cell.scrollIntoViewIfNeeded();
    expect(await ada.evaluate(() => document.documentElement.classList.contains("is-night"))).toBe(when === "night");
    await expect(cell.locator(".is-save")).toHaveCount(2);
    await expect(cell.locator("[data-app-wires]")).toHaveText("2 wires");
    for (const width of [240, 260, 400, 560]) {
      for (const zoom of [1, 0.5]) {
        await cell.evaluate((el, { width, zoom }) => {
          for (const card of el.querySelectorAll<HTMLElement>(".frame-anchor")) {
            card.style.width = width + "px";
            card.style.zoom = String(zoom);
          }
        }, { width, zoom });
        await cell.scrollIntoViewIfNeeded();
        const notice = cell.locator("[data-app-trust]");
        await expect(notice.locator("strong")).toHaveText("https://stock-count.warehouse.inventory.example:8443");
        expect(await notice.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
        expect(await notice.locator("strong").evaluate((el) => {
          const part = el.lastChild!;
          const range = document.createRange();
          range.selectNodeContents(part);
          return range.getClientRects().length;
        }), "Keep the last domain label and port together").toBe(1);
        const misses = await cell.locator("button").evaluateAll((buttons) => buttons.filter((b) => {
          const r = b.getBoundingClientRect();
          const bar = b.closest(".frame-header")!.getBoundingClientRect();
          return r.left < bar.left || r.right > bar.right || !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }).map((b) => b.getAttribute("aria-label")));
        expect(misses, `${when} · ${width} px · ${zoom}×`).toEqual([]);
        if (zoom === 1 && (width === 240 || width === 400)) {
          await cell.screenshot({ path: `${SHOTS}/06_design-save-app-${width}-${when}.png` });
        }
      }
    }
  }
});
