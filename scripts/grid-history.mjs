// Only the Grid document stream is portable. A local meeting, chat and agent
// record has its own audience and cannot inherit the target Grid's permissions.
import { isDeepStrictEqual } from "node:util";
import * as Y from "yjs";

const limit = 3 * 1024 * 1024;
const tooLarge = () => new Error("Grid history exceeds the shared import limit. Nothing sent. Use a full Foundation server to keep this history.");
const incomplete = () => new Error("Grid history is missing a checkpoint or edit. Nothing sent.");
const mismatch = () => new Error("History diverges from this Grid. Nothing sent.");
const encode = bytes => Buffer.from(bytes).toString("base64");
const content = (doc, key) => (key === "activity" ? doc.getArray(key) : doc.getMap(key)).toJSON();

export function gridHistory(db, board, doc, watch) {
  const tables = db.prepare("select count(*) n from sqlite_master where type='table' and name in ('timeline_base','timeline_updates')").get().n;
  if (!tables) return;
  if (tables !== 2) throw new Error("Incomplete timeline tables. Nothing sent.");
  const first = db.prepare("select at, upto, length(blob) size from timeline_base where board_id=? order by upto, at limit 1").get(board);
  if (!first) {
    if (db.prepare("select 1 from timeline_updates where board_id=? limit 1").get(board)) throw incomplete();
    return;
  }
  const size = db.prepare("select count(*) n, coalesce(sum(length(blob)),0) bytes from timeline_updates where board_id=? and seq>?").get(board, first.upto);
  if (first.size + size.bytes > limit || size.n > 10000) throw tooLarge();
  const { blob } = db.prepare("select blob from timeline_base where board_id=? and upto=? and at=? limit 1").get(board, first.upto, first.at);
  const history = { at: first.at, base: encode(blob), updates: [] };
  const replay = new Y.Doc();
  try {
    watch?.(replay);
    Y.applyUpdate(replay, blob);
    const epoch = doc.getMap("meta").get("epoch");
    const requireEpoch = () => {
      if (!epoch || replay.getMap("meta").get("epoch") !== epoch) throw new Error("The history and Grid belong to different versions. Nothing sent.");
    };
    requireEpoch();
    let at = first.at;
    let seq = first.upto;
    const rows = db.prepare("select seq, at, blob from timeline_updates where board_id=? and seq>? order by seq");
    for (const change of rows.iterate(board, first.upto)) {
      if (change.seq !== ++seq) throw incomplete();
      Y.applyUpdate(replay, change.blob);
      requireEpoch();
      at = Math.max(at, change.at);
      history.updates.push({ at, data: encode(change.blob) });
    }
    // The local server commits the live Grid before flushing the last burst to the timeline.
    const final = Y.snapshot(doc);
    if (!Y.equalSnapshots(final, Y.snapshot(replay))) {
      const tail = Y.encodeStateAsUpdate(doc, Y.encodeStateVector(replay));
      Y.applyUpdate(replay, tail);
      if (!Y.equalSnapshots(final, Y.snapshot(replay))) throw mismatch();
      if (first.size + size.bytes + tail.length > limit || size.n >= 10000) throw tooLarge();
      // Use the source's recorded edit time so an identical retry sends the same history.
      const last = db.prepare("select at from board_updates where board_id=? order by seq desc limit 1").get(board);
      history.updates.push({ at: Math.max(at, last?.at ?? at), data: encode(tail) });
    }
    // Clocks and deletion sets can agree even when the stored values disagree.
    for (const key of new Set([...doc.share.keys(), ...replay.share.keys()])) {
      if (!isDeepStrictEqual(content(doc, key), content(replay, key))) throw mismatch();
    }
    return history;
  } finally {
    replay.destroy();
  }
}
