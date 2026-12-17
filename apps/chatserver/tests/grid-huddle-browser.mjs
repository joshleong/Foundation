// Two Foundation clients on one shared Grid, each talking to a different Rust process.
// Start both servers on the same disposable local Postgres with dev login for @normal.dev,
// and allow the Vite client's origin via CHATFORM_CORS_ORIGINS on both processes.
// CHATFORM_PORT=26555 CHATFORM_PEER_PORT=26556 FOUNDATION_CLIENT_PORT=26741 node apps/chatserver/tests/grid-huddle-browser.mjs
// HUDDLE_SAME_ACCOUNT=1 signs in again after the first device goes live and advances both
// browser clocks past five minutes. Add HUDDLE_REAL_TIME=1 to wait the full five minutes.
// HUDDLE_WHISPER=1 with HUDDLE_COUNCIL=1 speaks the guest’s question through a synthetic mic and local Whisper.
// HUDDLE_COUNCIL=1 also checks local drafting, an open-ended question and literal checklist readback.
// HUDDLE_TODAY=1 tests replay across Grids, after everyone leaves, and after a new call starts.
// HUDDLE_KOKORO=1 also checks live helper invitations, replies and playback through the local voice companion.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";

const client = "http://localhost:" + Number(process.env.FOUNDATION_CLIENT_PORT || 26741);
const server = "http://127.0.0.1:" + Number(process.env.CHATFORM_PORT || 26555);
const other = "http://127.0.0.1:" + Number(process.env.CHATFORM_PEER_PORT || 26556);
const evidence = process.env.HUDDLE_EVIDENCE;
const sameAccount = process.env.HUDDLE_SAME_ACCOUNT === "1";
const realTime = process.env.HUDDLE_REAL_TIME === "1";
const kokoro = process.env.HUDDLE_KOKORO === "1";
const whisper = !sameAccount && process.env.HUDDLE_WHISPER === "1" && process.env.HUDDLE_COUNCIL === "1";
const wait = { timeout: 15_000 };

async function api(base, path, body, session) {
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    headers: { ...(body && { "content-type": "application/json" }), ...(session && { authorization: "Bearer " + session }) },
    body: body && JSON.stringify(body),
  });
  assert.equal(response.status, 200, path + " returned " + response.status);
  return response.json();
}

async function signIn(base, name, email = name.toLowerCase() + "-" + randomUUID().slice(0, 8) + "@normal.dev") {
  const config = await api(base, "/auth/config");
  assert.ok(config.devLogin && !config.hosted && config.server === "chatform-rust", "a disposable local Rust server with dev login");
  const { user, session } = await api(base, "/auth/dev", { name, email, bearer: true });
  assert.ok(session);
  return { base, name, email, session, id: user.id };
}

// Count the full server's background readers before the page even boots.
// Live Grid data, Huddle signaling and ChatForm all remain on the shared server.
const unsupported = [];
const fullOnly = /^\/api\/(?:boards\/[^/]+\/marks|plan(?:\/events|\/grid)?|notes|tables|today|tools\/catalog)$/;

async function open(browser, person, board) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(15_000);
  if (sameAccount && !realTime) await page.clock.install();
  await page.addInitScript(({ client, base, session }) => {
    if (location.origin !== client) return;
    localStorage.setItem("foundation-server", base);
    localStorage.setItem("foundation-bearer:" + base, session);
    localStorage.setItem("chatform-server", "");
    // Only interrupt the participant's huddle. The Grid and watch-only sockets stay open.
    window.huddleSockets = [];
    window.huddleWelcomes = [];
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args);
        const url = new URL(this.url);
        if (!url.pathname.startsWith("/huddle/") || url.searchParams.get("send") !== "1") return;
        window.huddleSockets.push(this);
        this.addEventListener("message", event => {
          const { t, you, rotateAfterMs, leaseAfterMs, resumed } = JSON.parse(event.data);
          if (t === "welcome") window.huddleWelcomes.push({ you, rotateAfterMs, leaseAfterMs, resumed });
          if (t === "lease") window.lastHuddleLease = event.data;
        });
      }
    };
  }, { client, ...person });
  if (kokoro) await page.addInitScript(() => {
    // The companion WAVs play in detached Audio elements. Observe native playback without mocking it.
    window.helperAudio = [];
    window.Audio = class extends Audio {
      constructor(...args) {
        super(...args);
        this.addEventListener("timeupdate", () => {
          if (this.currentSrc.startsWith("blob:") && !this.muted && this.currentTime > 0.2 && !window.helperAudio.includes(this))
            window.helperAudio.push(this);
        });
      }
    };
  });
  page.on("response", (response) => {
    const req = response.request();
    if (req.method() === "POST" && new URL(req.url()).pathname === "/api/ws-ticket" && req.postDataJSON()?.path?.startsWith("/huddle/"))
      console.log(person.name, "huddle ticket", response.status());
  });
  page.on("request", req => {
    const url = new URL(req.url());
    if (req.method() === "GET" && url.origin === person.base && fullOnly.test(url.pathname)) unsupported.push(url.pathname);
  });
  await page.goto(client + "/?board=" + encodeURIComponent(board) + "&rafshim#/board");
  await page.waitForFunction(() => window.__foundationBoard?.()?.status === "live");
  return page;
}

async function playing(page, name) {
  const video = page.locator('[data-huddle-tile="' + name + '"] video, [data-meeting-portal="peer"] video');
  await expect.poll(() => video.evaluateAll(vs => vs.some(v => v.videoWidth > 0 && v.currentTime > 1 && v.getVideoPlaybackQuality().totalVideoFrames > 5 &&
    v.srcObject?.getAudioTracks().some(t => t.readyState === "live" && !t.muted))), { ...wait, message: name + " video and audio playing" }).toBe(true);
}

// A signaling handoff must not replace the WebRTC stream or stop delivering frames.
async function checkHandoff(page, count) {
  await page.waitForFunction(n => window.huddleWelcomes.length >= n, count);
  const [original, latest] = await page.evaluate(() => [window.huddleWelcomes[0], window.huddleWelcomes.at(-1)]);
  assert.ok(original.rotateAfterMs > 0 && original.rotateAfterMs < 300_000, "handoff scheduled before socket expiry");
  assert.equal(latest.resumed, true);
  assert.equal(latest.you, original.you);
  await page.waitForFunction(() => {
    const video = document.querySelector('[data-huddle-tile]:not([data-huddle-tile="self"]) video, [data-meeting-portal="peer"] video');
    return video?.srcObject === window.before.stream && video.currentTime > window.before.time + 1;
  });
}

async function saveMedia(page) {
  await page.evaluate(() => {
    const video = document.querySelector('[data-huddle-tile]:not([data-huddle-tile="self"]) video, [data-meeting-portal="peer"] video');
    window.before = { stream: video.srcObject, time: video.currentTime };
  });
}

// A pin can be behind a different client's side menu. One explicit action
// should reveal that peer locally without replacing its stream or moving the pin.
async function findPeer(a, b, portal) {
  const mine = a.locator('[data-meeting-portal="me"]');
  const original = await mine.boundingBox();
  const room = b.locator(".huddle-body");
  const initial = await room.boundingBox();
  const find = room.getByRole("button", { name: sameAccount ? "Find Ada (other device) on the grid" : "Find Ada on the grid" });
  const stream = await portal.locator("video").evaluateHandle(v => v.srcObject);
  const edge = await b.locator(".side-pane.floor-pane").evaluate(el => el.getBoundingClientRect().right);
  const width = b.viewportSize().width;
  const before = await portal.boundingBox();
  const left = before.x < initial.x;
  await b.mouse.move(1200, 170);
  await b.mouse.wheel(before.x + before.width / 2 - (left ? edge - 8 : width + 8), 0);
  const inside = async () => {
    const r = await portal.boundingBox();
    return r.x >= edge && r.x + r.width <= width;
  };
  await expect.poll(inside, wait).toBe(false);
  await expect(find).toBeInViewport();
  if (sameAccount) await find.press("Space");
  else await find.click();
  await expect(portal).toHaveAttribute("data-found", "");
  await expect.poll(inside, wait).toBe(true);
  await expect.poll(async () => Math.abs((await portal.boundingBox()).x + before.width / 2 - (edge + width) / 2), wait).toBeLessThan(1);
  assert.ok(Math.abs((await room.boundingBox()).width - initial.width) < 1, "viewer kept their zoom");
  assert.ok(await portal.locator("video").evaluate((v, stream) => v.srcObject === stream &&
    [...document.querySelectorAll("video")].filter(el => el.srcObject === stream).length === 1, stream));
  await stream.dispose();
  assert.deepEqual(await mine.boundingBox(), original, "host view stayed put");
  await expect(mine).toHaveAttribute("data-mode", "pin");
  console.log("Found the hidden peer from the seat, one live video and no change to the host view");
}

// A shared Huddle link is stable across sessions. Inspect only synthetic calendar
// drafts. Intercept clipboard and window.open so nothing leaves the test browser.
async function share(page, host, board) {
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async text => { window.copiedLink = text; } } });
    window.open = url => { window.calendarDraft = url; return null; };
  });
  await host.getByRole("button", { name: "Meeting actions" }).click();
  await host.getByRole("button", { name: "Share and schedule" }).click();
  const sheet = host.locator(".meeting-shared");
  await expect(sheet.getByText("Grid members can watch. Editors can join.")).toBeVisible(wait);
  const link = await sheet.getByLabel("Huddle link").inputValue();
  const url = new URL(link);
  assert.equal(url.origin, server);
  assert.ok(link.startsWith(server + "/grid/huddle/" + board + "/"));
  const portal = url.pathname.split("/").at(-1);
  assert.match(portal, /^[A-Za-z0-9_-]{1,80}$/);
  assert.equal(link, server + "/grid/huddle/" + board + "/" + portal);
  await sheet.getByRole("button", { name: "Copy shared meeting link" }).click();
  assert.equal(await page.evaluate(() => window.copiedLink), link);
  const handoff = await browser.newPage();
  await handoff.goto(link);
  await expect(handoff.getByRole("link", { name: "Open in Foundation" })).toHaveAttribute("href", "foundation://huddle/" + board + "/" + portal);
  await handoff.close();
  await sheet.getByRole("button", { name: /Add to calendar/ }).click();
  await sheet.getByLabel("Meeting name").fill("Review the prototype");
  await sheet.getByLabel(/Agenda/).fill("Pick a finish.");
  const guests = sheet.getByLabel(/Guest emails/);
  await guests.fill("unresolved");
  await sheet.getByRole("button", { name: "Review event" }).click();
  await expect(sheet.getByRole("alert")).toContainText("email");
  await expect(sheet.getByRole("alert")).toBeInViewport();
  await guests.fill("kai@example.test, KAI@example.test");
  await sheet.getByRole("button", { name: "Review event" }).click();
  await expect(sheet.locator(".meeting-guests")).toHaveText("kai@example.test");
  await sheet.getByRole("button", { name: "Open in Google Calendar" }).click();
  const google = new URL(await page.evaluate(() => window.calendarDraft));
  assert.equal(google.origin, "https://calendar.google.com");
  assert.equal(google.searchParams.get("text"), "Review the prototype");
  assert.equal(google.searchParams.get("location"), link);
  assert.equal(google.searchParams.get("add"), "kai@example.test");
  assert.ok(google.searchParams.get("details").includes("Pick a finish."));
  const downloading = page.waitForEvent("download");
  await sheet.getByRole("button", { name: "Download .ics" }).click();
  const file = await downloading;
  const { readFile } = await import("node:fs/promises");
  const ics = (await readFile(await file.path(), "utf8")).replaceAll("\r\n ", "");
  assert.ok(ics.includes("URL:" + link + "\r\n"));
  assert.equal(ics.match(/ATTENDEE;/g)?.length, 1);
  await host.getByRole("button", { name: "Back to room" }).click();
  await expect(host.locator('[data-huddle-tile="self"]')).toHaveCount(0);
  console.log("One shared Grid link in clipboard, desktop handoff, Google draft and .ics before joining");
}

async function notes(card) {
  await card.getByRole("button", { name: "Meeting actions" }).click();
  await card.getByRole("button", { name: /^Notes/ }).click();
}

async function helpers(a, host, guest) {
  // Wait for actual voice playback before asking for the next answer.
  let heard = 0;
  const spoken = () => a.waitForFunction(n => window.helperAudio.length >= n, ++heard, { timeout: 75_000 });
  for (const name of ["Sage", "Piper"]) {
    await host.getByRole("button", { name: "Invite an agent" }).click();
    const voice = host.getByLabel("Voice on this device");
    await expect(voice).toBeEnabled(wait);
    if (name === "Sage") await voice.selectOption("kokoro");
    else await expect(voice).toHaveValue("kokoro");
    const picker = host.getByRole("dialog", { name: "Agents in the huddle" });
    await expect(picker).toHaveCSS("opacity", "1", wait);
    await a.mouse.move(320, 175);
    if (evidence && name === "Sage") await a.screenshot({ path: evidence + "/invite.png" });
    await host.getByRole("button", { name: "Invite " + name }).click();
    await expect(picker).toHaveCount(0, wait);
    for (const card of [host, guest]) await expect(card.locator('[data-huddle-agent="' + name + '"]')).toBeVisible(wait);
    await spoken();
    console.log(name, "greeting played");
  }
  if (evidence) await a.screenshot({ path: evidence + "/stage.png" });
  await Promise.all([notes(host), notes(guest)]);
  const input = host.locator(".huddle-say input");
  const decision = "We decided to test Torotron today.";
  const task = "I will check the microphone.";
  const reply = async (text, name, quote, count) => {
    await input.fill(text);
    await input.press("Enter");
    const answers = guest.locator(".huddle-line.is-agent").filter({ hasText: name }).filter({ hasText: quote });
    await expect(answers).toHaveCount(count, wait);
    await spoken();
    console.log(name, "responded to", text);
  };
  await reply(decision, "Sage", "Torotron", 1);
  await reply("Sage, what did we decide?", "Sage", "Torotron", 2);
  await reply(task, "Piper", "microphone", 1);
  console.log("Kokoro played two greetings and three replies");
  if (evidence) await a.screenshot({ path: evidence + "/replies.png" });
  for (const card of [host, guest]) await card.getByRole("button", { name: "Back to room" }).click();
}

// Keep Chromium’s fake camera. Feed only the chosen phrase to the real meeting
// worklet so the test never captures a person's microphone or triggers cloud speech.
async function syntheticMic(page) {
  await page.evaluate(async () => {
    const ctx = new AudioContext();
    await ctx.resume();
    const mic = ctx.createMediaStreamDestination();
    // Keep RTP flowing before the question, below the worklet’s speech threshold.
    const tone = ctx.createOscillator();
    const quiet = ctx.createGain();
    quiet.gain.value = 0.001;
    tone.connect(quiet).connect(mic);
    tone.start();
    const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async options => {
      if (!options.audio) return capture(options);
      const stream = options.video ? await capture({ video: options.video }) : new MediaStream();
      stream.addTrack(mic.stream.getAudioTracks()[0].clone());
      return stream;
    };
    window.sayToMeeting = async text => {
      const response = await fetch("http://127.0.0.1:31441/voice", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Piper", text }), credentials: "omit", redirect: "error",
      });
      if (!response.ok) throw Error("Synthetic microphone audio unavailable");
      const phrase = ctx.createBufferSource();
      phrase.buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      phrase.connect(mic);
      phrase.start();
    };
  });
}

async function localCouncil(page, host, guest, board, session) {
  const name = "Rowan";
  await api(server, "/api/boards/" + board + "/agents", {
    request_id: randomUUID(), agent: "claude", place: "*", role: "reviewer", alias: name,
  }, session);
  await host.getByRole("button", {name:"Invite an agent"}).click();
  const invite = host.getByRole("button", {name:"Invite " + name});
  await expect(invite).toBeEnabled(wait);
  if (evidence) await page.screenshot({path:evidence + "/council.png"});
  await invite.click();
  await expect(guest.locator('[data-huddle-agent="Rowan"]')).toBeVisible(wait);
  await Promise.all([notes(host),notes(guest)]);
  const input = host.locator(".huddle-say input");
  await input.fill("Rowan, create a note with a two point checklist to verify a camera and microphone.");
  await input.press("Enter");
  const rowan = card => card.locator(".huddle-line.is-agent").filter({ has: card.page().locator(".huddle-line-head b", { hasText: name }) });
  const answers = rowan(guest);
  await expect(answers).toHaveCount(2, {timeout:100000});
  await expect(answers.last().getByRole("button", { name: "Show note on Grid" })).toBeVisible(wait);
  const generated = await answers.last().locator("p").innerText();
  assert.ok(generated.length>25 && /camera|mic|audio|video/i.test(generated), "model response addresses the request");
  console.log("Council member replied on both clients", generated.length, "characters");
  if (evidence) await page.screenshot({path:evidence+"/model.png"});
  await input.fill("Rowan, create a checklist for checking two different camera angles before a call.");
  await input.press("Enter");
  await expect(answers).toHaveCount(3, {timeout:100000});
  await expect(answers.last().getByRole("button", { name: "Show table on Grid" })).toBeVisible(wait);
  if (evidence) await page.screenshot({path:evidence+"/checklist.png"});
  let ask = "Rowan, what is the first task on the current checklist?";
  let followUp;
  if (!sameAccount) {
    // Edit B1 from the other participant's workbook. The two clients use different Rust servers.
    const task = "Inspect the violet camera mount before the call.";
    const participant = guest.page();
    const table = await participant.waitForFunction(() =>
      Object.values(window.__foundation.getState().tables).find(t => t.name === "Rowan · Checklist")?.id);
    const id = await table.jsonValue();
    await participant.evaluate(({ id, task }) => window.__foundation.workbook.setCell(id, 1, 0, task), { id, task });
    await page.waitForFunction(({ id, task }) =>
      window.__foundation.workbook.getCell(id, 1, 0)?.raw === task, { id, task });

    // Observe the actual local turn on the inviting device. Neither the question nor the
    // original spoken checklist can supply the new words.
    const guestInput = guest.getByLabel("Transcript note");
    const review = "Rowan, what should we check about the first task on the current checklist?";
    await guestInput.fill(review);
    const [response] = await Promise.all([
      page.waitForResponse(res => res.url() === "http://127.0.0.1:31442/turn" &&
        res.request().method() === "POST" && res.request().postDataJSON()?.request === review, { timeout: 100000 }),
      guestInput.press("Enter"),
    ]);
    assert.ok(response.ok());
    const turn = response.request().postDataJSON();
    assert.equal(turn.name, name);
    assert.ok(turn.section.includes(task), "the local Council sees the participant’s latest checklist edit");
    assert.doesNotMatch(turn.request + turn.history, /violet/i);
    const advice = (await response.json()).text.trim();
    assert.ok(advice);
    await expect(answers).toHaveCount(4, wait);
    await expect(answers.last().locator("p")).toHaveText(advice, wait);

    // Ask for the value itself. Even a relevant model answer may invent details.
    const turns = [];
    page.on("request", req => {
      if (req.url() === "http://127.0.0.1:31442/turn" && req.method() === "POST" && !req.postDataJSON()?.probe)
        turns.push(req.postDataJSON().request);
    });
    followUp = "Task 1 on Rowan · Checklist is unchecked. It reads “" + task + "”";
    const voiced = kokoro && page.waitForResponse(res => res.url() === "http://127.0.0.1:31441/voice" &&
      res.request().method() === "POST" && res.request().postDataJSON()?.text === followUp, { timeout: 90_000 });
    if (whisper) {
      const [transcript] = await Promise.all([
        participant.waitForResponse(res => res.url() === "http://127.0.0.1:31441/speech" &&
          res.request().method() === "POST", { timeout: 60_000 }),
        participant.evaluate(text => window.sayToMeeting(text), ask),
      ]);
      const { text } = await transcript.json();
      console.log("Local Whisper heard", text);
      assert.match(text, /^Rowan\b.*first task.*checklist/i);
      ask = text;
      await expect(host.locator(".huddle-lines")).toContainText(text, wait);
    } else {
      await guestInput.fill(ask);
      await guestInput.press("Enter");
    }
    for (const card of [host, guest]) {
      await expect(rowan(card)).toHaveCount(5, wait);
      await expect(rowan(card).last().locator("p")).toHaveText(followUp, wait);
      await expect(rowan(card).last().locator(".huddle-work")).toHaveCount(0);
    }
    assert.deepEqual(turns, [], "the readback did not ask the model to rewrite the task");
    if (voiced) assert.ok((await voiced).ok(), "Kokoro voiced the exact live row");
    if (evidence) await participant.screenshot({ path: evidence + "/checklist-follow-up.png" });
    console.log("The model received the edit for analysis. Both clients received the exact task and checkbox on request.");
  }
  for (const card of [host,guest]) await card.getByRole("button",{name:"Back to room"}).click();
  await host.getByRole("button", {name:"Meeting actions"}).click();
  await host.getByRole("button", {name:"Save to timeline"}).click();
  const read = () => api(server,"/api/grids/"+board+"/huddle-history",undefined,session);
  await expect.poll(async () => (await read()).sessions.length, wait).toBe(1);
  const { lines } = (await read()).sessions[0];
  const reply = lines.find(l=>l.replyTo || l.cardId);
  assert.ok(reply?.cardId, "the note is saved with the answer");
  const ids = lines.map(l => l.cardId).filter(Boolean);
  assert.deepEqual(ids.map(id => id.split("_")[0]), ["note", "tbl"]);
  if (followUp) {
    assert.ok(!lines.some(l => l.text === ask), "the host's save excludes the guest's question");
    assert.equal(lines.at(-1).speaker, name);
    assert.equal(lines.at(-1).text, followUp);
  }
  console.log("Council answers created a note and an editable table and reached Grid history");
}

async function leave(...cards) {
  for (const card of cards) await card.locator(".huddle-leave").click();
  for (const card of cards) {
    await expect(card.getByRole("button", { name: "Start the huddle" })).toBeVisible(wait);
    await expect(card.locator("video")).toHaveCount(0, wait);
  }
  console.log("Grid cleared after everyone left");
}

async function todayReview(host, guest, person, board) {
  // With no model, two greetings put the last line exactly at the end of the review.
  if (!kokoro && process.env.HUDDLE_COUNCIL !== "1") {
    for (const name of ["Sage", "Piper"]) {
      await host.getByRole("button", { name: "Invite an agent" }).click();
      await host.getByRole("button", { name: "Invite " + name }).click();
      await expect(host.locator('[data-huddle-agent="' + name + '"]')).toBeVisible(wait);
      await expect(host.getByRole("dialog", { name: "Agents in the huddle" })).toHaveCount(0);
    }
  }
  const save = async () => {
    await host.getByRole("button", { name: "Meeting actions" }).click();
    await host.getByRole("button", { name: "Save to timeline" }).click();
  };
  if (process.env.HUDDLE_COUNCIL !== "1") await save();
  const snapshot = async () => (await api(person.base, "/api/grids/active", undefined, person.session)).grids.find(g => g.board === board);
  const history = async () => (await api(person.base, "/api/grids/" + board + "/huddle-history", undefined, person.session)).sessions;
  await expect.poll(async () => (await snapshot())?.review?.replies, wait).toBeGreaterThan(0);
  const grid = await snapshot();
  const saved = (await history()).find(s => s.id === grid.review.id);
  assert.equal(saved.lines.at(-1).source, "agent");
  assert.equal(saved.huddle_id, grid.portal);
  assert.equal(grid.review.cards, new Set(saved.lines.map(l => l.cardId).filter(Boolean)).size);
  const viewer = await open(browser, person, "company");
  let reads = 0;
  viewer.on("request", req => { if (new URL(req.url()).pathname.endsWith("/huddle-history")) reads++; });
  const spoken = [];
  if (kokoro) await viewer.route("http://127.0.0.1:31441/voice", async route => {
    // The first local voice check can complete after the saved exchange has reached its last line.
    const body = route.request().postDataJSON();
    if (body?.probe) await pause(650);
    else if (body?.name) spoken.push(body);
    await route.continue();
  });
  const panel = viewer.getByRole("region", { name: "Active Grids" });
  const row = panel.locator(".today-active-grid").filter({ hasText: grid.name });
  const latest = row.getByRole("button", { name: /Replay the latest exchange/ });
  const earlier = row.getByRole("button", { name: /Replay earlier call/ });
  const band = viewer.locator("[data-tl-band]");
  const player = band.locator("[data-tl-meeting-player]");
  const replay = async (review, session, { previous = false, card, capture } = {}) => {
    const last = session.lines.at(-1);
    const play = previous ? earlier : latest;
    await viewer.locator(".top-today").first().click();
    await expect(play).toBeVisible(wait);
    await expect(previous ? latest : earlier).toHaveCount(0);
    if (previous) await expect(play).toContainText("Replay earlier call");
    if (review.replies) await expect(play).toContainText(review.replies + (review.replies === 1 ? " reply" : " replies"));
    await expect(row).not.toContainText(last.text);
    if (review.cards) await expect(play).toContainText(review.cards + " card");
    if (capture && evidence) await panel.screenshot({ path: evidence + "/" + capture + ".png" });
    const before = reads;
    const heard = kokoro && await viewer.evaluate(() => window.helperAudio.length);
    await play.focus();
    await viewer.keyboard.press("Enter");
    await expect(player).toHaveAttribute("data-tl-meeting-player", session.id, wait);
    await expect(player.locator("[data-rp-line]")).toHaveCount(session.lines.length, wait);
    assert.equal(reads, before + 1);
    await expect(viewer.locator('[data-huddle-tile="self"]')).toHaveCount(0);
    await expect(host.locator('[data-huddle-tile="self"]')).toBeVisible(wait);
    if (kokoro && last.source === "agent") {
      await viewer.waitForFunction(n => window.helperAudio.length > n, heard, { timeout: 45000 });
      assert.equal(spoken.at(-1).name, last.speaker, "local speech starts at the saved exchange");
      if (last.text.startsWith("Task 1 on Rowan")) assert.equal(spoken.at(-1).text, last.text);
    }
    await expect(player.locator(".rp-line.is-now")).toHaveAttribute("data-rp-line", last.id, wait);
    if (capture && evidence) {
      await viewer.mouse.move(360, 220);
      await band.screenshot({ path: evidence + "/" + capture + "-replay.png" });
    }
    if (card && review.cards) {
      const target = session.lines.find(l => l.cardId?.startsWith(card + "_")).cardId;
      await player.getByRole("button", { name: card === "note" ? "Show note on Grid" : "Show table on Grid" }).click();
      // Framing a card keeps focus on the timeline. It must not select the card for editing.
      await viewer.waitForFunction(id => window.__foundation.getState().snapRequest?.id === id, target);
      const slot = viewer.locator('[data-obj-id="' + target + '"]').first();
      await expect(slot).toBeInViewport({ ...wait, ratio: 0.8 });
      await expect(player).toBeVisible(wait);
      if (evidence) {
        await viewer.mouse.move(360, 220);
        await pause(700); // include the settled Grid and timeline together
        await viewer.screenshot({ path: evidence + "/follow-" + card + ".png" });
      }
    }
    await player.locator("[data-tl-meeting-close]").click();
    await band.locator("[data-tl-close]").click();
  };
  await replay(grid.review, saved, { card: "tbl", capture: "today" });
  await replay(grid.review, saved, { card: "note" });
  console.log("Cross-Grid and same Grid replay", grid.review.replies, "agent lines,", grid.review.cards, "cards");

  await leave(guest, host);
  await expect.poll(snapshot, wait).toBeUndefined();

  // A closed Huddle has no active row. The picker reads only the Grid list.
  const browse = async (denied = false) => {
    await viewer.locator(".top-today").first().click();
    const picker = viewer.getByRole("region", { name: "Saved Huddles", exact: true });
    await expect(picker).toBeVisible(wait);
    await expect(row).toHaveCount(0);
    const toggle = picker.getByRole("button", { name: "Saved Huddles" });
    const destination = picker.getByRole("button", { name: grid.name, exact: true });
    const before = reads;
    await toggle.focus();
    await viewer.keyboard.press("Enter");
    await expect(destination).toBeVisible(wait);
    const search = picker.getByRole("searchbox");
    if (await search.count()) {
      await search.fill("No such test Grid");
      await expect(destination).toHaveCount(0);
      await search.fill(grid.name);
    }
    assert.equal(reads, before);
    await expect(picker).not.toContainText(saved.lines.at(-1).text);
    await destination.focus();
    await viewer.keyboard.press("Enter");
    if (denied) await expect(band.locator("[data-tl-why]")).toBeVisible(wait);
    else await expect(band).toHaveAttribute("data-saved-huddles", "true", wait);
    await expect(player).toHaveCount(0);
    await expect(viewer.locator('[data-huddle-tile="self"]')).toHaveCount(0);
    assert.equal(reads, before + 1);
    assert.equal(new URL(viewer.url()).searchParams.get("board"), board);
  };
  await viewer.goto(client + "/?board=company&rafshim#/board");
  await viewer.waitForFunction(() => window.__foundationBoard?.()?.status === "live");
  await browse();
  await expect(band.locator("[data-meeting-replay]")).toHaveCount(1);
  if (grid.review.cards) await expect(band.locator("[data-meeting-replay]")).toContainText(grid.review.cards + " card");
  await band.locator("[data-tl-play]").click();
  await expect(player).toHaveAttribute("data-tl-meeting-player", saved.id, wait);
  await expect(player.locator("[data-rp-line]")).toHaveCount(saved.lines.length, wait);
  await player.locator("[data-tl-meeting-close]").click();
  await band.locator("[data-tl-close]").click();
  console.log("After everyone left, Today opened the Grid archive and Play loaded the saved transcript");

  await host.getByRole("button", { name: "Previous huddles" }).click();
  const past = host.locator(".meeting-saved");
  await expect(past).toHaveCount(1, wait);
  await expect(past).toContainText(saved.lines.at(-1).text);
  await past.getByRole("button", { name: "Open on timeline" }).click();
  const localPlayer = host.page().locator("[data-tl-meeting-player]");
  await expect(localPlayer).toHaveAttribute("data-tl-meeting-player", saved.id, wait);
  await expect(localPlayer.locator("[data-rp-play]")).toHaveAccessibleName("Play");
  await localPlayer.locator("[data-tl-meeting-close]").click();
  await host.page().locator("[data-tl-close]").click();
  await host.getByRole("button", { name: "Back to room" }).click();
  await host.getByRole("button", { name: "Start with agents" }).click();
  const seats = host.getByRole("dialog", { name: "Agents in the huddle" });
  await expect(seats).toBeVisible(wait);
  const tray = host.page().locator("[data-huddle-tray]");
  for (const device of ["mic", "cam"]) await expect(tray.locator('[data-huddle-device="' + device + '"]')).toHaveAttribute("aria-pressed", "false");
  await host.page().keyboard.press("Escape");
  await expect(seats).toHaveCount(0);
  console.log("Past Huddle on the card opened paused. Start with agents opened seats without camera or microphone.");
  await expect.poll(async () => (await snapshot())?.previousReview?.id, wait).toBe(saved.id);
  const restarted = await snapshot();
  assert.equal(restarted.portal, grid.portal);
  assert.equal(restarted.review, undefined);
  assert.deepEqual(restarted.previousReview, grid.review);
  await replay(restarted.previousReview, saved, { previous: true, capture: "today-earlier" });
  console.log("Earlier call replay after the same Huddle restarted");

  await notes(host);
  const line = "First note in the new call.";
  const input = host.locator(".huddle-say input");
  await input.fill(line);
  await input.press("Enter");
  await expect(host.locator(".huddle-lines")).toContainText(line, wait);
  await host.getByRole("button", { name: "Back to room" }).click();
  await save();
  await expect.poll(async () => (await snapshot())?.review?.replies, wait).toBe(0);
  const current = await snapshot();
  assert.equal(current.previousReview, undefined);
  assert.notEqual(current.review.id, saved.id);
  const sessions = await history();
  assert.ok(sessions.some(s => s.id === saved.id));
  const fresh = sessions.find(s => s.id === current.review.id);
  assert.deepEqual(fresh.lines.map(l => l.text), [line]);
  await replay(current.review, fresh);
  console.log("New save replaced the earlier shortcut and kept both calls on the timeline");
  await leave(host);
  await expect.poll(snapshot, wait).toBeUndefined();
  await browse();
  await expect(band.locator("[data-meeting-replay]")).toHaveCount(2);
  if (evidence) await band.screenshot({ path: evidence + "/saved-calls.png" });
  await band.locator('[data-meeting-replay="' + fresh.id + '"]').click();
  await expect(player).toHaveAttribute("data-tl-meeting-player", fresh.id, wait);
  const heard = kokoro && await viewer.evaluate(() => window.helperAudio.length);
  await band.locator("[data-tl-replay]").click();
  await expect(player).toHaveAttribute("data-tl-meeting-player", saved.id, wait);
  await expect(player.locator("[data-rp-line]")).toHaveCount(saved.lines.length, wait);
  if (kokoro) {
    await viewer.waitForFunction(n => window.helperAudio.length > n, heard, { timeout: 45_000 });
    assert.equal(spoken.at(-1).name, saved.lines.find(line => line.source === "agent").speaker);
  }
  await band.locator("[data-tl-replay]").click();
  await expect(player).toHaveCount(1);
  await player.locator("[data-tl-meeting-close]").click();
  await band.locator("[data-tl-now]").click();
  await band.locator("[data-tl-track]").press("Space");
  await expect(player).toHaveAttribute("data-tl-meeting-player", saved.id, wait);
  await expect(viewer.locator('[data-huddle-tile="self"]')).toHaveCount(0);
  console.log("Replay from start and keyboard Play opened the first of two saved calls");

  // Fill the local browser fixture to the server's 30-save limit. No new meetings or writes.
  await player.locator("[data-tl-meeting-close]").click();
  await band.locator("[data-tl-close]").click();
  const path = "**/api/grids/" + board + "/huddle-history";
  const now = Date.now();
  const many = Array.from({ length: 30 }, (_, i) => {
    const at = now - (i + 1) * 3_600_000;
    return { ...fresh, id: "review-" + i, started_at: at, ended_at: at + 60_000, lines: [{ ...fresh.lines[0], at }] };
  });
  await viewer.route(path, route => route.fulfill({ json: { sessions: many, now } }));
  await browse();
  // A range change refetches the selected session. A paused player must stay paused.
  await band.locator("[data-tl-replay]").click();
  await expect(player.locator("[data-rp-play]")).toHaveAccessibleName("Pause");
  await player.locator("[data-rp-play]").click();
  await expect(player.locator("[data-rp-play]")).toHaveAccessibleName("Play");
  many[29].name = "Updated call name";
  await band.locator('[data-tl-range="all"]').click();
  await expect(player).toContainText("Updated call name", wait);
  await expect(player.locator("[data-rp-play]")).toHaveAccessibleName("Play");
  await player.locator("[data-tl-meeting-close]").click();
  await band.evaluate(el => { el.style.width = "368px"; });
  const rows = band.locator("[data-meeting-replay]");
  await expect(rows).toHaveCount(30);
  await rows.first().click();
  await expect(player).toHaveAttribute("data-tl-meeting-player", "review-29", wait);
  await player.locator("[data-tl-meeting-close]").click();
  await rows.last().click();
  await expect(player).toHaveAttribute("data-tl-meeting-player", "review-0", wait);
  await band.locator("[data-tl-close]").click();
  await viewer.unroute(path);

  // The Grid may have no saves.
  await viewer.route(path, route => route.fulfill({ json: { sessions: [], now } }));
  await browse();
  await expect(band.locator("[data-tl-play]")).toBeDisabled();
  await expect(band.locator("[data-tl-replay]")).toBeDisabled();
  await expect(rows).toHaveCount(0);
  await band.locator("[data-tl-close]").click();
  await viewer.unroute(path);
  // The Grid list can go stale between opening the picker and reading its timeline.
  await viewer.route(path, route => route.fulfill({ status: 403, json: { error: "No access" } }));
  await browse(true);
  await expect(rows).toHaveCount(0);
  await expect(band.locator("[data-tl-play]")).toBeDisabled();
  await expect(band.locator("[data-tl-replay]")).toBeDisabled();
  assert.equal(await viewer.evaluate(() => window.huddleSockets.length), 0);
  console.log("A narrow timeline reached both ends of 30 saves. Empty and denied history disabled playback");
  await viewer.close();
}

const ada = await signIn(server, "Ada");
const kai = sameAccount ? null : await signIn(other, "Kai");
const { id } = await api(server, "/api/boards", { name: "Huddle " + randomUUID().slice(0, 6), request_id: randomUUID() }, ada.session);
if (kai) assert.ok((await api(other, "/api/boards", undefined, kai.session)).boards.some(b => b.id === id && b.role === "member"), "the servers share a Grid");

const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
try {
  const [a, existing] = await Promise.all([open(browser, ada, id), kai && open(browser, kai, id)]);
  await a.locator(".section-card[data-section-id]").first().click({ button: "right" });
  const menu = a.locator(".context-menu");
  await menu.getByRole("tab", { name: /Live/ }).click();
  await menu.getByRole("button", { name: /Huddle/ }).click();
  const host = a.locator(".huddle-body");
  await share(a, host, id);
  await host.getByLabel("Transcription").selectOption("off");
  if (existing) await expect(existing.locator(".huddle-body")).toBeVisible(wait);
  if (sameAccount) await host.getByRole("button", { name: "Camera on", exact: true }).click();
  await host.getByRole("button", { name: "Start the huddle" }).click();
  await a.mouse.move(320, 175);
  await a.waitForFunction(() => window.huddleWelcomes.length === 1);
  const second = kai ?? await signIn(other, ada.name, ada.email);
  assert.equal(second.id === ada.id, sameAccount, "expected account");
  assert.ok(second.session !== ada.session, "separate device sessions");
  const b = existing ?? await open(browser, second, id);
  const guest = b.locator(".huddle-body");
  if (whisper) await syntheticMic(b);
  await guest.getByLabel("Transcription").selectOption(whisper ? "whisper" : "off");
  if (sameAccount) {
    const preview = guest.locator('[data-huddle-tile="Ada"]');
    await expect(preview).toBeVisible(wait);
    await expect(preview.locator("video")).toHaveCount(0);
    await host.getByRole("button", { name: "Camera on", exact: true }).click();
  }
  await playing(b, ada.name);
  await expect(guest.locator('[data-huddle-tile="self"]')).toHaveCount(0);
  await expect(host.locator('[data-huddle-tile="self"] video')).toBeVisible();
  if (sameAccount) {
    const { x, y, width } = await guest.boundingBox();
    await b.mouse.move(x - 16, y + 30);
    await b.mouse.wheel(0, 240);
    await expect.poll(async () => (await guest.boundingBox())?.width, wait).toBeLessThan(width * 0.9);
    await playing(b, ada.name);
    console.log("Second sign-in under the same account, live zoomed-out preview");
    if (evidence) await b.screenshot({ path: evidence + "/watch.png" });
  }
  console.log("Watch-only preview before joining");
  await guest.getByRole("button", { name: "Join", exact: true }).click();
  await b.mouse.move(320, 175);
  const connected = () => Promise.all([playing(a, second.name), playing(b, ada.name)]);
  await connected();
  const [firstPeer, secondPeer] = await Promise.all([a, b].map(p => p.evaluate(() => window.huddleWelcomes[0].you)));
  assert.notEqual(firstPeer, secondPeer, "each client has a distinct seat");
  for (const card of [host, guest]) await expect(card.locator(".huddle-status")).toContainText("Live · 2", wait);
  const tools = a.locator(".tool-dock");
  await expect(tools.locator(".huddle-faces .huddle-portrait")).toHaveCount(2, wait);
  await expect.poll(() => tools.evaluate(dock => {
    const rect = el => el.getBoundingClientRect();
    const pill = rect(dock.querySelector(".tool-pill"));
    const buttons = [...dock.querySelectorAll(".huddle-tray-device,.huddle-leave")].map(rect);
    const centers = buttons.map(b => b.x + b.width / 2);
    return buttons.length === 5 && buttons[0].x > pill.right
      && buttons.every(b => Math.abs(b.y + b.height / 2 - pill.y - pill.height / 2) < 1)
      && centers.slice(1).every((x, i) => Math.abs(x - centers[i] - (centers[1] - centers[0])) < 1)
      && buttons.at(-1).right <= rect(dock).right;
  }), wait).toBe(true);
  const remoteAudio = a.locator("[data-huddle-audio]");
  await expect(remoteAudio).toHaveJSProperty("muted", sameAccount, wait);
  if (sameAccount) {
    for (const card of [host, guest]) await expect(card.getByText("Ada (other device)", { exact: true })).toBeVisible(wait);
    await a.getByRole("button", { name: "Invite people", exact: true }).click();
    const listen = a.getByRole("button", { name: "Hear my other device" });
    await listen.click();
    await expect(remoteAudio).toHaveJSProperty("muted", false);
    await listen.click();
    await expect(remoteAudio).toHaveJSProperty("muted", true);
    await a.keyboard.press("Escape");
    console.log("Other-device audio muted by default, Listen toggles it");
  }
  await a.mouse.move(320, 175);
  console.log("Audio and video both ways");
  if (evidence) await a.screenshot({ path: evidence + "/both.png" });
  await host.getByRole("button", { name: "Camera off", exact: true }).click();
  await expect(guest.locator('[data-huddle-tile]:not([data-huddle-tile="self"]) video')).toHaveCount(0, wait);
  await host.getByRole("button", { name: "Camera on", exact: true }).click();
  await connected();
  console.log("Camera off and back on");
  await host.getByRole("button", { name: "Move my portal" }).click();
  await a.getByText("Place on grid", { exact: true }).click();
  const portal = b.locator('[data-meeting-portal="peer"]');
  await expect(portal).toHaveAttribute("data-mode", "pin", wait);
  await expect.poll(() => portal.locator("video").evaluate(v => v.videoWidth), wait).toBeGreaterThan(0);
  for (const [page, seat] of [[a, "self"], [b, ada.name]]) {
    const tile = page.locator('[data-huddle-tile="' + seat + '"]');
    await expect(tile.locator(".meeting-silhouette")).toBeVisible(wait);
    await expect(tile.locator("video")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => {
      const stream = document.querySelector("[data-meeting-portal] video")?.srcObject;
      return stream && [...document.querySelectorAll("video")].filter(v => v.srcObject === stream).length;
    }), wait).toBe(1);
  }
  await findPeer(a, b, portal);
  await Promise.all([a, b].map(saveMedia));
  let handoffs = 0;
  if (sameAccount) {
    // Observe a real post-commit lease from each Rust process first.
    for (const page of [a, b]) {
      assert.equal(await page.evaluate(() => window.huddleWelcomes[0].leaseAfterMs), 45000);
      await page.waitForFunction(() => window.lastHuddleLease, undefined, { timeout: 35_000 });
    }
    if (realTime) await pause(305_000);
    else {
      // Advance only the browsers. Both transports remain open and stop receiving
      // confirmations for 46 simulated seconds, well before the regular 235s rotation.
      await Promise.all([a, b].map(p => p.clock.fastForward(46_000)));
      await Promise.all([a, b].map(p => checkHandoff(p, 2)));
      await connected();
      handoffs++;
      console.log("Missed lease on open sockets, same peer IDs and media after early renewal");
      await Promise.all([a, b].map(saveMedia));
      // Replay the observed confirmations at their real cadence on the fast clock
      // to exercise normal rotation independently of the silent-socket recovery.
      for (let tick = 1; tick <= 10; tick++) {
        await Promise.all([a, b].map(async p => {
          await p.clock.fastForward(25_000);
          if (tick < 10) await p.evaluate(() => {
            window.huddleSockets.at(-1).dispatchEvent(new MessageEvent("message", { data: window.lastHuddleLease }));
          });
        }));
      }
    }
    await Promise.all([a, b].map(p => checkHandoff(p, 2 + handoffs)));
    handoffs++;
    await connected();
    console.log("Same peer IDs and continuous media after five minutes", realTime ? "(wall time)" : "(browser clocks)");
    await saveMedia(a);
  }
  await a.evaluate(() => window.huddleSockets.at(-1).close());
  await checkHandoff(a, 2 + handoffs);
  await connected();
  await expect(remoteAudio).toHaveJSProperty("muted", sameAccount);
  console.log("New socket, same video and audio after disconnect");
  await Promise.all([notes(host), notes(guest)]);
  const note = "Both cameras are live.";
  const field = host.locator(".huddle-say input");
  await field.fill(note);
  await field.press("Enter");
  await a.mouse.move(320, 175);
  await expect(guest.locator(".huddle-lines")).toContainText(note, wait);
  console.log("Live notes reached the other client");
  if (evidence) await b.screenshot({ path: evidence + "/notes.png" });
  for (const card of [host, guest]) await card.getByRole("button", { name: "Back to room" }).click();
  await expect(portal).toHaveAttribute("data-mode", "pin", wait);
  await expect.poll(() => portal.locator("video").evaluate(v => v.currentTime), wait).toBeGreaterThan(1);
  await connected();
  console.log("Remote portal restored on Grid");
  if (evidence) await b.screenshot({ path: evidence + "/portal.png" });
  if (kokoro) await helpers(a, host, guest);
  if (process.env.HUDDLE_COUNCIL === "1") await localCouncil(a, host, guest, id, ada.session);
  if (process.env.HUDDLE_TODAY === "1") await todayReview(host, guest, second, id);
  else await leave(guest, host);
  assert.deepEqual(unsupported, [], "shared Grids must not poll full-server endpoints");
  console.log("No background reads of the Plan, trail marks, note or table indexes, Today or Vision tools");
} catch (error) {
  for (const [i, ctx] of browser.contexts().entries()) {
    const page = ctx.pages()[0];
    if (!page) continue;
    console.log(i, "huddle state", await page.locator(".huddle-body").allInnerTexts());
    if (evidence) await page.screenshot({ path: evidence + "/failure-" + i + ".png" });
  }
  throw error;
} finally {
  await browser.close();
}
