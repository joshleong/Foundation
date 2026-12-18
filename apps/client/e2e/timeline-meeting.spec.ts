import { expect, test } from "@playwright/test";
import { CLIENT, person } from "./helpers";

const shots = process.env.TIMELINE_SHOTS ?? "../../docs/evidence/2026-12-15_meeting-work/";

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
    await expect(toggle).toContainText("Fan shroud review");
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
    await band.evaluate(el => { el.style.width = "800px"; });
    await expect(player.locator("[data-rp-transcript]")).toBeVisible();
    await expect(player.locator(".rp-scene")).toBeVisible();
    await page.mouse.move(0, 0);
    await player.screenshot({ path: shots + "framing-" + scheme + ".png" });
    await player.locator("[data-tl-meeting-grid]").click();
    await player.locator("[data-tl-meeting-close]").press("Escape");
    await expect(toggle).toBeFocused();
    await band.evaluate((el) => { el.style.width = "368px"; });
    await toggle.click();
    await expect(player.locator("[data-rp-transcript]")).toBeVisible();
    expect(await player.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await band.screenshot({ path: shots + "timeline-narrow-" + scheme + ".png" });
    await player.locator("[data-tl-meeting-grid]").click();
    await expect(player.locator("[data-rp-take]")).toBeVisible();
    await expect(player.locator("[data-rp-transcript]")).toBeHidden();
    expect(await player.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await band.locator("[data-tl-now]").click();
    await expect(player).toHaveCount(0);
    await expect(band.locator("[data-tl-play]")).toHaveAccessibleName("Play");
  });
}

test("a narrow timeline keeps the latest Huddle at Now and shows messages when filtered", async ({ browser }) => {
  const { context, page } = await person(browser, "Kai West", "kai-moment@normal.dev", "company");
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route("**/api/boards/*/timeline?*", async route => {
      const url = new URL(route.request().url());
      const board = url.pathname.split("/")[3];
      const now = Date.now();
      const shared = { board, section: null, actor: { kind: "person", name: "Kai West" } };
      const events = [
        { ...shared, id: "one", kind: "huddle", at: now - 60_000, end: now - 3000, text: "Reviewed the model",
          ref: { type: "huddle", id: "session" }, data: { name: "Review", startedAt: now - 60_000, endedAt: now - 3000 } },
        { ...shared, id: "two", kind: "chat.message", at: now - 1000, text: "shared an update",
          ref: { type: "chat", id: "msg", within: "work" }, data: { channelName: "#work", seq: 1, body: "Ready" } },
      ];
      await route.fulfill({ json: { board, section: null, from: Number(url.searchParams.get("from")),
        to: now, start: now - 240_000, now, events, density: [], sections: [] } });
    });
    await page.keyboard.press("h");
    const band = page.locator("[data-tl-band]");
    const message = band.locator(".tl-message");
    const replay = band.locator("[data-meeting-replay]");
    const filter = band.locator("[data-tl-filter]");
    await expect(message).toBeVisible();
    await expect(replay).toBeVisible();
    await band.evaluate(el => { el.style.width = "368px"; });
    await expect(message).toBeHidden();
    await expect(replay).toBeVisible();
    await filter.selectOption("chat");
    await expect(message).toBeVisible();
    await expect(replay).toBeVisible();
    await filter.selectOption({ label: "#work" });
    await expect(message).toBeVisible();
    await expect(replay).toHaveCount(0);
    await expect(band.locator(".tl-moment-head")).toBeVisible();
  } finally {
    await context.close();
  }
});
