import assert from "node:assert/strict";
import { test } from "node:test";
import { boardMaps, setNoteText, setTableCells, tableCellsOf } from "@foundation/protocol";
import * as Y from "yjs";
import * as wire from "y-protocols/sync";
import * as enc from "lib0/encoding";
import * as dec from "lib0/decoding";
import { scopedCopyKey } from "../src/sync/copyKey";
import { access, aheadOfServer, missingDeletes, OfflineChanges } from "../src/sync/reconnect";

const sync = Symbol("sync");
function copy(doc: Y.Doc, id: number) {
  const out = new Y.Doc();
  out.clientID = id;
  Y.applyUpdate(out, Y.encodeStateAsUpdate(doc), sync);
  return out;
}

function setup(localWins = true) {
  const doc = new Y.Doc();
  doc.clientID = 1;
  const m = boardMaps(doc);
  m.meta.set("epoch", "original");
  m.grid.set("tracks", { cols: [100], rows: [80] });
  m.sections.set("s", { id: "s", name: "Main", c0: 0, c1: 1, r0: 0, r1: 1 });
  m.objects.set("a", { id: "a", kind: "note", sectionId: "s", x: 10, y: 20, name: "Note", float: true, bornAt: 1 });
  setNoteText(doc, "a", "base");
  setTableCells(doc, "t", { "0,0": "base" });
  const device = copy(doc, localWins ? 5 : 2), server = copy(doc, 3);
  const journal = new OfflineChanges();
  journal.track(device, origin => origin !== sync);
  return { device, server, journal, local: boardMaps(device), remote: boardMaps(server) };
}

for (const wins of [true, false]) {
  test("a restart keeps unrelated edits and resolves conflicts on the server, local id " + (wins ? "higher" : "lower"), () => {
    const { device, server, journal, local, remote } = setup(wins);
    local.objects.set("a", { ...local.objects.get("a")!, name: "Mine", x: 30, folded: true });
    journal.checkpoint("original");
    local.objects.set("a", { ...local.objects.get("a")!, x: 40 });
    assert.equal(journal.checkpoint("original"), undefined, "no extra journal write per drag frame");
    local.sections.set("s", { ...local.sections.get("s")!, name: "Planning" });
    local.grid.set("tracks", { cols: [100], rows: [120] });
    remote.objects.set("a", { ...remote.objects.get("a")!, name: "Team", y: 50 });
    remote.sections.set("s", { ...remote.sections.get("s")!, c1: 2, mode: "flow" });
    remote.grid.set("tracks", { cols: [200], rows: [80] });
    const next = new OfflineChanges();
    const saved = journal.checkpoint("original");
    assert.equal(next.restore(saved, "different"), false);
    assert.equal(next.restore(saved, "original"), true);
    const restarted = copy(device, 7);
    const delta = next.reconcile(restarted, server, sync);
    assert.equal(Y.snapshotContainsUpdate(Y.snapshot(server), delta), false);
    Y.applyUpdate(server, delta);
    assert.equal(Y.snapshotContainsUpdate(Y.snapshot(server), delta), true);
    assert.deepEqual(boardMaps(restarted).objects.get("a"), remote.objects.get("a"));
    assert.deepEqual(remote.objects.get("a"), { ...local.objects.get("a"), x: 10, y: 50, name: "Team" });
    assert.deepEqual(remote.sections.get("s"), { ...local.sections.get("s"), c1: 2, mode: "flow" });
    assert.deepEqual(remote.grid.get("tracks"), { cols: [200], rows: [120] });
  });
}

test("the server's deletion wins and new offline cards survive", () => {
  const { device, server, journal, local, remote } = setup();
  local.objects.set("a", { ...local.objects.get("a")!, name: "Moved" });
  local.objects.set("b", { ...local.objects.get("a")!, id: "b" });
  remote.objects.delete("a");
  remote.noteText.delete("a");
  Y.applyUpdate(server, journal.reconcile(device, server, sync));
  assert.deepEqual([...remote.objects.keys()], ["b"]);
  assert.equal(local.objects.has("a"), false);
});

test("server-changed card survives offline removal along with its words", () => {
  const { device, server, journal, local, remote } = setup();
  local.objects.delete("a");
  local.noteText.delete("a");
  remote.objects.set("a", { ...remote.objects.get("a")!, name: "New" });
  remote.noteText.get("a")!.insert(4, "!");
  Y.applyUpdate(server, journal.reconcile(device, server, sync));
  assert.equal(remote.objects.get("a")?.name, "New");
  assert.equal(remote.noteText.get("a")?.toString(), "base!");
});

test("deleting an offline note respects a text-only server edit across a restart", () => {
  for (const changed of [false, true]) {
    const { device, server, journal, local, remote } = setup();
    journal.removing(device, "a");
    local.objects.delete("a");
    local.noteText.delete("a");
    if (changed) remote.noteText.get("a")!.insert(4, "!");
    const next = new OfflineChanges();
    assert.ok(next.restore(journal.checkpoint("original"), "original"));
    Y.applyUpdate(server, next.reconcile(copy(device, 8), server, sync));
    assert.equal(remote.objects.has("a"), changed);
    assert.equal(remote.noteText.get("a")?.toString(), changed ? "base!" : undefined);
  }
});

test("text and cell changes still merge in their own Yjs types and server state stays authoritative", () => {
  const { device, server, journal, local, remote } = setup();
  local.noteText.get("a")!.insert(0, "start ");
  remote.noteText.get("a")!.insert(4, " end");
  setTableCells(device, "t", { "0,0": "base", "1,0": "mine" });
  setTableCells(server, "t", { "0,0": "base", "0,1": "theirs" });
  server.getMap("huddles").set("live", { peers: ["Bo"] });
  assert.equal(aheadOfServer(device, Y.encodeStateVector(server)), true);
  Y.applyUpdate(server, journal.reconcile(device, server, sync));
  assert.equal(aheadOfServer(device, Y.encodeStateVector(server)), false);
  assert.equal(remote.noteText.get("a")?.toString(), "start base end");
  assert.deepEqual(tableCellsOf(server, "t"), { "0,0": "base", "1,0": "mine", "0,1": "theirs" });
  assert.deepEqual(local.huddles.get("live"), { peers: ["Bo"] });
});

test("a delete-only batch is acknowledged by the delete set, even without new clocks", () => {
  const { device, server, journal, local, remote } = setup();
  local.objects.delete("a");
  assert.equal(aheadOfServer(device, Y.encodeStateVector(server)), false);
  const sent = journal.reconcile(device, server, sync);
  assert.equal(Y.snapshotContainsUpdate(Y.snapshot(server), sent), false);
  Y.applyUpdate(server, sent);
  assert.equal(Y.snapshotContainsUpdate(Y.snapshot(server), sent), true);
  assert.equal(remote.objects.has("a"), false);
});

test("disconnect during a live deletion is detected even on a clean restart", () => {
  const { device, server, local, remote } = setup();
  local.objects.delete("a");
  const restarted = copy(device, 13);
  const reply = () => Y.encodeStateAsUpdate(server, Y.encodeStateVector(restarted));
  assert.equal(aheadOfServer(restarted, Y.encodeStateVector(server)), false);
  assert.equal(missingDeletes(restarted, reply()), true);
  const recovery = new OfflineChanges();
  recovery.legacy = true;
  Y.applyUpdate(server, recovery.reconcile(restarted, server, sync));
  assert.equal(remote.objects.has("a"), false);
  assert.equal(missingDeletes(restarted, reply()), false);
});

// Both Foundation servers speak these frames. Only the receiving server
// can answer a subsequent Step 1 with an update containing the sent work.
function askServer(shadow: Y.Doc, server: Y.Doc) {
  const request = enc.createEncoder(), response = enc.createEncoder();
  wire.writeSyncStep1(request, shadow);
  wire.readSyncMessage(dec.createDecoder(enc.toUint8Array(request)), response, server, sync);
  const reply = dec.createDecoder(enc.toUint8Array(response));
  assert.equal(dec.readVarUint(reply), wire.messageYjsSyncStep2);
  Y.applyUpdate(shadow, dec.readVarUint8Array(reply), sync);
}

test("a dropped upload stays pending, retry preserves a concurrent editor, receipt survives a lost reply", () => {
  const { device, server, journal, local, remote } = setup();
  local.objects.set("a", { ...local.objects.get("a")!, folded: true });
  local.noteText.get("a")!.insert(4, " offline");
  const shadow = new Y.Doc();
  askServer(shadow, server);
  const dropped = journal.reconcile(device, shadow, sync);
  remote.objects.set("a", { ...remote.objects.get("a")!, name: "On the server" });
  askServer(shadow, server);
  assert.equal(Y.snapshotContainsUpdate(Y.snapshot(shadow), dropped), false);

  const retry = journal.reconcile(device, shadow, sync);
  const upload = enc.createEncoder();
  wire.writeUpdate(upload, retry);
  wire.readSyncMessage(dec.createDecoder(enc.toUint8Array(upload)), enc.createEncoder(), server, sync);
  remote.noteText.get("a")!.insert(0, "team ");
  const reconnected = new Y.Doc();
  askServer(reconnected, server);
  assert.equal(Y.snapshotContainsUpdate(Y.snapshot(reconnected), retry), true);
  Y.applyUpdate(server, journal.reconcile(device, reconnected, sync));
  assert.equal(remote.objects.get("a")?.name, "On the server");
  assert.equal(remote.objects.get("a")?.folded, true);
  assert.equal(remote.noteText.get("a")?.toString(), "team base offline");
});

test("a dirty copy without a journal cannot replace changed records or resurrect a deletion", () => {
  const { device, server, local, remote } = setup();
  local.objects.set("a", { ...local.objects.get("a")!, name: "Old" });
  local.objects.set("b", { ...local.objects.get("a")!, id: "b" });
  local.sections.set("s", { ...local.sections.get("s")!, c1: 3 });
  local.grid.set("tracks", { cols: [300], rows: [80] });
  remote.objects.set("a", { ...remote.objects.get("a")!, name: "Team" });
  remote.sections.delete("s");
  const older = new OfflineChanges();
  older.legacy = true;
  Y.applyUpdate(server, older.reconcile(device, server, sync));
  assert.equal(remote.objects.get("a")?.name, "Team");
  assert.equal(remote.objects.has("b"), true);
  assert.equal(remote.sections.has("s"), false);
  assert.deepEqual(remote.grid.get("tracks"), { cols: [300], rows: [80] });
});

test("account, server, board, role and epoch limit replay", () => {
  const key = scopedCopyKey("company", "https://one", "A");
  assert.notEqual(key, scopedCopyKey("company", "https://two", "A"));
  assert.notEqual(key, scopedCopyKey("company", "https://one", "B"));
  assert.notEqual(key, scopedCopyKey("company", "https://one", "A", "reset"));
  const boards = [{ id: "company", role: "member" }];
  assert.equal(access("company", "A", { id: "A" }, boards), "write");
  assert.equal(access("company", "A", { id: "B" }, boards), null);
  assert.equal(access("private", "A", { id: "A" }, boards), null);
  assert.equal(access("company", "A", { id: "A" }, [{ id: "company", role: "viewer" }]), "read");
  const { device, server, journal, remote } = setup();
  remote.meta.set("epoch", "reset");
  assert.throws(() => journal.reconcile(device, server, sync), /epoch/);
});
