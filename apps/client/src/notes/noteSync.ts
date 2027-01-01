/**
 * A note page's words, for a card on a grid that shows it (docs/notes.md §3). The grid is the window's board
 * (sync/board.ts); the page is another board, so a card showing it opens a small second sync to that board:
 * its own Y.Doc and socket, the standard y-protocols exchange, nothing else (no awareness, no copy kept on
 * the device). Every card showing one page shares one sync; it closes a moment after the last one goes.
 *
 * The page's socket answers under the page's own role, so a viewer of the page writes nothing through a
 * card (the server drops it) and the card says it's read-only. A page this person can't see doesn't open.
 */

import { useEffect, useState, useSyncExternalStore } from "react";
import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import { NOTE_BODY, boardMaps, noteTextOf, setNoteText, type NoteDoc } from "@foundation/protocol";
import { api, openSocket } from "../lib/api";
import { FLOWFORM } from "../backend/line";
import { fetchCapabilities } from "../lib/capabilities";
import { archiveGrid, grids } from "../lib/grids";

const MSG_SYNC = 0;

export type PageStatus = "connecting" | "live" | "offline" | "locked";

class PageSync {
  doc = new Y.Doc();
  status: PageStatus = "connecting";
  text = "";
  private ws: WebSocket | null = null;
  private closed = false;
  /** who waits for the server's next answer (settled) */
  private answers: Array<() => void> = [];
  private retry = 0;
  private subs = new Set<() => void>();
  users = 0;
  private epoch: string | null = null;
  closing: ReturnType<typeof setTimeout> | null = null;

  constructor(public id: string) {
    this.doc.on("update", (u: Uint8Array, origin: unknown) => {
      this.read();
      if (origin === this) return;
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      syncProtocol.writeUpdate(enc, u);
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(encoding.toUint8Array(enc));
    });
    void this.connect();
  }

  private read() {
    const body = boardMaps(this.doc).objects.get(NOTE_BODY);
    const t = body ? noteTextOf(this.doc, body) : "";
    if (t !== this.text) {
      this.text = t;
      this.emit();
    }
  }

  private set(s: PageStatus) {
    if (this.status === s) return;
    this.status = s;
    this.emit();
  }

  private emit() {
    for (const f of this.subs) f();
  }

  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };

  private async connect() {
    if (this.closed) return;
    // the page's epoch says it is there for this person: a 404 is a page they can't see, or none
    let epoch: string;
    try {
      epoch = (await api<{ epoch: string }>(`/api/boards/${encodeURIComponent(this.id)}/epoch`)).epoch;
    } catch (e) {
      if (/404|no such board/i.test(String((e as Error).message))) return this.set("locked");
      this.set("offline");
      setTimeout(() => void this.connect(), this.backoff());
      return;
    }
    // a copy we hold says which board it came from (the server refuses one of a page since made again)
    this.epoch ??= epoch;
    let ws: WebSocket;
    try {
      ws = await openSocket(`/sync/${encodeURIComponent(this.id)}`, `epoch=${encodeURIComponent(this.status === "connecting" ? "" : this.epoch)}`);
    } catch {
      this.set("offline");
      setTimeout(() => void this.connect(), this.backoff());
      return;
    }
    if (this.closed) return void ws.close();
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      syncProtocol.writeSyncStep1(enc, this.doc);
      ws.send(encoding.toUint8Array(enc));
    };
    ws.onmessage = (ev) => {
      const dec = decoding.createDecoder(new Uint8Array(ev.data as ArrayBuffer));
      if (decoding.readVarUint(dec) !== MSG_SYNC) return;
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      const kind = syncProtocol.readSyncMessage(dec, enc, this.doc, this);
      if (encoding.length(enc) > 1) ws.send(encoding.toUint8Array(enc));
      if (kind === syncProtocol.messageYjsSyncStep2) {
        this.set("live");
        this.answers.splice(0).forEach((f) => f());
      }
    };
    ws.onclose = () => {
      this.ws = null;
      if (this.closed) return;
      this.set("offline");
      setTimeout(() => void this.connect(), this.backoff());
    };
  }

  private backoff() {
    return Math.min(15_000, 400 * 2 ** this.retry++) * (0.75 + Math.random() * 0.5);
  }

  private undoer: Y.UndoManager | null = null;
  /** what this person wrote on the page here, to take back (as a grid's own note has: sync/board.ts noteUndoManager) */
  history(): Y.UndoManager | null {
    const t = boardMaps(this.doc).noteText.get(NOTE_BODY);
    if (!t) return null;
    if (this.undoer?.scope[0] === t) return this.undoer;
    this.undoer?.destroy();
    return (this.undoer = new Y.UndoManager(t, { trackedOrigins: new Set(["page-card"]), captureTimeout: 500 }));
  }

  /** the page's words, written as the smallest edit (someone typing elsewhere in it keeps theirs) */
  write(md: string) {
    if (this.status === "locked") return;
    this.doc.transact(() => setNoteText(this.doc, NOTE_BODY, md), "page-card");
  }

  /** the server has everything written here: it takes a socket's messages in order, so its answer to a question asked now says so */
  settled(ms = 15_000): Promise<void> {
    return new Promise((done, fail) => {
      const t = setTimeout(() => fail(new Error("The server didn't answer. Check the connection and try again.")), ms);
      this.answers.push(() => (clearTimeout(t), done()));
      if (this.ws?.readyState !== WebSocket.OPEN) return; // its first answer, once it is open
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      syncProtocol.writeSyncStep1(enc, this.doc);
      this.ws.send(encoding.toUint8Array(enc));
    });
  }

  close() {
    this.closed = true;
    this.ws?.close();
    this.doc.destroy();
  }
}

const open = new Map<string, PageSync>();

function take(id: string): PageSync {
  let s = open.get(id);
  if (!s) open.set(id, (s = new PageSync(id)));
  if (s.closing) clearTimeout(s.closing);
  s.closing = null;
  s.users++;
  return s;
}

function give(s: PageSync) {
  if (--s.users > 0) return;
  // a card that only re-mounted (moved, zoomed) keeps the sync
  s.closing = setTimeout(() => {
    if (s.users > 0) return;
    open.delete(s.id);
    s.close();
  }, 4000);
}

/** a note page's words and how its sync stands, for a card showing it */
export function useNotePage(id: string | undefined): { text: string; status: PageStatus; write(md: string): void; history(): Y.UndoManager | null } | null {
  const [sync, setSync] = useState<PageSync | null>(null);
  useEffect(() => {
    if (!id) return;
    const s = take(id);
    setSync(s);
    return () => give(s);
  }, [id]);
  const snap = useSyncExternalStore(
    (f) => (sync ? sync.subscribe(f) : () => {}),
    () => (sync ? `${sync.status}\u0000${sync.text}` : ""),
  );
  if (!id || !sync) return null;
  const [status, ...rest] = snap.split("\u0000");
  return { status: (status || "connecting") as PageStatus, text: rest.join("\u0000"), write: (md) => sync.write(md), history: () => sync.history() };
}

// dev: the open page syncs, for headless checks
if ((import.meta.env?.DEV || import.meta.env?.VITE_E2E_HOOKS) && typeof window !== "undefined") (window as unknown as { __foundationPages: () => string[] }).__foundationPages = () => [...open.keys()];

/**
 * The team's server keeps boards and has none of the board tools (`capabilities.grids` is "sync"), so there the three
 * things below are done from here, as this person, over the board's own socket and under their role on it.
 */
const boardsOnly = async () => !FLOWFORM && (await fetchCapabilities()).grids === "sync";

/** a change to a board that isn't the window's own, kept by the server before this returns */
async function changeBoard<T>(id: string, change: (doc: Y.Doc) => T): Promise<T> {
  if (grids().find((b) => b.id === id)?.role === "viewer") throw new Error("View only: you can read this but not change it");
  const sync = take(id);
  try {
    await sync.settled();
    const out = sync.doc.transact(() => change(sync.doc), "page-card");
    await sync.settled();
    return out;
  } finally {
    give(sync);
  }
}

/** put a note page on a section of a grid (place_note: a write to the grid, checked by the server) */
export async function placeNote(boardId: string, note: string, section?: string): Promise<string | null> {
  try {
    if (await boardsOnly()) {
      const name = grids().find((b) => b.id === note)?.name ?? "Note";
      await changeBoard(boardId, (doc) => putNoteCard(doc, note, name, section));
      return null;
    }
    await api(`/api/boards/${encodeURIComponent(boardId)}/tools/place_note`, { method: "POST", json: { note, section, request_id: `place-${note}-${section ?? ""}-${Date.now()}` } });
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** a card showing the note page `ref` in `section`, else the grid's first open one; one a section (as the server's place_note) */
export function putNoteCard(doc: Y.Doc, ref: string, name: string, section?: string): NoteDoc {
  const m = boardMaps(doc);
  const there = [...m.sections.values()].filter((s) => !s.archived);
  // (a section that holds sections, or an app, holds no cards)
  const open = there.filter((s) => !s.host && !there.some((c) => c.parent === s.id)).sort((a, b) => a.r0 - b.r0 || a.c0 - b.c0);
  const sec = section ? open.find((s) => s.id === section) : open[0];
  if (!sec) throw new Error("There is no section there to put it in");
  const had = [...m.objects.values()].find((o) => o.kind === "note" && o.ref === ref && o.sectionId === sec.id) as NoteDoc | undefined;
  if (had) return had;
  const card: NoteDoc = { id: `note_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`, kind: "note", sectionId: sec.id, name, ref, x: 0, y: 0, float: false, bornAt: Date.now(), w: 420, h: 320 };
  m.objects.set(card.id, card);
  return card;
}

/** a grid's own note becomes a note page (make_note_page): the card stays, showing it */
export async function makeNotePage(boardId: string, card: string): Promise<{ id: string } | string> {
  try {
    if (await boardsOnly()) return await makePageHere(boardId, card);
    const { result } = await api<{ result: { id: string } }>(`/api/boards/${encodeURIComponent(boardId)}/tools/make_note_page`, { method: "POST", json: { id: card, request_id: `make-${card}` } });
    window.dispatchEvent(new Event("foundation:boards"));
    return result;
  } catch (e) {
    return (e as Error).message;
  }
}

/** the page first, its words kept by the server, and only then the card's own words let go of */
async function makePageHere(boardId: string, card: string): Promise<{ id: string }> {
  const noteOf = (doc: Y.Doc) => {
    const o = boardMaps(doc).objects.get(card);
    if (!o || o.kind !== "note") throw new Error("That note isn't on the grid any more");
    return o as NoteDoc;
  };
  const was = await changeBoard(boardId, (doc) => ({ note: noteOf(doc), words: noteTextOf(doc, noteOf(doc)) }));
  if (was.note.ref) return { id: was.note.ref };
  const { id } = await api<{ id: string }>("/api/boards", { method: "POST", json: { kind: "note", name: was.note.name, request_id: `make-${card}-${crypto.randomUUID()}` } });
  try {
    await changeBoard(id, (doc) => setNoteText(doc, NOTE_BODY, was.words));
    await changeBoard(boardId, (doc) => {
      const now = noteOf(doc);
      if (noteTextOf(doc, now) !== was.words) throw new Error("Someone was writing in that note. Try again");
      const { text: _old, ...rest } = now as NoteDoc & { text?: string };
      boardMaps(doc).objects.set(card, { ...rest, ref: id });
      boardMaps(doc).noteText.delete(card);
    });
  } catch (e) {
    // the card still has its words: the page made for them is put away
    await archiveGrid(id);
    throw e;
  }
  window.dispatchEvent(new Event("foundation:boards"));
  return { id };
}

/** a note page out of Notes, its words kept (archive_note_page); null when it went, else why not */
export async function archiveNotePage(id: string): Promise<string | null> {
  if (await boardsOnly()) return archiveGrid(id);
  try {
    await api(`/api/boards/${encodeURIComponent(id)}/tools/archive_note_page`, { method: "POST", json: { confirm: true, request_id: `archive-${id}` } });
    window.dispatchEvent(new Event("foundation:boards"));
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** a note page in the hand, dragged from the side pane onto a section */
export const NOTE_PAGE_MIME = "application/x-foundation-note";
