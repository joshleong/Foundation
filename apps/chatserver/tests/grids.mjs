// Grids on the Rust server with the app's own libraries (yjs, y-protocols), as apps/client/src/sync/board.ts uses them.
// Start a disposable local server with dev login and @normal.dev on its allowlist (README, "Run it here"), then
// `node apps/chatserver/tests/grids.mjs`. All requests stay on loopback. tests/grids.rs holds the rules (viewers,
// epochs, tickets, bringing a grid in); this proves the JavaScript client and the Rust server agree on the wire.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as awarenessProtocol from "y-protocols/awareness";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";

const base = "http://127.0.0.1:" + Number(process.env.CHATFORM_PORT || 26555);
const board = process.env.GRID || null;
const MSG_SYNC = 0;
const MSG_AWARENESS = 1;

async function request(who, path, body) {
  const response = await fetch(base + path, {
    redirect: "error",
    method: body ? "POST" : "GET",
    headers: { ...(body && { "content-type": "application/json" }), ...(who && { authorization: "Bearer " + who.session }) },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, data: await response.json().catch(() => null) };
}
async function ok(who, path, body) {
  const r = await request(who, path, body);
  assert.equal(r.status, 200, path + " returned " + r.status);
  return r.data;
}
const signIn = (email, name) => ok(null, "/auth/dev", { email, name, bearer: true });

/** one window on a grid: a Y.Doc kept in step with the server, exactly as the app does it */
async function open(who, grid, doc = new Y.Doc()) {
  const { epoch } = await ok(who, `/api/boards/${grid}/epoch`);
  const mine = doc.getMap("meta").get("epoch") ?? "";
  const { ticket } = await ok(who, "/api/ws-ticket", { path: `/sync/${grid}` });
  const ws = new WebSocket(`${base.replace("http", "ws")}/sync/${grid}?ticket=${encodeURIComponent(ticket)}&epoch=${encodeURIComponent(mine)}`);
  ws.binaryType = "arraybuffer";
  const awareness = new awarenessProtocol.Awareness(doc);
  const win = { doc, ws, awareness, synced: false, closed: null, epoch };
  const send = (enc) => ws.readyState === WebSocket.OPEN && ws.send(encoding.toUint8Array(enc));
  doc.on("update", (update, origin) => {
    if (origin === win) return;
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MSG_SYNC);
    syncProtocol.writeUpdate(enc, update);
    send(enc);
  });
  awareness.on("update", ({ added, updated, removed }, origin) => {
    if (origin === win) return;
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MSG_AWARENESS);
    encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(awareness, [...added, ...updated, ...removed]));
    send(enc);
  });
  ws.onmessage = (ev) => {
    const dec = decoding.createDecoder(new Uint8Array(ev.data));
    const type = decoding.readVarUint(dec);
    if (type === MSG_SYNC) {
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      const kind = syncProtocol.readSyncMessage(dec, enc, doc, win);
      if (encoding.length(enc) > 1) send(enc);
      if (kind === syncProtocol.messageYjsSyncStep2) win.synced = true;
    } else if (type === MSG_AWARENESS) {
      awarenessProtocol.applyAwarenessUpdate(awareness, decoding.readVarUint8Array(dec), win);
    }
  };
  ws.onclose = (ev) => (win.closed = ev.code);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error("the grid's socket did not open"));
  });
  const enc = encoding.createEncoder();
  encoding.writeVarUint(enc, MSG_SYNC);
  syncProtocol.writeSyncStep1(enc, doc);
  send(enc);
  return win;
}
async function until(what, test, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (test()) return;
    await pause(40);
  }
  assert.fail("timed out waiting for " + what);
}

const config = await ok(null, "/auth/config");
assert.ok(config.devLogin && !config.hosted && config.server === "chatform-rust", "a local server with dev login");
const caps = await ok(null, "/api/capabilities");
assert.equal(caps.grids, "sync");

const ada = await signIn(`ada-${randomUUID().slice(0, 8)}@normal.dev`, "Ada");
const kai = await signIn(`kai-${randomUUID().slice(0, 8)}@normal.dev`, "Kai");
const grid = board ?? (await ok(ada, "/api/boards", { name: "Interop " + randomUUID().slice(0, 6), request_id: randomUUID() })).id;
const { boards } = await ok(kai, "/api/boards");
assert.ok(boards.some((b) => b.id === grid && b.role === "member"), "the grid is on everyone's list, with their role");

const a = await open(ada, grid);
const k = await open(kai, grid);
await until("both windows to sync", () => a.synced && k.synced);
assert.equal(a.doc.getMap("meta").get("epoch"), a.epoch, "the grid's document carries the epoch the route gives");

// a section as the app writes one (a plain object in the sections map), a note's text as a Y.Text
const section = "sec_" + randomUUID().slice(0, 8);
a.doc.transact(() => {
  a.doc.getMap("sections").set(section, { id: section, name: "Written by Ada", order: 99, tall: 1 });
  const text = new Y.Text();
  a.doc.getMap("noteText").set("note_" + section, text);
  text.insert(0, "hello");
});
await until("Ada's section to reach Kai", () => k.doc.getMap("sections").get(section)?.name === "Written by Ada");
// two people typing in one note merge character by character
k.doc.getMap("noteText").get("note_" + section).insert(5, " from Kai");
a.doc.getMap("noteText").get("note_" + section).insert(0, "Ada says ");
await until("both edits to merge", () => a.doc.getMap("noteText").get("note_" + section).toString() === "Ada says hello from Kai" && k.doc.getMap("noteText").get("note_" + section).toString() === "Ada says hello from Kai");

// cursors: Kai sees Ada's, and it goes when her window closes
a.awareness.setLocalState({ user: { name: "Ada" }, cursor: { x: 1, y: 2 } });
await until("Ada's cursor to reach Kai", () => k.awareness.getStates().get(a.doc.clientID)?.user?.name === "Ada");
a.ws.close();
await until("Ada's cursor to leave", () => !k.awareness.getStates().has(a.doc.clientID));

// offline, then back: the handshake sends each side what the other lacks, and a third window gets it all
const offline = new Y.Doc();
Y.applyUpdate(offline, Y.encodeStateAsUpdate(a.doc));
offline.getMap("sections").set(section, { id: section, name: "Renamed offline", order: 99, tall: 1 });
k.doc.getMap("objects").set("obj_" + section, { id: "obj_" + section, kind: "note", sectionId: section });
const back = await open(ada, grid, offline);
await until("the offline rename to reach Kai", () => k.doc.getMap("sections").get(section)?.name === "Renamed offline");
await until("Kai's card to reach the window that was away", () => back.doc.getMap("objects").has("obj_" + section));
const late = await open(kai, grid);
await until("a late window to hold the whole grid", () => late.synced && late.doc.getMap("sections").get(section)?.name === "Renamed offline" && late.doc.getMap("noteText").get("note_" + section)?.toString() === "Ada says hello from Kai");
assert.deepEqual(Y.encodeStateVector(late.doc), Y.encodeStateVector(k.doc), "every window ends on the same state");

const windows = [a, k, back, late];
for (const w of windows) {
  w.awareness.destroy(); // its timer would keep this script alive
  w.ws.close();
}
// every socket says goodbye before the script ends, so its exit status is the test's own (0 here; an assertion
// or a wait that ran out throws, and Node exits 1)
await until("every socket to close", () => windows.every((w) => w.ws.readyState === WebSocket.CLOSED));
console.log(`grids: ok (${grid} on ${base}; section ${section})`);
process.exit(0);
