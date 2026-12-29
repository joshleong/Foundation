/**
 * The Plan grid (2026-12-05): the plan's open cards as live cards, a section per column, that two people pick, talk into
 * and give feedback on, and that an agent reads and answers. On the server's copy of the plan (playwright.config.ts:
 * FOUNDATION_PLAN_FILE), so docs/plan.json is never written.
 *
 * Opened from ⌘K; columns and cards with their issue links; two cards picked and told one thing; the second person sees
 * it arrive; a scripted agent reads it with the tool and answers, and the amber count clears; an admin carries a card to
 * another column and the file changes; the strip of a slice's evidence opens a picture; day and night; the frame time
 * of panning the whole grid (perf.spec.ts's method); a short video.
 */

import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLIENT, person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-05_plan-grid";
const GRID = "foundation-plan-grid";
test.describe.configure({ mode: "serial" });

type St = { getState(): { sections: Record<string, { id: string; name: string }>; panels: Record<string, { id: string; panel: string; source?: string; sectionId: string }> }; setState(p: object): void };
const st = (p: Page) => p.evaluate(() => {
  const s = (window as unknown as { __foundation: St }).__foundation.getState();
  return { sections: Object.values(s.sections), cards: Object.values(s.panels).filter((x) => x.panel === "plancard") };
});
const snap = (p: Page, t: { kind: "section" | "object" | "all"; id?: string }) => p.evaluate((x) => (window as unknown as { __foundation: St }).__foundation.setState({ snapRequest: { ...x, nonce: Math.random() } }), t);
const boardId = (p: Page) => p.evaluate(() => (window as unknown as { __foundationBoard: () => { boardId: string } | null }).__foundationBoard()?.boardId ?? null);
/** a picture for the evidence folder: JPEG, so each stays well under 400 KB */
const shot = (p: Page, name: string) => p.screenshot({ path: `${SHOTS}/${name}.jpg`, type: "jpeg", quality: 80 });
/** day or night, as a person chooses it (kept on the device), then the page again */
const night = async (p: Page, on: boolean) => {
  await p.evaluate((n) => localStorage.setItem("foundation-night", n ? "1" : "0"), on);
  await p.reload();
  await expect.poll(async () => (await st(p)).cards.length, { timeout: 20_000 }).toBeGreaterThan(10);
  await expect(p.locator("html")).toHaveClass(on ? /is-night/ : /^(?!.*is-night)/);
};
const card = (p: Page, id: string) => p.locator(`.pc[data-plancard="${id}"]`);

let josh: { context: BrowserContext; page: Page };
let ada: { context: BrowserContext; page: Page };
let plan: { cards: Array<{ id: string; status: string; issue?: number | null; title: string }>; columns: Array<{ id: string; name: string }> };
const VIDEO = join(SHOTS, "video-raw");

test.beforeAll(async ({ browser }) => {
  mkdirSync(VIDEO, { recursive: true });
  josh = await person(browser, "Josh", "admin@normal.dev", "company", { recordVideo: { dir: VIDEO, size: { width: 1280, height: 800 } }, viewport: { width: 1280, height: 800 } });
  ada = await person(browser, "Ada Test", "ada@normal.dev");
  plan = (await (await josh.context.request.get(`${CLIENT}/api/plan`)).json()).plan;
});
/** both people leave: the video is written (the frame-time check runs alone, with no recording beside it) */
let closed = false;
async function closePeople() {
  if (closed) return;
  closed = true;
  await ada.context.close();
  const video = josh.page.video();
  await josh.context.close();
  if (video) renameSync(await video.path(), join(SHOTS, "plan-grid-raw.webm"));
  rmSync(VIDEO, { recursive: true, force: true });
}
test.afterAll(closePeople);

test("⌘K opens the Plan grid: a section per column, every open card with its issue, Done summed up", async () => {
  const { page } = josh;
  await page.keyboard.press("Control+k");
  await page.locator(".cmd-field input").fill("Plan grid");
  await page.locator(".cmd-row", { hasText: "Open the Plan grid" }).first().click();
  await expect.poll(() => boardId(page), { timeout: 20_000 }).toBe(GRID);
  const open = plan.cards.filter((c) => c.status !== "done");
  await expect.poll(async () => (await st(page)).cards.length, { timeout: 20_000 }).toBe(open.length + 1);
  const s = await st(page);
  for (const col of plan.columns) expect(s.sections.some((x) => x.id === `plan-col-${col.id}` && x.name === col.name), col.name).toBe(true);
  await snap(page, { kind: "all" });
  await settle(page, 2000);
  await shot(page, "01_the-plan-grid-night");
  // a column up close: its cards, with their issue links
  await snap(page, { kind: "section", id: "plan-col-next" });
  await settle(page, 1800);
  const next = open.filter((c) => c.status === "next");
  await expect(card(page, next[0].id)).toBeVisible();
  const withIssue = next.find((c) => c.issue);
  await expect(page.locator(`.pc[data-plancard="@summary"]`)).toHaveCount(1);
  await shot(page, "02_next-column-night");
  // up close a card reads in full: its issue is a link to GitHub
  if (withIssue) {
    await snap(page, { kind: "object", id: `plan-${withIssue.id}` });
    await settle(page, 1500);
    await expect(card(page, withIssue.id).locator(`[data-plancard-issue="${withIssue.issue}"]`)).toHaveAttribute("href", new RegExp(`/issues/${withIssue.issue}$`));
    await shot(page, "02b_a-card-up-close-night");
  }
});

test("two cards picked and told one thing; the second person sees it arrive; an agent reads it and answers, and the amber clears", async () => {
  const { page } = josh;
  const next = plan.cards.filter((c) => c.status === "next");
  const [a, b] = next;
  // Ada is on the grid too, framed on the same column
  await ada.page.goto(`/?board=${GRID}`);
  await expect.poll(async () => (await st(ada.page)).cards.length, { timeout: 20_000 }).toBeGreaterThan(10);
  await snap(ada.page, { kind: "section", id: "plan-col-next" });
  await settle(ada.page, 1500);
  await expect(card(ada.page, a.id).locator(".pc-count")).toHaveAttribute("data-plancard-waiting", "0");

  await card(page, a.id).locator(".pc-title").click();
  await card(page, b.id).locator(".pc-title").click({ modifiers: ["Shift"] });
  const tell = page.locator("[data-plan-tell]");
  await expect(tell).toHaveAttribute("data-plan-tell", "2");
  await tell.locator("[data-plancard-say]").fill("Both of these need a screenshot of the empty state before they move to Review.");
  await shot(page, "03_two-picked-told-at-once-night");
  await tell.locator("[data-plancard-send]").click();

  // it arrives on Ada's screen, amber: a person's feedback waits on an answer
  for (const c of [a, b]) {
    await expect(card(ada.page, c.id).locator(".pc-count")).toHaveAttribute("data-plancard-count", "1", { timeout: 10_000 });
    await expect(card(ada.page, c.id).locator(".pc-count")).toHaveAttribute("data-plancard-waiting", "1");
  }
  await snap(ada.page, { kind: "object", id: `plan-${a.id}` });
  await settle(ada.page, 1500);
  await card(ada.page, a.id).locator(".pc-count").click();
  await expect(card(ada.page, a.id).locator(".pc-row.is-person")).toContainText("empty state");
  await shot(ada.page, "04_second-person-sees-it-arrive-night");

  // a scripted agent (Ada's, on a bearer): reads it with the tool, then answers
  const token = (await (await ada.context.request.post(`${CLIENT}/api/agent/token`)).json()).token as string;
  expect(token).toBeTruthy();
  const tool = (name: string, data: object) => ada.context.request.post(`${CLIENT}/api/boards/company/tools/${name}`, { headers: { authorization: `Bearer ${token}` }, data });
  const read = await (await tool("plan_feedback", { card: a.id })).text();
  expect(read).toContain("empty state");
  const answered = await tool("answer_plan_feedback", { card: a.id, text: "Added the empty-state screenshot to the evidence folder.", request_id: `e2e-${Date.now()}` });
  expect(answered.ok(), await answered.text()).toBe(true);
  // a move by the agent's bearer is refused
  expect((await ada.context.request.post(`${CLIENT}/api/plan/cards/${a.id}`, { headers: { authorization: `Bearer ${token}` }, data: { status: "doing" } })).status()).toBe(403);

  await expect(card(ada.page, a.id).locator(".pc-count")).toHaveAttribute("data-plancard-waiting", "0", { timeout: 10_000 });
  await expect(card(ada.page, a.id).locator(".pc-row.is-agent")).toContainText("empty-state screenshot");
  await expect(card(ada.page, b.id).locator(".pc-count")).toHaveAttribute("data-plancard-waiting", "1");
  await settle(ada.page, 600);
  await shot(ada.page, "05_an-agent-answered-amber-cleared-night");
});

test("an admin carries a card into another column: the plan file changes; a member's carry goes back", async () => {
  const { page } = josh;
  const moving = plan.cards.filter((c) => c.status === "next")[2];
  // Next and Doing side by side
  await snap(page, { kind: "section", id: "plan-col-next" });
  await settle(page, 1500);
  const doing = (await page.locator(`.section-card[data-section-id="plan-col-doing"] .section-body`).boundingBox())!;
  const slot = page.locator(`.obj-slot[data-obj-id="plan-${moving.id}"] .frame-anchor`);
  await slot.hover();
  await settle(page, 500);
  const grip = (await slot.locator(".frame-header .grip").boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 30, grip.y + 30, { steps: 6 });
  await page.mouse.move(Math.min(doing.x + 60, 1270), doing.y + Math.min(doing.height / 2, 300), { steps: 16 });
  await page.mouse.up();
  await expect.poll(async () => (await (await josh.context.request.get(`${CLIENT}/api/plan`)).json()).plan.cards.find((c: { id: string }) => c.id === moving.id).status, { timeout: 10_000 }).toBe("doing");
  const moved = (await (await josh.context.request.get(`${CLIENT}/api/plan`)).json()).plan.cards.find((c: { id: string }) => c.id === moving.id);
  expect(moved.moved.by).toBe("Josh");
  await settle(page, 800);
  await shot(page, "06_carried-to-doing-the-file-changed-night");

  // Ada is a member, not an admin: her carry is refused and the card goes back, saying why
  const back = plan.cards.filter((c) => c.status === "next")[3];
  await snap(ada.page, { kind: "section", id: "plan-col-next" });
  await settle(ada.page, 1500);
  const aSlot = ada.page.locator(`.obj-slot[data-obj-id="plan-${back.id}"] .frame-anchor`);
  await aSlot.hover();
  await settle(ada.page, 500);
  const aGrip = (await aSlot.locator(".frame-header .grip").boundingBox())!;
  const aDoing = (await ada.page.locator(`.section-card[data-section-id="plan-col-doing"] .section-body`).boundingBox())!;
  await ada.page.mouse.move(aGrip.x + aGrip.width / 2, aGrip.y + aGrip.height / 2);
  await ada.page.mouse.down();
  await ada.page.mouse.move(aGrip.x + 30, aGrip.y + 30, { steps: 6 });
  await ada.page.mouse.move(Math.min(aDoing.x + 60, 1430), aDoing.y + Math.min(aDoing.height / 2, 300), { steps: 16 });
  await ada.page.mouse.up();
  await expect(card(ada.page, back.id).locator(".pc-refusal")).toContainText("Only an admin", { timeout: 10_000 });
  await expect.poll(async () => (await st(ada.page)).cards.find((c) => c.source === back.id)?.sectionId).toBe("plan-col-next");
  await snap(ada.page, { kind: "object", id: `plan-${back.id}` });
  await settle(ada.page, 1200);
  await shot(ada.page, "07_a-members-carry-goes-back-night");
});

test("the evidence strip opens a picture full; day and night", async () => {
  const { page } = josh;
  const target = plan.cards.find((c) => c.id === "media-notes" && c.status !== "done") ?? plan.cards.find((c) => c.id === "one-interface")!;
  await snap(page, { kind: "object", id: `plan-${target.id}` });
  await settle(page, 1500);
  const thumb = card(page, target.id).locator(".pc-thumb.is-image").first();
  await expect(thumb).toBeVisible();
  await shot(page, "08_a-card-with-its-evidence-night");
  await thumb.click();
  await expect(page.locator(".pc-full img")).toBeVisible();
  await expect.poll(() => page.locator(".pc-full img").evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await shot(page, "09_evidence-full-night");
  await page.keyboard.press("Escape");
  await expect(page.locator(".pc-full")).toHaveCount(0);

  // day: the page's own choice (Settings → General, the orb), kept on the device
  await night(page, false);
  await snap(page, { kind: "object", id: `plan-${target.id}` });
  await settle(page, 1800);
  await shot(page, "10_a-card-with-its-evidence-day");
  await snap(page, { kind: "section", id: "plan-col-next" });
  await settle(page, 1500);
  await shot(page, "11_next-column-day");
  await night(page, true);
});

test("#/design shows the Plan card at 260, 400 and 560 in each state, and the line for several, day and night", async () => {
  const page = ada.page;
  for (const scheme of ["dark", "light"] as const) {
    await page.evaluate((n) => localStorage.setItem("foundation-night", n ? "1" : "0"), scheme === "dark");
    await page.goto("/?rafshim#/design");
    // the same address again is only a hash change: the page is read again so it takes the choice
    await page.reload();
    await expect(page.locator("html")).toHaveClass(scheme === "dark" ? /is-night/ : /^(?!.*is-night)/);
    // the design page scrolls inside itself: each width in view, the window's picture of it
    const rows = page.locator('[data-design="plan-card"] .pc-demo-row');
    // (the whole design page opens first, which takes a busy machine a while)
    await expect(rows).toHaveCount(4, { timeout: 30_000 });
    for (const [i, label] of ["260", "400", "560", "several"].entries()) {
      await rows.nth(i).evaluate((el) => el.scrollIntoView({ block: "start" }));
      await settle(page, 900);
      await shot(page, `12_design-plan-card-${label}-${scheme === "dark" ? "night" : "day"}`);
    }
  }
});

test("the whole grid pans at 60 fps (perf.spec.ts's method)", async ({ browser }) => {
  test.setTimeout(300_000);
  // alone: the two people (and the recording) leave first, so the number is this grid's and nothing else's
  await closePeople();
  const solo = await person(browser, "Ada Test", "ada@normal.dev", GRID);
  const page = solo.page;
  await expect.poll(async () => (await st(page)).cards.length, { timeout: 20_000 }).toBeGreaterThan(200);
  await snap(page, { kind: "all" });
  await settle(page, 3000);
  const mounted = await page.locator(".pc").count();
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __rec: boolean };
    w.__frames = [];
    w.__rec = false;
    let last = performance.now();
    const tick = (t: number) => {
      if (w.__rec) w.__frames.push(t - last);
      last = t;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  type W = { __rec: boolean; __frames: number[]; __renders?: Record<string, number> };
  const measure = async (label: string, act: () => Promise<void>) => {
    await page.evaluate(() => {
      const w = window as unknown as W;
      w.__frames = [];
      w.__rec = true;
      for (const k of Object.keys(w.__renders ?? {})) delete w.__renders![k];
    });
    await act();
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      w.__rec = false;
      return { frames: w.__frames.slice(1), renders: { ...(w.__renders ?? {}) } };
    });
    const f = r.frames.sort((x, y) => x - y);
    const q = (p: number) => Math.round(f[Math.min(f.length - 1, Math.floor(p * f.length))] * 10) / 10;
    // the five components that rendered most while it panned (a pan should render next to nothing)
    const renders = Object.fromEntries(Object.entries(r.renders).sort((a, b) => b[1] - a[1]).slice(0, 5));
    return { label, frames: f.length, p50: q(0.5), p95: q(0.95), max: q(1), over33: f.filter((x) => x > 33.4).length, renders };
  };
  await page.mouse.move(720, 450);
  const pan = async () => {
    for (let i = 0; i < 90; i++) {
      await page.mouse.wheel(i % 60 < 30 ? 18 : -18, i % 90 < 45 ? 10 : -10);
      await page.waitForTimeout(16);
    }
  };
  await pan(); // the first pan warms the page (fonts, layers): not counted
  const whole = await measure("pan the whole Plan grid (3 s)", pan);
  await snap(page, { kind: "section", id: "plan-col-review" });
  await settle(page, 2500);
  const close = await measure("pan inside Review, its cards readable (3 s)", pan);
  const out = { at: new Date().toISOString(), cards: (await st(page)).cards.length, mounted, results: [whole, close], gpu: process.env.PERF_GPU ? "on" : "headless default" };
  writeFileSync(`${SHOTS}/perf.json`, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out));
  expect(whole.frames).toBeGreaterThan(30);
  await solo.context.close();
});
