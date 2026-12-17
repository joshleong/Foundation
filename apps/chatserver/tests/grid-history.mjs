// Disposable Rust server with CHATFORM_DEV_LOGIN=1, CHATFORM_ALLOWLIST=@normal.dev
// and CHATFORM_CORS_ORIGINS=http://localhost:<FOUNDATION_CLIENT_PORT>. No microphone or models.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { on } from "node:events";
import { setTimeout as pause } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";
import { WebSocket } from "ws";

const client = "http://localhost:" + Number(process.env.FOUNDATION_CLIENT_PORT || 26741);
const url = new URL(process.env.CHATFORM_TEST_URL || "http://127.0.0.1:" + Number(process.env.CHATFORM_PORT || 26555));
assert.ok(url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname), "Use a local scratch server");
const server = url.origin;
const shots = process.env.GRID_HISTORY_SHOTS;
const tag = randomUUID().slice(0, 8);
const portal = "pnl_" + tag;
const errors = [];
const wait = { timeout: 15_000 };

async function api(path, session, body) {
  const res = await fetch(server + path, {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(wait.timeout),
    headers: { ...(session && { authorization: "Bearer " + session }), ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body),
  });
  assert.equal(res.status, 200, path + " returned " + res.status);
  return res.json();
}
const cfg = await api("/auth/config");
assert.ok(cfg.devLogin && !cfg.hosted && cfg.server === "chatform-rust", "Use local Rust with dev login");
const caps = await api("/api/capabilities");
assert.ok(caps.grids === "sync" && caps.timeline && caps.gridHuddleHistory);
const login = async name => (await api("/auth/dev", null, { name, email: name.toLowerCase() + "-" + tag + "@normal.dev", bearer: true })).session;
const ada = await login("Ada");
const { id: board } = await api("/api/boards", ada, { name: "Shroud review " + tag, request_id: randomUUID() });
const events = async () => (await api("/api/boards/" + board + "/timeline", ada)).events;

// A synthetic participant sends two typed lines through the real Huddle socket.
async function saveReview() {
  const ws = new WebSocket(server.replace("http:", "ws:") + "/huddle/" + board + "/" + portal + "?send=1",
    { headers: { authorization: "Bearer " + ada }, handshakeTimeout: wait.timeout });
  let peer;
  const say = text => ws.send(JSON.stringify({ t: "line", source: "typed", text }));
  try {
    for await (const [raw] of on(ws, "message", { signal: AbortSignal.timeout(wait.timeout) })) {
      const event = JSON.parse(raw);
      if (event.t === "welcome") {
        peer = event.you;
        say("Check the shroud clearance.");
      } else if (event.t === "line" && event.line.peerId === peer) {
        if (event.line.text === "Allow 5 mm.") {
          return await api("/api/grids/" + board + "/huddle-history", ada, {
            portal, peer, last: event.line.id, request_id: randomUUID(),
          });
        }
        await pause(1000);
        say("Allow 5 mm.");
      }
    }
  } finally {
    ws.close();
  }
}

const browser = await chromium.launch();
try {
  let note, review;
  for (const theme of ["day", "night"]) {
    const writing = theme === "day";
    const session = writing ? ada : await login("Kai");
    assert.ok(session, "Dev login needs @normal.dev on the allowlist");
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: writing ? "light" : "dark" });
    page.on("pageerror", e => errors.push(e.message));
    page.setDefaultTimeout(wait.timeout);
    await page.addInitScript(({ client, server, session }) => {
      if (location.origin !== client) return;
      localStorage.setItem("foundation-server", server);
      localStorage.setItem("foundation-bearer:" + server, session);
      localStorage.setItem("chatform-server", "");
      localStorage.setItem("foundation-floor", JSON.stringify({ pane: false, tabs: [], tab: null }));
    }, { client, server, session });
    const shot = async (name, target = page) => {
      if (shots) await target.screenshot({ path: shots + "/" + name + "-" + theme + ".png", animations: "disabled", scale: "css" });
    };
    await page.goto(client + "/?rafshim#/design/floor");
    const demo = page.locator("[data-tl-saved-demo]");
    await expect(demo.locator("[data-meeting-replay]")).toBeVisible(wait);
    await shot("design", demo);
    await page.goto(client + "/?board=" + board + "&rafshim#/board");
    await page.waitForFunction(id => window.__foundationBoard?.()?.boardId === id && window.__foundationBoard().status === "live", board);
    if (writing) {
      note = await page.evaluate(portal => {
        const doc = window.__foundationBoard().doc;
        const sectionId = doc.getMap("sections").keys().next().value;
        const note = window.__foundation.addNote(sectionId, "# Fan shroud\n\nClearance **3 mm**", { focus: false });
        doc.getMap("objects").set(portal, { id: portal, kind: "panel", panel: "huddle", name: "Fit review", sectionId,
          x: 0, y: 0, w: 480, h: 360, float: false, bornAt: Date.now(), ports: [] });
        return note.id;
      }, portal);
      await expect.poll(async () => (await events()).some(e => e.object === portal), wait).toBe(true);
      review = await saveReview();
      await page.keyboard.press("h");
      await page.waitForFunction(() => window.__timeline.get("grid")?.historyState === "ok");
      await page.evaluate(() => {
        window.addEventListener("foundation:timeline", () => { window.sawEdit = true; }, { once: true });
      });
      await page.evaluate(note => {
        const doc = window.__foundationBoard().doc;
        const text = doc.getMap("noteText").get(note);
        const at = text.toString().indexOf("3 mm");
        doc.transact(() => { text.delete(at, 1); text.insert(at, "5"); });
      }, note);
      await expect.poll(async () => (await events()).some(e => e.object === note && e.kind === "card.edit"), wait).toBe(true);
    }

    const live = () => page.evaluate(id => window.__foundationBoard().doc.getMap("noteText").get(id)?.toString(), note);
    await expect.poll(live, wait).toContain("5 mm");
    if (writing) {
      await page.waitForFunction(id => window.sawEdit && window.__timeline.get("grid")?.slice?.events.some(
        e => e.object === id && e.kind === "card.edit"), note, wait);
    } else await page.keyboard.press("h");
    const track = page.locator('[data-tl-track="grid"]');
    await expect(track).toBeVisible(wait);
    await page.waitForFunction(() => window.__timeline.get("grid")?.historyState === "ok");
    const call = page.locator('[data-meeting-replay="' + review.id + '"]');
    await expect(call).toBeVisible(wait);
    await expect(page.locator("[data-tl-span]")).toContainText("of history");
    await shot("live");

    const { x, y } = await track.evaluate((el, note) => {
      const edits = window.__timeline.get("grid").slice.events.filter(e => e.object === note);
      const at = (edits.find(e => e.kind === "card.add").at + edits.find(e => e.kind === "card.edit").at) / 2;
      const { tlFrom, tlTo } = el.dataset;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width * (at - tlFrom) / (tlTo - tlFrom), y: r.top + r.height / 2 };
    }, note);
    await page.mouse.move(x - 12, y);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 4 });
    await page.mouse.up();
    await page.mouse.move(5, 5);
    await expect(page.locator("[data-tl-banner]")).toBeVisible();
    await expect(page.locator("[data-tl-past] .note-rendered strong")).toHaveText("3 mm", wait);
    assert.match(await live(), /5 mm/, "Scrubbing must leave the live document untouched");
    await shot("rewound");
    await page.locator("[data-tl-back]").click();
    await expect(page.locator("[data-tl-past]")).toHaveCount(0);
    await call.click();
    await expect(page.locator("[data-tl-meeting-player]")).toContainText("Allow 5 mm.", wait);
    await shot("huddle");
    await page.context().close();
  }
  assert.deepEqual(errors, []);
  console.log("Shared Grid edits, fresh reader, rewind, live document and published Huddle verified in day and night.");
} finally {
  await browser.close();
}
