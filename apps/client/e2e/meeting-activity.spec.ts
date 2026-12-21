import { expect, test } from "@playwright/test";
import { CLIENT, person, waitLive } from "./helpers";

test("a Huddle shows live Grid presence and only the UTC offset a teammate chooses to share", async ({ browser }) => {
  const host = await person(browser, "River Song", "presence-river@normal.dev", "company", { colorScheme: "light" });
  const guest = await person(browser, "Lee West", "presence-lee@normal.dev", "company", { timezoneId: "Asia/Kathmandu" });
  try {
    const { page, context } = host;
    const { user: me } = await (await context.request.get(CLIENT + "/api/me")).json();
    const { user: other } = await (await guest.context.request.get(CLIENT + "/api/me")).json();
    const { id } = await (await context.request.post(CLIENT + "/api/boards", { data: { name: "Presence" } })).json();
    const { result } = await (await context.request.post(CLIENT + "/api/boards/" + id + "/tools/schedule_meeting", {
      data: { name: "Fan review", starts_at: new Date(Date.now() + 3600000).toISOString(), request_id: "presence" },
    })).json();
    await page.addInitScript(({ self, user }) => {
      localStorage.setItem("foundation-pings:" + self, JSON.stringify([{ ...user, kind: "person", at: Date.now() }]));
    }, { self: me.id, user: { id: other.id, name: other.name } });
    const link = CLIENT + "/" + new URL(result.link).search + "&rafshim";
    await Promise.all([page.goto(link), guest.page.goto(link)]);
    await Promise.all([waitLive(page), waitLive(guest.page)]);

    const seat = page.locator('[data-obj-id="' + result.id + '"] [data-huddle-invite="' + other.id + '"]');
    await expect.poll(async () => {
      const { boards } = await (await context.request.get(CLIENT + "/api/whereabouts")).json();
      return boards[id]?.people.some((p: { id: string }) => p.id === other.id);
    }).toBe(true);
    await expect(seat).toHaveAttribute("aria-description", /On this Grid/);
    await expect(seat).not.toHaveAttribute("aria-description", /UTC/);

    const profile = guest.page.locator("[data-me]");
    if (!await profile.isVisible()) await guest.page.locator(".pane-fold").first().click();
    await profile.click();
    const dialog = guest.page.getByRole("dialog", { name: "Your profile" });
    const share = dialog.getByRole("checkbox", { name: "Share UTC+5:45 on this Grid" });
    await expect(share).not.toBeChecked();
    await share.check();
    await expect(seat).toHaveAttribute("aria-description", /UTC\+5:45/);
    if (process.env.ACTIVITY_SHOTS) {
      await dialog.screenshot({ path: process.env.ACTIVITY_SHOTS + "/profile.png", animations: "disabled" });
      await seat.screenshot({ path: process.env.ACTIVITY_SHOTS + "/presence.png", animations: "disabled" });
    }
    await share.uncheck();
    await expect(seat).not.toHaveAttribute("aria-description", /UTC/);
    await expect(seat).toHaveAttribute("aria-description", /On this Grid/);
    await share.check();
    await expect(seat).toHaveAttribute("aria-description", /UTC\+5:45/);
    await dialog.getByRole("button", { name: "Sign out" }).click();
    await expect(seat).toHaveAttribute("aria-description", /pinged/, { timeout: 15_000 });
    await expect(seat).not.toHaveAttribute("aria-description", /UTC/);
  } finally {
    await Promise.all([host.context.close(), guest.context.close()]);
  }
});
