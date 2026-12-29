/**
 * A section's face, the bar's objects and what a + shows before it is pressed (2026-12-28, Josh: "bring up neuron view,
 * or the option to load a full app or vm back to the top level again", "more singular objects to be clearer as to what
 * they are", "the new section row add … should show up when you roll over the plus button … and project a little bit
 * better as to what it's going to do"). Pictures at 2x, by day and by night.
 *
 *   npm run e2e -w @foundation/client -- delight-sections
 */
import { mkdirSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { CLIENT, frame, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-28_delight-sections";
type St = { sections: Record<string, { id: string; c0: number; c1: number; r0: number; r1: number }>; grid: { cols: number[]; rows: number[] } };
const state = (p: Page) => p.evaluate(() => { const s = (window as unknown as { __foundation: { getState(): St } }).__foundation.getState(); return { sections: s.sections, grid: s.grid }; });
const box = async (l: Locator) => (await l.boundingBox())!;
const near = (a: { x: number; y: number; width: number; height: number }, b: typeof a, by: number) =>
  (["x", "y", "width", "height"] as const).forEach((k) => expect(Math.abs(a[k] - b[k]), `${k}: ${a[k]} against ${b[k]}`).toBeLessThan(by));

for (const when of ["day", "night"] as const) {
  test(`a section's face, the bar and the next section, ${when}`, async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    const { page, context } = await person(browser, "Ada Test", "ada-delight@normal.dev", "company", { colorScheme: when === "day" ? "light" : "dark", deviceScaleFactor: 2 });
    const made = await (await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Face ${when}` } })).json();
    await page.goto(`${CLIENT}/?board=${made.id}`);
    await waitLive(page);
    await frame(page, "all");
    const [first] = Object.keys((await state(page)).sections);
    const card = page.locator(`.section-card[data-section-id="${first}"]`);

    // the face: nothing on it lies over anything else, or past its end
    const parts = await card.locator(".section-header").evaluate((h) => {
      const r = (e: Element) => { const b = e.getBoundingClientRect(); return [b.left, b.right]; };
      return { head: r(h), runs: [...h.querySelectorAll(".section-name, [data-sec-run], .sec-face-lay, [data-sec-menu]")].map(r) };
    });
    expect(parts.runs).toHaveLength(4);
    for (let i = 1; i < 4; i++) expect(parts.runs[i]![0]!).toBeGreaterThanOrEqual(parts.runs[i - 1]![1]! - 0.5);
    expect(parts.runs[3]![1]!).toBeLessThanOrEqual(parts.head[1]!);
    const h = await box(card.locator(".section-header"));
    await page.screenshot({ path: `${SHOTS}/face-${when}.png`, clip: { x: h.x, y: h.y - 6, width: h.width, height: h.height + 12 } });

    // the bar: one object a tool, one part of it in the accent
    const pill = page.locator("[data-tool-pill]");
    const tools = pill.locator("[data-tool-art]");
    await expect(tools).toHaveCount(6);
    for (const n of await tools.evaluateAll((els) => els.map((e) => e.querySelectorAll(".art-accent").length))) expect(n).toBe(1);
    const p = await box(pill);
    await page.screenshot({ path: `${SHOTS}/bar-${when}.png`, clip: { x: p.x - 8, y: p.y - 8, width: p.width + 16, height: p.height + 16 } });

    // pointed at, each does what its tool does; with less motion asked for, none moves
    const moving = (i: number) => tools.nth(i).evaluate((e) => [e, ...e.querySelectorAll("*")].filter((x) => getComputedStyle(x).animationName !== "none").length);
    for (let i = 0; i < 6; i++) {
      expect(await moving(i), "still at rest").toBe(0);
      await tools.nth(i).hover();
      await expect.poll(() => moving(i)).toBeGreaterThan(0);
      await page.mouse.move(4, 400);
    }

    // the section fills the window: the next one's words are still inside it
    const next = card.locator(".add-section-right");
    const n = await box(next);
    await page.mouse.move(n.x - 20, n.y + n.height / 2, { steps: 3 });
    await next.hover();
    await settle(page, 500);
    const wide = page.viewportSize()!.width;
    for (const w of await page.locator(".new-section-ghost .nsg-words > *").evaluateAll((els) => els.map((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().right; }))) expect(w).toBeLessThanOrEqual(wide);
    await page.screenshot({ path: `${SHOTS}/beside-${when}.jpg`, quality: 88, scale: "css" });
    await page.mouse.move(4, 400);

    // a + by the keyboard: the section it would make, then the press makes that one
    const plus = card.locator(".add-section-below");
    await plus.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    const ghost = page.locator(".new-section-ghost");
    await expect(ghost).toHaveAttribute("data-new-section", "below");
    await expect(ghost).toContainText("A2");
    await settle(page, 500);
    await page.keyboard.press("Enter");
    await expect(ghost).toHaveCount(0);
    await expect.poll(async () => Object.keys((await state(page)).sections).length).toBe(2);
    await settle(page, 900);
    await frame(page, "all");

    // beside it, by the pointer: the ghost is where the section then stands
    const beside = card.locator(".add-section-right");
    const b = await box(beside);
    await page.mouse.move(b.x + b.width / 2 - 14, b.y + b.height / 2, { steps: 3 });
    await beside.hover();
    await expect(ghost).toHaveAttribute("data-new-section", "right");
    await settle(page, 500);
    const [at, own] = [await box(ghost), await box(card)];
    expect(Math.abs(at.height - own.height)).toBeLessThan(2);
    expect(at.x).toBeGreaterThan(own.x + own.width);
    await page.mouse.move(4, 400);
    await expect(ghost).toHaveCount(0);

    // the line between the two: one +, and the row's comes out of it
    const line = await box(page.locator(".gutter-row").nth(0));
    const lines = await page.locator(".gutter-row").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => r.y + r.height / 2));
    const mid = lines.sort((x, y) => x - y)[1]!;
    await page.mouse.move(line.x + line.width * 0.4, mid);
    await page.mouse.move(line.x + line.width * 0.4 + 2, mid);
    const here = page.locator('[data-line-add="here"]');
    await expect(here).toHaveCount(1);
    await here.hover();
    await expect(ghost).toHaveAttribute("data-new-section", "below");
    await settle(page, 500);
    const promised = await box(ghost);
    await page.screenshot({ path: `${SHOTS}/next-row-${when}.jpg`, quality: 88, scale: "css" });
    const before = Object.keys((await state(page)).sections);
    await here.click();
    await expect.poll(async () => Object.keys((await state(page)).sections).length).toBe(3);
    await settle(page, 1000);
    const fresh = Object.keys((await state(page)).sections).find((k) => !before.includes(k))!;
    near(promised, await box(page.locator(`.section-card[data-section-id="${fresh}"]`)), 3);
    await context.close();
  });
}

test("the row's + is out only while the first is under the pointer or the keyboard", async ({ browser }) => {
  const { page, context } = await person(browser, "Ada Test", "ada-delight@normal.dev", "company");
  const made = await (await context.request.post(`${CLIENT}/api/boards`, { data: { name: "Rows" } })).json();
  await page.goto(`${CLIENT}/?board=${made.id}`);
  await waitLive(page);
  // two over two: the line between the rows runs on past any pair
  const [first] = Object.keys((await state(page)).sections);
  await page.locator(`.section-card[data-section-id="${first}"] .add-section-right`).focus();
  await page.keyboard.press("Enter");
  await settle(page, 1200);
  for (const id of Object.keys((await state(page)).sections)) {
    await page.evaluate((i) => (window as unknown as { __foundation: { splitSection(id: string, way: "v"): void } }).__foundation.splitSection(i, "v"), id);
    await settle(page, 500);
  }
  await frame(page, "all");
  const g = await page.locator(".gutter-row").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y + r.height / 2, w: r.width }; }));
  const inner = g.sort((a, b) => a.y - b.y).filter((r, _, all) => r.y > all[0]!.y + 5 && r.y < all[all.length - 1]!.y - 5)[0]!;
  await page.mouse.move(inner.x + inner.w * 0.4, inner.y);
  await page.mouse.move(inner.x + inner.w * 0.4 + 2, inner.y);
  const across = page.locator('[data-line-add="across"]');
  await expect(across).toHaveCSS("opacity", "0");
  await page.locator('[data-line-add="here"]').hover();
  await expect(across).toHaveCSS("opacity", "1");
  await across.hover();
  await expect(page.locator(".new-section-ghost")).toContainText("New row");
  await settle(page, 500);
  await page.screenshot({ path: `${SHOTS}/across-night.jpg`, quality: 88, scale: "css" });
  await context.close();
});
