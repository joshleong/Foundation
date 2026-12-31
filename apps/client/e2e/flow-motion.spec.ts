/**
 * Data in motion (2026-12-31, Josh: "go back to energy lines"): a value arriving sends one length of light down its
 * line and the line rests after it; pointing at a card runs its lines for as long as the pointer is there; the neuron
 * view's live roads run; nothing runs for someone who asked for less motion.
 */
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";
import type { AppState, setSectionMode } from "../src/state/store";

const SHOTS = "../../docs/evidence/2026-12-31_colour-and-pace";
type Win = { __foundation: { getState(): AppState; setState(s: Partial<AppState>): void; setSectionMode: typeof setSectionMode } };
let page: Page;
let ctx: BrowserContext;
let board = "";
let APP = "";
let TABLE = "";
let NOTE_APP = "";
const errors: string[] = [];

const tool = async <T = unknown>(name: string, data: object): Promise<T> => {
  const r = await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data: { request_id: `${name}-${Math.random()}`, ...data } });
  if (!r.ok()) throw new Error(`${name}: ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { result: T }).result;
};
const parts = (n: number, tag = "") => Array.from({ length: n }, (_, i) => ({ part: `bolt ${tag}${i}`, qty: i, vendor: "Fastco" }));
const look = async (when: string) => {
  await page.emulateMedia({ colorScheme: when === "day" ? "light" : "dark" });
  await page.evaluate((n) => localStorage.setItem("foundation-night", n), when === "day" ? "0" : "1");
};
async function openGrid() {
  await page.goto(`/?board=${board}`);
  await waitLive(page);
  await expect.poll(() => page.evaluate((t) => (window as unknown as Win).__foundation.getState().tables[t]?.name, TABLE)).toBe("Parts");
  await page.evaluate(([t, app, reader]) => {
    const g = (window as unknown as Win).__foundation;
    const st = g.getState();
    // spread out, so there is a road to look at
    g.setSectionMode(st.tables[t]!.sectionId, "free");
    const now = g.getState();
    g.setState({
      tables: { ...now.tables, [t]: { ...now.tables[t]!, float: true, x: 760, y: 20 } },
      panels: { ...now.panels, [app]: { ...now.panels[app]!, float: true, x: 30, y: 190, w: 260, h: 200 }, [reader]: { ...now.panels[reader]!, float: true, x: 520, y: 460, w: 260, h: 180 } },
    } as Partial<AppState>);
    g.setState({ snapRequest: { kind: "section", id: g.getState().tables[t]!.sectionId, nonce: Math.random() } } as Partial<AppState>);
  }, [TABLE, APP, NOTE_APP] as const);
  await settle(page, 1500);
}


test.setTimeout(300_000);
test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  ({ page, context: ctx } = await person(browser, "Flow Test", "flow@normal.dev", "company", { deviceScaleFactor: 2 }));
  page.on("pageerror", (e) => errors.push(`${e.name}: ${e.message}\n${e.stack?.split("\n").slice(0, 5).join("\n")}`));
  board = (await (await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `Motion ${Date.now()}` } })).json()).id;
  await tool("add_section", { name: "Flow" });
  APP = (await tool<{ id: string }>("add_panel", { section: "Flow", panel: "app", name: "Parts feed", text: "emits the parts list", ports: [{ name: "parts", dir: "out", type: "rows" }, { name: "says", dir: "out", type: "text" }] })).id;
  TABLE = (await tool<{ id: string }>("add_table", { section: "Flow", name: "Parts", columns: ["", "", ""], rows: [] })).id;
  NOTE_APP = (await tool<{ id: string }>("add_panel", { section: "Flow", panel: "app", name: "Reader", text: "reads what is said", ports: [{ name: "words", dir: "in", type: "text" }] })).id;
  await tool("send_to_port", { panel: APP, port: "parts", value: parts(24) });
  await tool("send_to_port", { panel: APP, port: "says", value: "The parts list is ready to be read." });
  await tool("connect", { from_panel: APP, from_port: "parts", to_panel: TABLE, to_port: "rows" });
  await tool("connect", { from_panel: APP, from_port: "says", to_panel: NOTE_APP, to_port: "words" });
});
test.afterEach(() => expect(errors.splice(0), "nothing threw on the page").toEqual([]));
test.afterAll(async () => ctx?.close());

test("the specimen, stopped at the same moments by day and by night", async () => {
  for (const when of ["day", "night"]) {
    await page.goto("/#/design/more");
    await look(when);
    await page.reload();
    const demo = page.locator("[data-design-flow-motion]");
    await expect(demo).toBeAttached({ timeout: 60_000 });
    await demo.evaluate((el) => el.scrollIntoView({ block: "center" }), undefined, { timeout: 90_000 });
    await expect(demo.locator(".flow-train").first()).toBeAttached();
    for (const at of [0.9, 1.5, 2.3]) {
      await demo.locator("input").fill(String(at));
      await expect(demo).toContainText(`Stopped at ${at.toFixed(2)} s`);
      await settle(page, 150);
      if (at === 1.5 || when === "day") await demo.screenshot({ path: `${SHOTS}/design-${when}-${at}.png` });
    }
  }
});

test("a value arriving sends one train down its line, and the line rests after it", async () => {
  await look("day");
  await openGrid();
  const line = page.locator(`.port-layer .pipe[data-to="${TABLE}"]`);
  const train = page.locator(".flow-layer .flow-over");
  await expect(line).toHaveClass(/is-live/);
  await expect(line, "what was there when the grid was opened is still").not.toHaveAttribute("data-flowing", "");
  await tool("send_to_port", { panel: APP, port: "parts", value: parts(24, "b") });
  await expect(line).toHaveAttribute("data-flowing", "");
  await expect(train.locator(".flow-light")).toHaveCount(8);
  await page.waitForTimeout(1100);
  await page.screenshot({ scale: "css", clip: { x: 240, y: 90, width: 760, height: 440 }, path: `${SHOTS}/grid-arriving-day.png` });
  await expect(line).not.toHaveAttribute("data-flowing", "", { timeout: 10_000 });
  await expect(page.locator(".flow-train")).toHaveCount(0);
});

for (const when of ["day", "night"])
  test(`pointing at a card runs its lines while the pointer is there, ${when}`, async () => {
    await look(when);
    await openGrid();
    await page.locator(`[data-obj-id="${APP}"]`).locator(".frame-card").first().hover({ position: { x: 60, y: 80 } });
    await expect(page.locator(".port-layer .pipe[data-flowing]")).toHaveCount(2);
    const mark = page.locator(".flow-layer .flow-light.is-tip").first();
    await expect.poll(() => mark.getAttribute("stroke-dashoffset")).toBeTruthy();
    const was = await mark.getAttribute("stroke-dashoffset");
    await expect.poll(() => mark.getAttribute("stroke-dashoffset"), "it moves").not.toBe(was);
    // half way over, so there is something to see
    await page.waitForFunction(() => {
      const at = -Number(document.querySelector(".flow-layer .flow-light.is-tip")?.getAttribute("stroke-dashoffset"));
      return at > 110 && at < 190;
    });
    await page.screenshot({ scale: "css", clip: { x: 240, y: 90, width: 760, height: 440 }, path: `${SHOTS}/grid-pointed-${when}.png` });
    await page.mouse.move(5, 5);
    await expect(page.locator(".pipe[data-flowing]")).toHaveCount(0);
  });

test("the neuron view's live roads rest until data moves", async () => {
  for (const when of ["day", "night"]) {
    await look(when);
    await page.goto("/#/design");
    await page.reload();
    const view = page.locator('[data-design-neuron="section"] .neuron');
    await expect(view).toBeAttached({ timeout: 60_000 });
    await view.evaluate((el) => el.scrollIntoView({ block: "center" }), undefined, { timeout: 90_000 });
    const live = await view.locator(".neuron-road.is-live").count();
    expect(live).toBeGreaterThan(0);
    // (2026-12-30) what is on the wires comes in once as the view opens, then every road rests until data moves
    await expect(view.locator(".neuron-road.is-maybe .flow-train")).toHaveCount(0);
    await expect(view.locator(".flow-train")).toHaveCount(0, { timeout: 20_000 });
    await view.screenshot({ path: `${SHOTS}/neuron-${when}.jpg`, type: "jpeg", quality: 80 });
  }
});

test("asked for less motion, nothing runs and the line is still lit", async () => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openGrid();
  await page.locator(`[data-obj-id="${APP}"]`).locator(".frame-card").first().hover({ position: { x: 60, y: 80 } });
  const line = page.locator(`.port-layer .pipe[data-to="${TABLE}"]`);
  await expect(line).toHaveAttribute("data-over", "");
  await expect(page.locator(".flow-train")).toHaveCount(0);
  // a level line has no height, which Playwright calls hidden: its stroke is what says it is lit
  await expect(line.locator(".pipe-wire")).toHaveCSS("opacity", "1");
});
