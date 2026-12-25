import { test, expect, type Page } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { CLIENT, person, waitLive } from "./helpers";

const shots = process.env.MEETING_SHOTS ?? "../../docs/evidence/2026-12-14_meeting-stack";
const capture = (page: Page, name: string) => page.screenshot({ path: shots + "/" + name + ".jpg", quality: 88 });
const film = process.env.MEETING_FILM;
test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

test("Whisper transcribes the mic on the host, stops on mute and refuses audio after leaving", async ({ browser }) => {
  const { context, page } = await person(browser, "Listener", "listener@normal.dev");
  try {
    const options = await (await context.request.get(CLIENT + "/api/meeting-voice")).json();
    test.skip(!options.whisper || !options.kokoro, "Optional local models are not installed");
    const { id } = await (await context.request.post(CLIENT + "/api/boards", { data: { name: "Voice studio" } })).json();
    const { result } = await (await context.request.post(CLIENT + "/api/boards/" + id + "/tools/schedule_meeting", {
      data: { name: "Mic check", starts_at: new Date(Date.now() + 3600000).toISOString(), request_id: "mic-check" },
    })).json();
    // Feed a Kokoro utterance as a mic track through the real worklet and recognition model.
    await context.addInitScript(() => {
      const devices = navigator.mediaDevices;
      const capture = devices.getUserMedia.bind(devices);
      devices.getUserMedia = async (constraints) => {
        if (!constraints?.audio) return capture(constraints);
        const ctx = new AudioContext();
        const dest = ctx.createMediaStreamDestination();
        Object.assign(window, { talk: async () => {
          const response = await fetch("/api/meeting-voice/preview", {
            method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Piper" }),
          });
          const sound = ctx.createBufferSource();
          sound.buffer = await ctx.decodeAudioData(await response.arrayBuffer());
          sound.connect(dest);
          await ctx.resume();
          sound.start();
        } });
        return dest.stream;
      };
    });
    let posts = 0;
    page.on("request", (r) => { if (r.url().includes("/api/meeting-speech/")) posts++; });
    await page.goto(CLIENT + "/" + new URL(result.link).search + "&rafshim");
    await waitLive(page);
    const card = page.locator('[data-obj-id="' + result.id + '"]');
    const notes = page.locator('[data-obj-id="' + result.transcript + '"]');
    const path = CLIENT + "/api/meeting-speech/" + id + "/" + result.id;
    const denied = async () => expect((await context.request.post(path, { headers: { "Content-Type": "audio/pcm" }, data: Buffer.alloc(8000) })).status()).toBe(403);
    await denied();
    await expect(card.getByRole("option", { name: "Whisper · English" })).toBeEnabled();
    await card.getByLabel("Transcription").selectOption("whisper");
    await card.getByRole("button", { name: "Camera on" }).click();
    await card.getByRole("button", { name: "Start the huddle" }).click();
    const talk = () => page.evaluate(() => (window as unknown as { talk(): Promise<void> }).talk());
    await expect(card.locator(".huddle-status")).toContainText("Live");
    await talk();
    await expect(notes).toContainText(/next step/i, { timeout: 25000 });
    await capture(page, "07-whisper");
    await card.getByRole("button", { name: "Mute", exact: true }).click();
    await talk();
    await page.waitForTimeout(4900);
    expect(posts).toBe(1);
    await denied();
    await card.locator(".huddle-leave").click();
    await expect(card.locator(".huddle-status")).toContainText("Quiet");
    await denied();
  } finally {
    await context.close();
  }
});

test("a camera on the Grid leaves a named silhouette in the room at every width", async ({ browser }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme, deviceScaleFactor: 2 });
    const page = await context.newPage();
    try {
      await page.goto(CLIENT + "/?rafshim#/design/chat");
      const card = page.locator(".meeting-stack-sample:has(.meeting-silhouette)");
      await card.scrollIntoViewIfNeeded({ timeout: 30_000 });
      const away = card.locator('[data-huddle-tile="Ada Lovelace"]');
      await expect(away.locator(".meeting-silhouette")).toBeVisible();
      await expect(card.locator('[data-huddle-tile="Kai Moreno"] .huddle-portrait')).toBeVisible();
      for (const width of [260, 400, 560]) {
        await card.evaluate((el, width) => { el.style.width = width + "px"; el.style.maxWidth = "none"; }, width);
        for (const zoom of [1, 0.5]) {
          await card.evaluate((el, zoom) => { el.style.transform = "scale(" + zoom + ")"; }, zoom);
          const status = card.locator(".meeting-no-record");
          await expect(status).toBeVisible();
          expect(await status.evaluate(el => el.parentElement!.scrollWidth <= el.parentElement!.clientWidth)).toBe(true);
          const find = away.getByRole("button", { name: "Find Ada Lovelace on the grid" });
          const hit = (await find.boundingBox())!;
          expect(Math.min(hit.width, hit.height)).toBeGreaterThanOrEqual(24);
          const action = (await find.locator(":scope > span").boundingBox())!;
          const label = (await away.locator(".huddle-name").boundingBox())!;
          expect(action.y + action.height).toBeLessThan(label.y);
          const tile = (await away.boundingBox())!;
          expect(label.x + label.width).toBeLessThanOrEqual(tile.x + tile.width);
          expect(label.y + label.height).toBeLessThanOrEqual(tile.y + tile.height);
          if (process.env.MEETING_SHOTS) await card.screenshot({ path: shots + "/seat-" + colorScheme + "-" + width + "-" + zoom + ".jpg", quality: 90, animations: "disabled" });
        }
      }
    } finally {
      await context.close();
    }
  }
});

test("two people record a section, talk to agents, then play the meeting from history", async ({ browser }) => {
  test.setTimeout(135_000);
  const ada = await person(browser, "Ada Test", "ada@normal.dev", "company", {
    colorScheme: "light", ...(film ? { recordVideo: { dir: film, size: { width: 1440, height: 900 } } } : {}),
  });
  const kai = await person(browser, "Kai Test", "kai@normal.dev");
  const page = ada.page;
  try {
    const { id } = await (await ada.context.request.post(CLIENT + "/api/boards", { data: { name: "Studio" } })).json();
    const { result } = await (await ada.context.request.post(CLIENT + "/api/boards/" + id + "/tools/schedule_meeting", {
      data: { name: "Design review", agenda: "Choose a finish for the prototype", starts_at: new Date(Date.now() + 3600000).toISOString(), attendees: ["kai@normal.dev"], request_id: "design-review" },
    })).json();
    const link = CLIENT + "/" + new URL(result.link).search + "&rafshim";
    if (film) console.log("Demo", result.link);
    const { kokoro, whisper } = await (await ada.context.request.get(CLIENT + "/api/meeting-voice")).json();
    if (film) expect(kokoro).toBe(true);
    const played: string[] = [];
    page.on("response", (response) => {
      if (response.ok() && response.url().includes("/api/meeting-voice/hl_")) played.push(response.url());
    });
    const portal = '[data-obj-id="' + result.id + '"]';
    const notes = '[data-obj-id="' + result.transcript + '"]';
    const card = page.locator(portal);
    const guest = kai.page.locator(portal);
    // The browser supplies video and audio. Supply speech results locally so
    // no audio goes to a recognition service during a check.
    await kai.context.addInitScript(() => {
      Object.assign(window, { SpeechRecognition: class {
        onresult?: (e: unknown) => void;
        start() {
          Object.assign(window, { say: (transcript: string, isFinal: boolean) =>
            this.onresult?.({ resultIndex: 0, results: [{ 0: { transcript }, isFinal }] }) });
        }
        stop() {}
        abort() {}
      } });
    });
    await Promise.all([page.goto(link + "&fakecam"), kai.page.goto(link)]);
    await Promise.all([waitLive(page), waitLive(kai.page)]);
    await expect(card).toBeInViewport();
    if (whisper) await expect(guest.getByRole("option", { name: "Whisper · English" })).toBeEnabled();
    await guest.getByLabel("Transcription").selectOption("browser");
    await page.waitForTimeout(850);
    await capture(page, "01-lobby");
    const menu = card.getByRole("button", { name: "Meeting actions" });
    await menu.click();
    await expect(card.getByRole("button", { name: "Transcript", exact: true })).toBeVisible();
    await expect(card.getByText("Open to this grid", {exact:true})).toBeVisible();
    await capture(page, "meeting-pill");
    await page.keyboard.press("Escape");
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await menu.click();
    await card.getByRole("button", { name: "Schedule", exact: true }).click();
    for (const [service, label] of [["ChatForm", "Kai Test"], ["Slack", "#general"]]) {
      await card.getByRole("button", { name: service, exact: true }).click();
      const invite = card.locator("[data-meeting-invite]");
      await expect(invite.getByLabel("Send to")).toBeVisible();
      await invite.getByLabel("Send to").selectOption({ label });
      await expect(invite).toContainText(result.id);
      await expect(invite).toContainText("Choose a finish for the prototype");
      if (service === "Slack") await expect(invite).toContainText("Slack stand-in");
      await capture(page, "invite-" + service);
      if (film) await page.waitForTimeout(1700);
      await invite.getByRole("button", { name: "Send via " + service }).click();
      await expect(invite).toContainText("Sent to " + label);
      await invite.getByRole("button", { name: "Back to schedule" }).click();
    }
    const slack = await (await ada.context.request.get("http://127.0.0.1:" + process.env.E2E_SLACK_PORT + "/_sent")).json();
    expect(slack.sent.filter((s: { channel: string; text?: string }) => s.channel === "C0GENERAL1" && s.text?.includes(result.id))).toHaveLength(1);
    const { channels } = await (await kai.context.request.get(CLIENT + "/api/chat")).json();
    const dm = channels.find((c: { kind: string; members?: { name: string }[] }) => c.kind === "dm" && c.members?.some((m) => m.name === "Ada Test"));
    const messages = await (await kai.context.request.get(CLIENT + "/api/chat/channels/" + dm.id + "/messages")).text();
    expect(messages).toContain(result.id);
    await card.getByRole("button", { name: "Back to room" }).click();
    await card.getByRole("button", { name: "Start the huddle" }).click();
    await guest.getByRole("button", { name: "Join", exact: true }).click();
    for (const c of [card, guest]) {
      const remote = c.locator('[data-huddle-tile]:not([data-huddle-tile="self"]) video');
      await expect.poll(() => remote.evaluateAll((vs: HTMLVideoElement[]) =>
        vs.some((v) => v.videoWidth > 0 && v.currentTime > 0 && (v.srcObject as MediaStream).getAudioTracks().some((t) => !t.muted && t.readyState === "live"))), { timeout: 15000 }).toBe(true);
    }
    await card.getByRole("button", { name: "Record", exact: true }).click();
    await card.getByRole("button", { name: "Record everyone" }).click();
    await expect(guest.locator(".huddle-rec")).toBeVisible();
    const say = (words: string, final = true) => kai.page.evaluate(([text, done]) =>
      (window as unknown as { say: (text: string, done: boolean) => void }).say(text, done), [words, final] as const);
    const beforeMove = "Could you move your video down a little?";
    const afterMove = "Thanks, I can see the prototype now.";
    const place = async (label: string) => {
      await card.getByRole("button", { name: "Move my portal" }).click();
      await page.getByText(label, { exact: true }).click();
    };
    const mine = page.locator('[data-meeting-portal="me"]');
    const peer = kai.page.locator('[data-meeting-portal="peer"]');
    const handle = card.getByRole("button", { name: "Drag my video to the grid" });
    await expect(handle).toContainText("Drag to grid");
    await expect(card.locator('[data-huddle-tile]:not([data-huddle-tile="self"]) .meeting-drag-handle')).toHaveCount(0);
    const localSeat = card.locator('[data-huddle-tile="self"]');
    const remoteSeat = guest.locator('[data-huddle-tile="Ada Test"]');
    const audio = kai.page.locator("[data-huddle-audio]");
    const remoteStream = await remoteSeat.locator("video").evaluateHandle((v: HTMLVideoElement) => v.srcObject as MediaStream);
    const source = (await handle.boundingBox())!;
    const room = (await card.locator(".huddle-body").boundingBox())!;
    const dropX = room.x + room.width + 108;
    const dropY = source.y + source.height / 2;
    await page.mouse.move(source.x + source.width / 2, dropY);
    await page.mouse.down();
    await page.mouse.move(dropX, dropY, { steps: 20 });
    await page.mouse.up();
    await expect(mine).toHaveAttribute("data-mode", "pin");
    const pin = (await mine.boundingBox())!;
    expect(Math.abs(pin.x + pin.width / 2 - dropX)).toBeLessThan(2);
    expect(Math.abs(pin.y + pin.height / 2 - dropY)).toBeLessThan(2);
    for (const seat of [localSeat, remoteSeat]) {
      await expect(seat.locator(".meeting-silhouette")).toBeVisible();
      await expect(seat.locator(".huddle-name")).toContainText("Ada Test");
      await expect(seat.locator("video")).toHaveCount(0);
    }
    await expect.poll(() => remoteStream.evaluate(stream =>
      [...document.querySelectorAll("video")].filter(v => v.srcObject === stream).length)).toBe(1);
    expect(await audio.evaluate((a: HTMLAudioElement, stream) => a.srcObject === stream && !a.muted && !a.paused, remoteStream)).toBe(true);
    await localSeat.getByRole("button", { name: "Find my portal on the grid" }).press("Enter");
    await expect(mine).toBeFocused();
    await expect(mine).toHaveAttribute("data-found", "");
    await expect(mine.locator("video")).toHaveJSProperty("muted", true);
    await expect(peer).toHaveAttribute("data-mode", "pin");
    await expect.poll(() => peer.locator("video").evaluate((v: HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0);
    // Give the recorder a 200 ms position sample before marking each spot in the discussion.
    await page.waitForTimeout(350);
    await say(beforeMove);
    await expect(page.locator(notes)).toContainText(beforeMove);
    const p = (await mine.boundingBox())!;
    const y0 = (await peer.boundingBox())!.y;
    await page.mouse.move(p.x + p.width / 2, p.y + p.height / 2);
    await page.mouse.down();
    await page.mouse.move(dropX, dropY + 100, { steps: 15 });
    await page.mouse.up();
    await expect.poll(async () => Math.abs((await peer.boundingBox())!.y - y0)).toBeGreaterThan(40);
    await capture(kai.page, "portal-pinned");
    if (process.env.MEETING_SHOTS) await capture(page, "portal-local");
    await page.waitForTimeout(350);
    await say(afterMove);
    await expect(page.locator(notes)).toContainText(afterMove);
    await page.waitForTimeout(1200);
    await place("Follow my cursor");
    await page.mouse.move(110, 220, { steps: 15 });
    await expect(peer).toHaveAttribute("data-mode", "follow");
    // Wait for the sample and peer transition, not just the first mode packet.
    await expect.poll(async () => Math.abs((await peer.boundingBox())!.x - (await mine.boundingBox())!.x)).toBeLessThan(4);
    await remoteSeat.getByRole("button", { name: "Find Ada Test on the grid" }).click();
    await expect(peer).toHaveAttribute("data-found", "");
    await expect(peer).toHaveAttribute("data-mode", "follow");
    const stationary = (await remoteSeat.boundingBox())!.x;
    const x1 = (await peer.boundingBox())!.x;
    await page.mouse.move(342, 371, { steps: 16 });
    await expect.poll(async () => (await peer.boundingBox())!.x - x1).toBeGreaterThan(100);
    expect(Math.abs((await remoteSeat.boundingBox())!.x - stationary)).toBeLessThan(1);
    await expect(remoteSeat.locator(".meeting-silhouette")).toBeVisible();
    expect(await peer.locator("video").evaluate((v: HTMLVideoElement, stream) => v.srcObject === stream, remoteStream)).toBe(true);
    await capture(kai.page, "portal-follow");
    if (film) await page.waitForTimeout(1200);
    await place("Return to room");
    await expect(peer).toHaveCount(0);
    await expect(localSeat.locator("video")).toBeVisible();
    await expect(remoteSeat.locator(".meeting-silhouette")).toHaveCount(0);
    await expect.poll(() => remoteSeat.locator("video").evaluate((v: HTMLVideoElement, stream) =>
      v.srcObject === stream && v.videoWidth > 0, remoteStream)).toBe(true);
    await remoteStream.dispose();
    // Keyboard users can open the same placement choices from the video.
    await handle.press("Enter");
    await page.getByText("Place on grid", { exact: true }).click();
    await expect(peer).toHaveAttribute("data-mode", "pin");
    await place("Return to room");
    await expect(peer).toHaveCount(0);
    const face = process.env.E2E_STARTER ? ".avatar.is-live > canvas" : ".avatar.is-live > canvas, :scope > .avatar-still:visible, .meeting-agent-shadow:visible";
    for (const name of ["Piper", "Sage"]) {
      await card.getByRole("button", { name: "Invite an agent" }).click();
      await expect(card.getByLabel("AI voice")).toBeEnabled();
      await expect(card.getByLabel("AI voice")).toHaveValue(kokoro ? "kokoro" : "text");
      if (name === "Piper") {
        await page.waitForTimeout(450);
        await capture(page, "02-invite-agents");
      }
      await card.getByRole("button", { name: name === "Sage" ? "Sage · Decisions" : "Piper · Actions", exact: true }).click();
      const avatar = guest.locator('[data-huddle-agent="' + name + '"] [data-meeting-avatar="' + name + '"]');
      await expect(avatar).toHaveAttribute("data-mood", "idle");
      await expect(avatar.locator(face)).toBeVisible({ timeout: 15_000 });
      await expect(card.getByRole("dialog", { name: "Agents in the huddle" })).toHaveCount(0);
    }
    await say("We decided on", false);
    await expect(card.locator(".huddle-captions")).toContainText("We decided on");
    await expect(page.locator(notes)).not.toContainText("We decided on");
    await say("We decided on the blue finish.");
    await expect(page.locator(notes)).toContainText("We decided on the blue finish.");
    await expect(page.locator(notes + " .huddle-line.is-agent")).toContainText("decision", { timeout: 18000 });
    await expect(card.locator('[data-meeting-avatar="Sage"]')).toHaveAttribute("data-mood", "talking");
    await page.waitForTimeout(kokoro ? 5700 : 1700);
    const input = page.locator(notes + " input");
    await input.fill("I will send the drawings tomorrow.");
    await input.press("Enter");
    await expect(kai.page.locator(notes)).toContainText("Ada Test down for that follow-up", { timeout: 12000 });
    await expect(card.locator('[data-meeting-avatar="Piper"]')).toHaveAttribute("data-mood", "talking");
    await page.mouse.move(240, 400);
    await capture(page, "03-live-day");
    await capture(kai.page, "04-live-night");
    await page.waitForTimeout(kokoro ? 3900 : 1700);
    await say("Sage, what did we decide?");
    await expect(page.locator(notes)).toContainText("Kai Test said", { timeout: 12000 });
    if (kokoro) {
      await expect.poll(() => played.length).toBe(3);
      await page.waitForTimeout(5000);
    }
    await card.getByRole("button", { name: "Record", exact: true }).click();
    await card.getByRole("button", { name: "Stop recording" }).click();
    await expect(guest.locator(".huddle-rec")).toHaveCount(0);
    const sessions = async () => (await (await ada.context.request.get(CLIENT + "/api/huddles/" + result.id + "?board=" + id)).json()).sessions;
    await expect.poll(async () => (await sessions())[0].media.length, { timeout: 15000 }).toBe(2);
    await guest.locator(".huddle-leave").click();
    await card.locator(".huddle-leave").click();
    await expect.poll(async () => (await sessions())[0].ended_at).toBeTruthy();
    if (kokoro) {
      const recorded = (await sessions())[0].lines.filter((l: { audio?: boolean }) => l.audio);
      expect(recorded).toHaveLength(3);
      if (film) for (const l of recorded) {
        const clip = await ada.context.request.get(CLIENT + "/api/meeting-voice/" + l.id);
        expect(clip.headers()["content-type"]).toBe("audio/wav");
        writeFileSync(film + "/" + l.at + "-" + l.speaker + ".wav", await clip.body());
      }
    }
    await page.route("**/meetings/" + result.id + "/transcript", route => route.abort("connectionreset"), { times: 1 });
    await page.reload();
    await waitLive(page);
    await expect(page.locator(notes)).toContainText("Kai Test said");
    const sectionClock = page.locator('[data-section-id="' + result.section + '"] .sec-time-head').first();
    await sectionClock.click();
    await page.locator('[data-tl-section="' + result.section + '"] [data-meeting-replay]').click();
    const dialog = page.getByRole("dialog", { name: "Meeting replay" });
    await expect(dialog.locator("[data-rp-video]")).toHaveCount(2);
    await expect(dialog.locator("[data-rp-take]")).toBeVisible();
    const agents = dialog.locator("[data-rp-agent] [data-meeting-avatar]");
    await expect(agents).toHaveCount(0);
    const moved = dialog.locator('[data-rp-portal="Ada Test"][data-mode="pin"] [data-rp-video="Ada Test"]');
    await dialog.locator("[data-rp-line]").filter({ hasText: beforeMove }).click();
    await expect(moved).toBeVisible();
    await expect.poll(() => moved.evaluate((v: HTMLVideoElement) => !v.seeking && v.videoWidth > 0 && v.currentTime > 0)).toBe(true);
    const first = (await moved.boundingBox())!;
    const camera = await moved.elementHandle();
    await dialog.locator("[data-rp-line]").filter({ hasText: afterMove }).click();
    await expect.poll(async () => (await moved.boundingBox())!.y - first.y).toBeGreaterThan(10);
    const time = await moved.evaluate((v: HTMLVideoElement) => v.currentTime);
    await dialog.locator("[data-rp-play]").click();
    await expect.poll(() => moved.evaluate((v: HTMLVideoElement) => !v.paused && v.readyState >= 2 ? v.currentTime : 0)).toBeGreaterThan(time + 0.1);
    await dialog.locator("[data-rp-play]").click();
    await expect(agents).toHaveCount(0);
    await capture(page, "camera-replay");
    await dialog.locator("[data-rp-line]").filter({ hasText: "We decided on the blue finish." }).first().click();
    await expect(moved).toHaveCount(0);
    await expect(dialog.locator('[data-rp-video="Ada Test"]')).toHaveCount(1);
    expect(await camera.evaluate(v => v.isConnected)).toBe(true);
    await expect(agents).toHaveCount(2);
    for (const name of ["Piper", "Sage"]) {
      await expect(dialog.locator('[data-rp-agent="' + name + '"]').locator(face)).toBeVisible({ timeout: 15_000 });
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await sectionClock.click();
    await page.locator("[data-tab-time]").click();
    const replay = page.locator("[data-tl-band] [data-meeting-replay]");
    await expect(replay).toBeVisible();
    await capture(page, "05-history");
    await replay.click();
    const player = page.locator("[data-tl-band] [data-tl-meeting-player]");
    await expect(page.getByRole("dialog", { name: "Meeting replay" })).toHaveCount(0);
    await expect(player.locator("[data-rp-video]")).toHaveCount(2);
    await expect(player.locator("[data-rp-agent]")).toHaveCount(0);
    await player.locator("[data-tl-meeting-grid]").click();
    await expect(player.locator("[data-rp-take]")).toBeVisible();
    await player.locator("[data-rp-play]").click();
    await expect(player.locator("[data-rp-portal]").first()).toBeVisible({ timeout: 12000 });
    await page.locator("[data-tl-band] [data-tl-play]").click();
    await expect(player.locator("[data-rp-play]")).toHaveAccessibleName("Play");
    await player.locator("[data-tl-meeting-grid]").click();
    await player.locator("[data-rp-line]").filter({ hasText: "We decided on the blue finish." }).first().click();
    await expect(player.locator("[data-rp-agent] [data-meeting-avatar]")).toHaveCount(2);
    for (const name of ["Piper", "Sage"]) {
      await expect(player.locator('[data-rp-agent="' + name + '"]').locator(face)).toBeVisible({ timeout: 15_000 });
    }
    await player.locator("[data-rp-play]").click();
    await expect.poll(() => player.locator("[data-rp-video]").evaluateAll((vs: HTMLVideoElement[]) =>
      vs.filter((v) => v.videoWidth && !v.paused && v.currentTime > 0).length)).toBe(2);
    if (kokoro) await expect.poll(() => player.locator("[data-rp-voice]").evaluateAll((as: HTMLAudioElement[]) =>
      as.some((a) => !a.paused && a.currentTime > 0)), { timeout: 16000 }).toBe(true);
    await expect(page.locator("[data-tl-past] .meeting-past").filter({ hasText: "We decided on the blue finish." }).first()).toBeVisible();
    await capture(page, "06-replay");
    if (film) await page.waitForTimeout(5600);
    await page.keyboard.press("Escape");
    await expect(player).toHaveCount(0);
    await expect(replay).toBeVisible();
    await page.locator("[data-tl-band] [data-tl-now]").click();
    await page.locator("[data-tl-band] [data-tl-close]").click();
    await card.getByRole("button", { name: "Play on timeline" }).click();
    await expect(player.locator("[data-rp-play]")).toHaveAccessibleName("Pause");
    await expect(page.locator("[data-replay-here]")).toHaveCount(0);
    await page.locator("[data-tl-band] [data-tl-now]").click();
    await page.locator("[data-tl-band] [data-tl-close]").click();
    await menu.click();
    await card.getByRole("button", { name: "Archive" }).click();
    await expect(card.getByRole("button", { name: "Add clock to section" }).first()).toBeVisible();
    await card.locator("[data-open-meeting-timeline]").first().click();
    await expect(player.locator("[data-rp-play]")).toHaveAccessibleName("Pause");
    await expect(player.locator("[data-rp-video]")).toHaveCount(2);
    await expect(player.locator("[data-rp-transcript]")).toContainText("We decided on the blue finish.");
    await expect(page.locator("dialog.meeting-replay")).toHaveCount(0);
  } catch (err) {
    await capture(page, "error");
    throw err;
  } finally {
    await Promise.all([ada.context.close(), kai.context.close()]);
  }
});

test("the same section link admits invited Grid members, protects the transcript and restricts video playback", async ({ browser }) => {
  const host = await person(browser, "Mina Test", "mina@normal.dev");
  const invited = await person(browser, "Eli Test", "eli@normal.dev");
  const member = await person(browser, "Ren Test", "ren@normal.dev");
  const people = [host, invited, member];
  try {
    const { id } = await (await host.context.request.post(CLIENT + "/api/boards", { data: { name: "Prototype studio" } })).json();
    const base = CLIENT + "/api/boards/" + id;
    const { result } = await (await host.context.request.post(base + "/tools/schedule_meeting", { data: {
      name: "Prototype review", starts_at: new Date(Date.now() + 3600000).toISOString(),
      attendees: ["eli@normal.dev"], request_id: "review-prototype",
    } })).json();
    const link = CLIENT + "/" + new URL(result.link).search + "&rafshim&fakecam";
    const card = (page: Page) => page.locator('[data-obj-id="' + result.id + '"]');
    const panel = card(host.page);
    await host.page.goto(link);
    await waitLive(host.page);
    await panel.getByRole("button", { name: "Meeting actions" }).click();
    await panel.getByRole("button", { name: "Schedule", exact: true }).click();
    await panel.getByRole("button", { name: "Edit meeting" }).click();
    const access = panel.getByRole("switch", { name: "Private meeting" });
    await expect(access).not.toBeChecked();
    await access.check();
    await panel.getByRole("button", { name: "Save meeting" }).click();
    await expect.poll(async () => (await (await host.context.request.get(base + "/meetings/" + result.id)).json()).draft.private).toBe(true);
    await Promise.all(people.map(async ({ page }) => {
      await page.goto(link);
      await waitLive(page);
      await expect(card(page)).toBeInViewport();
    }));
    const locked = card(member.page).locator("[data-huddle-locked]");
    await expect(locked.getByRole("button", { name: "Check again" })).toBeVisible();
    await expect(card(member.page).locator("video")).toHaveCount(0);
    await capture(member.page, "private-door");
    for (const { page } of [host, invited]) {
      await card(page).getByRole("button", { name: /^(Start the huddle|Join)$/ }).click();
    }
    await expect(panel.locator('[data-huddle-tile]:not([data-huddle-tile="self"]) video')).toBeVisible();
    await panel.getByRole("button", { name: "Record", exact: true }).click();
    await panel.getByRole("button", { name: "Record everyone" }).click();
    await expect(card(invited.page).locator(".huddle-rec")).toBeVisible();
    const input = host.page.locator(".meeting-notes input").first();
    await input.fill("Use the second prototype.");
    await input.press("Enter");
    await expect(invited.page.locator(".meeting-notes")).toContainText("Use the second prototype.");
    await expect(member.page.locator("body")).not.toContainText("Use the second prototype.");
    await expect(card(member.page).locator("video")).toHaveCount(0);
    await expect(locked).toBeVisible();
    await panel.getByRole("button", { name: "Record", exact: true }).click();
    await panel.getByRole("button", { name: "Stop recording" }).click();
    const archive = CLIENT + "/api/huddles/" + result.id + "?board=" + id;
    const clips = async () => (await (await invited.context.request.get(archive)).json()).sessions[0].media;
    await expect.poll(async () => (await clips()).length, { timeout: 15000 }).toBe(2);
    for (const clip of await clips()) {
      expect(clip.url).toMatch(/^\/files\/huddles\//);
      expect((await invited.context.request.get(CLIENT + clip.url)).ok()).toBe(true);
      expect([403, 404]).toContain((await member.context.request.get(CLIENT + clip.url)).status());
    }
    expect((await member.context.request.get(archive)).status()).toBe(403);
    expect((await member.context.request.get(base + "/meetings/" + result.id + "/transcript")).status()).toBe(403);
    await card(invited.page).locator(".huddle-leave").click();
    await panel.locator(".huddle-leave").click();
  } finally {
    await Promise.all(people.map(p => p.context.close()));
  }
});
