/**
 * 2026-12-13 (Josh): "The woodform vision object which is a kiri object in the untitled test grid has a random input on
 * the left side and probably needs some additional design help to make it's experience feel a bit better particularly
 * with the input out visualization or panel inside. The visualization or editable version of woodform next to it
 * doesn't seem to work, or be visually connected to the VM on the left, perhaps we can fix and try this feature out."
 *
 *   1. A person hosts Vision · WoodForm from a section's VM menu. The machine card says what it takes (left) and gives
 *      (right) in two columns, each list's bay level with its row and named by it; the machine's `page` port is wired
 *      into the page card and the page card's `parameters` port into the machine, and the two `page` bays meet across
 *      the gap. Nothing runs.
 *   2. With an engine answering here (Kiri or Docker; skipped where none does), the person presses Start: the machine
 *      serves WoodForm's editor (hosted/vision/editor.mjs), the page card draws the project, a height typed in the
 *      editor goes over the wire into the machine (WoodForm's importer says `height 130 → 160`) and the editor draws the
 *      machine's project again with it.
 *
 * The first Start prepares the recipe's image (a copy of Vision's committed tree and `npm ci`), minutes the first time;
 * a later run finds it. The server needs FOUNDATION_SIBLINGS when it runs from a worktree.
 *
 * Pictures (day and night, and 2x close-ups) go to docs/evidence/2026-12-13_woodform-kiri/.
 *
 *   FOUNDATION_SIBLINGS=C:/Dev E2E_SERVER_PORT=5930 E2E_CLIENT_PORT=5950 … npm run e2e -w @foundation/client -- woodform-kiri
 */

import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-13_woodform-kiri";
mkdirSync(SHOTS, { recursive: true });

test.describe.configure({ mode: "serial" });

let page: Page;
let ctx: BrowserContext;
let board: string;
let machine: string;
let pageCard: string;

type Port = { id: string; name: string; dir: string; type?: string; inlet?: string; outlet?: string };
type Panel = { id: string; panel: string; sectionId: string; name: string; machine?: any; fromMachine?: any; ports: Port[]; outputs?: Record<string, any> };
type Link = { id: string; from: { panel: string; port: string }; to: { panel: string; port: string }; label?: string };
const panels = () => page.evaluate(() => Object.values((window as any).__foundation.getState().panels) as Panel[]);
const panel = async (id: string) => (await panels()).find((p) => p.id === id)!;
const links = () => page.evaluate(() => Object.values((window as any).__foundation.getState().links) as Link[]);
/** the picture as a person would see it at rest: the pointer off on the paper, no toast over the cards */
const atRest = async () => {
  await page.mouse.move(8, 160);
  const notNow = page.getByRole("button", { name: "Not now" });
  if (await notNow.isVisible().catch(() => false)) await notNow.click().catch(() => {});
  await settle(page, 900);
};
const shot = async (name: string) => {
  await atRest();
  await page.screenshot({ path: `${SHOTS}/${name}-day.png` });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.evaluate(() => document.documentElement.classList.add("is-night"));
  await settle(page, 1600);
  await page.screenshot({ path: `${SHOTS}/${name}-night.png` });
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => document.documentElement.classList.remove("is-night"));
  await settle(page, 1200);
};
/** a close-up at 2x of a region round an element (the context draws at 2x) */
const closeUp = async (name: string, selector: string, pad = 24) => {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`nothing at ${selector}`);
  await atRest();
  const clip = { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.width + pad * 2, height: box.height + pad * 2 };
  await page.screenshot({ path: `${SHOTS}/${name}-day@2x.png`, clip });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.evaluate(() => document.documentElement.classList.add("is-night"));
  await settle(page, 1400);
  await page.screenshot({ path: `${SHOTS}/${name}-night@2x.png`, clip });
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => document.documentElement.classList.remove("is-night"));
  await settle(page, 1000);
};
const frameSection = async (id: string) => {
  await page.evaluate((card) => {
    const f = (window as any).__foundation;
    f.setState({ snapRequest: { kind: "section", id: f.getState().panels[card].sectionId, nonce: Math.random() } });
  }, id);
  await settle(page, 1800);
};
/** the centre line of an element, on screen */
const midY = async (selector: string) => {
  const b = await page.locator(selector).first().boundingBox();
  return b ? b.y + b.height / 2 : NaN;
};

test.beforeAll(async ({ browser }) => {
  const a = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: "light", deviceScaleFactor: 2, extraHTTPHeaders: {} });
  page = a.page;
  ctx = a.context;
  // (this context sends no Origin header on every request, as the suite's does: a forced Origin on the editor's own read
  // from its frame, which has no origin of its own, fails it. The checks' own calls say where they come from instead)
  const made = await ctx.request.post(`${CLIENT}/api/boards`, { headers: { origin: CLIENT }, data: { name: `WoodForm ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
  await page.goto(`/?board=${board}`);
  await page.waitForFunction((b) => (window as any).__foundationBoard?.()?.boardId === b && (window as any).__foundationBoard?.()?.status === "live", board, { timeout: 30_000 });
});
test.afterAll(async () => {
  // the machine this check made goes, with its disk (a person's Remove, with confirm)
  if (machine) await ctx.request.post(`${CLIENT}/api/boards/${board}/machines/${machine}/remove`, { headers: { origin: CLIENT }, data: { confirm: true }, failOnStatusCode: false }).catch(() => {});
  await ctx?.close();
});

test("hosted: its lists named in two columns, each bay beside its row, and its page wired to it both ways", async () => {
  // the section's VM menu, as a person opens it
  const sec = await page.evaluate(() => (Object.values((window as any).__foundation.getState().sections) as Array<{ id: string }>)[0].id);
  const card = page.locator(`.section-card[data-section-id="${sec}"]`);
  await card.hover({ position: { x: 200, y: 120 } });
  const cb = (await card.boundingBox())!;
  await page.mouse.move(cb.x + cb.width - 40, Math.min(cb.y + cb.height - 60, 840), { steps: 4 });
  await settle(page, 500);
  await card.locator("[data-sec-menu]").first().click();
  await settle(page, 700);
  await card.locator('.section-foot [data-tool="vm"]').first().click();
  const pick = page.locator('.vm-menu .vm-choice[data-hosted="vision"]');
  await expect(pick).toBeVisible();
  const before = (await panels()).map((p) => p.id);
  const laid = page.waitForResponse((r) => /\/machines\/hosted$/.test(r.url()) && r.request().method() === "POST");
  await pick.click();
  expect((await laid).ok()).toBe(true);
  await expect.poll(async () => (await panels()).filter((p) => !before.includes(p.id)).length).toBe(2);
  const made = (await panels()).filter((p) => !before.includes(p.id));
  const m = made.find((p) => p.panel === "machine")!;
  const pg = made.find((p) => p.panel === "link")!;
  machine = m.id;
  pageCard = pg.id;
  expect(m.machine.state).toBe("absent");

  // the ports: one in for its parameters, its page out; the page card's page in and parameters out
  const inlet = m.ports.find((p) => p.dir === "in" && p.inlet === "parameters")!;
  const pageOut = m.ports.find((p) => p.dir === "out" && p.name === "page")!;
  const pageIn = pg.ports.find((p) => p.dir === "in" && p.name === "page")!;
  const gives = pg.ports.find((p) => p.dir === "out" && p.name === "parameters")!;
  expect([inlet.type, pageOut.type, pageIn.type, gives.type]).toEqual(["rows", "page", "page", "rows"]);
  // and the wires both ways
  const ls = await links();
  expect(ls.some((l) => l.from.panel === m.id && l.from.port === pageOut.id && l.to.panel === pg.id && l.to.port === pageIn.id)).toBe(true);
  expect(ls.some((l) => l.from.panel === pg.id && l.from.port === gives.id && l.to.panel === m.id && l.to.port === inlet.id)).toBe(true);

  await frameSection(m.id);
  const strip = page.locator(`[data-panel-id="${m.id}"] .machine-hosted`);
  await expect(strip.locator(".hosted-col.is-in .hosted-col-head")).toHaveText("Takes");
  await expect(strip.locator(".hosted-col.is-out .hosted-col-head")).toHaveText("Gives");
  await expect(strip.locator('[data-hosted-in="parameters"] .hosted-name')).toHaveText("parameters");
  await expect(strip.locator('[data-hosted-in="parameters"] .machine-io-end')).toContainText("Vision · WoodForm");
  await expect(strip.locator('[data-hosted-out="page"] .hosted-name')).toHaveText("page");
  for (const name of ["parameters", "cutlist", "sheets", "checks"]) await expect(strip.locator(`[data-hosted-out="${name}"] .hosted-name`)).toHaveText(name);

  // each bay is level with the row that names it, and the page card's page bay meets the machine's
  await expect.poll(async () => Math.abs((await midY(`.port[data-port-id="${inlet.id}"]`)) - (await midY(`[data-port-anchor="${inlet.id}"]`)))).toBeLessThan(2);
  await expect.poll(async () => Math.abs((await midY(`.port[data-port-id="${pageOut.id}"]`)) - (await midY(`[data-port-anchor="${pageOut.id}"]`)))).toBeLessThan(2);
  await expect.poll(async () => Math.abs((await midY(`.port[data-port-id="${pageIn.id}"]`)) - (await midY(`.port[data-port-id="${pageOut.id}"]`)))).toBeLessThan(2);
  // in on the left edge, out on the right
  const inBox = (await page.locator(`.port[data-port-id="${inlet.id}"]`).boundingBox())!;
  const outBox = (await page.locator(`.port[data-port-id="${pageOut.id}"]`).boundingBox())!;
  expect(inBox.x).toBeLessThan(outBox.x);

  await shot("01-laid");
  await closeUp("02-laid-lists", `[data-panel-id="${m.id}"] .machine-hosted`, 28);
});

test("Start: the machine serves WoodForm's editor, and a value typed in it goes over the wire into the machine and comes back", async () => {
  test.setTimeout(900_000);
  const engines = (await (await ctx.request.get(`${CLIENT}/api/machines/engines`)).json()) as { engines: Array<{ up: boolean }> };
  test.skip(!engines.engines.some((e) => e.up), "no container engine answers on this computer");

  // the person's press, on the machine card
  await frameSection(machine);
  await page.locator(`[data-panel-id="${machine}"] .machine-hosted-start .machine-hero-button`).click();
  await expect.poll(async () => (await panel(machine)).machine?.hosted?.state, { timeout: 840_000, intervals: [3000] }).toBe("serving");
  const m = await panel(machine);
  const pageOut = m.ports.find((p) => p.dir === "out" && p.name === "page")!;
  await expect.poll(async () => String((await panel(machine)).outputs?.[pageOut.id] ?? "")).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);

  // the machine answers for the project itself (the editor's own read), from this computer
  const address = String((await panel(machine)).outputs?.[pageOut.id]);
  await expect.poll(async () => (await ctx.request.get(`${address}/design.json`, { failOnStatusCode: false }).catch(() => null))?.status() ?? 0, { timeout: 60_000 }).toBe(200);
  // the page card draws the machine's project: WoodForm's own numbers
  await frameSection(pageCard);
  const frame = page.frameLocator(`[data-panel-id="${pageCard}"] iframe`);
  await expect(frame.locator("#sub")).toContainText("596 × 436 × 108 mm", { timeout: 60_000 });
  await expect(frame.locator("#plan svg path.s-tray")).toHaveCount(1);
  await expect(frame.locator("#plan svg path.s-pocket")).toHaveCount(6);
  // what the page holds went on its port at once, and the machine took it (the same values: no change)
  await expect.poll(async () => (await panel(machine)).machine?.hosted?.sent?.list, { timeout: 30_000 }).toBe("parameters");

  await frameSection(machine);
  await shot("03-serving");

  // a person's edit in the editor: engaged, a height typed, Enter
  await frameSection(pageCard);
  await page.locator(`[data-panel-id="${pageCard}"] .live-frame`).first().click({ position: { x: 200, y: 200 } });
  await settle(page, 600);
  const height = frame.locator('[data-name="height"]');
  await height.fill("160");
  await height.press("Enter");
  // over the wire into the machine: WoodForm's importer says what changed
  await expect.poll(async () => (await panel(machine)).machine?.hosted?.sent?.said ?? "", { timeout: 60_000 }).toContain('"name":"height","from":130,"to":160');
  // and back: the editor draws the machine's project again, 30 mm taller
  await expect(frame.locator("#sub")).toContainText("596 × 436 × 138 mm", { timeout: 30_000 });
  await expect(frame.locator("#wire-say")).toContainText("In the machine");
  await frameSection(machine);
  await expect(page.locator(`[data-panel-id="${machine}"] [data-hosted-in="parameters"] .hosted-said`)).toContainText("height 130 → 160");
  await shot("04-edited");
  await closeUp("05-strip", `[data-panel-id="${machine}"] .machine-hosted`, 28);
  await closeUp("06-bays", `.port[data-port-id="${pageOut.id}"]`, 90);
  await frameSection(pageCard);
  await closeUp("07-editor-values", `[data-panel-id="${pageCard}"] iframe`, 0);
});
