/**
 * A grid in a window to stream (docs/screens.md), from the operator's side: chosen in the grid's own menu beside a
 * paired screen, said by a pill beside the grid's name, run from Screens or the menu, while other grids are open.
 * FOUNDATION_OPERATOR_SHOTS: a folder for the pictures.
 */
import { expect, test } from "@playwright/test";

for (const theme of ["day", "night"]) test(`an unopened grid keeps its own read-only output while the operator changes grids · ${theme}`, async ({ page, context }) => {
  const folder = process.env.FOUNDATION_OPERATOR_SHOTS;
  await page.addInitScript(night => localStorage.setItem("foundation-night", night), theme === "day" ? "0" : "1");
  expect((await page.request.post("/auth/dev", { data: { name: "Display operator", email: "display@normal.dev" } })).ok()).toBeTruthy();
  async function create(name: string): Promise<string> {
    const result = await page.request.post("/api/boards", { data: { name, kind: "grid" } });
    expect(result.ok()).toBeTruthy();
    return (await result.json()).id;
  }
  const display = await create(theme === "day" ? "Inspection grid" : "Assembly grid");
  const other = await create(theme === "day" ? "Packing grid" : "Tool list");
  await page.goto("/?rafshim&board=company#/board");
  const row = (id: string) => page.locator(`.side-pane [data-grid-row="${id}"]`);
  const tab = (id: string) => page.locator(`.top-bar [data-space-drop="${id}"] .grid-stream-mark`);
  const cue = row(display).locator(".grid-stream-mark");
  const menu = page.getByRole("menu");
  const choose = async (id: string, item: RegExp) => {
    await row(id).locator(".space-open").click({ button: "right" });
    await menu.getByRole("button", { name: item }).click();
  };
  await expect(row("company")).toHaveClass(/is-current/, {timeout: 45000});
  // no window, no pill: nothing stands beside a grid's name until it has one
  await expect(page.locator(".side-pane .grid-stream-mark, .top-bar .grid-stream-mark")).toHaveCount(0);
  await row(display).locator(".space-open").click({ button: "right" });
  await expect(menu.getByText("Show it on a display")).toBeVisible();
  await expect(menu.getByRole("button", { name: /On a screen in the room/ })).toBeVisible();
  if (folder) {
    await page.waitForTimeout(400); // let the menu finish its entrance
    await page.screenshot({ path: folder + "/menu-" + theme + ".png", clip: { x: 0, y: 0, width: 970, height: 620 } });
  }
  const opened = context.waitForEvent("page");
  await menu.getByRole("button", { name: /In a window to stream/ }).click();
  const output = await opened;
  await expect(output).toHaveURL(/\?output=1&board=/);
  expect(new URL(output.url()).searchParams.get("board")).toEqual(display);
  await expect(output.locator(".board-output")).toBeVisible();
  await expect(output.locator(".side-pane,.top-bar,.shell")).toHaveCount(0);
  await expect(cue).toHaveText("Ready", { timeout:15000 });
  await expect(row("company")).toHaveClass(/is-current/);
  await choose(display, /Mark as streaming/);
  await expect(cue).toHaveText("Streaming");
  await row(display).locator(".space-open").click();
  await expect(tab(display)).toHaveText("Streaming");
  if (folder) {
    await page.mouse.move(700, 480);
    await page.waitForTimeout(500); // settle the tab and canvas transition for the evidence
    await page.screenshot({ path: folder + "/active-" + theme + ".png", clip: { x: 0, y: 0, width: 970, height: 410 } });
  }
  await row(other).locator(".space-open").click();
  await expect(row(other)).toHaveClass(/is-current/);
  await expect(tab(display)).toHaveText("Streaming");
  await expect(tab(other)).toHaveCount(0);
  await expect(cue).toHaveText("Streaming");
  expect(new URL(output.url()).searchParams.get("board")).toEqual(display);
  // the same window is a row under Screens, among the room's displays, and is run from there too
  await page.getByRole("button", { name: "Open Clipboard" }).click();
  await page.getByRole("button", { name: "Screens", exact: true }).click();
  const listed = page.locator(`[data-stream-row="${display}"]`);
  await expect(listed).toContainText("Streaming, as you marked it");
  await listed.getByRole("button", { name: "View" }).click();
  await menu.getByRole("button", { name: /Fit the whole grid/ }).click();
  await expect(output.locator(".output-paper")).toHaveAttribute("data-view", "fit");
  if (folder) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: folder + "/background-" + theme + ".png" });
  }
  await listed.getByRole("button", { name: "Clear mark" }).click();
  await expect(cue).toHaveText("Ready");
  // the pane offers a window for the grid that is open, and none for one that has it
  await expect(page.getByRole("button", { name: /in a window to stream/ })).toContainText(theme === "day" ? "Packing grid" : "Tool list");
  await listed.getByRole("button", { name: /^Close the window/ }).click();
  await expect(listed).toHaveCount(0);
  await expect.poll(() => output.isClosed()).toBeTruthy();
  await expect(row(display).locator(".grid-stream-mark")).toHaveCount(0);
  await expect(tab(display)).toHaveCount(0);
  await expect(row(other)).toHaveClass(/is-current/);
});

test("a paired screen, asked for from a grid's menu, is offered that grid and not the one that is open", async ({ page, browser }) => {
  expect((await page.request.post("/auth/dev", { data: { name: "Display operator", email: "display@normal.dev" } })).ok()).toBeTruthy();
  const { id } = await (await page.request.post("/api/boards", { data: { name: "Asked for", kind: "grid" } })).json();
  const wall = await (await browser.newContext()).newPage();
  await wall.goto("/#/screen");
  const code = ((await wall.locator(".screen-code").textContent()) ?? "").replace(/\s/g, "");
  expect((await page.request.post("/api/screens/pair", { data: { code, name: "Asked wall", kind: "tv" } })).ok()).toBeTruthy();
  await page.goto("/?rafshim&board=company#/board");
  await page.locator(`.side-pane [data-grid-row="${id}"] .space-open`).click({ button: "right", timeout: 45000 });
  await page.getByRole("menu").getByRole("button", { name: /On a screen in the room/ }).click();
  const screen = page.locator(".scr-row", { hasText: "Asked wall" });
  await expect(screen.locator(".scr-pick").first()).toContainText("Asked for");
  await screen.getByRole("button", { name: "Show", exact: true }).click();
  await expect(wall.locator(".screen-tag")).toHaveText("Asked for", { timeout: 20000 });
  await screen.getByRole("button", { name: "Stop", exact: true }).click();
  await wall.context().close();
});

for (const theme of ["day", "night"]) test(`the design page shows the pill and the row of a grid in a window · ${theme}`, async ({ browser }) => {
  const folder = process.env.FOUNDATION_OPERATOR_SHOTS;
  const context = await browser.newContext({ viewport: { width: 1440, height: 1700 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.addInitScript(night => localStorage.setItem("foundation-night", night), theme === "day" ? "0" : "1");
  await page.goto("/?rafshim#/design");
  const demo = page.locator(".floor-demo");
  await expect(demo.locator(".grid-stream-mark")).toHaveCount(3, { timeout: 30000 });
  const panes = page.locator('[data-screens-demo="pane"]');
  await expect(panes.locator("[data-stream-row]")).toHaveCount(6);
  // at its narrowest the row keeps its name, its state and every press inside it
  for (const row of await panes.locator("[data-stream-row]").all())
    expect(await row.evaluate((el) => new Set([...el.querySelectorAll(".scr-acts > *")].map((b) => { const r = b.getBoundingClientRect(); return Math.round((r.top + r.bottom) / 2); })).size <= 1 && el.scrollWidth <= el.clientWidth && [...el.querySelectorAll(".scr-words > *")].every((w) => w.scrollWidth <= w.clientWidth))).toBe(true);
  if (folder) {
    await demo.scrollIntoViewIfNeeded();
    const box = (await demo.boundingBox())!;
    await page.screenshot({ path: `${folder}/floor-${theme}.png`, clip: { ...box, height: Math.min(275, box.height) } });
    await panes.locator(".adapt-w").last().scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${folder}/screens-${theme}.png` });
  }
  await context.close();
});
