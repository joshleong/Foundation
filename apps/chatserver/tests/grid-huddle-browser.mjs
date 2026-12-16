// Two Foundation clients on one shared Grid, each talking to a different Rust process.
// Start both servers on the same disposable local Postgres with dev login for @normal.dev,
// and allow the Vite client's origin via CHATFORM_CORS_ORIGINS on both processes.
// CHATFORM_PORT=26555 CHATFORM_PEER_PORT=26556 FOUNDATION_CLIENT_PORT=26741 node apps/chatserver/tests/grid-huddle-browser.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";

const client = "http://localhost:" + Number(process.env.FOUNDATION_CLIENT_PORT || 26741);
const server = "http://127.0.0.1:" + Number(process.env.CHATFORM_PORT || 26555);
const other = "http://127.0.0.1:" + Number(process.env.CHATFORM_PEER_PORT || 26556);
const evidence = process.env.HUDDLE_EVIDENCE;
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

async function signIn(base, name) {
  const config = await api(base, "/auth/config");
  assert.ok(config.devLogin && !config.hosted && config.server === "chatform-rust", "a disposable local Rust server with dev login");
  const { session } = await api(base, "/auth/dev", { name, email: name.toLowerCase() + "-" + randomUUID().slice(0, 8) + "@normal.dev", bearer: true });
  assert.ok(session);
  return { base, name, session };
}

async function open(browser, person, board) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(15_000);
  await page.addInitScript(({ client, base, session }) => {
    if (location.origin !== client) return;
    localStorage.setItem("foundation-server", base);
    localStorage.setItem("foundation-bearer:" + base, session);
    localStorage.setItem("chatform-server", "");
    // Only interrupt the participant's huddle. The Grid and watch-only sockets stay open.
    window.huddleSockets = [];
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args);
        const url = new URL(this.url);
        if (url.pathname.startsWith("/huddle/") && url.searchParams.get("send") === "1") window.huddleSockets.push(this);
      }
    };
  }, { client, ...person });
  page.on("response", (response) => {
    const req = response.request();
    if (req.method() === "POST" && new URL(req.url()).pathname === "/api/ws-ticket" && req.postDataJSON()?.path?.startsWith("/huddle/"))
      console.log(person.name, "huddle ticket", response.status());
  });
  await page.goto(client + "/?board=" + encodeURIComponent(board) + "&rafshim#/board");
  await page.waitForFunction(() => window.__foundationBoard?.()?.status === "live");
  return page;
}

async function playing(page, name) {
  const video = page.locator('[data-huddle-tile="' + name + '"] video');
  await expect.poll(() => video.evaluateAll(vs => vs.some(v => v.videoWidth > 0 && v.currentTime > 1 && v.getVideoPlaybackQuality().totalVideoFrames > 5 &&
    v.srcObject?.getAudioTracks().some(t => t.readyState === "live" && !t.muted))), { ...wait, message: name + " video and audio playing" }).toBe(true);
}

const ada = await signIn(server, "Ada");
const kai = await signIn(other, "Kai");
const { id } = await api(server, "/api/boards", { name: "Huddle " + randomUUID().slice(0, 6), request_id: randomUUID() }, ada.session);
assert.ok((await api(other, "/api/boards", undefined, kai.session)).boards.some(b => b.id === id && b.role === "member"), "the servers share a Grid");

const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
try {
  const [a, b] = await Promise.all([open(browser, ada, id), open(browser, kai, id)]);
  console.log("Both clients synced");
  await a.locator(".section-card[data-section-id]").first().click({ button: "right" });
  const menu = a.locator(".context-menu");
  await menu.getByRole("tab", { name: /Live/ }).click();
  await menu.getByRole("button", { name: /Huddle/ }).click();
  const host = a.locator(".huddle-body");
  const guest = b.locator(".huddle-body");
  for (const card of [host, guest]) await card.getByLabel("Transcription").selectOption("off");
  console.log("Huddle added to Grid and synced");
  await host.getByRole("button", { name: "Start the huddle" }).click();
  await a.mouse.move(320, 175);
  await playing(b, ada.name);
  console.log("Watch-only preview before joining");
  await guest.getByRole("button", { name: "Join", exact: true }).click();
  await b.mouse.move(320, 175);
  const connected = () => Promise.all([playing(a, kai.name), playing(b, ada.name)]);
  await connected();
  console.log("Audio and video both ways");
  if (evidence) await a.screenshot({ path: evidence + "/both.png" });
  await host.getByRole("button", { name: "Move my portal" }).click();
  await a.getByText("Place on grid", { exact: true }).click();
  const portal = b.locator('[data-meeting-portal="peer"]');
  await expect(portal).toHaveAttribute("data-mode", "pin", wait);
  await expect.poll(() => portal.locator("video").evaluate(v => v.videoWidth), wait).toBeGreaterThan(0);
  await a.evaluate(() => {
    window.oldStream = document.querySelector('[data-huddle-tile="Kai"] video').srcObject;
    window.huddleSockets.at(-1).close();
  });
  await a.waitForFunction(() => window.huddleSockets.length > 1 && window.huddleSockets.at(-1).readyState === WebSocket.OPEN);
  await a.waitForFunction(() => {
    const stream = document.querySelector('[data-huddle-tile="Kai"] video')?.srcObject;
    return stream && stream !== window.oldStream;
  });
  await connected();
  console.log("New socket, audio and video both ways after disconnect");
  for (const card of [host, guest]) {
    await card.getByRole("button", { name: "Meeting actions" }).click();
    await card.getByRole("button", { name: /^Notes/ }).click();
  }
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
  await guest.locator(".huddle-leave").click();
  await host.locator(".huddle-leave").click();
  for (const card of [host, guest]) {
    await expect(card.getByRole("button", { name: "Start the huddle" })).toBeVisible(wait);
    await expect(card.locator("video")).toHaveCount(0, wait);
  }
  console.log("Grid cleared after both left");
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
