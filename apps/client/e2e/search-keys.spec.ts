/**
 * Search from the keyboard (2026-12-21, found by using the board: the arrows and Enter did nothing in the field, and a
 * result with the focus did not answer Enter). In Chromium and in WebKit, the Mac app's engine:
 *
 *  1. ⌘F, some words, Enter: the first result opens, and Search is out of its way
 *  2. the arrows move along the results, round both ends, with the caret still in the field
 *  3. Enter pressed before the results are in opens the first as they come, never one of the words before
 *  4. Tab to a result and Enter opens that one; Esc there closes Search, as it does in the field
 */
import { test, expect, chromium, webkit, type Browser, type Page } from "@playwright/test";
import { CLIENT, person, settle, waitLive } from "./helpers";

/** the card the view was last sent to: what opening a result on this grid does, by mouse or by key */
const at = (page: Page) => page.evaluate(() => (window as unknown as { __foundation: { getState(): { snapRequest: { id?: string } | null } } }).__foundation.getState().snapRequest?.id);

for (const [name, engine] of [["Chromium", chromium], ["WebKit", webkit]] as const) {
  test(`search answers the keyboard (${name})`, async () => {
    const browser: Browser = await engine.launch();
    try {
      const { page, context } = await person(browser, "Ada Test", "ada@normal.dev");
      const made = await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Search keys ${name} ${Date.now().toString(36)}` } });
      const grid = ((await made.json()) as { id: string }).id;
      const note = async (title: string, markdown: string) => {
        const r = await context.request.post(`${CLIENT}/api/boards/${grid}/tools/add_note`, { data: { title, markdown } });
        return ((await r.json()) as { result: { id: string } }).result.id;
      };
      const one = await note("Quoin first", "quoin quoin quoin");
      const two = await note("Quoin second", "a quoin");
      const other = await note("Sprag", "sprag");
      await page.goto(`${CLIENT}/?board=${grid}`);
      await waitLive(page);
      await settle(page, 800);

      const field = page.locator(".search-field");
      const next = page.locator(".search-pane .is-next");
      const find = async (words: string) => {
        await page.keyboard.press("ControlOrMeta+f");
        await expect(field).toBeFocused();
        await field.fill(words);
      };
      const rows = page.locator(".search-row");

      await find("quoin");
      await expect(rows).toHaveCount(2);
      const order = await rows.evaluateAll((els) => els.map((e) => e.querySelector(".search-row-title")!.textContent));
      expect([...order].sort()).toEqual(["Quoin first", "Quoin second"]);
      const idOf = (title: string | null) => (title === "Quoin first" ? one : two);
      await expect(next).toContainText(order[0]!);
      await page.keyboard.press("ArrowDown");
      await expect(next).toContainText(order[1]!);
      await expect(field).toHaveAttribute("aria-activedescendant", (await next.getAttribute("id"))!);
      await page.keyboard.press("ArrowDown");
      await expect(next).toContainText(order[0]!);
      await page.keyboard.press("ArrowUp");
      await expect(next).toContainText(order[1]!);
      await expect(field).toBeFocused();
      await page.locator(".search-pane").screenshot({ path: `../../docs/evidence/2026-12-21_search-keys/arrows-${name.toLowerCase()}.png` });
      await page.keyboard.press("Enter");
      await expect(page.locator(".search-pane")).toHaveCount(0);
      await expect.poll(() => at(page)).toBe(idOf(order[1]));

      // the words before are still on screen, and Enter comes at once: it waits for these words' own results
      await find("quoin");
      await expect(rows).toHaveCount(2);
      await field.fill("sprag");
      await page.keyboard.press("Enter");
      await expect.poll(() => at(page)).toBe(other);
      await expect(page.locator(".search-pane")).toHaveCount(0);

      await find("quoin");
      await expect(rows).toHaveCount(2);
      await rows.first().focus();
      await page.keyboard.press("Enter");
      await expect.poll(() => at(page)).toBe(idOf(order[0]));
      await page.keyboard.press("Escape");
      await expect(page.locator(".search-pane")).toHaveCount(0);
    } finally {
      await browser.close();
    }
  });
}
