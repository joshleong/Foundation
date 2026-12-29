/**
 * What a note page's board may hold (2026-12-21, docs/notes.md): one note, NOTE_BODY, and its words. No sections and no
 * other cards, whoever sends them. Its readers are its own members, so nothing of a grid belongs on it, and the page
 * draws only its note: what else landed there, nobody would see.
 *
 * What a write brought beyond that is taken out inside the same transaction (`keepToNote`), before the board's update
 * is written. Yjs then drops its content: the log, the timeline and the other windows get only that something was there
 * and is gone. The sender's later writes still follow on, so what they type in the note is kept. What a board already
 * held is left as it is.
 */

import type * as Y from "yjs";
import { NOTE_BODY, boardMaps } from "@foundation/protocol";

const held = (doc: Y.Doc) => {
  const m = boardMaps(doc);
  return [m.sections, m.objects, m.noteText, m.cells, m.links, m.arrows, m.cadNotes, m.vectors] as Y.Map<unknown>[];
};

/** run `write` on a note page's document, in a transaction of `origin`'s; true when it brought something that was taken out */
export function keepToNote(doc: Y.Doc, origin: unknown, write: () => void): boolean {
  let out = false;
  doc.transact(() => {
    const maps = held(doc);
    const had = maps.map((m) => new Set(m.keys()));
    const { activity } = boardMaps(doc);
    const lines = new Set(activity.toArray());
    write();
    maps.forEach((m, i) => {
      for (const k of [...m.keys()]) {
        if (k === NOTE_BODY || had[i].has(k)) continue;
        m.delete(k);
        out = true;
      }
    });
    // the line that says it was put here names it
    if (out) for (let i = activity.length - 1; i >= 0; i--) if (!lines.has(activity.get(i))) activity.delete(i);
  }, origin);
  return out;
}
