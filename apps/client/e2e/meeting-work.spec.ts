import { expect, test, type Locator } from "@playwright/test";
import { CLIENT, person, waitLive } from "./helpers";

test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

test("the meeting picker uses posted seats and Sage adds a note in the meeting’s own section", async ({ browser }) => {
  const { context, page } = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: "light" });
  const capture = async (element: Locator, name: string) => {
    if (!process.env.E2E_MEETING_WORK) return;
    await page.mouse.move(0, 0);
    await page.waitForTimeout(550);
    await element.locator(".huddle-body").first().screenshot({ path: "../../docs/evidence/2026-12-15_meeting-work/" + name + ".png" });
  };
  try {
    const { id } = await (await context.request.post(CLIENT + "/api/boards", { data: { name: "Prototype studio" } })).json();
    const base = CLIENT + "/api/boards/" + id;
    const { result } = await (await context.request.post(base + "/tools/schedule_meeting", { data: {
      name: "Prototype review", starts_at: new Date(Date.now() + 3_600_000).toISOString(), request_id: "prototype-review",
    } })).json();
    for (const [place, alias] of [[result.section, "Wren"], ["*", "Rowan"]]) {
      const posted = await context.request.post(base + "/agents", { data: { place, agent: "claude", alias } });
      expect(posted.ok()).toBeTruthy();
    }
    await page.goto(CLIENT + "/" + new URL(result.link).search + "&rafshim");
    await waitLive(page);
    const card = page.locator('[data-obj-id="' + result.id + '"]');
    const transcript = page.locator('[data-obj-id="' + result.transcript + '"]');
    const lobby = card.locator(".meeting-lobby");
    const wren = lobby.getByRole("button", { name: "Start muted to invite Wren" });
    await expect(wren).toContainText("Section Council");
    await expect(lobby.getByRole("button", { name: "Start muted to invite Rowan" })).toContainText("Grid Council");
    if (process.env.E2E_STARTER) {
      await expect(wren.locator(".meeting-agent-shadow .avatar-still")).toBeVisible();
      if (process.env.LOBBY_SHOTS) await card.locator(".huddle-body").screenshot({
        path: process.env.LOBBY_SHOTS + "/council.png", animations: "disabled",
      });
    }
    await expect(lobby.locator("canvas, video")).toHaveCount(0);
    const gear = card.getByRole("button", { name: "Device settings" });
    const devices = card.getByRole("dialog", { name: "Devices" });
    await gear.click();
    await expect(devices.getByLabel("Microphone", { exact: true })).toBeVisible();
    await expect(devices.getByLabel("Camera", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(gear).toHaveAttribute("aria-expanded", "false");
    await card.getByLabel("Transcription").selectOption("off");
    await card.getByRole("button", { name: "Start the huddle" }).click();
    await expect(card.locator(".huddle-status")).toContainText("Live");
    await gear.click();
    await expect(devices.getByLabel("Microphone", { exact: true })).toBeVisible();
    await expect(devices.getByLabel("Camera", { exact: true })).toBeVisible();
    await capture(card, "joined-devices");
    await page.keyboard.press("Escape");
    const picker = card.getByRole("dialog", { name: "Agents in the huddle" });
    const invite = card.getByRole("button", { name: "Invite an agent" });
    const open = async () => {
      await invite.click();
      await expect(picker.getByLabel("AI voice")).toBeEnabled();
      await picker.getByLabel("AI voice").selectOption("text");
      await expect(picker.getByRole("button", { name: "Sage · Grid" })).toBeEnabled();
      expect(await picker.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    };
    await open();
    await expect(picker.getByRole("button", { name: "Sage · Decisions" })).toBeEnabled();
    await capture(card, "joined-helpers");
    await picker.getByRole("button", { name: "Council", exact: true }).click();
    await expect(picker.getByRole("button", { name: "Invite Wren" })).toBeEnabled();
    await expect(picker.getByRole("button", { name: "Invite Rowan" })).toBeEnabled();
    await capture(card, "joined-council");
    await picker.getByRole("button", { name: "Invite Wren" }).click();
    await expect(picker).toHaveCount(0);
    await expect(card.locator('[data-huddle-agent="Wren"]')).toContainText("Grid");
    await open();
    await picker.getByRole("button", { name: "Sage · Grid" }).click();
    await expect(picker).toHaveCount(0);
    await expect(card.locator('[data-huddle-agent="Sage"]')).toContainText("Grid");
    const message = transcript.getByLabel("Transcript note");
    await message.fill("Sage, add a note called Test plan: Verify the prototype before Friday.");
    await message.press("Enter");
    await expect(transcript).toContainText("I added the note in", { timeout: 15_000 });
    await expect.poll(() => page.evaluate((section) => {
      type Note = { name: string; sectionId: string };
      const state = (window as unknown as { __foundation: { getState(): { notes: Record<string, Note> } } }).__foundation.getState();
      return Object.values(state.notes).filter((n) => n.name === "Test plan" && n.sectionId === section).length;
    }, result.section)).toBe(1);
    await capture(transcript, "sage-note");
    await card.locator(".huddle-leave").click();
    await wren.click();
    await expect(picker.getByRole("button", { name: "Council", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(picker.locator("[data-preferred]")).toContainText("Wren");
    await expect(card.locator('[data-huddle-agent="Wren"]')).toHaveCount(0);
    await page.keyboard.press("Escape");
    await card.locator(".huddle-leave").click();
  } finally {
    await context.close();
  }
});
