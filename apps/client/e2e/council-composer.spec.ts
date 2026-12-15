import { expect, test, type Locator } from "@playwright/test";
import { CLIENT } from "./helpers";

async function checkComposer(view: Locator) {
  const button = view.locator("[data-council-compose]");
  const message = view.locator("[data-council-say] textarea");
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(button).toHaveAccessibleName("Write to all 4 council members");
  await expect(message).toHaveCount(0);
  await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(message).toBeFocused();
  await message.fill("Collect the open questions.");
  await message.press("Shift+Enter");
  await message.pressSequentially("List the tests.");
  await message.press("Escape");
  await expect(button).toBeFocused();
  await expect(button).toHaveAccessibleName("Continue draft to all 4 council members");
  await expect(message).toHaveCount(0);
  await button.press("Enter");
  await expect(message).toHaveValue("Collect the open questions.\nList the tests.");
  await expect(message).toBeFocused();
  // The same icon remains reachable when open.
  await button.click();
  await expect(message).toHaveCount(0);
  await button.click();
  await message.press("Enter");
  await expect(button).toBeFocused();
  await expect(message).toHaveCount(0);
  await button.click();
  await expect(message).toHaveValue("");
  await message.press("Escape");
}

for (const theme of ["light", "dark"] as const) {
  test("Council messages fold into an icon and keep a draft in " + theme, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.request.post(CLIENT + "/auth/dev", { data: { name: "Ada Test", email: "ada@normal.dev" } });
    await page.goto("/#/design/council");
    await checkComposer(page.locator("[data-design-council-main]"));
    const panel = page.locator(".design-council-talk");
    await panel.evaluate((el) => { el.style.width = "300px"; });
    await panel.screenshot({ path: "../../docs/evidence/2026-12-15_meeting-work/council-" + theme + ".png" });
    await checkComposer(panel);
    const seat = panel.locator(".council-talk-seat[aria-pressed]").first();
    await seat.click();
    await expect(panel.locator("[data-council-compose]")).toHaveAccessibleName("Write to " + (await seat.innerText()).trim());
    await panel.locator("[data-council-compose]").click();
    await expect(panel.locator("textarea")).toBeFocused();
    await panel.screenshot({ path: "../../docs/evidence/2026-12-15_meeting-work/council-compose-" + theme + ".png" });
    expect(await panel.locator(".council-talk-foot").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
}
