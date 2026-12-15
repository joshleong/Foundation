import { expect, test } from "@playwright/test";
import { CLIENT } from "./helpers";

const shots = "../../docs/evidence/2026-12-15_meeting-work/";

for (const scheme of ["light", "dark"] as const) {
  test("Meeting replay stays in the Grid timeline and follows both scrubbers in " + scheme, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.request.post(CLIENT + "/auth/dev", { data: { name: "Ada Test", email: "ada@normal.dev" } });
    await page.goto("/#/design/floor");
    const band = page.locator("[data-tl-meeting-demo] [data-tl-band]");
    const toggle = band.locator("[data-meeting-replay]");
    const head = band.locator("[data-tl-track]");
    const player = band.locator("[data-tl-meeting-player]");
    await expect(toggle).toBeVisible();
    await expect(toggle).toContainText("Huddle in #fan-shroud");
    await band.screenshot({ path: shots + "timeline-card-" + scheme + ".png" });
    const start = Number(await head.getAttribute("aria-valuenow"));
    await toggle.click();
    await expect(page.locator("dialog.meeting-replay")).toHaveCount(0);
    await expect(player.locator("[data-tl-meeting-close]")).toBeFocused();
    await expect(player.locator("[data-rp-tile]")).toHaveCount(2);
    await expect(player.locator("[data-rp-agent]")).toHaveCount(1);
    const scrubber = player.locator("[data-rp-bar]");
    await player.locator('[data-rp-line="l3"]').click();
    await expect(scrubber).toHaveAttribute("aria-valuenow", "80");
    await expect(head).toHaveAttribute("aria-valuenow", String(start + 80));
    await head.press("ArrowRight");
    await expect(scrubber).toHaveAttribute("aria-valuenow", "140");
    await scrubber.press("ArrowLeft");
    await expect(head).toHaveAttribute("aria-valuenow", String(start + 135));
    await band.screenshot({ path: shots + "timeline-inline-" + scheme + ".png" });
    await player.locator("[data-rp-play]").click();
    await expect(band.locator("[data-tl-play]")).toHaveAccessibleName("Pause");
    await expect.poll(async () => Number(await scrubber.getAttribute("aria-valuenow"))).toBeGreaterThan(135);
    await band.locator("[data-tl-play]").click();
    await expect(player.locator("[data-rp-play]")).toHaveAccessibleName("Play");
    await player.locator("[data-tl-meeting-grid]").click();
    await expect(player.locator("[data-rp-take]")).toBeVisible();
    await player.locator("[data-tl-meeting-grid]").click();
    await player.locator("[data-tl-meeting-close]").press("Escape");
    await expect(toggle).toBeFocused();
    await band.evaluate((el) => { el.style.width = "368px"; });
    await toggle.click();
    await expect(player.locator("[data-rp-transcript]")).toBeVisible();
    expect(await player.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await band.screenshot({ path: shots + "timeline-narrow-" + scheme + ".png" });
    await band.locator("[data-tl-now]").click();
    await expect(player).toHaveCount(0);
    await expect(band.locator("[data-tl-play]")).toHaveAccessibleName("Play");
  });
}
