// Fixtures for seed.mjs. Everything here belongs to the scratch database and
// local test server. No real archive, account or destination is used.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as Y from "yjs";
import { decodeTake } from "../../../packages/protocol/src/replay.ts";
import { gridFiles } from "../../../scripts/grid-media.mjs";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const picture = (id) => ({ id: "photo", kind: "media", sectionId: "s1", media: "image", name: "Sample", src: `/files/${id}` });

export function mediaFixture(db, dir, board, tag) {
  db.exec(`create table files (id text primary key, board_id text, name text, mime text, size integer, sha256 text, archived_at integer);
           create table timeline_base (board_id text, at integer, upto integer, blob blob);
           create table timeline_updates (board_id text, seq integer, at integer, blob blob);`);
  mkdirSync(join(dir, "files"));
  const put = (key, { owner = board, size, digest, archived = null } = {}) => {
    const id = `f_${tag}_${key}`;
    const bytes = Buffer.from(`bytes for ${id}`);
    writeFileSync(join(dir, "files", sha(bytes)), bytes);
    db.prepare("insert into files values (?, ?, ?, ?, ?, ?, ?)").run(id, owner, `${key} & test.bin`, "application/octet-stream", size ?? bytes.length, digest ?? sha(bytes), archived);
    return { id, bytes };
  };
  // Files that belong elsewhere or appear only in free text are never copied.
  const unused = [put("chat", { owner: "chat" }), put("elsewhere", { owner: "other" }), put("unused")];
  const verify = (id) => {
    const source = new Y.Doc();
    source.getMap("objects").set("photo", picture(id));
    return gridFiles(source).verify(db, dir, board);
  };
  for (const item of unused.slice(0, 2)) assert.throws(() => verify(item.id), /outside this Grid/);
  assert.throws(() => verify(put("archived", { archived: 5 }).id), /archived/);
  assert.throws(() => verify(put("oversize", { size: 4 * 1024 * 1024 + 1 }).id), /4 MB/);
  assert.throws(() => verify(put("badHash", { digest: "../private" }).id), /invalid size or SHA/);
  assert.throws(() => verify(put("missing", { digest: "0".repeat(64) }).id), /Cannot verify/);
  const damaged = put("edited");
  writeFileSync(join(dir, "files", sha(damaged.bytes)), Buffer.alloc(damaged.bytes.length, 42));
  assert.throws(() => verify(damaged.id), /SHA-256 mismatch/);
  assert.throws(() => verify("../private"), /invalid file ID/);
  const pending = new Y.Doc();
  pending.getMap("objects").set("photo", { ...picture(""), src: "" });
  assert.throws(() => gridFiles(pending), /not finished uploading/);

  const files = ["initial", "between", "current", "stack", "cad", "voice", "table"].map((key) => put(key));
  const [initial, between, current, stack, cad, voice, table] = files;
  const doc = new Y.Doc();
  for (const row of db.prepare("select update_blob from board_updates where board_id=? order by seq").all(board)) Y.applyUpdate(doc, row.update_blob);
  const cards = doc.getMap("objects");
  cards.set("photo", picture(initial.id));
  cards.set("note", { id: "note", sectionId: "s1", kind: "note", text: `/files/${unused[0].id}` });
  const cells = new Y.Map();
  doc.getMap("cells").set("sheet", cells);
  const start = Date.now() - 60_000;
  db.prepare("insert into timeline_base values (?, ?, 0, ?)").run(board, start, Y.encodeStateAsUpdate(doc));
  let sv = Y.encodeStateVector(doc);
  const record = (seq) => {
    db.prepare("insert into timeline_updates values (?, ?, ?, ?)").run(board, seq, start + seq * 1000, Y.encodeStateAsUpdate(doc, sv));
    sv = Y.encodeStateVector(doc);
  };
  cards.set("photo", picture(between.id));
  cells.set("0,0", `img::picture::/files/${table.id}`);
  record(1);
  cells.delete("0,0");
  cards.set("photo", { ...picture(current.id), stack: [{ src: `/files/${stack.id}?w=256` }] });
  cards.set("model", { id: "model", kind: "panel", panel: "file", sectionId: "s1", fileId: cad.id });
  doc.getMap("cadNotes").set("model/pin", { voice: { fileId: voice.id } });
  record(2);
  db.prepare("insert into board_updates (board_id, update_blob, at) values (?, ?, ?)").run(board, Y.encodeStateAsUpdate(doc), start + 2000);
  return { files, unused, start };
}

export async function checkMedia({ media, base, boss, ada, kai, get, closed, tag }) {
  const { files, unused, start } = media;
  const read = (token, path) => fetch(base + path, { headers: { authorization: `Bearer ${token}` } });
  for (const file of files) {
    const response = await read(ada, `/files/${file.id}`);
    assert.equal(response.status, 200, file.id);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), file.bytes);
    assert.equal((await get(kai, `/files/${file.id}`)).status, 404, "an outsider cannot read imported files");
  }
  for (const file of unused) assert.equal((await get(boss, `/files/${file.id}`)).status, 404, "unrelated file omitted");

  const history = `/api/boards/${closed}/history?from=${start}&to=${start + 3000}`;
  assert.equal((await get(kai, history)).status, 404);
  const response = await read(ada, history);
  assert.equal(response.status, 200);
  const frames = decodeTake(new Uint8Array(await response.arrayBuffer()));
  const playback = new Y.Doc();
  Y.applyUpdate(playback, frames.base);
  const src = () => playback.getMap("objects").get("photo").src;
  assert.equal(src(), `/files/${files[0].id}`, "the earliest picture is playable");
  assert.deepEqual(frames.updates.map((u) => u.at), [start + 1000, start + 2000]);
  for (const [i, step] of frames.updates.entries()) {
    Y.applyUpdate(playback, step.update);
    assert.equal(src(), `/files/${files[i + 1].id}`);
  }
  const timeline = await get(ada, `/api/boards/${closed}/timeline?from=0&limit=500`);
  assert.equal(timeline.status, 200);
  assert.ok(timeline.data.events.some((event) => event.actor?.name === "Grid import"), "imported edits are identified");

  // Staging is scoped to the admin, target, request and file. A failed final
  // transaction leaves every file private, and the right retry can still use it.
  const id = `stage-${tag}`;
  const request_id = `request-${tag}`;
  const first = `f_first_${tag}`, second = `f_second_${tag}`;
  const bytes = Buffer.from("staged body");
  const stage = (token, file_id, body = bytes, sha256 = sha(body)) => {
    const query = new URLSearchParams({ name: "test", request_id, file_id, sha256 });
    return fetch(`${base}/api/boards/${id}/import-media?${query}`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body });
  };
  assert.equal((await stage(ada, first)).status, 403);
  assert.equal((await stage(boss, first, bytes, "0".repeat(64))).status, 400);
  assert.equal((await stage(boss, first)).status, 200);
  assert.equal((await stage(boss, first)).status, 200, "identical retry");
  assert.equal((await stage(boss, first, Buffer.from("changed"))).status, 409);
  assert.equal((await stage(boss, files[0].id, files[0].bytes)).status, 409, "an existing file stays on its own Grid");
  const manifest = [first, second].map((id) => ({ id, sha256: sha(bytes) }));
  const doc = new Y.Doc();
  doc.getMap("sections").set("s1", { id: "s1", name: "Staged" });
  doc.getMap("objects").set("photo", { ...picture(first), stack: [{ src: `/files/${second}` }] });
  const update = Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64");
  const finish = (options = {}) => get(boss, "/api/boards/import", {
    method: "POST", body: JSON.stringify({ id, request_id, name: "Staged", update, media: manifest, ...options }),
  });
  assert.equal((await finish({ media: [manifest[0]] })).status, 400, "missing entry");
  assert.equal((await finish({ media: [...manifest, { id: "extra", sha256: sha(bytes) }] })).status, 400, "unrelated entry");
  assert.equal((await finish()).status, 409, "one file has not arrived yet");
  assert.equal((await get(boss, `/api/boards/${id}/epoch`)).status, 404);
  assert.equal((await get(boss, `/files/${first}`)).status, 404, "no partially exposed upload");
  assert.equal((await stage(boss, second)).status, 200);
  assert.equal((await finish({ request_id: `wrong-${tag}` })).status, 409);
  assert.equal((await finish({ id: `other-${tag}` })).status, 409);
  assert.equal((await finish()).status, 200);
  assert.equal((await read(ada, `/files/${first}`)).status, 200);
}
