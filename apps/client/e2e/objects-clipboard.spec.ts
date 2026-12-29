import { expect, test } from "@playwright/test";
import { CLIENT, frame, person, waitLive } from "./helpers";
import type { AppState, setSectionMode } from "../src/state/store";

type Hook = { getState(): AppState; setState(s: Partial<AppState>): void; setSectionMode: typeof setSectionMode };

for (const engine of ["chromium", "webkit"] as const) {
  test(`cut, paste and undo a Text, then use the clipboard menu and edit its words in ${engine}`, async ({ playwright }) => {
    const browser = await playwright[engine].launch();
    try {
      const { page, context } = await person(browser, "Clipboard Test", "clipboard-test@normal.dev");
      const made = await context.request.post(`${CLIENT}/api/boards`, { headers: { origin: CLIENT }, data: { name: `Clipboard ${engine} ${Date.now()}` } });
      expect(made.ok()).toBe(true);
      await page.goto(`${CLIENT}/?board=${(await made.json()).id}`);
      await waitLive(page);
      const section = await page.evaluate(() => {
        const grid = (window as unknown as { __foundation: Hook }).__foundation;
        const sectionId = Object.values(grid.getState().sections)[0].id;
        grid.setSectionMode(sectionId, "free");
        const label = { id: "text_first", name: "Title", line: true, text: "Fieldwork", sectionId, x: 75, y: 100, w: 220, h: 42, float: true, bornAt: Date.now() };
        grid.setState({ notes: { [label.id]: label }, activeSectionId: sectionId });
        return sectionId;
      });
      await frame(page, "section", section);

      const cards = page.locator(".text-card");
      const original = page.locator('[data-obj-id="text_first"] .text-card');
      const bounds = (await page.locator(`.section-card[data-section-id="${section}"] .section-body`).boundingBox())!;
      const x = bounds.x + bounds.width * 0.32;
      const y = bounds.y + bounds.height * 0.32;
      const mod = process.platform === "darwin" ? "Meta" : "Control";
      await original.click();
      await page.keyboard.press(`${mod}+x`);
      await expect(cards).toHaveCount(0);
      await page.mouse.move(x, y);
      await page.keyboard.press(`${mod}+v`);
      await expect(cards.locator(".text-words")).toHaveText(["Fieldwork"]);
      await page.keyboard.press("Control+v");
      await expect(cards).toHaveCount(2);
      await expect.poll(() => cards.evaluateAll(([a, b]) => b.getBoundingClientRect().left - a.getBoundingClientRect().left)).toBeGreaterThan(8);

      for (const count of [1, 0, 1]) {
        await page.keyboard.press(`${mod}+z`);
        await expect(cards).toHaveCount(count);
      }
      await expect(original).toBeVisible();

      await original.click({ button: "right" });
      const menu = page.locator(".context-menu");
      await menu.getByRole("button", { name: /^Copy\s+(?!link)/ }).click();
      await expect(menu).toHaveCount(0);
      await page.mouse.click(x, y, { button: "right" });
      await menu.getByRole("button", { name: /Paste/ }).click();
      await expect(menu).toHaveCount(0);
      await expect(cards).toHaveCount(2);
      const pasted = page.locator('.obj-slot:not([data-obj-id="text_first"]) .text-card');
      await expect.poll(async () => {
        const box = (await pasted.boundingBox())!;
        return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
      }).toBe(true);

      await original.dblclick();
      const field = original.locator(".text-field");
      await field.fill("Replace me");
      await field.selectText();
      await field.press(`${mod}+v`);
      await expect(field).toHaveValue("Fieldwork");
      await field.selectText();
      await field.press(`${mod}+x`);
      await expect(field).toHaveValue("");
      await field.press(`${mod}+v`);
      await expect(field).toHaveValue("Fieldwork");
      await expect(cards).toHaveCount(2);
    } finally {
      await browser.close();
    }
  });
}
