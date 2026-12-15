/**
 * Who put a card on a grid (protocol placed.ts, server placed.ts): said by the server from the sync socket's session,
 * never by the card or the request. A person's note, image, table or panel is stamped with that person; a socket that
 * writes `placed` itself is put back; an agent's tool write is not stamped as a person; an entry survives a move and an
 * edit (that is not placing it); removing the card clears it; a viewer's socket writes nothing, so it places nothing.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as encoding from "lib0/encoding";
import type { ObjectDoc } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-placed-"));

const { run } = await import("../src/db.ts");
const auth = await import("../src/auth.ts");
const { attachConnection, closeBoards, getBoard } = await import("../src/boards.ts");
const { runTool, httpToolCtx } = await import("../src/tools.ts");
const { startPlaced } = await import("../src/placed.ts");
const { appendSection, boardMaps, placedMap, placedOf, uid } = await import("@foundation/protocol");

startPlaced();
after(() => closeBoards());

const ada = auth.upsertUser("ada@formindustries.com", "Ada Lovelace");
const kai = auth.upsertUser("kai@formindustries.com", "Kai Moreno");
const vic = auth.upsertUser("vic@formindustries.com", "Vic Viewer");
for (const u of [ada, kai]) run("update users set role = 'member' where id = ?", u.id);
run("update users set role = 'viewer' where id = ?", vic.id);

/** a person's browser on a board: its edits reach the server as Yjs updates over its sync socket */
function personOn(boardId: string, user: { id: string }, readOnly = false) {
  const server = getBoard(boardId).doc;
  const ws = Object.assign(new EventEmitter(), { readyState: 1, binaryType: "", send() {}, close() {} });
  attachConnection(boardId, ws as never, readOnly, user.id);
  const local = new Y.Doc();
  return (fn: (d: Y.Doc) => void) => {
    Y.applyUpdate(local, Y.encodeStateAsUpdate(server, Y.encodeStateVector(local)));
    const sv = Y.encodeStateVector(server);
    local.transact(() => fn(local));
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, 0);
    syncProtocol.writeUpdate(enc, Y.encodeStateAsUpdate(local, sv));
    ws.emit("message", Buffer.from(encoding.toUint8Array(enc)));
  };
}

function grid(id: string) {
  const doc = getBoard(id).doc;
  let section = "";
  doc.transact(() => (section = appendSection(doc, "Work").id), "system");
  return { id, doc, section };
}

const base = (sectionId: string, id: string) => ({ id, sectionId, name: id, x: 0, y: 0, float: false, bornAt: Date.now() });

test("a person's note, image, table and panel are stamped with that session's person, whatever the card says", () => {
  const g = grid("placed-kinds");
  const edit = personOn(g.id, ada);
  const ids = { note: uid("note"), media: uid("media"), table: uid("table"), panel: uid("pnl") };
  const before = Date.now();
  edit((d) => {
    const o = boardMaps(d).objects;
    o.set(ids.note, { ...base(g.section, ids.note), kind: "note", w: 300, h: 200, createdBy: "Mallory" } as unknown as ObjectDoc);
    o.set(ids.media, { ...base(g.section, ids.media), kind: "media", media: "image", src: "/files/x.png", w: 300, h: 200 } as unknown as ObjectDoc);
    o.set(ids.table, { ...base(g.section, ids.table), kind: "table", cols: 3, rows: 3, w: 300, h: 200 } as unknown as ObjectDoc);
    o.set(ids.panel, { ...base(g.section, ids.panel), kind: "panel", panel: "file", w: 300, h: 200, ports: [] } as unknown as ObjectDoc);
  });
  for (const id of Object.values(ids)) {
    const p = placedOf(g.doc, id);
    assert.ok(p, `${id} is stamped`);
    assert.equal(p.by, ada.id);
    assert.equal(p.name, "Ada Lovelace", "the session's person, not the card's createdBy");
    assert.ok(p.at >= before && p.at <= Date.now());
  }
});

test("a socket that writes `placed` itself, claiming another name, is put back (with its card or alone)", () => {
  const g = grid("placed-forged");
  const edit = personOn(g.id, kai);
  const real = uid("note");
  edit((d) => boardMaps(d).objects.set(real, { ...base(g.section, real), kind: "note", w: 300, h: 200 } as unknown as ObjectDoc));
  assert.equal(placedOf(g.doc, real)?.by, kai.id);

  // a new card and a forged entry for it in one update: the server's stamp stands, not the claim
  const forged = uid("note");
  edit((d) => {
    boardMaps(d).objects.set(forged, { ...base(g.section, forged), kind: "note", w: 300, h: 200 } as unknown as ObjectDoc);
    placedMap(d).set(forged, { by: ada.id, name: "Ada Lovelace", at: 1 });
  });
  assert.equal(placedOf(g.doc, forged)?.by, kai.id, "the sender, not the name it claimed");
  assert.equal(placedOf(g.doc, forged)?.name, "Kai Moreno");

  // rewriting an existing entry, or making one for a card that isn't there: put back
  edit((d) => {
    placedMap(d).set(real, { by: ada.id, name: "Ada Lovelace", at: 1 });
    placedMap(d).set("note_ghost", { by: ada.id, name: "Ada Lovelace", at: 1 });
  });
  assert.equal(placedOf(g.doc, real)?.by, kai.id);
  assert.equal(placedMap(g.doc).has("note_ghost"), false);

  // and removing one
  edit((d) => placedMap(d).delete(real));
  assert.equal(placedOf(g.doc, real)?.by, kai.id, "a person can't take the record off");
});

test("an agent's tool write is not stamped as a person (its createdBy says the agent)", async () => {
  const g = grid("placed-agent");
  const { id } = (await runTool(httpToolCtx(g.id, ada, false), "add_note", { section: "Work", title: "From a script", markdown: "hi" })) as { id: string };
  assert.ok(boardMaps(g.doc).objects.has(id));
  assert.equal(placedMap(g.doc).has(id), false);
  // nor a write of the server's own
  const own = uid("note");
  g.doc.transact(() => boardMaps(g.doc).objects.set(own, { ...base(g.section, own), kind: "note", w: 300, h: 200 } as unknown as ObjectDoc), "system");
  assert.equal(placedMap(g.doc).has(own), false);
});

test("an entry survives a move, an edit and another person's touch; removing the card clears it", () => {
  const g = grid("placed-keep");
  let elsewhere = "";
  g.doc.transact(() => (elsewhere = appendSection(g.doc, "Elsewhere").id), "system");
  const ada$ = personOn(g.id, ada);
  const kai$ = personOn(g.id, kai);
  const id = uid("note");
  ada$((d) => boardMaps(d).objects.set(id, { ...base(g.section, id), kind: "note", w: 300, h: 200 } as unknown as ObjectDoc));
  const first = placedOf(g.doc, id)!;
  assert.equal(first.by, ada.id);
  // Kai moves it to another section, renames and resizes it
  kai$((d) => {
    const o = boardMaps(d).objects.get(id)! as unknown as Record<string, unknown>;
    boardMaps(d).objects.set(id, { ...o, sectionId: elsewhere, name: "Renamed", x: 40, w: 500 } as unknown as ObjectDoc);
  });
  assert.equal(boardMaps(g.doc).objects.get(id)?.sectionId, elsewhere);
  assert.deepEqual(placedOf(g.doc, id), first, "moving and editing it is not placing it");
  // Kai removes it: the entry goes with it
  kai$((d) => boardMaps(d).objects.delete(id));
  assert.equal(placedMap(g.doc).has(id), false);
  // a card an agent removes takes its entry too
  const id2 = uid("note");
  ada$((d) => boardMaps(d).objects.set(id2, { ...base(g.section, id2), kind: "note", w: 300, h: 200 } as unknown as ObjectDoc));
  assert.ok(placedMap(g.doc).has(id2));
  g.doc.transact(() => boardMaps(g.doc).objects.delete(id2), "agent");
  assert.equal(placedMap(g.doc).has(id2), false);
});

test("a viewer's socket writes nothing, so it places nothing", () => {
  const g = grid("placed-viewer");
  const edit = personOn(g.id, vic, true);
  const id = uid("note");
  edit((d) => boardMaps(d).objects.set(id, { ...base(g.section, id), kind: "note", w: 300, h: 200 } as unknown as ObjectDoc));
  assert.equal(boardMaps(g.doc).objects.has(id), false);
  assert.equal(placedMap(g.doc).has(id), false);
});
