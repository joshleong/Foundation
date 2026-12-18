import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CLIENT, person, waitLive } from "./helpers";

test("a shared Huddle replays its section, camera, screen and pin after leaving and reloading", async ({ browser }) => {
  const { context, page } = await person(browser, "Lee", "lee-device-timeline@normal.dev", "company");
  try {
    const { user } = await (await context.request.get(CLIENT + "/api/me")).json();
    const { id } = await (await context.request.post(CLIENT + "/api/boards", { data: { name: "Prototype" } })).json();
    const base = CLIENT + "/api/boards/" + id;
    const { result } = await (await context.request.post(base + "/tools/schedule_meeting", { data: {
      name: "Thermal review", starts_at: new Date(Date.now() + 3600000).toISOString(), request_id: "device-timeline",
    } })).json();
    await page.route("**/api/capabilities", route => route.fulfill({ json: {
      grids: "sync", gridHuddles: "live", gridHuddleHistory: true,
    } }));
    const unexpected: string[] = [];
    await page.route("**/huddle-history", route => {
      if (route.request().method() !== "GET") unexpected.push("published");
      return route.fulfill({ json: { sessions: [], now: Date.now() } });
    });
    await page.route("**/recordings", route => { unexpected.push("upload"); return route.abort(); });
    await page.routeWebSocket(/\/huddle\//, wire => {
      wire.send(JSON.stringify({ t: "welcome", you: "my-peer", userId: user.id, peers: [], ice: [] }));
      wire.onMessage(raw => {
        const e = JSON.parse(String(raw));
        if (e.t === "share") wire.send(JSON.stringify({ t: "sharing", id: e.on ? "my-peer" : null, by: "Lee", stream: e.stream }));
        if (e.t !== "line") return;
        for (const [id, speaker, text] of [["my-peer", "Lee", e.text], ["other", "Other", "Excluded private line"]]) {
          wire.send(JSON.stringify({ t: "line", line: { id, peerId: id, source: "typed", speaker, at: Date.now(), text } }));
        }
      });
    });
    await page.goto(CLIENT + "/" + new URL(result.link).search + "&rafshim&fakecam");
    await waitLive(page);
    const card = page.locator('[data-obj-id="' + result.id + '"]');
    const leave = card.locator(".huddle-leave");
    await card.getByLabel("Record my media locally").check();
    await card.getByRole("button", { name: "Start the huddle" }).click();
    await expect(card.locator(".huddle-status")).toContainText("REC on device");
    const note = page.locator('[data-obj-id="' + result.transcript + '"]').getByLabel("Transcript note");
    await note.fill("Check the copper connection.");
    await note.press("Enter");
    const mine = page.locator('[data-meeting-portal="me"]');
    await card.getByRole("button", { name: "Drag my video to the grid" }).press("Enter");
    await page.getByText("Place on grid", { exact: true }).click();
    await expect(mine).toBeVisible();
    await mine.press("+");
    await page.evaluate(section => {
      const state = (window as unknown as { __foundation: { addNote(s: string, text: string, opts: { focus: boolean }): void } }).__foundation;
      state.addNote(section, "Copper collar", { focus: false });
    }, result.section);
    await card.getByRole("button", { name: "Share screen" }).click();
    await expect(card.getByRole("button", { name: "Stop sharing" })).toBeVisible();
    await page.waitForTimeout(1800);
    await card.getByRole("button", { name: "Stop sharing" }).click();
    await mine.press("Enter");
    await page.getByText("Return to room", { exact: true }).click();
    await expect(mine).toHaveCount(0);
    await page.waitForTimeout(900);
    await leave.click();
    await card.getByRole("button", { name: "Previous huddles" }).click();
    await expect(card.locator(".meeting-saved")).toContainText("Device recording");
    await page.reload();
    await waitLive(page);
    await card.getByRole("button", { name: "Previous huddles" }).click();
    await card.getByRole("button", { name: "Open on timeline" }).click();
    const replay = page.locator("[data-tl-meeting-player]");
    await expect(replay.locator("[data-rp-take]")).toBeVisible();
    const seat = replay.locator('[data-rp-tile="Lee"]');
    await expect(seat).toBeVisible();
    const bar = replay.locator("[data-rp-bar]");
    const playhead = await bar.getAttribute("aria-valuenow");
    const room = replay.locator(".rp-take-box");
    await expect.poll(async () => {
      const tile = (await seat.boundingBox())!;
      const view = (await room.boundingBox())!;
      return Math.abs(tile.x + tile.width / 2 - view.x - view.width / 2)
        + Math.abs(tile.y + tile.height / 2 - view.y - view.height / 2);
    }).toBeLessThan(2);
    const focused = (await seat.boundingBox())!.height;
    if (process.env.TAKE_SHOTS) await replay.screenshot({ path: process.env.TAKE_SHOTS + "/focused.png" });
    await replay.getByRole("button", { name: "Fit section" }).click();
    await expect.poll(async () => (await seat.boundingBox())!.height).toBeLessThan(focused);
    if (process.env.TAKE_SHOTS) await replay.screenshot({ path: process.env.TAKE_SHOTS + "/overview.png" });
    await replay.getByRole("button", { name: "Focus Huddle" }).click();
    await expect.poll(async () => (await seat.boundingBox())!.height).toBeCloseTo(focused, 0);
    await expect(bar).toHaveAttribute("aria-valuenow", playhead!);
    await replay.locator("[data-rp-play]").click();
    await expect(replay.locator('[data-rp-portal="Lee"][data-mode="pin"]')).toBeVisible();
    await expect(replay.locator('[data-rp-video="Lee"]').first()).toBeVisible();
    await expect(replay).toContainText("Copper collar");
    await expect(replay.locator("video")).toHaveCount(2);
    await expect(replay).not.toContainText("Saved notes only");
    await page.mouse.move(0, 0);
    if (process.env.TAKE_SHOTS) await replay.screenshot({ path: process.env.TAKE_SHOTS + "/grid.png" });
    await bar.press("End");
    await expect(replay.locator("[data-rp-portal]")).toHaveCount(0);
    await bar.press("Home");
    await expect(replay).not.toContainText("Copper collar");
    await replay.locator("[data-tl-meeting-grid]").click();
    await expect(replay).toContainText("Check the copper connection.");
    await expect(replay).not.toContainText("Excluded private line");
    await replay.getByRole("button", { name: "Export Grid history" }).click();
    const downloading = page.waitForEvent("download");
    await replay.getByRole("button", { name: "Download .frt" }).click();
    const take = await (await downloading).path();
    const cli = fileURLToPath(new URL("../../../scripts/replay-huddle.mjs", import.meta.url));
    const read = (ms?: number) => JSON.parse(execFileSync(process.execPath,
      [cli, take, ...(ms === undefined ? [] : [String(ms)])], { encoding: "utf-8" }));
    const end = read();
    expect(end.portals).toEqual([]);
    expect(end.objects.some((o: { text?: string }) => o.text === "Copper collar")).toBeTruthy();
    expect(end.media).toHaveLength(2);
    expect(JSON.stringify(end)).not.toMatch(/Excluded private line|blob:/);
    const started = end.events.find((e: { type: string }) => e.type === "share-start");
    const pinned = read(started.offsetMs);
    expect(pinned.portals[0]).toMatchObject({ name: "Lee", mode: "pin" });
    expect(pinned.portals[0].width).toBeGreaterThan(144);
    expect(unexpected).toEqual([]);
  } finally { await context.close(); }
});
