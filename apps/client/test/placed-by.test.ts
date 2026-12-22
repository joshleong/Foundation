/** Who put a card here is read again on every draw: the same entry has to be the same object, or React draws the card twice. */
import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { placedMap, type PlacedDoc } from "@foundation/protocol";

// the open board is not needed here: a stand-in for the sync, so nothing of the page loads
register("data:text/javascript," + encodeURIComponent(`
  export async function load(url, ctx, next) {
    if (!url.endsWith("/src/sync/board.ts")) return next(url, ctx);
    return { format: "module", shortCircuit: true, source: "export const activeBoard = () => null, onBoardChange = () => () => {}" };
  }`), import.meta.url);
const { placedIn } = await import("../src/lib/placedBy");

test("an entry reads as the same object until it changes, and a malformed one as none", () => {
  const doc = new Y.Doc();
  placedMap(doc).set("note_1", { by: "u1", name: "Ada", at: 5 });
  placedMap(doc).set("note_2", { by: "u1" } as unknown as PlacedDoc);
  const first = placedIn(doc, "note_1");
  assert.deepEqual(first, { by: "u1", name: "Ada", at: 5 });
  assert.equal(placedIn(doc, "note_1"), first);
  assert.equal(placedIn(doc, "note_2"), null);
  assert.equal(placedIn(doc, "note_3"), null);
  placedMap(doc).set("note_1", { by: "u2", name: "Grace", at: 6 });
  assert.equal(placedIn(doc, "note_1")?.name, "Grace");
  assert.equal(placedIn(doc, "note_1"), placedIn(doc, "note_1"));
});
