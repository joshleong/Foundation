/**
 * What agents did, on the cards (2026-12-05, shell/TrailMarks.tsx), in a real browser. A scripted run (the server's
 * script runtime: the real board tools, no model) reads one card, changes another, makes a third and leaves a note in
 * the changed one's margin:
 *
 * - its asker sees an eye, a pen and a spark on those three cards, in the agent's crew colour, each with words for a
 *   screen reader; a second person on the grid sees them too within seconds, by the timeline's push;
 * - the marks fade in steps as the clock moves (5 min, an hour, a day, a week) and are gone after a week;
 * - pressing a chip draws that run's steps in order, numbered; Esc clears it;
 * - the margin note is a tab on the card, not a card in the flow; pressed, it opens with its words;
 * - Agents' marks off in the grid's ⓘ pane takes them away, on brings them back;
 * - at rest the marks run no animation;
 * - day and night, and #/design's specimen in both.
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { CLIENT, person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-05_agent-trail-on-grid";
const VIDEO = join(SHOTS, "video-tmp");

test.describe.configure({ mode: "serial" });

type Win = Window & { __trailMarks: { state(): { marks: Array<{ card: string; act: string; crew: number; agent: string }>; now: number }; setNow(n: number): void }; __foundation: { setState(p: object): void } };

async function look(p: Page, night: boolean) {
  for (let i = 0; i < 2 && (await p.evaluate(() => document.documentElement.classList.contains("is-night"))) !== night; i++) {
    const orb = p.locator(".side-pane .night-orb").first();
    const folded = !(await orb.isVisible());
    if (folded) await p.locator(".pane-fold").click();
    await orb.click();
    if (folded) await p.locator(".pane-fold").click();
    await settle(p, 200);
  }
  await expect.poll(() => p.evaluate(() => document.documentElement.classList.contains("is-night")), { timeout: 5000 }).toBe(night);
  await expect.poll(() => p.evaluate(() => Number(getComputedStyle(document.documentElement).getPropertyValue("--night"))), { timeout: 5000 }).toBe(night ? 1 : 0);
  await settle(p, 300);
}

const chip = (p: Page, card: string, act: string) => p.locator(`[data-obj-id="${card}"] .trail-chip[data-act="${act}"]`);

test("an agent's read, change and made card carry its marks, for both people; ages, path, margin note, off; day and night", async ({ browser }) => {
  mkdirSync(VIDEO, { recursive: true });
  const ada = await person(browser, "Ada Test", "ada@normal.dev", "company", { recordVideo: { dir: VIDEO, size: { width: 960, height: 600 } } });
  const made = await ada.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Trail ${Date.now().toString(36)}` } });
  const board = ((await made.json()) as { id: string }).id;
  const tool = async (name: string, data: object) => {
    const r = await ada.context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
    if (!r.ok()) throw new Error(`${name}: ${r.status()} ${await r.text()}`);
    return ((await r.json()) as { result: { id: string } }).result;
  };
  const section = (await tool("add_section", { name: "Plans" })).id;
  const brief = (await tool("add_note", { section, title: "Brief", markdown: "What the customer asked for: a bracket by Friday." })).id;
  const plan = (await tool("add_note", { section, title: "Plan", markdown: "Cut, bend, deliver." })).id;
  await ada.page.goto(`/?board=${board}`);
  await expect(ada.page.locator(`[data-obj-id="${plan}"] .frame-card`)).toBeVisible({ timeout: 20_000 });
  const kai = await person(browser, "Kai Test", "kai@normal.dev", board);
  await expect(kai.page.locator(`[data-obj-id="${plan}"] .frame-card`)).toBeVisible({ timeout: 20_000 });
  for (const p of [ada.page, kai.page]) await p.evaluate((s) => (window as unknown as Win).__foundation.setState({ snapRequest: { kind: "section", id: s, nonce: Math.random() } }), section);
  await settle(ada.page, 1200);

  // the run: Ada asks; it reads the brief, changes the plan, makes the follow-ups and leaves a note on the plan
  const asked = await ada.context.request.post(`${CLIENT}/api/agent`, { data: { board, prompt: `[trail] read ${brief} change ${plan} in ${section}` }, timeout: 60_000 });
  expect(asked.ok()).toBe(true);
  const followUps = await ada.page.evaluate(() => Object.values((window as unknown as { __foundation: { getState(): { notes: Record<string, { id: string; name: string }> } } }).__foundation.getState().notes).find((n) => n.name === "Follow-ups")?.id ?? "");

  // three marks, by shape, in the agent's colour, with words
  for (const p of [ada.page, kai.page]) {
    await expect(chip(p, brief, "read")).toBeVisible({ timeout: 5_000 });
    await expect(chip(p, plan, "write")).toBeVisible({ timeout: 5_000 });
    await expect(chip(p, followUps, "made")).toBeVisible({ timeout: 5_000 });
  }
  const marks = await kai.page.evaluate(() => (window as unknown as Win).__trailMarks.state().marks);
  const agent = marks[0].agent;
  expect(new Set(marks.map((m) => m.agent)).size).toBe(1);
  const tone = await chip(kai.page, plan, "write").evaluate((el) => (el as HTMLElement).style.getPropertyValue("--trail-tone"));
  expect(tone).toBe(`var(--color-crew-${marks[0].crew})`);
  await expect(chip(kai.page, plan, "write")).toHaveAttribute("aria-label", new RegExp(`^${agent} changed this card (just now|\\d+ min ago)$`));
  await expect(chip(kai.page, brief, "read")).toHaveAttribute("aria-label", new RegExp(`^${agent} read this card`));
  // the three glyphs are three shapes: a read's ring is dashed, a made card's chip is filled
  const shapes = await Promise.all([chip(kai.page, brief, "read"), chip(kai.page, plan, "write"), chip(kai.page, followUps, "made")].map((c) => c.evaluate((el) => `${getComputedStyle(el).borderStyle}|${el.querySelector("svg")!.innerHTML.length}`)));
  expect(new Set(shapes).size).toBe(3);
  // nothing of the marks animates at rest
  expect(await kai.page.evaluate(() => document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.target?.closest?.(".trail-marks, .trail-path")).length)).toBe(0);
  await kai.page.screenshot({ path: `${SHOTS}/01_kai-sees-the-three-marks-night.jpg`, type: "jpeg", quality: 80 });

  // roll over: who, what, when
  await chip(ada.page, plan, "write").hover();
  const tip = ada.page.locator(`[data-obj-id="${plan}"] .trail-tip`).first();
  await expect(tip).toBeVisible();
  await expect(tip).toContainText(`${agent} changed this card`);
  await expect(tip).toContainText("changed a card");
  await expect(tip.locator("[data-trail-run]")).toBeVisible(); // Ada asked: See the run
  await ada.page.screenshot({ path: `${SHOTS}/02_rolled-over-night.jpg`, type: "jpeg", quality: 80 });
  await chip(kai.page, plan, "write").hover();
  await expect(kai.page.locator(`[data-obj-id="${plan}"] .trail-tip [data-trail-run]`)).toHaveCount(0); // not Kai's run

  // the margin note: a pill of faces on the plan, not a card in the flow; pressed, its thread opens
  const pill = ada.page.locator(`[data-obj-id="${plan}"] [data-card-notes] .cn-pill`);
  await expect(pill).toBeVisible();
  await expect(pill).toHaveAttribute("data-notes-pill", "1");
  await ada.page.mouse.move(5, 5);
  await pill.click();
  const thread = ada.page.locator(`[data-obj-id="${plan}"] [data-notes-thread]`);
  await expect(thread).toContainText("the dates are unchanged");
  const noteId = await thread.locator("[data-margin-note]").getAttribute("data-margin-note");
  await expect(ada.page.locator(`[data-obj-id="${noteId}"]`)).toHaveCount(0);
  await ada.page.screenshot({ path: `${SHOTS}/03_margin-note-open-night.jpg`, type: "jpeg", quality: 80 });
  await ada.page.keyboard.press("Escape");
  await expect(thread).toHaveCount(0);

  // the path: the run's steps in order, numbered; Esc clears it
  await chip(ada.page, brief, "read").click();
  const path = ada.page.locator("svg[data-trail-path]");
  await expect(path).toBeVisible();
  expect(await path.locator(".trail-path-stop").evaluateAll((gs) => gs.map((g) => [g.getAttribute("data-step"), g.getAttribute("data-card")]))).toEqual([
    ["1", brief],
    ["2", plan],
    ["3", followUps],
  ]);
  expect(await path.locator("[marker-end], marker").count()).toBe(0); // no arrows
  await ada.page.mouse.move(5, 5);
  await ada.page.screenshot({ path: `${SHOTS}/04_the-runs-path-night.jpg`, type: "jpeg", quality: 80 });
  await ada.page.keyboard.press("Escape");
  await expect(path).toHaveCount(0);

  // ages, on the coarse clock
  const ages: Array<[number, string | null]> = [
    [30 * 60_000, "hour"],
    [3 * 3600_000, "day"],
    [3 * 24 * 3600_000, "week"],
    [8 * 24 * 3600_000, null],
  ];
  const start = await ada.page.evaluate(() => (window as unknown as Win).__trailMarks.state().now);
  for (const [ahead, age] of ages) {
    await ada.page.evaluate((n) => (window as unknown as Win).__trailMarks.setNow(n), start + ahead);
    if (age) await expect(chip(ada.page, plan, "write")).toHaveAttribute("data-age", age);
    else await expect(chip(ada.page, plan, "write")).toHaveCount(0);
    if (age === "day") await ada.page.screenshot({ path: `${SHOTS}/05_faded-a-few-hours-on-night.jpg`, type: "jpeg", quality: 80 });
  }
  await ada.page.evaluate((n) => (window as unknown as Win).__trailMarks.setNow(n), start);
  await expect(chip(ada.page, plan, "write")).toHaveAttribute("data-age", "fresh");

  // off in the grid's ⓘ pane, then on again
  await ada.page.keyboard.press("Control+i");
  const off = ada.page.locator('[data-trail-switch="off"]');
  if (!(await off.isVisible().catch(() => false))) await ada.page.keyboard.press("Meta+i");
  await expect(off).toBeVisible();
  await off.click();
  await expect(ada.page.locator(".trail-marks")).toHaveCount(0);
  await ada.page.screenshot({ path: `${SHOTS}/06_marks-off-night.jpg`, type: "jpeg", quality: 80 });
  await ada.page.locator('[data-trail-switch="on"]').click();
  await expect(chip(ada.page, plan, "write")).toBeVisible();

  // what 300 marked cards would add: this card's marks' nodes, counted
  const nodes = await ada.page.locator(`[data-obj-id="${plan}"] .trail-marks`).evaluate((el) => el.querySelectorAll("*").length + 1);
  console.log(`trail marks: ${nodes} DOM nodes on a card with one mark and one margin note`);

  // day
  await look(kai.page, false);
  await kai.page.mouse.move(5, 5);
  await kai.page.screenshot({ path: `${SHOTS}/07_kai-sees-the-three-marks-day.jpg`, type: "jpeg", quality: 80 });

  await kai.context.close();
  await ada.context.close();
  const [video] = readdirSync(VIDEO).filter((f) => f.endsWith(".webm"));
  if (video) renameSync(join(VIDEO, video), join(SHOTS, "trail-on-the-grid.webm"));
  rmSync(VIDEO, { recursive: true, force: true });
});

test("#/design: Trail on the grid, day and night", async ({ browser }) => {
  for (const scheme of ["light", "dark"] as const) {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
    await c.request.post(`${CLIENT}/auth/dev`, { data: { name: "Ada Test", email: "ada@normal.dev" } });
    const p = await c.newPage();
    await p.goto("/#/design");
    const demo = p.locator("[data-trail-demo]");
    await demo.scrollIntoViewIfNeeded();
    await expect(demo.locator("[data-trail-demo-ages] .trail-chip")).toHaveCount(4);
    expect(await demo.locator("[data-trail-demo-ages] .trail-chip").evaluateAll((els) => els.map((e) => e.getAttribute("data-age")))).toEqual(["fresh", "hour", "day", "week"]);
    await expect(demo.locator("[data-trail-demo-many] .trail-chip")).toHaveCount(3);
    await expect(demo.locator("[data-trail-demo-many] .trail-more")).toHaveText("+1");
    await expect(demo.locator("[data-notes-thread]")).toHaveCount(2); // a card's, and a video's beside it
    await expect(demo.locator("[data-trail-demo-media-notes] .cn-pill")).toHaveCount(3);
    await expect(demo.locator("[data-trail-demo-path] .trail-path-stop")).toHaveCount(4);
    await settle(p, 600);
    await demo.screenshot({ path: `${SHOTS}/08_design-trail-on-the-grid-${scheme === "light" ? "day" : "night"}.png` });
    await c.close();
  }
});
