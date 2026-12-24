/**
 * One ring for what is picked and one for keyboard focus, measured in the app (the plan's `one-pick-ring`; the rules
 * are held by test/rings.test.ts). A picked cell, rows and columns wear 1 px on the grid lines themselves; the tab
 * you are on, the same weight; and whatever Tab reaches shows the 2 px focus ring, alone.
 */
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, frame, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-23_one-ring";

/** what the focused element, or the thing that stands for it, draws round itself */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body || !el.matches(":focus-visible")) return null;
    const r = el.getBoundingClientRect();
    const name = `${el.tagName.toLowerCase()}.${String(el.getAttribute("class") ?? "").split(" ").slice(0, 2).join(".")} ${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}`;
    const lines = (e: Element, pseudo?: string) => {
      const s = getComputedStyle(e, pseudo);
      // a picture's own hairline (--color-media-outline) is a tenth opaque; a ring is not
      const alpha = /transparent/.test(s.outlineColor) ? 0 : Number(/(?:, |\/ )([\d.]+)\)$/.exec(s.outlineColor.replace(/^rgb\([^)/]*\)$/, ""))?.[1] ?? 1);
      return s.outlineStyle !== "none" && alpha > 0.2 ? parseFloat(s.outlineWidth) : 0;
    };
    // a ring may be drawn by a parent (a pill round its field) or a child (a slider's thumb)
    const near: Element[] = [el, ...el.querySelectorAll("*")];
    for (let p = el.parentElement, i = 0; p && i < 4; p = p.parentElement, i++) near.push(p);
    if (el.nextElementSibling) near.push(el.nextElementSibling);
    const widths = near.map((e) => lines(e)).filter(Boolean);
    // a sheet with something picked in it shows the pick alone
    const picked = el.matches(".sheet") && !!el.querySelector(".sel-ring");
    const field = el.matches("input, textarea, select, [contenteditable=true], [role=textbox]");
    return { name, widths, field: field || picked, seen: r.width > 0 && r.height > 0 };
  });

async function sweep(page: Page, presses: number) {
  const seen = new Map<string, { widths: number[]; field: boolean }>();
  for (let i = 0; i < presses; i++) {
    await page.keyboard.press("Tab");
    const f = await focused(page);
    if (f?.seen) seen.set(f.name, { widths: f.widths, field: f.field });
  }
  return seen;
}

for (const scheme of ["light", "dark"] as const) {
  const tone = scheme === "light" ? "day" : "night";
  test(`one pick ring and one focus ring, by ${tone}`, async ({ browser }) => {
    test.setTimeout(150_000);
    mkdirSync(SHOTS, { recursive: true });
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme, deviceScaleFactor: 2 });
    await c.request.post(`${CLIENT}/auth/dev`, { data: { name: "Ada Test", email: "ada-rings@normal.dev" } });
    const made = await c.request.post(`${CLIENT}/api/boards`, { data: { name: `Rings ${Date.now().toString(36)}` } });
    const board = ((await made.json()) as { id: string }).id;
    const page = await c.newPage();
    await page.goto(`/?board=${board}`);
    await waitLive(page);
    await frame(page, "all");
    // whatever Tab reaches shows the one focus ring (before there is a table: in a sheet, Tab goes from cell to cell)
    const grid = await sweep(page, 60);
    await page.screenshot({ path: `${SHOTS}/04_focus-${tone}.png` });
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

    const paper = (await page.locator(".section-card[data-section-id]").first().boundingBox())!;
    await page.mouse.click(paper.x + paper.width * 0.6, paper.y + paper.height * 0.6, { button: "right" });
    await page.locator(".context-menu .menu-page").getByRole("button", { name: /^.?\s*Table$/ }).click();
    await settle(page, 900);
    const table = page.locator(".obj-slot:has(.table-card)").first();
    await page.evaluate((id) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), await table.getAttribute("data-obj-id"));
    await settle(page, 1400);

    // a cell, whole rows and whole columns: one pixel, on the lines
    const cell = (n: number) => table.locator(".cell").nth(n);
    const cols = await table.locator(".colhead[data-col]").count();
    const at = (col: number, row: number) => cell(row * cols + col);
    const ring = table.locator(".sel-ring");
    const near = (a: number, b: number, k: number, what: string) => expect(Math.abs(a - b), what).toBeLessThanOrEqual(0.5 * k);
    await at(1, 2).click();
    await settle(page, 400);
    const k = (await at(1, 2).boundingBox())!.width / (await at(1, 2).evaluate((el) => (el as HTMLElement).offsetWidth));
    const [r, own, left, above] = await Promise.all([ring, at(1, 2), at(0, 2), at(1, 1)].map(async (l) => (await l.boundingBox())!));
    near(r!.x, left!.x + left!.width - k, k, "left, on the line between the cells");
    near(r!.y, above!.y + above!.height - k, k, "top, on the line above");
    near(r!.x + r!.width, own!.x + own!.width, k, "right, on the cell's own line");
    near(r!.y + r!.height, own!.y + own!.height, k, "bottom, on the cell's own line");
    const weight = () => ring.evaluate((el) => { const s = getComputedStyle(el); return [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth, s.outlineStyle, s.boxShadow]; });
    const one = ["1px", "1px", "1px", "1px", "none", "none"];
    expect(await weight(), "a cell").toEqual(one);
    // the sheet has the keys: it draws no second ring round itself
    expect(await table.locator(".sheet").evaluate((el) => getComputedStyle(el).outlineColor), "no ring round the sheet too").toMatch(/, 0\)$|transparent/);
    await page.screenshot({ path: `${SHOTS}/01_cell-${tone}.png` });
    await table.locator('.rownum[data-row="2"]').click();
    await table.locator('.rownum[data-row="3"]').click({ modifiers: ["Shift"] });
    await settle(page, 300);
    expect(await weight(), "rows").toEqual(one);
    await page.screenshot({ path: `${SHOTS}/02_rows-${tone}.png` });
    await table.locator('.colhead[data-col="B"]').click({ position: { x: 20, y: 14 } });
    await settle(page, 300);
    expect(await weight(), "a column").toEqual(one);
    await page.screenshot({ path: `${SHOTS}/03_column-${tone}.png` });

    // from further off it is still there: the whole grid in view
    await frame(page, "all");
    await at(1, 2).click();
    await settle(page, 600);
    await page.screenshot({ path: `${SHOTS}/05_far-${tone}.png` });

    // the design page draws every control: whatever Tab reaches there shows the one focus ring too
    const wrong: string[] = [];
    await page.goto("/#/design");
    await page.locator(".design-nav-count").first().waitFor({ timeout: 60_000 });
    const design = await sweep(page, 60);
    for (const [name, f] of [...grid, ...design]) {
      if (f.widths.length > 1 || f.widths.some((w) => w !== 2) || (!f.field && !f.widths.length)) wrong.push(`${name}: ${f.widths.join(" and ") || "none"}`);
    }
    console.log(tone, "focus stops", grid.size, "on a grid,", design.size, "on the design page");
    expect(Math.min(grid.size, design.size), "Tab reached enough on both to mean something").toBeGreaterThan(20);
    expect(wrong, "each stop shows one 2 px ring").toEqual([]);
    await c.close();
  });
}
