/**
 * A council in dialog (plan council-dialog, 2026-12-05), in a real browser on the server's scripted runtime (the real
 * board tools, no model, nothing spent):
 *
 * - four seats through the add flow, each with its role; ChatGPT comes with "Astra" and the challenger's role suggested;
 * - Convene: the sheet says who plays what and "at most N runs" before the press; the thread fills phase by phase, the
 *   review sends it back once, and it ends with the proof's standing and what is still disputed;
 * - a second session is stopped part-way, and nothing runs after;
 * - #/design's "Council in dialog" and the real surface, day and night; a short video of a session running.
 */

import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { renameSync, mkdirSync, rmSync } from "node:fs";
import { CLIENT, person, settle, toggleAgentsPanel } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-05_council-dialog";
mkdirSync(SHOTS, { recursive: true });
let page: Page;
let ctx: BrowserContext;

test.describe.configure({ mode: "serial" });

const pane = (p: Page = page) => p.locator(".agents-pane");
const add = (p: Page = page) => p.locator("[data-add-agent]");

async function openTab(tab: "add" | "council", p: Page = page) {
  if ((await p.locator(`[data-agents-tab="${tab}"]`).count()) === 0) await toggleAgentsPanel(p);
  await p.locator(`[data-agents-tab="${tab}"]`).click();
}

async function seat(kind: "openai" | "claude", role: string, alias?: string) {
  await openTab("add");
  await expect(add()).toBeVisible();
  await add().locator(`[data-add-kind="${kind}"]`).click();
  // the kind's own page (2026-12-09): it is connected already, so its last step, Name, can be gone to at once
  await add().locator('[data-add-step="name"] button').click();
  await expect(add()).toHaveAttribute("data-add-on", "name");
  if (kind === "openai") {
    // Josh's name for the ChatGPT seat and its role, suggested and editable
    await expect(add().locator("[data-add-alias]")).toHaveValue("Astra");
    await expect(add().locator('[data-role-pick="challenger"]')).toHaveAttribute("aria-checked", "true");
  }
  if (alias !== undefined) await add().locator("[data-add-alias]").fill(alias);
  await add().locator(`[data-role-pick="${role}"]`).click();
  const seated = page.waitForResponse((r) => /\/api\/boards\/[^/]+\/agents$/.test(r.url()) && r.request().method() === "POST");
  await add().locator("[data-add-submit]").click();
  const r = await seated;
  expect(r.ok(), await r.text()).toBe(true);
  expect(JSON.parse(r.request().postData()!)).toMatchObject({ role, ...(alias ? { alias } : {}) });
}

test.beforeAll(async ({ browser }) => {
  // the first check is filmed, small: the video is for a person to watch the session run
  const a = await person(browser, "Admin", "admin@normal.dev", "company", { recordVideo: { dir: `${SHOTS}/video`, size: { width: 720, height: 450 } } });
  page = a.page;
  ctx = a.context;
});

test.afterAll(async () => {
  await ctx?.close();
});

/** end the filmed browser and keep its video; the checks after it go on in a browser of their own */
async function endFilm(browser: import("@playwright/test").Browser) {
  const video = page.video();
  await ctx.close();
  if (video) renameSync(await video.path(), `${SHOTS}/council-dialog-session.webm`);
  rmSync(`${SHOTS}/video`, { recursive: true, force: true });
  const a = await person(browser, "Admin", "admin@normal.dev");
  page = a.page;
  ctx = a.context;
  await openTab("council");
}

test("seat four agents with roles; Convene says the bound; the thread fills phase by phase and ends with the proof and the dispute", async () => {
  await seat("openai", "challenger");
  await seat("claude", "lead", "Neon");
  await seat("claude", "builder", "Wren");
  await seat("claude", "reviewer", "Garnet");
  await openTab("council");
  const talk = pane().locator("[data-council-talk]");
  await talk.locator("[data-council-convene]").click();
  const sheet = talk.locator("[data-convene-sheet]");
  await expect(sheet.locator("[data-convene-cast] li")).toHaveCount(4);
  await expect(sheet.locator("[data-convene-cast]")).toContainText("Astra");
  await expect(sheet.locator("[data-convene-same-lab]")).toHaveCount(0);
  await expect(sheet.locator("[data-convene-bound]")).toContainText("At most 8 runs on these seats' own plans or keys");
  await sheet.locator("[data-convene-ask]").fill("Lay out the parts for the council [writes]");
  await sheet.locator("[data-convene-turns]").fill("10");
  await expect(sheet.locator("[data-convene-start]")).toHaveText("Start · at most 10 runs");
  await settle(page, 400);
  await pane().screenshot({ path: `${SHOTS}/01_convene-sheet-night.png` });
  const started = page.waitForResponse((r) => r.url().includes("/council/sessions") && r.request().method() === "POST");
  await sheet.locator("[data-convene-start]").click();
  expect((await started).ok()).toBe(true);
  const thread = talk.locator("[data-council-session]").last();
  await expect(thread.locator('[data-turn-phase="frame"]')).toBeVisible({ timeout: 15_000 });
  await expect(thread.locator('[data-turn-phase="challenge"][data-turn-state="answered"]')).toBeVisible({ timeout: 30_000 });
  await thread.scrollIntoViewIfNeeded();
  await pane().screenshot({ path: `${SHOTS}/02_challenge-answered-night.png` });
  await expect(thread.locator('[data-turn-phase="build"]')).toBeVisible({ timeout: 30_000 });
  await pane().screenshot({ path: `${SHOTS}/03_building-night.png` });
  await expect(thread).toHaveAttribute("data-session-state", "done", { timeout: 90_000 });
  const phases = await thread.locator("[data-council-turn]").evaluateAll((ts) => ts.map((t) => (t as HTMLElement).dataset.turnPhase));
  expect(phases).toEqual(["frame", "challenge", "revise", "build", "review", "rework", "review", "consolidate"]);
  await expect(thread.locator('[data-turn-phase="challenge"]')).toContainText("This turn only reads");
  await expect(thread.locator('[data-turn-phase="revise"] [data-answer="rejected"]')).toBeVisible();
  await expect(thread.locator('[data-verdict="back"]')).toHaveCount(1);
  await expect(thread.locator("[data-session-proof]")).toContainText("read_board lists a note");
  await expect(thread.locator("[data-proof-standing]")).toHaveText("Proof: run: passed");
  await expect(thread.locator("[data-session-standing]").first()).toContainText("sent back once");
  await expect(thread.locator("[data-session-disputed]")).toContainText("builders colliding");
  await thread.locator("[data-session-disputed]").scrollIntoViewIfNeeded();
  await settle(page, 400);
  await pane().screenshot({ path: `${SHOTS}/04_session-done-night.png` });
});

test("a second session is stopped part-way, and nothing runs after", async ({ browser }) => {
  await endFilm(browser);
  const talk = pane().locator("[data-council-talk]");
  await expect(talk.locator("[data-council-convene]")).toBeEnabled();
  await talk.locator("[data-council-convene]").click();
  await talk.locator("[data-convene-ask]").fill("Take this one slowly");
  await talk.locator("[data-convene-start]").click();
  const thread = talk.locator("[data-council-session]").last();
  await expect(thread.locator('[data-turn-phase="challenge"]')).toBeVisible({ timeout: 30_000 });
  await thread.locator("[data-session-stop]").click();
  await expect(thread).toHaveAttribute("data-session-state", "stopped", { timeout: 10_000 });
  const n = await thread.locator("[data-council-turn]").count();
  await settle(page, 3000);
  await expect(thread.locator("[data-council-turn]")).toHaveCount(n);
  await expect(thread.locator("[data-session-standing]").first()).toContainText("Stopped");
  await thread.scrollIntoViewIfNeeded();
  await pane().screenshot({ path: `${SHOTS}/05_stopped-night.png` });
});

test("day and night: the real surface and #/design's Council in dialog", async ({ browser }) => {
  for (const scheme of ["light", "dark"] as const) {
    const day = scheme === "light" ? "day" : "night";
    const { page: p, context: c } = await person(browser, "Admin", "admin@normal.dev", "company", { colorScheme: scheme, viewport: { width: 1440, height: 1000 } });
    await openTab("council", p);
    const thread = pane(p).locator("[data-council-session]").first();
    await expect(thread).toHaveAttribute("data-session-state", "done", { timeout: 15_000 });
    await thread.locator("[data-session-proof]").scrollIntoViewIfNeeded();
    await settle(p, 500);
    await pane(p).screenshot({ path: `${SHOTS}/06_surface-${day}.jpg`, quality: 80 });
    await p.setViewportSize({ width: 1440, height: 1600 });
    await p.goto(`${CLIENT}/#/design`);
    const demo = p.locator('[data-design-section="Council in dialog"]');
    // #/design is long: it takes a while to draw the first time
    await demo.waitFor({ timeout: 45_000 });
    await demo.scrollIntoViewIfNeeded();
    await expect(demo.locator("[data-council-session]")).toHaveCount(4);
    await expect(demo.locator("[data-role-chip]")).not.toHaveCount(0);
    for (const [name, sel] of [["roles", "[data-design-role-chips]"], ["convene", "[data-design-convene]"], ["260", '[data-design-session-width="260"]'], ["400", '[data-design-session-width="400"]'], ["560", '[data-design-session-width="560"]'], ["working", "[data-design-session-working]"]] as const) {
      await demo.locator(sel).scrollIntoViewIfNeeded();
      await settle(p, 300);
      await demo.locator(sel).screenshot({ path: `${SHOTS}/07_design-${name}-${day}.jpg`, quality: 80 });
    }
    // nothing spills sideways at 260
    const spill = await demo.locator('[data-design-session-width="260"]').evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(spill).toBeLessThanOrEqual(1);
    await c.close();
  }
});
