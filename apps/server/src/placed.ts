/**
 * Who put each card on a grid (protocol placed.ts, 2026-12-09). A person's cards arrive as Yjs updates on their sync
 * socket, so the card itself can say anything; who placed it is read here from the socket's session (boards.ts
 * `socketUserId`) and written by the server into the board's `placed` map, which a socket can't write (boards.ts
 * SERVER_MAPS puts its change back).
 *
 *  - a card that first appears in a person's socket transaction is stamped with that person, at once, in a
 *    transaction of the server's own (origin "placed");
 *  - an existing entry is never overwritten: moving, editing or carrying a card to another section is not placing it;
 *  - a card an agent's tool or the server made is not stamped as a person (its `createdBy` says the agent);
 *  - a card that goes (whoever removes it) takes its entry with it.
 */

import { boardMaps, placedMap, type PlacedDoc } from "@foundation/protocol";
import { onBoardOpen, socketUserId, type Board } from "./boards.ts";
import { one } from "./db.ts";

const nameOf = (userId: string) => one<{ name: string }>("select name from users where id = ?", userId)?.name || "Someone";

function watch(board: Board) {
  const objects = boardMaps(board.doc).objects;
  const placed = placedMap(board.doc);
  // what a transaction added and removed, written once it is over: by then the server-map guard has put back
  // anything the same socket wrote to `placed` itself (its observer and this one run in no set order)
  const seen = new WeakMap<object, { userId?: string; added: string[]; removed: string[] }>();
  objects.observe((ev) => {
    const userId = socketUserId(ev.transaction.origin);
    const added: string[] = [];
    const removed: string[] = [];
    for (const [id, ch] of ev.changes.keys) {
      if (ch.action === "delete") removed.push(id);
      else if (ch.action === "add" && userId) added.push(id);
    }
    if (added.length || removed.length) seen.set(ev.transaction, { userId, added, removed });
  });
  board.doc.on("afterTransaction", (tr) => {
    const s = seen.get(tr);
    if (!s) return;
    seen.delete(tr);
    const drop = s.removed.filter((id) => !objects.has(id) && placed.has(id));
    const stamp = s.userId ? s.added.filter((id) => objects.has(id) && !placed.has(id)) : [];
    if (!stamp.length && !drop.length) return;
    const entry: PlacedDoc | null = stamp.length && s.userId ? { by: s.userId, name: nameOf(s.userId), at: Date.now() } : null;
    board.doc.transact(() => {
      for (const id of drop) placed.delete(id);
      if (entry) for (const id of stamp) placed.set(id, { ...entry });
    }, "placed");
  });
}

let started = false;
/** follow every board opened from now on (index.ts, at startup) */
export function startPlaced() {
  if (started) return;
  started = true;
  onBoardOpen(watch);
}
