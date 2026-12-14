import { test, expect } from "@playwright/test";
import { CLIENT, person, waitLive } from "./helpers";

test("a meeting link opens the portal and two people receive each other's video and keep notes", async ({ browser }) => {
  const ada = await person(browser, "Ada Test", "ada@normal.dev");
  const kai = await person(browser, "Kai Test", "kai@normal.dev");
  try {
    const { id } = await (await ada.context.request.post(CLIENT + "/api/boards", { data: { name: "Grid meeting" } })).json();
    const { result } = await (await ada.context.request.post(CLIENT + "/api/boards/" + id + "/tools/schedule_meeting", {
      data: { name: "Review", starts_at: "2090-04-01T09:00:00-10:00", attendees: ["kai@example.test"], request_id: "review" },
    })).json();
    const url = new URL(result.link);
    expect(url.searchParams.get("focus")).toEqual(result.id);
    url.searchParams.set("fakecam", "");
    const portal = '[data-obj-id="' + result.id + '"]';
    for (const { page } of [ada, kai]) {
      await page.goto(CLIENT + "/" + url.search);
      await waitLive(page);
      const card = page.locator(portal);
      await expect(card).toBeInViewport();
      await card.getByRole("button", { name: /Start the huddle|^Join$/ }).click();
      await expect(card.locator(".huddle-leave")).toBeVisible();
    }
    for (const { page } of [ada, kai]) {
      const remote = page.locator(portal + ' [data-huddle-tile]:not([data-huddle-tile="self"]) video');
      await expect.poll(() => remote.evaluateAll((els) => els.some((v) => (v as HTMLVideoElement).videoWidth > 0)), { timeout: 15000 }).toBe(true);
    }
    const notes = '[data-obj-id="' + result.transcript + '"]';
    const input = ada.page.locator(notes + " input");
    await input.fill("Test the revised shroud");
    await input.press("Enter");
    await expect(kai.page.locator(notes)).toContainText("Test the revised shroud");
    for (const { page } of [kai, ada]) await page.locator(portal + " .huddle-leave").click();
    await ada.page.reload();
    await waitLive(ada.page);
    await expect(ada.page.locator(notes)).toContainText("Test the revised shroud");
  } finally {
    await Promise.all([ada.context.close(), kai.context.close()]);
  }
});
