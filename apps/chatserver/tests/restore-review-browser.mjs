// Two local Rust instances with a shared disposable PostgreSQL database, dev login
// for @normal.dev and a Vite client, as in grid-huddle-browser.mjs.
// The review socket stands in for an already-running host. No models or media.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { WebSocket } from "ws";
import { chromium, expect } from "@playwright/test";

const client = "http://localhost:" + Number(process.env.FOUNDATION_CLIENT_PORT || 26741);
const server = "http://127.0.0.1:" + Number(process.env.CHATFORM_PORT || 26555);
const other = "http://127.0.0.1:" + Number(process.env.CHATFORM_PEER_PORT || 26556);
const evidence = process.env.HUDDLE_EVIDENCE;
const wait = { timeout: 25_000 }; // Today polls every 15 seconds.

async function api(base, path, session, body) {
  const result = await fetch(base + path, {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(15_000),
    headers: { ...(session && { authorization: "Bearer " + session }), ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body),
  });
  assert.equal(result.status, 200, path + " returned " + result.status);
  return result.json();
}

const owner = { email: "ada-" + randomUUID().slice(0, 8) + "@normal.dev", name: "Ada", bearer: true };
async function signIn(base) {
  const config = await api(base, "/auth/config");
  assert.ok(config.devLogin && !config.hosted && config.server === "chatform-rust", "use disposable Rust dev servers only");
  const { session, user } = await api(base, "/auth/dev", undefined, owner);
  assert.ok(user.id && session);
  return { session, id: user.id };
}
const host = await signIn(server);
const desktop = await signIn(other);
assert.ok(host.id === desktop.id && host.session !== desktop.session, "same owner, separate sign-ins");

const name = "Camera review " + randomUUID().slice(0, 6);
const { id: board } = await api(server, "/api/boards", host.session, { name, request_id: randomUUID() });
const names = ["Rowan", "Teal", "Cleo"];
const invites = [];
for (const alias of names) {
  const { seat } = await api(server, "/api/boards/" + board + "/agents", host.session, {
    request_id: randomUUID(), agent: "claude", place: "*", role: "reviewer", alias,
  });
  invites.push({ t: "invite-council", board, council: { seatId: seat.id, place: "*" }, request_id: randomUUID() });
}

const instance = randomUUID();
const sockets = [];
async function connect(base, portal) {
  const path = "/huddle/" + board + "/" + portal + "?send=1&review=1&instance=" + instance;
  const ws = new WebSocket(base.replace(/^http/, "ws") + path, {
    headers: { authorization: "Bearer " + host.session }, handshakeTimeout: 15_000,
  });
  sockets.push(ws);
  const [raw] = await once(ws, "message", { signal: AbortSignal.timeout(15_000) });
  const welcome = JSON.parse(raw);
  assert.equal(welcome.t, "welcome");
  assert.ok(welcome.you && welcome.rotateAfterMs > 0);
  return { ws, id: welcome.you };
}

const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(15_000);
  await page.addInitScript(({ client, other, session }) => {
    if (location.origin !== client) return;
    localStorage.setItem("foundation-server", other);
    localStorage.setItem("foundation-bearer:" + other, session);
    localStorage.setItem("chatform-server", "");
  }, { client, other, session: desktop.session });
  await page.goto(client + "/?board=" + board + "&rafshim#/board");
  await page.waitForFunction(() => window.__foundationBoard?.()?.status === "live");
  await page.locator(".section-card[data-section-id]").first().click({ button: "right" });
  const menu = page.locator(".context-menu");
  await menu.getByRole("tab", { name: /Live/ }).click();
  await menu.getByRole("button", { name: /Huddle/ }).click();
  const card = page.locator(".huddle-body");
  await card.getByRole("button", { name: "Meeting actions" }).click();
  await card.getByRole("button", { name: "Share and schedule" }).click();
  const link = await card.getByLabel("Huddle link").inputValue();
  const portal = new URL(link).pathname.split("/").at(-1);
  assert.match(portal, /^[A-Za-z0-9_-]{1,80}$/);
  await card.getByRole("button", { name: "Back to room" }).click();

  const grid = async () => (await api(other, "/api/grids/active", desktop.session)).grids.find(g => g.board === board);
  const live = async () => {
    const { sessions } = await api(other, "/api/huddles/" + portal + "?board=" + board, desktop.session);
    assert.equal(sessions.length, 1);
    return sessions[0];
  };
  // Only the first of the review host's original invitations has reached the room.
  const first = await connect(server, portal);
  first.ws.send(JSON.stringify(invites[0]));
  await expect.poll(async () => (await grid())?.agents, wait).toBe(1);
  const before = await live();
  assert.ok(before.id && before.started_at);
  assert.equal(before.lines.length, 1);
  assert.equal(before.lines[0].speaker, names[0]);
  const offer = (await grid()).restore;
  assert.ok(offer?.id && !offer.pending);

  const path = "/api/grids/" + board + "/restore-review";
  const requests = [];
  page.on("request", r => {
    if (r.method() === "POST" && r.url() === other + path) requests.push(r.postDataJSON());
  });
  await page.locator(".top-today").first().click();
  const row = page.locator(".today-active-grid").filter({ hasText: name });
  const restore = row.getByRole("button", { name: /Restore Council/i });
  const invite = row.getByRole("button", { name: /Invite again/i });
  const capture = async state => {
    if (!evidence) return;
    await page.mouse.move(10, 10);
    await row.screenshot({ path: evidence + "/restore-" + state + ".png" });
  };
  await expect(row).toContainText("1 agent", wait);
  await expect(restore).toBeVisible(wait);
  await restore.click();
  await expect(invite).toBeVisible();
  const contrast = await invite.evaluate(button => {
    const style = getComputedStyle(button);
    const luminance = rgb => rgb.match(/\d+/g).slice(0, 3).reduce((total, n, i) => {
      const v = Number(n) / 255;
      return total + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    }, 0);
    const a = luminance(style.color), b = luminance(style.backgroundColor);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
  assert.ok(contrast >= 4.5, "Invite again must be readable over Today’s room");
  await capture("confirm");
  await row.getByRole("button", { name: /Cancel/i }).click();
  await expect(invite).toBeHidden();
  await expect(restore).toBeFocused();
  assert.deepEqual(requests, []);
  assert.ok(!(await grid()).restore.pending);
  await restore.click();
  await invite.click();
  await expect(row).toContainText(/Waiting for host/i, wait);
  await expect(row.locator(".today-restore")).toBeDisabled();
  assert.deepEqual(requests, [{ portal, request_id: offer.id }]);
  assert.equal((await grid()).restore.pending, true);
  assert.deepEqual(await live(), before);
  await capture("waiting");

  // Reuse the same binding on the second process. A fresh peer id is the host's
  // cue to resend the original invitations, including the one already confirmed.
  const renewed = await connect(other, portal);
  assert.notEqual(renewed.id, first.id);
  for (const invite of invites) renewed.ws.send(JSON.stringify(invite));
  await expect.poll(async () => (await grid())?.agents, wait).toBe(3);
  const after = await live();
  assert.equal(after.id, before.id);
  assert.equal(after.started_at, before.started_at);
  assert.deepEqual(after.lines[0], before.lines[0]);
  assert.deepEqual(after.lines.map(line => line.speaker), names);
  assert.equal((await grid()).restore, undefined);
  await expect(row).toContainText("3 agents", wait);
  await expect(row.locator(".today-restore")).toHaveCount(0);
  await expect(restore).toHaveCount(0);
  assert.equal(requests.length, 1);
  await capture("ready");
  console.log("Cancel sent nothing. One owner request restored three seats across instances with the same session and three greetings.");
} finally {
  for (const socket of sockets) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ t: "leave" }));
    socket.close();
  }
  await browser.close();
}
