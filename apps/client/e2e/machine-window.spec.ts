import { expect, test } from "@playwright/test";

test("a machine window fills its own page even before a machine is named", async ({ page }) => {
  // No board or panel fragment. This exercises the standalone entry without starting a machine.
  await page.goto("/machine.html");
  await expect(page.locator(".machine-window-none")).toBeVisible();
  for (const size of [{ width: 1120, height: 768 }, { width: 420, height: 520 }]) {
    await page.setViewportSize(size);
    await expect(page.locator("html")).toHaveCSS("overflow", "hidden");
    await expect(page.locator("body")).toHaveCSS("height", size.height + "px");
    await expect.poll(() => page.locator(".machine-window").boundingBox()).toEqual({ x: 0, y: 0, ...size });
  }
});
