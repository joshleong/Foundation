import { expect, test } from "@playwright/test";
import { CLIENT, person, settle, waitLive } from "./helpers";

test("three people and three agent silhouettes fit above the join controls in day and night", async ({ browser }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, colorScheme });
    try {
      await page.goto(CLIENT + "/?rafshim#/design/chat");
      const card = page.locator(".meeting-example-lobby");
      const seats = card.getByRole("group", { name: "Suggested people" });
      await expect(seats.locator("button.together-seat")).toHaveCount(6, { timeout: 30000 });
      await expect(seats.locator("canvas, video")).toHaveCount(0);
      const lobby = card.locator(".meeting-lobby");
      // no picture behind the lobby, and nothing drawn before it
      expect(await lobby.evaluate(el => [getComputedStyle(el).backgroundImage, getComputedStyle(el, "::before").content])).toEqual(["none", "none"]);
      await page.evaluate(() => document.fonts.ready);
      for (const [width, height] of [[260, 360], [400, 420], [560, 420], [560, 620], [1100, 650]]) {
        await card.evaluate((el, [w, h]) => {
          Object.assign(el.style, { width: w + "px", height: h + "px", maxWidth: "none" });
        }, [width, height]);
        await card.scrollIntoViewIfNeeded();
        const dock = card.locator(".meeting-footbar");
        await expect(seats.locator("[data-huddle-invite] .together-figure:visible")).toHaveCount(3);
        await expect(seats.locator("span.together-seat.is-on")).toHaveText("You");
        await expect(card.locator(".meeting-invite-mark, .meeting-invite-label, .huddle-tray-badge, .meeting-lobby .f-pill")).toHaveCount(0);
        await expect(seats.locator('[data-meeting-suggestion="Wren"]')).toHaveAttribute("aria-description", /Reading the Grid/);
        expect(await seats.locator("button.together-seat").evaluateAll(items => items.every(item =>
          getComputedStyle(item).boxShadow === "none" && getComputedStyle(item).backgroundColor === "rgba(0, 0, 0, 0)" &&
            item.clientWidth >= 24 && item.clientHeight >= 44))).toBeTruthy();
        await expect(seats.locator('[data-meeting-suggestion] .council-ghost [data-ghost="picture"] .avatar-still:visible')).toHaveCount(3);
        await expect(seats.locator("[data-meeting-suggestion] [data-council-eye]")).toHaveCount(6);
        // one row: every seat stands on the same line, whatever the width, and that line is the card's bottom edge
        const floor = await card.evaluate(el => el.getBoundingClientRect().bottom);
        for (const bottom of await seats.locator(".together-stand").evaluateAll(items => items.map(item => item.getBoundingClientRect().bottom)))
          expect(Math.abs(bottom - floor)).toBeLessThan(2.5);
        // and every face is clear of the bar in front of them
        const bar = (await dock.locator(".meeting-pill").boundingBox())!.y;
        for (const eye of await seats.locator(".together-eyes, [data-council-eye]").evaluateAll(items => items.map(item => {
          const b = item.getBoundingClientRect();
          return item.matches(".together-eyes") ? b.top + b.height * 0.35 : b.bottom;
        }))) expect(eye).toBeLessThan(bar);
        expect(new Set(await seats.locator(".together-stand").evaluateAll(items => items.map(item => Math.round(item.getBoundingClientRect().bottom)))).size).toBe(1);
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
      await expect(seats.locator(".is-accepted")).toHaveText(["AcceptedIvo"]);
      const kai = seats.getByRole("button", { name: "Invite Kai Moreno" });
      await card.scrollIntoViewIfNeeded();
      await kai.hover();
      const tip = page.locator(".f-tip.is-on");
      await expect(tip).toContainText("Kai Moreno");
      // pointed at, they are coloured in: no longer the quiet tone
      await expect.poll(() => kai.locator('[data-part="face"]').first().evaluate(el => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 205, 5)");
      // the word for what a press does floats up over their head
      await expect.poll(() => kai.locator(".together-word").evaluate(el => getComputedStyle(el).opacity)).toBe("1");
      await expect(kai.locator(".together-word")).toHaveText("Invite");
      await kai.press("Enter");
      const sent = seats.getByRole("button", { name: "Kai Moreno: invited" });
      await expect(sent).toHaveAccessibleDescription(/Press to un-invite/);
      await expect(sent).toHaveClass(/is-on/);
      await expect(sent).toHaveText("InvitedKai");
    } finally { await page.close(); }
  }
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
    await expect(seats.getByRole("button", { name: "Zoe Grove: invited" })).toBeEnabled();
    if (process.env.LOBBY_SHOTS) await card.locator(".huddle-body").screenshot({ path: process.env.LOBBY_SHOTS + "/invited-2x.png", animations: "disabled" });
    await expect.poll(async () => {
      const { channels } = await (await guest.context.request.get(CLIENT + "/api/chat")).json();
      const dm = channels.find((c: { kind: string; members: { id: string }[] }) =>
        c.kind === "dm" && c.members.some(m => m.id === me.id));
      if (!dm) return 0;
      const { messages } = await (await guest.context.request.get(CLIENT + "/api/chat/channels/" + dm.id + "/messages")).json();
      return messages.filter((m: unknown) => JSON.stringify(m).includes(result.id)).length;
    }).toBe(1);
    // she says she can't, then that she's coming: each is over her head in the lobby as she says it, and after a reload
    const { channels } = await (await guest.context.request.get(CLIENT + "/api/chat")).json();
    const dm = channels.find((c: { kind: string; members: { id: string }[] }) => c.kind === "dm" && c.members.some(m => m.id === me.id));
    await guest.page.goto(CLIENT + "/?rafshim#/chat/chat/" + dm.id);
    const answer = guest.page.getByRole("group", { name: "Answer River Day's invitation" }).last();
    await answer.getByRole("button", { name: "Can't now" }).click();
    await expect(seats.getByRole("button", { name: "Zoe Grove can't now: ask again" })).toHaveText("Can't nowZoe");
    await answer.getByRole("button", { name: "I'm coming" }).click();
    const coming = seats.getByRole("button", { name: "Zoe Grove: accepted" });
    await expect(coming).toHaveText("AcceptedZoe");
    await expect(coming).toHaveAccessibleDescription(/Press to un-invite/);
    await expect(answer.getByRole("button", { name: "I'm coming" })).toHaveAttribute("aria-pressed", "true");
    await expect(answer.getByRole("button", { name: "Can't now" })).toHaveAttribute("aria-pressed", "false");
    // changing their mind leaves one answer, never both
    for (const [say, not] of [["Can't now", "I'm coming"], ["I'm coming", "Can't now"]]) {
      await answer.getByRole("button", { name: say }).click();
      await expect(answer.getByRole("button", { name: say })).toHaveAttribute("aria-pressed", "true");
      await expect(answer.getByRole("button", { name: not })).toHaveAttribute("aria-pressed", "false");
    }
    await expect(coming).toHaveText("AcceptedZoe");
    if (process.env.LOBBY_SHOTS) {
      await card.locator(".huddle-body").screenshot({ path: process.env.LOBBY_SHOTS + "/accepted-2x.png", animations: "disabled" });
      await guest.page.screenshot({ path: process.env.LOBBY_SHOTS + "/answering.png" });
    }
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
    const seats = card.locator("button.together-seat");
    await expect(seats).toHaveCount(6);
    await expect(card.getByLabel("Find a suggestion")).toHaveCount(0);
    await card.getByRole("button", { name: /^Show all / }).click();
    // one row that runs past the frame: who is out of it is not drawn, and comes as the row is moved
    const row = card.locator("[data-everyone]");
    const agents = async () => {
      const met = new Set<string>();
      const end = await row.evaluate((el) => (el.scrollLeft = 0, el.scrollWidth));
      for (let x = 0; x <= end; x += 200) {
        await row.evaluate((el, to) => { el.scrollLeft = to; }, x);
        await page.waitForTimeout(60);
        for (const name of await card.locator("[data-meeting-suggestion]").evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.meetingSuggestion!))) met.add(name);
      }
      return met.size;
    };
    await expect.poll(agents).toBe(7);
    // with everyone out they still stand on the frame, their eyes over the bar
    // (asked in one go, and again until it holds: the camera is still coming in to the meeting the link names)
    await expect.poll(() => card.evaluate((el) => {
      const floor = el.querySelector(".meeting-lobby")!.getBoundingClientRect().bottom;
      return Math.max(...[...el.querySelectorAll("button.together-seat .together-stand")].map((s) => Math.abs(s.getBoundingClientRect().bottom - floor)));
    })).toBeLessThan(2.5);
    await settle(page);
    const bar = (await card.locator(".meeting-footbar .meeting-pill").boundingBox())!.y;
    await expect.poll(async () => Math.max(...await seats.locator("[data-council-eye]").evaluateAll(all => all.map(el => el.getBoundingClientRect().bottom)))).toBeLessThan(bar);
    // everyone is out: a line to find one by name
    const search = card.getByLabel("Find a suggestion");
    await search.fill("wren");
    await expect(seats.locator(".together-name")).toHaveText(["Wren"]);
    await search.press("Escape");
    await expect(search).toHaveValue("");
    await search.fill("nobody here");
    await expect(card.getByText("No matching suggestions")).toBeVisible();
    await expect(seats).toHaveCount(0);
    await card.getByRole("button", { name: "Clear search" }).click();
    await expect(search).toBeFocused();
    await expect.poll(agents).toBe(7);
    await search.fill("wren");
    await expect(card.getByRole("button", { name: "Start muted to invite Wren" })).toHaveAttribute("aria-description", /Section Council/);
    await search.fill("vale");
    await expect(card.getByRole("button", { name: "Start muted to invite Vale" })).toHaveAttribute("aria-description", /Grid Council/);
    await search.fill("wren");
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

test("zoomed far out, a huddle's card keeps its people and its name is read; back in, its words return", async ({ browser }) => {
  const host = await person(browser, "Posy Far", "posy-far@normal.dev");
  try {
    const { page, context } = host;
    const { id } = await (await context.request.post(CLIENT + "/api/boards", { data: { name: "Far huddle" } })).json();
    const { result } = await (await context.request.post(CLIENT + "/api/boards/" + id + "/tools/schedule_meeting", {
      data: { name: "Seen from afar", starts_at: new Date(Date.now() + 3600000).toISOString(), request_id: "far-poster" },
    })).json();
    await page.goto(CLIENT + "/" + new URL(result.link).search + "&rafshim");
    await waitLive(page);
    const body = page.locator('[data-obj-id="' + result.id + '"] .huddle-body').first();
    await expect(body.locator(".meeting-lobby span.together-seat.is-on")).toHaveText("You");
    const seats = body.locator(".together-seat");
    const stood = await seats.count();
    const drawn = () => body.evaluate(el => el.getBoundingClientRect().width / (el as HTMLElement).offsetWidth);
    const wheel = async (dy: number, until: (scale: number) => boolean) => {
      const box = (await body.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      for (let i = 0; i < 60 && !until(await drawn()); i++) {
        await page.keyboard.down("Control");
        await page.mouse.wheel(0, dy);
        await page.keyboard.up("Control");
        await page.waitForTimeout(50);
      }
      // the zoom glides on after the last step
      await page.waitForTimeout(1000);
    };
    // it fits, so a wheel over it is the grid's
    expect(await body.locator(".meeting-lobby").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    await wheel(120, scale => scale < 0.4);
    // the same people, their words at rest
    await expect(seats).toHaveCount(stood);
    await expect(body.locator(".meeting-quick")).toBeHidden();
    await expect(body.locator(".meeting-footbar")).toBeHidden();
    const name = body.locator(".meeting-title > span");
    await expect(name).toHaveText("Seen from afar");
    // read from afar: the name is drawn at 9 px or more on screen where the lobby's would be under 6
    expect(await name.evaluate(el => parseFloat(getComputedStyle(el).fontSize)) * await drawn()).toBeGreaterThanOrEqual(9);
    await wheel(-120, scale => scale > 0.7);
    await expect(body.locator(".meeting-quick")).toBeVisible();
    await expect(body.locator(".meeting-footbar")).toBeVisible();
  } finally { await host.context.close(); }
});
