// One disposable Rust dev server and Vite, configured as for grid-history.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import * as Y from "yjs";

const client = "http://localhost:" + Number(process.env.FOUNDATION_CLIENT_PORT || 26741);
const url = new URL(process.env.CHATFORM_TEST_URL || "http://127.0.0.1:" + Number(process.env.CHATFORM_PORT || 26555));
assert.ok(url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname), "Use a local scratch server");
const server = url.origin;
const wait = { timeout: 20_000 };
const tag = randomUUID().slice(0, 8);
const errors = [];

async function api(path, session, body) {
  const response = await fetch(server + path, {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(wait.timeout),
    headers: { ...(session && { authorization: "Bearer " + session }), ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body),
  });
  assert.equal(response.status, 200, path + " returned " + response.status);
  return response.json();
}
const cfg = await api("/auth/config");
assert.ok(cfg.devLogin && !cfg.hosted && cfg.server === "chatform-rust", "Use local Rust with dev login");
const login = name => api("/auth/dev", null, { name, email: name.toLowerCase() + "-" + tag + "@normal.dev", bearer: true });
const ada = await login("Ada");
const { id: board } = await api("/api/boards", ada.session, { name: "Reconnect " + tag, request_id: randomUUID() });

async function open(context, { session, user }) {
  const page = await context.newPage();
  page.setDefaultTimeout(wait.timeout);
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(({ client, server, session }) => {
    if (location.origin !== client) return;
    localStorage.setItem("foundation-server", server);
    localStorage.setItem("foundation-bearer:" + server, session);
    localStorage.setItem("chatform-server", "");
  }, { client, server, session });
  await page.goto(client + "/?board=" + board + "&rafshim#/board");
  await page.waitForFunction(({ board, id }) => {
    const sync = window.__foundationBoard?.();
    return sync?.boardId === board && sync.user.id === id && sync.status === "live" && !sync.pending;
  }, { board, id: user.id });
  return page;
}

function snapshot([note, conflict, removed], doc = window.__foundationBoard().doc) {
  const cards = doc.getMap("objects"), texts = doc.getMap("noteText");
  return {
    epoch: doc.getMap("meta").get("epoch"),
    name: cards.get(note)?.name, width: cards.get(note)?.w, text: texts.get(note)?.toString(),
    title: cards.get(conflict)?.name, removed: !cards.has(removed) && !texts.has(removed),
  };
}

async function exported(ids) {
  const { update } = await api("/api/boards/" + board + "/export", ada.session);
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, Buffer.from(update, "base64"));
    return snapshot(ids, doc);
  } finally {
    doc.destroy();
  }
}

const browser = await chromium.launch();
try {
  const device = await browser.newContext();
  const team = await browser.newContext();
  const a = await open(device, ada);
  const b = await open(team, await login("Kai"));
  const ids = await a.evaluate(() => {
    const section = window.__foundationBoard().doc.getMap("sections").keys().next().value;
    return ["fit", "Decision", "Old sketch"].map(text => window.__foundation.addNote(section, text, { focus: false }).id);
  });
  const base = await a.evaluate(snapshot, ids);
  assert.ok(base.epoch && base.text === "fit" && !base.removed);
  await expect.poll(() => b.evaluate(snapshot, ids), wait).toEqual(base);

  // Chromium can leave an existing socket open after going offline.
  await device.setOffline(true);
  await a.evaluate(() => window.__foundationBoard().ws?.close());
  await a.waitForFunction(() => window.__foundationBoard().status === "offline");
  await a.evaluate(([note, conflict, removed]) => {
    const { doc } = window.__foundationBoard();
    const cards = doc.getMap("objects");
    doc.transact(() => {
      for (const [id, name] of [[note, "Fit check"], [conflict, "My title"], [removed, "My sketch"]])
        cards.set(id, { ...cards.get(id), name });
      doc.getMap("noteText").get(note).insert(0, "Check ");
    });
  }, ids);
  assert.equal(await a.evaluate(() => window.__foundationBoard().pending), true);
  assert.deepEqual(await a.evaluate(snapshot, ids), { ...base, name: "Fit check", title: "My title", text: "Check fit" });
  await b.evaluate(([note, conflict, removed]) => {
    const { doc } = window.__foundationBoard();
    const cards = doc.getMap("objects"), texts = doc.getMap("noteText");
    doc.transact(() => {
      cards.set(note, { ...cards.get(note), w: 713 });
      cards.set(conflict, { ...cards.get(conflict), name: "Team decision" });
      cards.delete(removed);
      texts.delete(removed);
      const text = texts.get(note);
      text.insert(text.length, " today");
    });
  }, ids);
  const remote = { ...base, width: 713, title: "Team decision", removed: true, text: "fit today" };
  await expect.poll(() => exported(ids), wait).toEqual(remote);
  await device.setOffline(false);
  await a.waitForFunction(() => window.__foundationBoard().status === "live" && !window.__foundationBoard().pending);
  const merged = { ...remote, name: "Fit check", text: "Check fit today" };
  for (const p of [a, b]) await expect.poll(() => p.evaluate(snapshot, ids), wait).toEqual(merged);
  assert.deepEqual(await exported(ids), merged);

  // A new account in the second context has no local copy for this Grid.
  await b.close();
  const reader = await open(team, await login("Lin"));
  assert.deepEqual(await reader.evaluate(snapshot, ids), merged);
  if (process.env.GRID_HISTORY_SHOTS) await reader.screenshot({ path: process.env.GRID_HISTORY_SHOTS + "/reconnected.png", animations: "disabled" });
  assert.deepEqual(errors, []);
  console.log("Same epoch, independent fields, conflicting title, deletion and Y.Text converged on both clients, server export and fresh account.");
} finally {
  await browser.close();
}
