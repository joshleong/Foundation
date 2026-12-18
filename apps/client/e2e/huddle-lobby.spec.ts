import { expect, test } from "@playwright/test";
import { CLIENT, person, waitLive } from "./helpers";

test("three people and three agent silhouettes fit above the join controls in day and night", async ({ browser }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, colorScheme });
    try {
      await page.goto(CLIENT + "/?rafshim#/design/chat");
      const card = page.locator(".meeting-example-lobby");
      const seats = card.getByRole("group", { name: "Suggested people" });
      await expect(seats.locator("button.meeting-seat")).toHaveCount(6, { timeout: 30000 });
      await expect(seats.locator("canvas, video")).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready);
      for (const [width, height] of [[260, 360], [400, 420], [560, 420], [1100, 650]]) {
        await card.evaluate((el, [w, h]) => {
          Object.assign(el.style, { width: w + "px", height: h + "px", maxWidth: "none" });
        }, [width, height]);
        await card.scrollIntoViewIfNeeded();
        const lobby = card.locator(".meeting-lobby");
        const dock = card.locator(".meeting-footbar");
        await expect(seats.locator("[data-huddle-invite] .meeting-person-portrait:visible")).toHaveCount(3);
        await expect(seats.locator("[data-huddle-invite] .meeting-person-portrait > svg")).toHaveCount(3);
        await expect(seats.locator(".meeting-work-echo")).toHaveText("Reading the Grid");
        expect(await seats.locator("button.meeting-seat").evaluateAll(items => items.every(item =>
          getComputedStyle(item).boxShadow === "none" && item.clientWidth >= 44 && item.clientHeight >= 44))).toBeTruthy();
        await expect(seats.locator('[data-meeting-suggestion] .council-ghost [data-ghost="picture"] .avatar-still:visible')).toHaveCount(3);
        await expect(seats.locator("[data-meeting-suggestion] [data-council-eye]")).toHaveCount(6);
        for (const area of [lobby, dock]) {
          expect(await area.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1)).toBe(true);
        }
        await expect(lobby.locator("select, .meeting-devices")).toHaveCount(0);
        const access = dock.getByRole("button", { name: "Grid access" });
        await access.click();
        await expect(card.getByRole("group", { name: "Huddle permissions" })).toContainText("Editors can join");
        await page.keyboard.press("Escape");
        await expect(access).toBeFocused();
        await dock.getByRole("button", { name: "Device settings" }).click();
        await expect(card.getByRole("dialog", { name: "Devices" })).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(card.getByRole("dialog", { name: "Devices" })).toHaveCount(0);
      }
      await seats.getByRole("button", { name: "Invite Kai Moreno" }).press("Enter");
      const sent = seats.getByRole("button", { name: "Kai Moreno: invited" });
      await expect(sent).toBeDisabled();
      await expect(sent).toContainText("Kai Moreno");
    } finally { await page.close(); }
  }
});

test("the lobby invites a recent person and adds one helper muted without opening a picker", async ({ browser }) => {
  const host = await person(browser, "River Day", "river-lobby@normal.dev", "company", { deviceScaleFactor: 2 });
  const guest = await person(browser, "Zoe Grove", "zoe-lobby@normal.dev");
  try {
    const { page, context } = host;
    const { id } = await (await context.request.post(CLIENT + "/api/boards", { data: { name: "Heat exchangers" } })).json();
    const { result } = await (await context.request.post(CLIENT + "/api/boards/" + id + "/tools/schedule_meeting", {
      data: { name: "Connection review", starts_at: new Date(Date.now() + 3600000).toISOString(), request_id: "lobby" },
    })).json();
    const { people } = await (await context.request.get(CLIENT + "/api/chat")).json();
    const me = people.find((p: { name: string }) => p.name === "River Day");
    const other = people.find((p: { name: string }) => p.name === "Zoe Grove");
    await page.addInitScript(({ self, who }) => {
      localStorage.setItem("foundation-pings:" + self, JSON.stringify([{ ...who, kind: "person", at: Date.now() }]));
      const query = navigator.permissions.query.bind(navigator.permissions);
      navigator.permissions.query = async descriptor => descriptor.name === ("camera" as PermissionName)
        ? Object.assign(new EventTarget(), { state: "denied" }) as PermissionStatus
        : query(descriptor);
      navigator.mediaDevices.getUserMedia = async () => {
        document.documentElement.dataset.mediaOpened = "true";
        throw new Error("Unexpected capture in the lobby or during muted join");
      };
    }, { self: me.id, who: { id: other.id, name: other.name } });
    await page.goto(CLIENT + "/" + new URL(result.link).search + "&rafshim");
    await waitLive(page);
    const card = page.locator('[data-obj-id="' + result.id + '"]');
    const dock = card.locator(".meeting-footbar");
    const seats = card.getByRole("group", { name: "Suggested people" });
    await expect(seats.getByRole("button").first()).toHaveAccessibleName("Invite Zoe Grove");
    await expect(seats.getByRole("button", { name: "Invite River Day" })).toHaveCount(0);
    await expect(seats.getByRole("button", { name: "Invite Zoe Grove" })).toHaveCount(1);
    await expect(seats.locator('[data-meeting-suggestion="Piper"]')).toBeVisible();
    const sage = seats.locator('[data-meeting-suggestion="Sage"]');
    await expect(sage).toHaveAccessibleName("Start muted to invite Sage");
    await expect(seats.locator("canvas, video")).toHaveCount(0);
    const camera = dock.getByRole("button", { name: "Camera blocked" });
    await expect(camera).toBeVisible();
    await dock.getByRole("button", { name: "Grid access" }).click();
    await expect(dock.getByRole("group", { name: "Huddle permissions" })).toContainText("Blocked");
    if (process.env.LOBBY_SHOTS) await card.locator(".huddle-body").screenshot({ path: process.env.LOBBY_SHOTS + "/blocked-2x.png", animations: "disabled" });
    await page.keyboard.press("Escape");
    await dock.getByRole("button", { name: "Mic on" }).click();
    await camera.click();
    await dock.getByLabel("Transcription").selectOption("off");
    await dock.getByRole("button", { name: "Grid access" }).click();
    await dock.getByRole("button", { name: "Meeting settings" }).click();
    await card.getByRole("button", { name: "Back to room" }).click();
    await expect(dock.getByRole("button", { name: "Mic off" })).toHaveAttribute("aria-pressed", "false");
    await expect(dock.getByRole("button", { name: "Camera off" })).toHaveAttribute("aria-pressed", "false");
    await expect(dock.getByLabel("Transcription")).toHaveValue("off");
    await seats.getByRole("button", { name: "Invite Zoe Grove" }).click();
    await expect(seats.getByRole("button", { name: "Zoe Grove: invited" })).toBeDisabled();
    if (process.env.LOBBY_SHOTS) await card.locator(".huddle-body").screenshot({ path: process.env.LOBBY_SHOTS + "/invited-2x.png", animations: "disabled" });
    await expect.poll(async () => {
      const { channels } = await (await guest.context.request.get(CLIENT + "/api/chat")).json();
      const dm = channels.find((c: { kind: string; members: { id: string }[] }) =>
        c.kind === "dm" && c.members.some(m => m.id === me.id));
      if (!dm) return 0;
      const { messages } = await (await guest.context.request.get(CLIENT + "/api/chat/channels/" + dm.id + "/messages")).json();
      return messages.filter((m: unknown) => JSON.stringify(m).includes(result.id)).length;
    }).toBe(1);
    await expect(page.locator("html")).not.toHaveAttribute("data-media-opened");

    let agentInvites = 0;
    await page.route("**/api/huddles/*/agents", route => {
      agentInvites++;
      return route.continue();
    });
    await dock.getByRole("button", { name: "Mic off" }).click();
    await dock.getByRole("button", { name: "Camera off" }).click();
    await sage.click();
    await expect(card.locator(".huddle-status")).toContainText("Live");
    const picker = card.locator(".meeting-picker");
    await expect(card.locator('[data-huddle-agent="Sage"]')).toBeVisible();
    await expect(picker).toHaveCount(0);
    await expect(dock.getByRole("button", { name: "Unmute", exact: true })).toBeVisible();
    await expect(dock.getByRole("button", { name: "Camera on", exact: true })).toBeVisible();
    await expect(card.locator("[data-huddle-agent]")).toHaveCount(1);
    await expect(page.locator("html")).not.toHaveAttribute("data-media-opened");
    await page.keyboard.press("Escape");
    await dock.getByRole("button", { name: "Leave", exact: true }).click();
    expect(agentInvites).toBe(1);
  } finally { await Promise.all([host.context.close(), guest.context.close()]); }
});

test("shared Grid suggestions follow the server’s Council and helper capabilities", async ({ browser }) => {
  const { context, page } = await person(browser, "Lynn Test", "lynn-lobby@normal.dev", "company");
  try {
    const { id } = await (await context.request.post(CLIENT + "/api/boards", { data: { name: "Shared studio" } })).json();
    const base = CLIENT + "/api/boards/" + id;
    const { result } = await (await context.request.post(base + "/tools/schedule_meeting", { data: {
      name: "Connections", starts_at: new Date(Date.now() + 3600000).toISOString(), request_id: "shared-lobby",
    } })).json();
    for (const [place, alias] of [[result.section, "Wren"], [result.section, "Kai"], ["*", "Rowan"], ["*", "Elm"], ["*", "Vale"]]) {
      expect((await context.request.post(base + "/agents", { data: { place, agent: "claude", alias } })).ok()).toBeTruthy();
    }
    const caps = { grids: "sync", gridHuddles: "live", gridCouncil: "roster", gridHuddleHelpers: true, gridHuddleCouncil: true };
    await page.route("**/api/capabilities", route => route.fulfill({ json: caps }));
    await page.goto(CLIENT + "/" + new URL(result.link).search + "&rafshim");
    await waitLive(page);
    const card = page.locator('[data-obj-id="' + result.id + '"]');
    const seats = card.locator(".meeting-seat");
    await expect(seats).toHaveCount(6);
    await card.getByRole("button", { name: /^Show all / }).click();
    await expect(card.locator(".meeting-agent-shadow")).toHaveCount(7);
    await expect(card.getByRole("button", { name: "Start muted to invite Wren" })).toContainText("Section Council");
    await expect(card.getByRole("button", { name: "Start muted to invite Vale" })).toContainText("Grid Council");
    await expect(seats.locator("video, canvas")).toHaveCount(0);
    await card.getByRole("button", { name: "Start muted to invite Wren" }).click();
    await expect(page.locator(".toast").filter({ hasText: "Start the local Council companion" })).toBeVisible();
    await expect(card.getByRole("button", { name: "Start the huddle" })).toBeVisible();
    await card.getByRole("button", { name: "Show fewer" }).click();
    await expect(seats).toHaveCount(6);
    caps.gridHuddleCouncil = false;
    await page.reload();
    await waitLive(page);
    await expect(card.locator(".meeting-agent-shadow")).toHaveCount(2);
    caps.gridHuddleHelpers = false;
    await page.reload();
    await waitLive(page);
    await expect(card.getByRole("button", { name: "Start the huddle" })).toBeVisible();
    await expect(card.locator(".meeting-agent-shadow")).toHaveCount(0);
  } finally { await context.close(); }
});
