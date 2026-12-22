/**
 * A new grid, reached from another one (2026-12-21, found by using it): it is laid out with its own columns and rows,
 * an empty one holds one blank section and nothing of the grid before it, the first table on it is whole, and a section
 * added to it comes up with its name on the screen, in Chromium and WebKit.
 *
 *   npm run e2e -w @foundation/client -- new-grid
 */
import { test, expect, chromium, webkit, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-21_new-grid";
type Tracks = { cols: number[]; rows: number[] };
type Store = { getState(): { grid: Tracks; sections: Record<string, { id: string; name: string }>; tables: Record<string, { id: string }>; notes: object; panels: object }; setState(p: object): void };
type Win = { __foundation: Store; __foundationBoard(): { boardId: string; status: string; doc: { getMap(n: string): Map<string, never> } } | null };

const STANDARD = { cols: [1560], rows: [1160] };
const grid = (p: Page) => p.evaluate(() => (window as unknown as Win).__foundation.getState().grid);
/** pick a grid as the side menu does, without a reload */
const switchTo = async (p: Page, id: string) => {
  await p.evaluate((b) => window.dispatchEvent(new CustomEvent("foundation:board", { detail: b })), id);
  await p.waitForFunction((b) => {
    const at = (window as unknown as Win).__foundationBoard();
    return at?.boardId === b && at.status === "live";
  }, id);
};

test("a grid opened after another keeps its own columns and rows, and an empty one takes nothing from it", async ({ browser }) => {
  const { page, context } = await person(browser, "Ada Test", "ada@normal.dev");
  expect(await grid(page)).not.toEqual(STANDARD);
  const made = await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Fresh ${Date.now().toString(36)}` } });
  const { id } = (await made.json()) as { id: string };
  await switchTo(page, id);
  expect(await grid(page)).toEqual(STANDARD);

  await switchTo(page, "company");
  await switchTo(page, `empty-${Date.now().toString(36)}`);
  const held = await page.evaluate(() => {
    const doc = (window as unknown as Win).__foundationBoard()!.doc;
    return { sections: [...doc.getMap("sections").values()].map((s) => (s as { name: string }).name), objects: doc.getMap("objects").size, tracks: doc.getMap("grid").get("tracks") };
  });
  expect(held).toEqual({ sections: ["Section 1"], objects: 0, tracks: STANDARD });
  await context.close();
});

for (const scheme of ["light", "dark"] as const) {
  test(`the first table in a small section is whole, and rows are typed with Tab and Enter (${scheme === "dark" ? "night" : "day"})`, async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    const { page, context } = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: scheme, deviceScaleFactor: 2 });
    const made = await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Typed ${scheme} ${Date.now().toString(36)}` } });
    const { id } = (await made.json()) as { id: string };
    await switchTo(page, id);
    await page.evaluate(() => (window as unknown as Win).__foundation.setState({ grid: { cols: [570], rows: [450] } }));
    await page.getByRole("button", { name: "Table", exact: true }).first().click();
    await expect(page.locator(".table-anchor .sheet")).toBeVisible();
    await settle(page, 1500);
    const card = (await page.locator(".section-card[data-section-id]").first().boundingBox())!;
    const table = (await page.locator(".table-anchor .table-card").boundingBox())!;
    expect(table.x + table.width).toBeLessThanOrEqual(card.x + card.width + 0.5);
    expect(table.y + table.height).toBeLessThanOrEqual(card.y + card.height + 0.5);

    const cell = (a1: string) => page.evaluate((k) => {
      const w = window as unknown as Win;
      const t = Object.values(w.__foundation.getState().tables)[0].id;
      const [c, r] = [k.charCodeAt(0) - 65, Number(k.slice(1)) - 1];
      const cells = w.__foundationBoard()!.doc.getMap("cells").get(t) as unknown as { get(x: string): unknown } | undefined;
      return cells?.get(`${c},${r}`);
    }, a1);
    const box = (await page.locator(".table-anchor .sheet").boundingBox())!;
    const k = box.width / 636;
    await page.mouse.click(box.x + (44 + 74) * k, box.y + (32 + 20) * k);
    for (const row of [["Status", "Qty"], ["Open", "4"], ["Done", "9"], ["Open", "6"]]) {
      await page.keyboard.type(row[0]);
      await page.keyboard.press("Tab");
      await page.keyboard.type(row[1]);
      await page.keyboard.press("Enter");
    }
    await page.keyboard.type('=SUMPRODUCT((A2:A4="Open")*(B2:B4))');
    await page.keyboard.press("Enter");
    await expect.poll(() => cell("A4")).toBe("Open");
    expect(await cell("B4")).toBe("6");
    await expect(page.locator(".table-anchor .sheet")).toContainText("10");
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/table-${scheme === "dark" ? "night" : "day"}.png`, clip: { x: Math.max(0, card.x - 24), y: Math.max(0, card.y - 24), width: card.width + 48, height: card.height + 48 } });
    await context.close();
  });
}

for (const [name, engine] of [["Chromium", chromium], ["WebKit", webkit]] as const) {
  test(`a section added to a grid is framed from its corner, its name on the screen (${name})`, async () => {
    const browser = await engine.launch();
    const { page, context } = await person(browser, "Ada Test", "ada@normal.dev");
    const made = await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Second ${name} ${Date.now().toString(36)}` } });
    await page.goto(`${CLIENT}/?board=${((await made.json()) as { id: string }).id}`);
    await waitLive(page);
    await settle(page, 800);
    await page.locator(".section-card[data-section-id] .add-section-right").first().focus();
    await page.keyboard.press("Enter");
    const added = page.locator(".section-card[data-section-id]").nth(1);
    await expect(added).toBeVisible();
    await settle(page, 1500);
    const title = added.locator("[data-section-name]");
    await expect(title).toBeInViewport({ ratio: 1 });
    const [at, card, screen] = [(await title.boundingBox())!, (await added.boundingBox())!, page.viewportSize()!];
    // clear of the bar along the top, and the section fills most of what is left
    expect(at.y).toBeGreaterThan(40);
    expect(card.width).toBeGreaterThan(screen.width * 0.5);
    await page.screenshot({ path: `${SHOTS}/new-section-${name.toLowerCase()}.png` });
    await browser.close();
  });
}
