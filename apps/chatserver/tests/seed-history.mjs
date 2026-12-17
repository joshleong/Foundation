// A small, offline check of the importer's replay and recovery rules.
// Run on its own with node apps/chatserver/tests/seed-history.mjs or via seed.mjs.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import * as Y from "yjs";
import { gridHistory } from "../../../scripts/grid-history.mjs";

function example(epoch = "e1", text = "before") {
  const doc = new Y.Doc();
  // Deliberately reuse a writer ID to exercise equal clocks with different values.
  doc.clientID = 42;
  doc.getMap("meta").set("epoch", epoch);
  doc.getMap("objects").set("note", { kind: "note", text });
  return doc;
}

const db = new DatabaseSync(":memory:");
try {
  const doc = example();
  assert.equal(gridHistory(db, "new", doc), undefined, "older source without timeline tables");
  db.exec("create table timeline_base (board_id text, at integer, upto integer, blob blob)");
  assert.throws(() => gridHistory(db, "new", doc), /Incomplete timeline tables/);
  db.exec(`create table timeline_updates (board_id text, seq integer, at integer, blob blob);
           create table board_updates (board_id text, seq integer, at integer, update_blob blob);`);
  const base = db.prepare("insert into timeline_base values (?, 100, 4, ?)");
  const step = db.prepare("insert into timeline_updates values (?, ?, 200, ?)");
  const saved = Y.encodeStateAsUpdate(doc);
  assert.equal(gridHistory(db, "new", doc), undefined, "nothing recorded for this Grid yet");
  step.run("orphan", 1, saved);
  assert.throws(() => gridHistory(db, "orphan", doc), /missing a checkpoint/);
  base.run("gap", saved);
  step.run("gap", 6, saved);
  assert.throws(() => gridHistory(db, "gap", doc), /missing a checkpoint or edit/);
  base.run("wrong", Y.encodeStateAsUpdate(example("another")));
  assert.throws(() => gridHistory(db, "wrong", doc), /different versions/);
  base.run("changed", Y.encodeStateAsUpdate(example("e1", "different")));
  assert.throws(() => gridHistory(db, "changed", doc), /diverges/, "equal Yjs clocks do not prove equal content");
  const ahead = example();
  ahead.getMap("objects").set("extra", { kind: "note", text: "only in history" });
  base.run("ahead", Y.encodeStateAsUpdate(ahead));
  assert.throws(() => gridHistory(db, "ahead", doc), /diverges/, "the importer cannot discard an extra historical edit");

  base.run("tail", saved);
  const sv = Y.encodeStateVector(doc);
  doc.getMap("objects").set("new", { kind: "note", text: "recorded" });
  step.run("tail", 5, Y.encodeStateAsUpdate(doc, sv));
  const prior = Y.encodeStateVector(doc);
  doc.getMap("objects").delete("note");
  db.prepare("insert into board_updates values ('tail', 8, 325, ?)").run(Y.encodeStateAsUpdate(doc, prior));
  const history = gridHistory(db, "tail", doc);
  assert.deepEqual(history.updates.map((s) => s.at), [200, 325], "recover a deletion-only tail at the saved edit time");
  assert.deepEqual(gridHistory(db, "tail", doc), history, "an exact retry reconstructs identical history");
  const replay = new Y.Doc();
  Y.applyUpdate(replay, Buffer.from(history.base, "base64"));
  for (const change of history.updates) Y.applyUpdate(replay, Buffer.from(change.data, "base64"));
  assert.deepEqual(replay.getMap("objects").toJSON(), doc.getMap("objects").toJSON());
} finally {
  db.close();
}
