/**
 * 2026-12-09 (Josh): "building boards attempting to run our other applications on this computer like creation or
 * control or vision inside VMs inside foundation. pulling out data into primitives and being to input them back in
 * for projects." The mechanism, against the stand-in recipe `hosted/example` (a tiny node app with a stock list):
 *
 *   1. A person opens a section's VM menu, picks Host an app → Stock example: the section gets the machine (not
 *      started) and the page that follows its port, and nothing runs. The route is a person's (no recipe it
 *      doesn't have, nothing without a section).
 *   2. With an engine answering here (Kiri or Docker; skipped where none does: the server's test runs the same on a
 *      stand-in engine), the person presses Start: the app is prepared and served, its page shows it, its list is
 *      pulled into a table, the table is wired back into the machine, a name is changed in the table, and the app's
 *      page and the list read back show it.
 *
 * Screenshots (day and night) go to docs/evidence/2026-12-09_hosted-creation/stand-in/.
 *
 *   E2E_SERVER_PORT=5735 E2E_CLIENT_PORT=5755 … npm run e2e -w @foundation/client -- hosted-app
 */

import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-09_hosted-creation/stand-in";
mkdirSync(SHOTS, { recursive: true });

test.describe.configure({ mode: "serial" });

let page: Page;
let ctx: BrowserContext;
let board: string;
let machine: string;
let pageCard: string;

type Panel = { id: string; panel: string; sectionId: string; name: string; machine?: any; fromMachine?: any; ports: Array<{ id: string; name: string; dir: string; inlet?: string; outlet?: string }>; outputs?: Record<string, any> };
const panels = () => page.evaluate(() => Object.values((window as any).__foundation.getState().panels) as Panel[]);
const panel = async (id: string) => (await panels()).find((p) => p.id === id);
const night = async (on: boolean) => {
  await page.evaluate((n) => document.documentElement.classList.toggle("is-night", n), on);
  await settle(page, 1400);
};
const frameCard = (id: string) =>
  page.evaluate((card) => {
    const f = (window as any).__foundation;
    f.setState({ snapRequest: { kind: "section", id: f.getState().panels[card].sectionId, nonce: Math.random() } });
  }, id);

test.beforeAll(async ({ browser }) => {
  const a = await person(browser, "Ada Test", "ada@normal.dev");
  page = a.page;
  ctx = a.context;
  const made = await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `Hosted ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
  await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/rename_section`, { data: { section: "Section 1", name: "Stock" } });
  await page.goto(`/?board=${board}`);
  await waitLive(page);
  await page.waitForFunction((b) => (window as any).__foundationBoard?.()?.boardId === b, board).catch(() => {});
});
test.afterAll(async () => {
  // the machine this check made goes, with its disk (a person's Remove, with confirm)
  if (machine) await ctx.request.post(`${CLIENT}/api/boards/${board}/machines/${machine}/remove`, { data: { confirm: true }, failOnStatusCode: false }).catch(() => {});
  await ctx?.close();
});

test("a person hosts an app from the VM menu: its machine and its page, and nothing runs", async () => {
  // the new grid's one section (renamed Stock when the tool's rename has synced)
  const sec = await page.evaluate(() => (Object.values((window as any).__foundation.getState().sections) as Array<{ id: string; name: string }>)[0].id);
  // the grid as it opens: every section framed, so the section's foot is on screen
  const card = page.locator(`.section-card[data-section-id="${sec}"]`);
  await card.hover({ position: { x: 200, y: 120 } });
  const cb = (await card.boundingBox())!;
  await page.mouse.move(cb.x + cb.width - 40, Math.min(cb.y + cb.height - 60, 840), { steps: 4 });
  await settle(page, 500);
  // the section's menu puts its head and its foot bar out; the VM is on the foot
  await card.locator("[data-sec-menu]").first().click();
  await settle(page, 700);
  await card.locator('.section-foot [data-tool="vm"]').first().click();
  const pick = page.locator('.vm-menu .vm-choice[data-hosted="example"]');
  await expect(pick).toBeVisible();
  await expect(page.locator(".vm-menu .vm-hosted .tool-sheet-eyebrow")).toHaveText("Host an app");
  await settle(page, 300);
  await page.locator(".vm-menu").screenshot({ path: `${SHOTS}/01-menu-day.png` });
  await night(true);
  await page.locator(".vm-menu").screenshot({ path: `${SHOTS}/02-menu-night.png` });
  await night(false);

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
  expect(m.machine.hosted).toMatchObject({ app: "example", state: "ready", port: 8080 });
  // an in port per list it takes, and its page port, wired into the page card beside it (2026-12-13)
  expect(m.ports.map((p) => [p.name, p.dir, p.inlet])).toEqual([["items", "in", "items"], ["page", "out", undefined]]);
  expect(pg.fromMachine).toMatchObject({ panel: m.id, port: 8080 });
  expect(pg.sectionId).toBe(m.sectionId);

  // the route answers only for what it has
  expect((await ctx.request.post(`${CLIENT}/api/boards/${board}/machines/hosted`, { data: { section: m.sectionId, app: "nope" }, failOnStatusCode: false })).status()).toBe(404);
  expect((await ctx.request.post(`${CLIENT}/api/boards/${board}/machines/hosted`, { data: { app: "example" }, failOnStatusCode: false })).status()).toBe(400);

  await frameCard(m.id);
  await settle(page, 1500);
  const start = page.locator(".machine-hosted-start");
  await expect(start).toBeVisible();
  await expect(start.locator(".machine-hero-title")).toHaveText("Stock example");
  await page.screenshot({ path: `${SHOTS}/03-laid-day.png` });
  await night(true);
  await page.screenshot({ path: `${SHOTS}/04-laid-night.png` });
  await night(false);
});

test("Start: it is prepared and served, its list goes out to a table and a change comes back in", async () => {
  test.setTimeout(600_000);
  const engines = (await (await ctx.request.get(`${CLIENT}/api/machines/engines`)).json()) as { engines: Array<{ up: boolean }> };
  test.skip(!engines.engines.some((e) => e.up), "no container engine answers on this computer");
  await frameCard(machine);
  await settle(page, 1200);
  // the person's press
  await page.locator(".machine-hosted-start .machine-hero-button").click();
  await expect.poll(async () => (await panel(machine))?.machine?.hosted?.state, { timeout: 480_000, intervals: [2000] }).toBe("serving");

  // its page beside it shows the app
  await frameCard(pageCard);
  await settle(page, 2500);
  const app = page.frameLocator(`[data-panel-id="${pageCard}"] iframe`).first();
  await expect(app.locator("h1")).toHaveText("Stock", { timeout: 30_000 });

  // out: Pull into a table, from the strip on the machine
  await frameCard(machine);
  await settle(page, 1500);
  const out = page.locator('.machine-hosted [data-hosted-out="items"]');
  await out.locator(".machine-chip").click();
  await expect.poll(async () => Object.values(await page.evaluate(() => (window as any).__foundation.getState().tables)).length, { timeout: 60_000 }).toBeGreaterThan(0);
  const table = (await page.evaluate(() => Object.values((window as any).__foundation.getState().tables)))[0] as { id: string; name: string };
  await expect.poll(async () => (await panel(machine))?.outputs && Object.values((await panel(machine))!.outputs!).some((v: any) => v?.rows?.[0]?.name === "M6 bolt"), { timeout: 60_000 }).toBe(true);

  // in: the table wired into the machine's items, a name changed in it
  await page.locator('.machine-hosted [data-hosted-in="items"] select').selectOption(table.id);
  await page.evaluate(([t]) => (window as any).__foundation.workbook.setCell(t, 1, 1, "M6 hex bolt"), [table.id] as const);
  await expect.poll(async () => (await panel(machine))?.machine?.hosted?.sent?.ok, { timeout: 60_000 }).toBe(true);
  // back out: the list read again holds it, and the app's own page shows it
  await expect.poll(async () => Object.values((await panel(machine))!.outputs ?? {}).some((v: any) => v?.rows?.[0]?.name === "M6 hex bolt"), { timeout: 60_000 }).toBe(true);
  await page.screenshot({ path: `${SHOTS}/05-round-trip-day.png` });
  await night(true);
  await page.screenshot({ path: `${SHOTS}/06-round-trip-night.png` });
  await night(false);
  await frameCard(pageCard);
  await expect(app.locator('tr[data-id="bolt-m6"] .name')).toHaveText("M6 hex bolt", { timeout: 30_000 });
});
