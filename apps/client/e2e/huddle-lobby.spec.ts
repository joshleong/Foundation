import { expect, test } from "@playwright/test";
import { CLIENT, person, waitLive } from "./helpers";

test("three people and three agent silhouettes fit above the join controls in day and night", async ({ browser }) => {
  const illustrations = new Set<string>();
  for (const colorScheme of ["light", "dark"] as const) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, colorScheme });
    try {
      await page.goto(CLIENT + "/?rafshim#/design/chat");
      const card = page.locator(".meeting-example-lobby");
      const seats = card.getByRole("group", { name: "Suggested people" });
      const visibleSeats = () => seats.evaluate(row => {
        const bounds = row.getBoundingClientRect();
        return Array.from(row.children).flatMap((seat, index) => {
          const { left, right } = seat.getBoundingClientRect();
          if (right <= bounds.left + 1 || left >= bounds.right - 1) return [];
          return [left >= bounds.left - 1 && right <= bounds.right + 1 ? index : "clipped"];
        });
      });
      await expect(seats.locator("button.meeting-seat")).toHaveCount(6, { timeout: 30000 });
      await expect(seats.locator("canvas, video")).toHaveCount(0);
      const portraits = seats.locator(".meeting-person-portrait > svg");
      expect(await portraits.evaluateAll(items => new Set(items.map(el => el.innerHTML)).size)).toBe(3);
      const lobby = card.locator(".meeting-lobby");
      illustrations.add(await lobby.evaluate(async el => {
        const url = getComputedStyle(el, "::before").backgroundImage.match(/url\("(.+?)"\)/)?.[1];
        if (!url) throw Error("Missing Huddle illustration");
        const image = new Image();
        image.src = url;
        await image.decode();
        return image.src;
      }));
      await page.evaluate(() => document.fonts.ready);
      for (const [width, height] of [[260, 360], [400, 420], [560, 420], [560, 620], [1100, 650]]) {
        await card.evaluate((el, [w, h]) => {
          Object.assign(el.style, { width: w + "px", height: h + "px", maxWidth: "none" });
        }, [width, height]);
        await card.scrollIntoViewIfNeeded();
        const dock = card.locator(".meeting-footbar");
        await expect(seats.locator("[data-huddle-invite] .meeting-person-portrait:visible")).toHaveCount(3);
        await expect(seats.locator("[data-huddle-invite] .meeting-person-portrait > svg")).toHaveCount(3);
        await expect(seats.locator(".meeting-work-echo")).toHaveText("Reading the Grid");
        await expect(seats.locator(".meeting-invite-label .meeting-seat-name + .meeting-invite-mark svg:visible")).toHaveCount(6);
        expect(await seats.locator("button.meeting-seat").evaluateAll(items => items.every(item =>
          getComputedStyle(item).boxShadow === "none" && item.clientWidth >= 44 && item.clientHeight >= 44))).toBeTruthy();
        await expect(seats.locator('[data-meeting-suggestion] .council-ghost [data-ghost="picture"] .avatar-still:visible')).toHaveCount(3);
        await expect(seats.locator("[data-meeting-suggestion] [data-council-eye]")).toHaveCount(6);
        const layout = await card.evaluate(el => {
          const rect = (selector: string) => el.querySelector(selector)!.getBoundingClientRect();
          const images = Array.from(el.querySelectorAll(".meeting-seat-image"), image => image.getBoundingClientRect());
          const labels = Array.from(el.querySelectorAll(".meeting-invite-label"));
          const bottoms = [rect(".meeting-people").bottom, rect(".meeting-footbar").top, ...images.map(image => image.bottom)];
          const room = rect(".meeting-lobby"), options = rect(".meeting-quick");
          const lefts = [rect(".meeting-identity").left, rect(".meeting-title").left, rect(".meeting-invite-search").left];
          return {
            indent: Math.max(...lefts) - Math.min(...lefts),
            labelsAbove: labels.every((label, i) => label.getBoundingClientRect().bottom <= images[i].top + 1),
            spread: Math.max(...bottoms) - Math.min(...bottoms),
            top: options.top - room.top, right: room.right - options.right,
          };
        });
        expect(layout.labelsAbove).toBe(true);
        expect(layout.indent).toBeLessThanOrEqual(1);
        expect(layout.spread).toBeLessThanOrEqual(1);
        if (width >= 560) {
          expect(Math.abs(layout.top)).toBeLessThanOrEqual(16);
          expect(Math.abs(layout.right)).toBeLessThanOrEqual(16);
          await expect.poll(visibleSeats).toEqual([0, 1, 2, 3, 4, 5]);
        } else {
          const previous = card.getByRole("button", { name: "Previous suggestions" });
          const next = card.getByRole("button", { name: "Next suggestions" });
          await expect(previous).toBeDisabled();
          await next.click();
          await expect(next).toBeDisabled();
          await expect.poll(visibleSeats).toEqual(width === 260 ? [3, 4, 5] : [2, 3, 4, 5]);
          await previous.click();
          await expect(previous).toBeDisabled();
          await expect.poll(visibleSeats).toEqual(width === 260 ? [0, 1, 2] : [0, 1, 2, 3]);
        }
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
      const search = card.getByLabel("Find a suggestion");
      await search.fill("wren");
      await expect(seats.locator(".meeting-seat-name")).toHaveText(["Wren"]);
      await search.press("Escape");
      await expect(search).toHaveValue("");
      await search.fill("nobody here");
      await expect(card.getByText("No matching suggestions")).toBeVisible();
      await expect(seats.locator(".meeting-seat")).toHaveCount(0);
      await card.getByRole("button", { name: "Clear search" }).click();
      await expect(search).toBeFocused();
      await expect(seats.locator(".meeting-seat")).toHaveCount(6);
      await expect(seats.locator(".is-invited .meeting-seat-name")).toHaveText(["Ivo Sato"]);
      const kai = seats.getByRole("button", { name: "Invite Kai Moreno" });
      await card.scrollIntoViewIfNeeded();
      await kai.hover();
      const tip = page.locator(".f-tip.is-on");
      await expect(tip).toContainText("Kai Moreno");
      await expect.poll(() => kai.evaluate(el => {
        const label = document.querySelector(".f-tip.is-on")?.getBoundingClientRect();
        return label ? label.bottom - el.getBoundingClientRect().top : Infinity;
      })).toBeLessThanOrEqual(0);
      await kai.press("Enter");
      const sent = seats.getByRole("button", { name: "Kai Moreno: invited" });
      await expect(sent).toBeDisabled();
      await expect(sent).toContainText("Kai Moreno");
    } finally { await page.close(); }
  }
  expect(illustrations.size).toBe(2);
});

test("the lobby follows the device’s card paper", async ({ page }) => {
  await page.goto(CLIENT + "/?rafshim#/design/chat");
  const lobby = page.locator(".meeting-example-lobby .meeting-lobby");
  for (const paper of ["grey", "blue", "yellow"]) {
    if (paper === "grey") await expect(lobby).not.toHaveAttribute("data-card-paper");
    else {
      await page.evaluate(value => localStorage.setItem("foundation.card-paper", value), paper);
      await page.reload();
      await expect(lobby).toHaveAttribute("data-card-paper", paper);
    }
    const color = await lobby.evaluate((el, token) => {
      const swatch = document.createElement("i");
      swatch.style.backgroundColor = "var(" + token + ")";
      el.append(swatch);
      const { backgroundColor } = getComputedStyle(swatch);
      swatch.remove();
      return backgroundColor;
    }, paper === "grey" ? "--color-raise" : "--cad-" + paper);
    await expect(lobby).toHaveCSS("background-color", color);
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
