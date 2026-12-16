import { expect, test, type Locator, type Page } from "@playwright/test";
import { CLIENT, frame, person, waitLive } from "./helpers";
import { bracketStep } from "./stepFile";

const folder = process.env.REPLAY_SHOTS;
const capture = async (page: Page, name: string) => {
  if (folder) await page.screenshot({ path: folder + "/" + name + ".jpg", quality: 92 });
};

async function drag(page: Page, target: Locator, x: number, y: number) {
  await expect(target).toBeVisible();
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 24 });
  await page.mouse.up();
}

test("pull the speakers onto the grid, present the model and replay the discussion from this section", async ({ browser }) => {
  test.setTimeout(150_000);
  const { page, context } = await person(browser, "Studio", "studio@normal.dev", "company", { colorScheme: "light" });
  try {
    const { kokoro } = await (await context.request.get(CLIENT + "/api/meeting-voice")).json();
    test.skip(!kokoro, "This test needs the local review voices.");
    const { id } = await (await context.request.post(CLIENT + "/api/boards", { data: { name: "Prototype studio" } })).json();
    const { result } = await (await context.request.post(CLIENT + "/api/boards/" + id + "/tools/schedule_meeting", {
      data: { name: "Bracket review", starts_at: new Date(Date.now() + 3600000).toISOString(), request_id: "bracket-review" },
    })).json();
    await page.addInitScript(() => {
      Object.assign(window, { devicesOpened: 0 });
      navigator.mediaDevices.getUserMedia = async () => {
        (window as unknown as {devicesOpened: number}).devicesOpened++;
        throw new Error("A review needs no devices.");
      };
    });
    await page.goto(CLIENT + "/" + new URL(result.link).search + "&rafshim");
    await waitLive(page);
    const room = page.locator('[data-obj-id="' + result.id + '"]');
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "Rim bracket.step", buffer: Buffer.from(bracketStep()), mimeType: "model/step",
    });
    await expect(page.getByAltText("Rim bracket.step in 3D")).toBeVisible({ timeout: 30000 });
    await frame(page, "section", result.section);
    await room.getByRole("button", { name: "Meeting actions" }).click();
    await room.getByRole("button", { name: "Agent review" }).click();
    await room.getByLabel("Review script").fill([
      "Sage: Let's look at the bracket together. Piper, could you bring up the model so we can see the top flange?",
      "Piper: Here it is. The short lip sits above the vertical web. Is that the edge you meant?",
      "Sage: Yes. Keep the foot flat and round that outside corner. We can check the clearance on the next print.",
      "Piper: I'll mark the drawing and bring the revised part to our next review.",
    ].join("\n"));
    await room.getByRole("button", { name: "Preview review" }).click();
    const created = page.waitForResponse(r => r.url().endsWith("/review") && r.request().method() === "POST");
    await room.getByRole("button", { name: "Start recorded review" }).click();
    const { sessionId } = await (await created).json();
    const agent = (name: string) => page.locator('[data-meeting-portal="agent"][data-agent="' + name + '"]');
    const handle = (name: string) => room.getByRole("button", { name: "Drag " + name + " to the grid" });
    await expect(handle("Sage")).toBeVisible();
    await frame(page, "section", result.section);
    const area = (await page.locator('[data-section-id="' + result.section + '"] .section-body').first().boundingBox())!;
    const roomBox = (await room.locator(".meeting-stack").boundingBox())!;
    await capture(page, "01-room");
    // Pull both onto the grid beside the file, then move Sage across the section.
    await drag(page, handle("Sage"), 1050, 610);
    await expect(agent("Sage")).toBeVisible();
    await drag(page, handle("Piper"), 1250, 344);
    await expect(agent("Piper")).toBeVisible();
    await room.getByRole("button", { name: "Find Sage on the grid" }).click();
    await expect(agent("Sage")).toBeFocused();
    await expect(agent("Piper")).not.toHaveAttribute("data-found", "");
    await expect(agent("Sage").locator('[data-mood="talking"]').first()).toBeVisible({ timeout: 35000 });
    await capture(page, "02-on-grid");
    await room.getByRole("button", { name: "Show CAD" }).click();
    await expect(room.locator("[data-meeting-cad] img")).toBeVisible();
    await page.waitForTimeout(500);
    // The room and transcript can trade places. Dropping onto the room would return Sage to its seat.
    const transcript = (await page.locator(`[data-obj-id="${result.transcript}"] .huddle-body`).boundingBox())!;
    const across = transcript.x + transcript.width / 2;
    await drag(page, agent("Sage"), across, transcript.y + transcript.height * 0.65);
    await expect(agent("Sage")).toBeVisible();
    const moved = (await agent("Sage").boundingBox())!;
    expect(Math.abs(moved.x + moved.width / 2 - across)).toBeLessThan(2);
    await agent("Piper").press("Shift+ArrowRight");
    await page.mouse.move(30, 580);
    await expect(agent("Piper").locator('[data-mood="talking"]').first()).toBeVisible({ timeout: 25000 });
    await capture(page, "03-presenting");
    await expect(agent("Sage").locator('[data-mood="talking"]').first()).toBeVisible({ timeout: 25000 });
    await page.waitForTimeout(1400);
    await room.getByRole("button", { name: "Hide CAD" }).click();
    await agent("Sage").press("Enter");
    await page.getByText("Return to room", { exact: true }).click();
    await expect(agent("Sage")).toHaveCount(0);
    await expect(room.getByRole("button", { name: "Play review" })).toBeVisible({ timeout: 45000 });
    await page.locator('[data-section-id="' + result.section + '"] .sec-time-head').click();
    const play = page.locator('[data-tl-section] [data-meeting-replay="' + sessionId + '"]');
    await expect(play).toBeVisible();
    const replay = await (await context.request.get(CLIENT + "/api/replay/" + sessionId)).json();
    const during = replay.lines.find((l: { text: string }) => l.text.includes("short lip")).at + 1300;
    const track = page.locator("[data-tl-section] [data-tl-track]");
    const from = Number(await track.getAttribute("aria-valuemin")) * 1000;
    const to = Number(await track.getAttribute("aria-valuemax")) * 1000;
    const bounds = (await track.boundingBox())!;
    const x = bounds.x + bounds.width * (during - from) / (to - from);
    await page.mouse.move(x - 20, bounds.y + 8);
    await page.mouse.down();
    await page.mouse.move(x, bounds.y + 8, { steps: 5 });
    await page.mouse.up();
    await page.mouse.move(30, 580);
    await capture(page, "04-section-timeline");
    await play.click();
    const dialog = page.getByRole("dialog", { name: "Meeting replay" });
    const model = dialog.locator("[data-meeting-cad] img");
    const sage = dialog.locator('[data-rp-portal="Sage"]');
    const piper = dialog.locator('[data-rp-portal="Piper"]');
    const line = (text: string) => dialog.locator("[data-rp-line]").filter({ hasText: text });
    await expect(model).toBeVisible();
    const resumed = Number(await dialog.getByRole("slider").getAttribute("aria-valuenow"));
    expect(Math.abs(resumed - (during - replay.session.startedAt) / 1000)).toBeLessThan(1.5);
    await expect(piper).toBeVisible();
    await expect(sage).toBeVisible();
    await dialog.getByRole("button", { name: "Play", exact: true }).click();
    await expect(piper).toHaveAttribute("data-mood", "talking");
    await expect.poll(() => dialog.locator('[data-rp-voice="Piper"]').evaluate((el: HTMLAudioElement) => !el.paused && el.currentTime > 0.3)).toBe(true);
    await line("Keep the foot").click();
    await expect(sage).toHaveAttribute("data-mood", "talking");
    await expect.poll(() => dialog.locator('[data-rp-voice="Sage"]').evaluate((el: HTMLAudioElement) => !el.paused && el.currentTime > 0.2)).toBe(true);
    await capture(page, "05-section-replay");
    await dialog.getByRole("button", { name: "Pause" }).click();
    await expect(sage).toHaveAttribute("data-mood", "idle");
    await line("revised part").click();
    await expect(model).toHaveCount(0);
    await expect(sage).toHaveCount(0);
    await expect(piper).toBeVisible();
    await line("short lip").click();
    await expect(model).toBeVisible();
    await expect(sage).toBeVisible();
    await dialog.getByRole("slider").press("Home");
    await expect(dialog.locator("[data-rp-portal]")).toHaveCount(0);
    await expect(model).toHaveCount(0);
    await expect(dialog.locator("[data-rp-agent]")).toHaveCount(2);
    // A meeting and its transcript can share a birth time. Preserve their actual order in the grid.
    const drawn = (await dialog.locator("[data-rp-section]").boundingBox())!;
    const oldRoom = (await dialog.locator('[data-rp-obj="' + result.id + '"]').boundingBox())!;
    expect(Math.abs((oldRoom.x - drawn.x) / oldRoom.width - (roomBox.x - area.x) / roomBox.width)).toBeLessThan(0.08);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as {devicesOpened: number}).devicesOpened)).toBe(0);
  } catch (e) {
    await capture(page, "error");
    throw e;
  } finally { await context.close(); }
});
