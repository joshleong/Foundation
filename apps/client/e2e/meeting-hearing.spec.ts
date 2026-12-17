import { expect, test } from "@playwright/test";
import { CLIENT, waitLive } from "./helpers";

test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

// The desktop allows its two companions only at these origins. The second one is for disposable checks.
test("Mira receives local speech after a muted quick join and respects changes during the call", async ({ context, page }) => {
  test.skip(CLIENT !== "http://localhost:26741", "Run with E2E_CLIENT_PORT=26741 to exercise desktop companions");
  const api = context.request;
  expect((await api.post(CLIENT + "/auth/dev", { headers: { origin: CLIENT }, data: {
    name: "Lee Test", email: "lee-hearing@normal.dev",
  } })).ok()).toBeTruthy();
  const { id } = await (await api.post(CLIENT + "/api/boards", { data: { name: "Voice studio" } })).json();
  const base = CLIENT + "/api/boards/" + id;
  const { result } = await (await api.post(base + "/tools/schedule_meeting", { data: {
    name: "Talk to Mira", starts_at: new Date(Date.now() + 3600000).toISOString(), request_id: "hearing",
  } })).json();
  expect((await api.post(base + "/agents", { data: { place: result.section, agent: "claude", alias: "Mira" } })).ok()).toBeTruthy();
  for (const request_id of ["first", "second"]) {
    expect((await api.post(base + "/tools/add_note", { data: {
      section: result.section, title: "Design review", markdown: "Check the housing.", request_id,
    } })).ok()).toBeTruthy();
  }
  await page.route("**/api/capabilities", route => route.fulfill({ json: {
    grids: "sync", gridHuddles: "live", gridCouncil: "roster", gridHuddleHelpers: true, gridHuddleCouncil: true,
  } }));
  const turns: string[] = [], replies: string[] = [];
  let posts = 0;
  await page.route("http://127.0.0.1:31441/**", route => {
    if (route.request().url().endsWith("/speech")) {
      expect(route.request().postDataBuffer()!.length).toBeGreaterThan(6000);
      posts++;
      return route.fulfill({ json: { text: ["Hey, Mira, can you hear me?", "Mira", "Mira, what notes are in this section?"][posts - 1] } });
    }
    return route.fulfill({ json: { whisper: true, kokoro: false } });
  });
  await page.route("http://127.0.0.1:31442/turn", route => {
    const payload = route.request().postDataJSON();
    if (payload.probe) return route.fulfill({ json: { model: "Test Council" } });
    expect(payload.name).toBe("Mira");
    turns.push(payload.request);
    return route.fulfill({ json: { text: "Yes, I can hear you." } });
  });
  // Keep the actual Grid and microphone worklet. Stand in for the shared room's acknowledged seat and lines.
  await page.routeWebSocket(/\/huddle\//, wire => {
    const send = (data: object) => wire.send(JSON.stringify(data));
    wire.onMessage(raw => {
      const event = JSON.parse(String(raw));
      if (event.t === "invite-council") send({ t: "agents", agents: [{
        name: "Mira", state: "listening", hostPeer: "lee", invitation: event.request_id, council: event.council, gridWork: true,
      }] });
      if (event.t === "line") send({ t: "line", line: {
        id: "question-" + posts, at: Date.now(), source: event.source, text: event.text, speaker: "Lee Test", peerId: "lee",
      } });
      if (event.t === "council-answer") replies.push(event.text);
    });
    send({ t: "welcome", you: "lee", peers: [], ice: [] });
  });
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async constraints => {
      if (!constraints?.audio || constraints.video) throw new Error("Unexpected camera request");
      const audio = new AudioContext();
      const dest = audio.createMediaStreamDestination();
      Object.assign(window, { playPhrase: async () => {
        await audio.resume();
        const oscillator = audio.createOscillator();
        oscillator.connect(dest);
        oscillator.start();
        oscillator.stop(audio.currentTime + 0.7);
      } });
      return dest.stream;
    };
    Object.assign(window, { SpeechRecognition: class {
      start() { document.documentElement.dataset.browserSpeech = "started"; }
    } });
  });
  await page.goto(CLIENT + "/" + new URL(result.link).search + "&rafshim");
  await waitLive(page);
  const card = page.locator('[data-obj-id="' + result.id + '"]');
  const transcription = card.getByLabel("Transcription", { exact: true });
  await expect(transcription).toHaveValue("whisper");
  await card.locator('[data-meeting-suggestion="Mira"]').click();
  const mira = card.locator('[data-huddle-agent="Mira"]');
  await expect(mira).toContainText("Unmute to talk");
  await expect(card.getByRole("dialog", { name: "Agents in the huddle" })).toHaveCount(0);
  await expect(mira.locator(".avatar-mesh.is-live canvas")).toBeVisible({ timeout: 15000 });
  await expect(transcription).toHaveValue("whisper");
  expect(await page.evaluate(() => "playPhrase" in window)).toBe(false);
  await card.getByRole("button", { name: "Unmute", exact: true }).click();
  await expect(mira).toContainText("Listening");
  const talk = () => page.evaluate(() => (window as unknown as { playPhrase(): Promise<void> }).playPhrase());
  await talk();
  await expect.poll(() => replies).toEqual(["Yes, I can hear you."]);
  expect(turns).toEqual(["Hey Mira, can you hear me?"]);
  await transcription.selectOption("off");
  await expect(mira).toContainText("Transcription off");
  await talk();
  await page.waitForTimeout(1700);
  expect(posts).toBe(1);
  await transcription.selectOption("whisper");
  await expect(mira).toContainText("Listening");
  await talk();
  await expect.poll(() => replies.length).toBe(2);
  expect(turns.at(-1)).toBe("Mira?");
  await talk();
  await expect.poll(() => replies.at(2)).toBe("I see 2 notes in this section, both named “Design review”.");
  expect(turns).toHaveLength(2);
  await card.getByRole("button", { name: "Mute", exact: true }).click();
  await expect(mira).toContainText("Unmute to talk");
  await card.locator(".huddle-leave").click();
  await expect(page.locator("html")).not.toHaveAttribute("data-browser-speech");
});
