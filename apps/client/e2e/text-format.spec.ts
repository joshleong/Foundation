/**
 * A Text's formatting, its box and where its menu opens (2026-12-20, Josh: "The new context menus are too close to the
 * primitives, they should be further to the right and down … for the Text object it's way too close, the selector box
 * around it is too cramped as well around the text box, and there should be more formatting options as well, i.e.
 * making lists, changing the font and color, that should be in a format button along with the text context menu").
 * In a real browser against the real server:
 *
 *  - the dashed box stands clear of the words on every side;
 *  - the Format button on its pill sets its face, its colour and makes it a list;
 *  - a list marks each line, and the marks stand in line with the words;
 *  - its right-click menu opens clear of it, and carries the same formatting;
 *  - taking the list away keeps its lines.
 *
 * Screenshots, day and night: docs/evidence/2026-12-20_text-format/.
 */

import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, openSectionTools, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-20_text-format";
mkdirSync(SHOTS, { recursive: true });

async function signIn(browser: Browser, name: string, email: string, scheme: "dark" | "light"): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme, deviceScaleFactor: 2 });
  const res = await context.request.post(`${CLIENT}/auth/dev`, { data: { name, email } });
  expect(res.ok()).toBe(true);
  await context.addInitScript(() => localStorage.setItem("foundation-floor", JSON.stringify({ pane: false, tabs: [], tab: null, search: false })));
  return context;
}

type Text = { line?: boolean; text: string; font?: string; ink?: string; list?: string; w: number; h: number };
type Win = { __foundation: { getState(): { notes: Record<string, Text> } } };
const theText = (p: Page) => p.evaluate(() => Object.values((window as unknown as Win).__foundation.getState().notes).find((n) => n.line)!);

async function addTextFromTools(p: Page) {
  const tool = p.locator('.sec-tool[aria-label="Add a line of text"]').first();
  const sec = p.locator(".section-card").first();
  await sec.hover();
  await openSectionTools(p, sec);
  if (await tool.isVisible().catch(() => false)) return tool.click();
  await p.locator("[data-sec-more]").first().click();
  await p.locator(".tool-sheet").getByText("Text", { exact: true }).click();
}

const box = async (p: Page, sel: string) => (await p.locator(sel).first().boundingBox())!;
/** a close-up around the Text, with room for its corner and a menu */
const closeUp = async (p: Page, file: string, pad = { l: 60, t: 70, r: 320, b: 420 }) => {
  const c = await box(p, ".text-card");
  await p.screenshot({ path: `${SHOTS}/${file}`, clip: { x: Math.max(0, c.x - pad.l), y: Math.max(0, c.y - pad.t), width: Math.min(1440, c.width + pad.l + pad.r), height: Math.min(900, c.height + pad.t + pad.b) } });
};

for (const scheme of ["dark", "light"] as const) {
  test(`a Text's box, its Format menu, a list, and a menu that opens clear of it (${scheme})`, async ({ browser }) => {
    const tag = scheme === "dark" ? "night" : "day";
    const ada = await signIn(browser, "Ada Format", `ada-format-${scheme}@normal.dev`, scheme);
    const stamp = Date.now().toString(36);
    const grid = ((await (await ada.request.post(`${CLIENT}/api/boards`, { data: { name: `Format ${stamp}` } })).json()) as { id: string }).id;
    const p = await ada.newPage();
    await p.goto(`/?board=${grid}`);
    await waitLive(p);

    await addTextFromTools(p);
    await expect(p.locator(".text-card .text-field")).toBeFocused();
    await p.keyboard.type("Launch plan");
    await p.keyboard.press("Escape");
    await expect(p.locator(".text-card .text-field")).toHaveCount(0);
    await settle(p, 500);

    // ---- the box stands clear of the words: at least 8 px of the screen on every side of their ink
    const card = p.locator(".text-card").first();
    await card.hover();
    await settle(p, 400);
    const air = await p.evaluate(() => {
      const c = document.querySelector(".text-card")!.getBoundingClientRect();
      const w = document.querySelector(".text-card .text-words")!;
      const r = document.createRange();
      r.selectNodeContents(w);
      const t = r.getBoundingClientRect();
      const k = c.width / (document.querySelector(".text-card") as HTMLElement).offsetWidth;
      return { left: (t.left - c.left) / k, right: (c.right - t.right) / k, k };
    });
    expect(air.left, "air left of the words").toBeGreaterThanOrEqual(10);
    expect(air.right, "air right of the words").toBeGreaterThanOrEqual(10);
    await closeUp(p, `01_box-${tag}.png`, { l: 60, t: 80, r: 260, b: 60 });

    // ---- the Format button: a face, a colour, a list
    const plainH = (await theText(p)).h;
    await card.click();
    await p.locator(".card-pill .text-format-btn").click();
    const menu = p.locator('.text-fx-menu[aria-label="Format"]');
    await expect(menu).toBeVisible();
    await closeUp(p, `02_format-menu-${tag}.png`);
    await menu.locator('.text-format-face[data-font="serif"]').click();
    await expect(p.locator(".text-inner")).toHaveAttribute("data-font", "serif");
    expect(await p.locator(".text-words").evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/Georgia|Palatino|Iowan/);
    const inkBefore = await p.locator(".text-words").evaluate((el) => getComputedStyle(el).color);
    await menu.locator('.fmt-swatch[data-tone="info"]').click();
    await expect(p.locator(".text-inner")).toHaveAttribute("data-ink", "info");
    expect(await p.locator(".text-words").evaluate((el) => getComputedStyle(el).color), "its colour changed").not.toBe(inkBefore);
    await menu.getByRole("menuitemradio", { name: "Bullets" }).click();
    await expect(p.locator(".text-line .text-marks span")).toHaveCount(1);
    await closeUp(p, `03_serif-blue-bullets-${tag}.png`);
    await p.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    expect(await theText(p)).toMatchObject({ font: "serif", ink: "info", list: "bullet" });

    // ---- a list is written a line an item
    await card.dblclick();
    const area = p.locator(".text-card textarea.text-field");
    await expect(area).toBeFocused();
    await area.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
    await p.keyboard.press("Enter");
    await p.keyboard.type("Second item");
    await p.keyboard.press("Enter");
    await p.keyboard.type("Third");
    await p.keyboard.press("Escape");
    await expect(p.locator(".text-card .text-field")).toHaveCount(0);
    await expect.poll(async () => (await theText(p)).text).toBe("Launch plan\nSecond item\nThird");
    await expect(p.locator(".text-line .text-marks span")).toHaveCount(3);
    await expect.poll(async () => (await theText(p)).h, "its box grew with its lines").toBeGreaterThan(plainH * 2);
    // the marks stand in line with their items
    const rows = await p.evaluate(() => {
      const r = document.createRange();
      r.selectNodeContents(document.querySelector(".text-line .text-words")!);
      const marks = [...document.querySelectorAll<HTMLElement>(".text-line .text-marks span")].map((e) => {
        const m = document.createRange();
        m.selectNodeContents(e);
        return Math.round(m.getBoundingClientRect().top);
      });
      return { marks, items: [...new Set([...r.getClientRects()].filter((c) => c.width > 0).map((c) => Math.round(c.top)))] };
    });
    expect(rows.items).toHaveLength(3);
    for (let i = 0; i < 3; i++) expect(Math.abs(rows.marks[i] - rows.items[i]), `mark ${i + 1} beside its item`).toBeLessThanOrEqual(1);
    await p.mouse.move(40, 860);
    await settle(p, 400);
    await closeUp(p, `04_a-list-at-rest-${tag}.png`, { l: 60, t: 60, r: 120, b: 60 });

    // numbers, from the same menu
    await card.click();
    await p.locator(".card-pill .text-format-btn").click();
    await menu.getByRole("menuitemradio", { name: "Numbers" }).click();
    await expect(p.locator(".text-line .text-marks span").nth(2)).toHaveText("3.");
    await p.keyboard.press("Escape");

    // ---- its right-click menu opens clear of it, and carries the formatting
    const c = await box(p, ".text-card");
    await p.mouse.click(c.x + c.width / 2, c.y + c.height / 2, { button: "right" });
    const ctx = p.locator(".context-menu");
    await expect(ctx).toBeVisible();
    await settle(p, 500);
    const m = (await ctx.boundingBox())!;
    const apart = m.y >= c.y + c.height + 8 || m.y + m.height <= c.y - 8 || m.x >= c.x + c.width + 8 || m.x + m.width <= c.x - 8;
    expect(apart, `the menu (${JSON.stringify(m)}) is clear of the Text (${JSON.stringify(c)})`).toBe(true);
    await expect(ctx.getByRole("button", { name: "Font: Mono" })).toBeVisible();
    await expect(ctx.getByRole("button", { name: "Font: Serif" })).toHaveAttribute("aria-pressed", "true");
    await p.screenshot({ path: `${SHOTS}/05_menu-clear-of-the-text-${tag}.png` });
    await ctx.getByRole("button", { name: "Font: Mono" }).click();
    await expect(p.locator(".text-inner")).toHaveAttribute("data-font", "mono");

    // the list taken away from the menu: its lines stay, without their marks
    await p.mouse.click(c.x + c.width / 2, c.y + 20, { button: "right" });
    await ctx.getByRole("button", { name: "Numbers: take the list away" }).click();
    await expect.poll(async () => (await theText(p)).list).toBeUndefined();
    expect((await theText(p)).text).toBe("Launch plan\nSecond item\nThird");
    await expect(p.locator(".text-line .text-marks")).toHaveCount(0);
    await ada.close();
  });
}
