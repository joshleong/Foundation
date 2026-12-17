import { expect, test } from "@playwright/test";
import { CLIENT, waitLive } from "./helpers";

test("a shared Huddle can call another section’s member and retry the local model without adding a new seat", async ({ context, page }) => {
  test.skip(CLIENT !== "http://localhost:26741", "Run with E2E_CLIENT_PORT=26741 to exercise desktop companions");
  const api = context.request;
  expect((await api.post(CLIENT + "/auth/dev", { headers: { origin: CLIENT }, data: {
    name: "Lee Test", email: "lee-visiting@normal.dev",
  } })).ok()).toBeTruthy();
  const { id } = await (await api.post(CLIENT + "/api/boards", { data: { name: "Review" } })).json();
  const base = CLIENT + "/api/boards/" + id;
  const { result } = await (await api.post(base + "/tools/schedule_meeting", { data: {
    name: "Talk to Mira", starts_at: new Date(Date.now() + 3600000).toISOString(), request_id: "meeting",
  } })).json();
  const { result: studio } = await (await api.post(base + "/tools/add_section", { data: {
    name: "Studio", request_id: "other",
  } })).json();
  expect(studio.id).not.toBe(result.section);
  const { seat } = await (await api.post(base + "/agents", { data: {
    place: studio.id, agent: "claude", alias: "Mira", role: "challenger",
  } })).json();
  const key = { place: studio.id, seatId: seat.id };

  // Use real Grid sync and a posted agent. Stand in for the speech/model probes and shared WebSocket.
  let online = false;
  const invitations: unknown[] = [];
  await page.route("**/api/capabilities", route => route.fulfill({ json: {
    grids: "sync", gridHuddles: "live", gridCouncil: "roster", gridHuddleHelpers: true,
    gridHuddleCouncil: true, gridHuddleCouncilSections: true,
  } }));
  // The local speech service may still be starting when the Council first answers its probe.
  let speechStarting = true;
  await page.route("http://127.0.0.1:31441/**", route => {
    if (online && speechStarting) {
      speechStarting = false;
      return route.abort("connectionrefused");
    }
    return route.fulfill({ json: { whisper: online, kokoro: false } });
  });
  await page.route("http://127.0.0.1:31442/turn", route => {
    expect(route.request().postDataJSON().probe).toBe(true);
    return online ? route.fulfill({ json: { model: "Fixture" } }) : route.abort();
  });
  await page.routeWebSocket(/\/huddle\//, wire => {
    const send = (data: object) => wire.send(JSON.stringify(data));
    wire.onMessage(raw => {
      const event = JSON.parse(String(raw));
      if (event.t !== "invite-council") return;
      invitations.push(event.council);
      send({ t: "agents", agents: [{
        name: "Mira", state: "listening", hostPeer: "lee", invitation: event.request_id, council: event.council,
        role: "challenger", gridWork: true,
      }] });
    });
    send({ t: "welcome", you: "lee", peers: [], ice: [] });
  });
  await page.goto(CLIENT + "/" + new URL(result.link).search + "&rafshim");
  await waitLive(page);
  const card = page.locator('[data-obj-id="' + result.id + '"]');
  const quick = card.locator('[data-meeting-suggestion="Mira"]');
  await quick.click();
  await expect(page.locator(".toast").filter({ hasText: "Mira is on the Council" })).toBeVisible();
  await expect(quick).toBeVisible();
  expect(invitations).toEqual([]);
  online = true;
  await quick.click();
  const mira = card.locator('[data-huddle-agent="Mira"]');
  await expect(mira).toContainText("Unmute to talk");
  await expect(card.getByLabel("Transcription", { exact: true })).toHaveValue("whisper");
  expect(invitations).toEqual([key]);
  await card.locator(".huddle-leave").click();

  online = false;
  await card.getByLabel("Transcription", { exact: true }).selectOption("off");
  await card.getByRole("button", { name: "Start with agents" }).click();
  const picker = card.getByRole("dialog", { name: "Agents in the huddle" });
  const invite = picker.getByRole("button", { name: "Invite Mira" });
  await expect(invite).toBeDisabled();
  await expect(picker).toContainText("Studio");
  const retry = picker.getByRole("button", { name: "Retry local model" });
  await expect(retry).toBeVisible();
  online = true;
  await retry.click();
  await expect(invite).toBeEnabled();
  await expect(card.getByLabel("Transcription", { exact: true })).toHaveValue("off");
  await picker.getByRole("button", { name: "Use local Whisper" }).click();
  await expect(card.getByLabel("Transcription", { exact: true })).toHaveValue("whisper");
  await invite.click();
  await expect(mira).toBeVisible();
  expect(invitations).toEqual([key, key]);
  await card.locator(".huddle-leave").click();
});
