import { expect, test } from "@playwright/test";

for (const colorScheme of ["light", "dark"] as const) {
  test(`Settings and the server share one solid selection, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    const login = await page.request.post("/auth/dev", { data: { name: "Ada Test", email: "ada-settings@normal.dev" } });
    expect(login.ok()).toBeTruthy();
    await page.goto("/?rafshim#/today");
    const row = page.locator(".side-pane .pane-low-row");
    const settings = row.getByRole("button", { name: "Settings" });
    const pill = row.locator(".server-switch-pill");
    await settings.click();
    await expect(page).toHaveURL(/#\/settings$/);

    const [fill, ink] = await row.evaluate((el) => {
      const sample = document.createElement("span");
      sample.style.cssText = "background: var(--color-pulse); color: var(--color-on-fill)";
      el.append(sample);
      const { backgroundColor, color } = getComputedStyle(sample);
      sample.remove();
      return [backgroundColor, color];
    });
    for (const target of [null, settings, pill]) {
      if (target) await target.hover();
      else await page.mouse.move(0, 0);
      await expect(row).toHaveCSS("background-color", fill);
      expect(await settings.evaluate((el) => getComputedStyle(el, "::before").backgroundColor)).toBe("rgba(0, 0, 0, 0)");
      await expect(row.locator(".pane-label")).toHaveCSS("color", ink);
      await expect(row.locator(".pane-glyph")).toHaveCSS("color", ink);
      await expect(pill).toHaveCSS("background-color", ink);
      await expect(pill.locator(".server-switch-addr")).toHaveCSS("color", fill);
      await expect(pill.locator(".server-switch-caret")).toHaveCSS("color", fill);
    }
    await settings.focus();
    await page.keyboard.press("Tab");
    await expect(pill).toBeFocused();
    await expect(pill).toHaveCSS("outline-color", ink);
    await page.keyboard.press("Enter");
    await expect(pill).toHaveAttribute("aria-expanded", "true");
    await expect(pill).toHaveCSS("background-color", ink);
    await expect(pill).toHaveCSS("color", fill);
    await page.keyboard.press("Escape");
    await expect(pill).toHaveAttribute("aria-expanded", "false");
  });
}
