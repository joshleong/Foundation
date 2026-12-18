/**
 * Only these maps write a whole record for one changed field. Keep its first
 * value while offline. Text, cells and the other shared types stay with Yjs.
 * A journal lives alongside its Y.Doc, in the same account's IndexedDB.
 */
import { BOARD, boardMaps, tableCellsOf } from "@foundation/protocol";
import { equalityDeep as equal } from "lib0/function";
import * as Y from "yjs";

const records = [BOARD.objects, BOARD.sections, BOARD.links, BOARD.grid] as const;
type MapName = typeof records[number];
type Fields = Record<string, unknown>;
type Change = { name: MapName; key: string; before?: Fields; removedContent?: unknown };

function content(doc: Y.Doc, key: string) {
  const maps = boardMaps(doc);
  if (maps.noteText.has(key)) return maps.noteText.get(key)?.toString();
  if (maps.cells.has(key)) return tableCellsOf(doc, key);
  return null;
}

/** Only the account that owns the copy can send it, under its current grid role. */
export function access(board: string, owner: string, user: { id: string } | null, boards: { id: string; role: string }[]) {
  if (user?.id !== owner) return null;
  const role = boards.find(b => b.id === board)?.role;
  return role === "member" || role === "admin" ? "write" : role === "viewer" ? "read" : null;
}

/** A live update can be in flight when the connection or window closes. */
export function aheadOfServer(device: Y.Doc, vector: Uint8Array) {
  const theirs = Y.decodeStateVector(vector);
  for (const [id, clock] of Y.decodeStateVector(Y.encodeStateVector(device))) {
    if (clock > (theirs.get(id) ?? 0)) return true;
  }
  return false;
}

/** A delete without an insertion advances no clock. Step 2 carries the
 * server's complete delete set even when there are no new records. */
export function missingDeletes(device: Y.Doc, reply: Uint8Array) {
  const local = Y.snapshot(device).ds;
  if (!local.clients.size) return false;
  const { ds } = Y.decodeUpdate(reply);
  return !Y.equalDeleteSets(ds, Y.mergeDeleteSets([ds, local]));
}

export class OfflineChanges {
  private changes = new Map<string, Change>();
  private saved = -1;
  legacy = false;

  track(doc: Y.Doc, offline: (origin: unknown) => boolean) {
    for (const name of records) {
      doc.getMap<Fields>(name).observe((event, tx) => {
        if (!offline(tx.origin)) return;
        for (const [key, change] of event.changes.keys) {
          const id = name + ":" + key;
          if (!this.changes.has(id)) this.changes.set(id, { name, key, before: change.oldValue as Fields | undefined });
        }
      });
    }
  }

  // Text and cells have their own clocks. A changed paragraph must protect
  // its card from a concurrent offline removal even when its title didn't change.
  removing(doc: Y.Doc, key: string) {
    const name = BOARD.objects;
    const id = name + ":" + key;
    const change: Change = this.changes.get(id) ?? { name, key, before: doc.getMap<Fields>(name).get(key) };
    if (change.removedContent !== undefined) return;
    change.removedContent = content(doc, key);
    this.changes.set(id, change);
    this.saved = -1;
  }

  // Called on a local update. Typing or dragging the same card again costs no writes.
  checkpoint(epoch: string) {
    if (this.saved === this.changes.size) return;
    this.saved = this.changes.size;
    return JSON.stringify({ epoch, changes: [...this.changes.values()], legacy: this.legacy });
  }

  restore(raw: unknown, epoch: string): boolean {
    if (!epoch || typeof raw !== "string") return false;
    try {
      const journal = JSON.parse(raw) as { epoch: string; changes: Change[]; legacy?: boolean };
      if (journal.epoch !== epoch || !Array.isArray(journal.changes) ||
          !journal.changes.every(c => records.includes(c.name) && typeof c.key === "string")) return false;
      for (const change of journal.changes) this.changes.set(change.name + ":" + change.key, change);
      this.legacy = !!journal.legacy;
      this.saved = this.changes.size;
      return true;
    } catch { return false; }
  }

  clear() {
    this.changes.clear();
    this.legacy = false;
    this.saved = -1;
  }

  /** Called once with the server's independent Step 2, before sending anything. */
  reconcile(device: Y.Doc, server: Y.Doc, origin: unknown) {
    const epoch = boardMaps(server).meta.get("epoch");
    if (!epoch || boardMaps(device).meta.get("epoch") !== epoch) throw new Error("Different grid epoch");
    const repairs = [...this.changes.values()].map(({ name, key, before, removedContent }) => {
      const local = device.getMap<Fields>(name).get(key);
      const remote = server.getMap<Fields>(name).get(key);
      const edited = !local && remote && removedContent !== undefined && !equal(removedContent, content(server, key));
      return { name, key, value: edited ? remote : merge(name, before, local, remote) };
    });
    if (this.legacy) {
      // An older client left no before-images. Only an insertion with no
      // predecessor proves a key is new here, rather than deleted on the server.
      const created = new Set<string>();
      for (const item of Y.decodeUpdate(Y.encodeStateAsUpdate(device, Y.encodeStateVector(server))).structs) {
        if (item instanceof Y.Item && !item.origin && typeof item.parent === "string" && item.parentSub != null)
          created.add(item.parent + ":" + item.parentSub);
      }
      // A server value already visible at the device's clocks is a known
      // predecessor. Yjs can safely keep our edit or deletion in that case.
      const known = Y.createSnapshot(Y.snapshot(server).ds, Y.decodeStateVector(Y.encodeStateVector(device)));
      for (const name of records) {
        const local = device.getMap<Fields>(name);
        const remote = server.getMap<Fields>(name);
        for (const key of new Set([...local.keys(), ...remote.keys()])) {
          if (this.changes.has(name + ":" + key)) continue;
          if (remote.has(key) ? Y.typeMapGetSnapshot(remote, key, known) : created.has(name + ":" + key)) continue;
          repairs.push({ name, key, value: remote.get(key) });
        }
      }
    }
    // A remote transaction must not generate local clocks: Yjs would take
    // this for a client-id collision. Give repairs their own, non-undoable step.
    Y.applyUpdate(device, Y.encodeStateAsUpdate(server, Y.encodeStateVector(device)), origin);
    device.transact(() => {
      for (const { name, key, value } of repairs) {
        const map = device.getMap<Fields>(name);
        if (!equal(map.get(key), value)) {
          if (value) map.set(key, value);
          else map.delete(key);
        }
        // Deleting a card locally also removed its shared content. When a
        // server edit saves the card, put its contents back with it.
        if (name === BOARD.objects && value) {
          const here = boardMaps(device), there = boardMaps(server);
          const text = there.noteText.get(key), cells = there.cells.get(key);
          if (text && !here.noteText.has(key)) here.noteText.set(key, text.clone());
          if (cells && !here.cells.has(key)) here.cells.set(key, cells instanceof Y.Map ? cells.clone() : cells);
        }
      }
    }, origin);
    return Y.encodeStateAsUpdate(device, Y.encodeStateVector(server));
  }
}

// A placement and its coordinate system move together. Don't mix the x of
// one move with the y (or parent section) of another.
const position = ["sectionId", "x", "y", "float", "side", "pinned", "free", "flowAt", "cell", "modePlace", "z"];
const span = ["parent", "c0", "c1", "r0", "r1"];

function merge(name: MapName, before?: Fields, local?: Fields, remote?: Fields): Fields | undefined {
  if (!before) return remote ?? local;
  if (!remote || equal(before, local)) return remote;
  if (equal(before, remote)) return local;
  if (!local || remote.kind !== local.kind || remote.kind !== before.kind) return remote;
  const result = { ...remote };
  const group = name === BOARD.objects ? position : name === BOARD.sections ? span : [];
  const moved = group.some(key => !equal(before[key], remote[key]));
  for (const key of new Set([...Object.keys(before), ...Object.keys(local)])) {
    if (moved && group.includes(key)) continue;
    if (equal(before[key], local[key]) || !equal(before[key], remote[key])) continue;
    if (key in local) result[key] = local[key];
    else delete result[key];
  }
  return result;
}
