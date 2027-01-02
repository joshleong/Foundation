/**
 * Live board sync. The grid's store (state/store.ts) stays the fast local
 * model the 60 fps hot paths read; this module mirrors it into the board's
 * Y.Doc and back:
 *
 *   local edit → store.set() → syncHook → diff by id → Y transaction (origin LOCAL)
 *   remote edit → Y update → observe → rebuild changed slices → applyRemote()
 *
 * Diffs are by object identity (the store replaces what it changes), so a
 * drag frame touches one key. Section scroll stays local; the document holds
 * only what everyone shares. Cursors and selections ride on awareness.
 *
 * A note's text is its own Y.Text (schema 3): a keystroke becomes the
 * smallest insert/delete, so two people typing in one note both keep their
 * words, and the note's card (position, size) is never rewritten by typing.
 * A table's cells are a Y.Map per table (schema 4): an edit writes only the
 * cells it changed, so two people editing one table both land.
 * A huddle's live state is in `huddles` (schema 6), written by the server
 * alone: the store shows it on the panel, but it never goes back into the
 * card, so moving a huddle while someone joins can't overwrite who's in it.
 *
 * Transport: y-protocols over WebSocket at /sync/:board, with backoff
 * reconnect; the session cookie authenticates it.
 *
 * Offline: every board keeps a copy on this device (IndexedDB). It opens
 * from that copy before the server answers (or without it), edits made
 * offline are saved there, and the reconnect handshake sends them. A copy
 * only merges into the board it came from: if the server's board has a
 * different epoch (deleted and made again), the copy is set aside.
 *
 * **flowform-server (M2, the desktop app):** a room is a Foundation board read
 * through the Rust side's bridge (flowform/roomBridge.ts ↔ src-tauri
 * flowform/room.rs), not y-protocols. It is read-only: nothing is sent, local
 * edits snap back (as for a viewer), and there is no device copy. Every whole
 * board the bridge delivers (the first sync, and the first after each
 * reconnect) becomes a NEW BoardSync on a new Y.Doc that replaces this one: a
 * board migrated again has another Yjs history, so the old doc is thrown away,
 * never merged. Presence is the room's peers (who's here, by name).
 */

import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as awarenessProtocol from "y-protocols/awareness";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import { IndexeddbPersistence } from "y-indexeddb";
import { dropVectors, readTracks, setVectorNodes, vectorMap, vectorNodesOf, type VectorNode, BOARD_SCHEMA, sectionLayoutFrom, sectionModeFrom, type CadNote, type GridTracks, LOCAL_GRID_ID, NOTE_BODY, boardMaps, cadNotesByCard, dropCadNote, dropCadNotes, setCadNote, workersOf, huddleStateOf, noteTextOf, setNoteText, setTableCells, tableCellMap, tableCellsOf, type HuddleState, type ObjectDoc, type UserInfo } from "@foundation/protocol";
import { ROOT, applyRemote, blankStore, getState, seeMoved, setSyncHook, type AnyObject, type AppState, type PanelMeta, type Section } from "../state/store";
import { workbook } from "../engine/workbook";
import { gridArrives } from "../lib/arriving";
// schema 7: a section's fields this client doesn't draw (legacy, frame, …) survive its rewrites
import { toSectionDoc } from "./records";
import { SERVER, api, openSocket } from "../lib/api";
import { scopedCopyKey } from "./copyKey";
import { OfflineChanges, access, aheadOfServer, missingDeletes } from "./reconnect";
import { toast } from "../state/ui";
import { FLOWFORM_REMOTE, FlowformRoomLink, tauriOpenRoom, type OpenRoom, type RoomState } from "../flowform/roomBridge";
import { inDesktopApp } from "../backend/native";
import { FLOWFORM } from "../backend/line";
import { currentServer } from "../backend/targets";
import { report } from "../backend/gates";
import { BackendError } from "../backend/errors";
import { colorOf } from "../backend/mapping";

let flowformOverride: { open: OpenRoom } | null = null;
/** tests: boards come from this stand-in for the Rust side (null: the desktop app's own) */
export function setFlowformRoomsForTests(open: OpenRoom | null) {
  flowformOverride = open ? { open } : null;
}
/** boards are flowform-server rooms, read through the Rust side (the Beta line's desktop app, M2) */
const flowformBoards = () => !!flowformOverride || (FLOWFORM && inDesktopApp());

const NONE_DRAWN: CadNote[] = [];
const NO_SHAPES: VectorNode[] = [];
const LOCAL = Symbol("local");
/** this device's own housekeeping (a legacy note given its shared text): local, but not a step anyone can undo */
const QUIET = Symbol("quiet");
const mine = (origin: unknown) => origin === LOCAL || origin === QUIET;
const MSG_SYNC = 0;
const MSG_AWARENESS = 1;
/** the server: this grid's timeline has something new (only the time; the timeline is read again as this person) */
const MSG_TIMELINE = 2;

export type SyncStatus = "connecting" | "live" | "offline";

type Kind = "table" | "map" | "note" | "media" | "panel";
const SLICE: Record<Kind, "tables" | "maps" | "notes" | "media" | "panels"> = {
  table: "tables",
  map: "maps",
  note: "notes",
  media: "media",
  panel: "panels",
};

function kindOf(o: AnyObject): Kind {
  if ("panel" in o) return "panel";
  if ("cols" in o) return "table";
  if ("sourceTableId" in o) return "map";
  if ("media" in o) return "media";
  return "note";
}

export interface PeerState {
  clientId: number;
  user: { name: string; color: string; email?: string; agent?: boolean };
  cursor?: { x: number; y: number } | null;
  focus?: string | null;
  /** one of the crew: a visible agent the server runs (apps/server/src/crew.ts) */
  crew?: CrewPresence;
  /** an agent seated in an open huddle here (apps/server/src/seatpresence.ts) */
  seat?: import("@foundation/protocol").SeatPresence;
}

export interface CrewPresence {
  id: string;
  /** A public turn of a Council seat. Ordinary crew cursors can share the same name. */
  seatId?: string;
  /** 0–5: which of the crew colours (--color-crew-n) */
  hue: number;
  /** the person who asked (user id) and their name */
  asker: string;
  askerName: string;
  /** the agent that called this one in */
  lead?: string;
  leadName?: string;
  task: string;
  /** which agent it is: "claude" (the server's own) or "t3:<id>" (one of this computer's) */
  via?: string;
  doing: string;
  /** the tool step it is on reads or writes the grid; null between steps, absent from an older server */
  act?: import("@foundation/protocol").CrewAct | null;
  /** what its attention is on, for its cursor to show; absent from an older server */
  look?: import("@foundation/protocol").CrewLook | null;
  /** the huddle seat it works for: one cursor for both */
  huddleSeat?: string;
  /** where it's aiming; cell ("B3") or port when it points at something precise (point_at) */
  target: { id: string; kind: "object" | "section"; cell?: string; port?: string } | null;
  /** bring the person `to` (the asker) to `target`; a new nonce is a new ask */
  guide: { to: string; target: { id: string; kind: "object" | "section" }; name: string; note?: string; nonce: number } | null;
  status: "working" | "done" | "stopped" | "error";
  at: number;
  /** the run's plan, its latest reasoning and when it began (docs/agent-harness.md §2); absent from an older server */
  plan?: import("@foundation/protocol").CrewPlan | null;
  thought?: string;
  started?: number;
}

/** someone else writing in a note: their selection (from === to for a bare caret) */
export interface NoteCaret {
  clientId: number;
  name: string;
  color: string;
  from: number;
  to: number;
  /** where their caret is (from or to) */
  head: number;
}

class BoardSync {
  doc = new Y.Doc();
  awareness = new awarenessProtocol.Awareness(this.doc);
  status: SyncStatus = "connecting";
  private ws: WebSocket | null = null;
  private retry = 0;
  /** the store is wired to the doc: from this device's copy, or from the server's first answer */
  private ready = false;
  private idb: IndexeddbPersistence | null = null;
  /** changes made here that the server hasn't been sent yet (offline) */
  pending = false;
  /** the board on screen came from this device's copy (the server hasn't answered yet, or can't) */
  fromDevice = false;
  private closed = false;
  private applyingCells = false;
  private listeners = new Set<() => void>();
  private unsubWorkbook: (() => void) | null = null;
  /** a viewer: the server drops our updates, so local edits are put back from the doc */
  private readOnly = false;
  private reverting = false;
  /** a flowform-server room (read-only, through the Rust side): its stream, which outlives this board */
  private link: FlowformRoomLink | null = null;
  private keepLink = false;

  private copyKey = "";
  private changes = new OfflineChanges();
  /** Live edits can follow the upload while we wait for proof of its receipt. */
  private sending = false;

  constructor(
    public boardId: string,
    public user: UserInfo,
    /** flowform-server: the room's link (a board after a reconnect takes it over) and that whole board */
    private flowform: { link?: FlowformRoomLink; board?: Uint8Array } | null = null,
  ) {
    if (this.flowform) this.readOnly = true;
    this.awareness.setLocalState({ user: { name: user.name, color: user.color, email: user.email }, cursor: null, focus: null });
    const waiting = () => !this.sending || this.ws?.readyState !== WebSocket.OPEN;
    if (!this.flowform) this.changes.track(this.doc, origin => origin !== this && origin !== this.idb && waiting());
    this.doc.on("update", (update: Uint8Array, origin: unknown) => {
      // a flowform-server board is read-only: nothing is ever sent
      if (this.flowform) return;
      if (origin === this) return; // came from the server
      if (origin === this.idb) return; // this device's copy, loading
      if (this.readOnly) return;
      if (waiting()) {
        if (!this.pending) this.setPending(true);
        const saved = this.changes.checkpoint(boardMaps(this.doc).meta.get("epoch") as string);
        if (saved) void this.idb?.set("offline-v1", saved).catch(() => {});
        return;
      }
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      syncProtocol.writeUpdate(enc, update);
      this.send(encoding.toUint8Array(enc));
    });
    this.awareness.on("update", ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      if (origin !== "local") {
        this.refreshCarets();
        this.notify();
        return;
      }
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_AWARENESS);
      encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(this.awareness, added.concat(updated, removed)));
      this.send(encoding.toUint8Array(enc));
      // no notify: nothing here draws this window's own cursor, caret or focus (peers() leaves them out),
      // and notifying re-rendered every presence and crew view on each move of your own pointer
    });
    const m = boardMaps(this.doc);
    // what comes in before the store is this board's is brought over whole, once (wire): piece by piece, the cards of the
    // grid that was open stood among this one's until then
    const theirs = (origin: unknown) => this.ready && !mine(origin);
    m.objects.observe((e) => theirs(e.transaction.origin) && this.pullObjects([...e.keysChanged]));
    m.sections.observe((e) => theirs(e.transaction.origin) && this.pullSections());
    m.grid.observe((e) => theirs(e.transaction.origin) && this.pullGrid());
    m.links.observe((e) => theirs(e.transaction.origin) && this.pullLinks());
    m.cells.observeDeep((events, tx) => {
      if (!theirs(tx.origin)) return;
      const ids = new Set<string>();
      for (const e of events) {
        if (e.target === m.cells) for (const k of (e as Y.YMapEvent<unknown>).keysChanged) ids.add(k);
        else if (typeof e.path[0] === "string") ids.add(e.path[0]);
      }
      this.pullCells([...ids]);
    });
    m.noteText.observeDeep((events, tx) => {
      if (!theirs(tx.origin)) return;
      const ids = new Set<string>();
      for (const e of events) {
        if (e.target === m.noteText) for (const k of (e as Y.YMapEvent<Y.Text>).keysChanged) ids.add(k);
        else if (typeof e.path[0] === "string") ids.add(e.path[0]);
      }
      this.pullNoteText([...ids]);
    });
    // the server's word on who's in each huddle: only the server writes it, so every change is remote
    m.huddles.observe((e) => this.ready && this.pullHuddles([...e.keysChanged]));
    m.activity.observe(() => this.notify());
    m.workers.observe(() => this.notify());
    m.cadNotes.observe(() => {
      this.drawn = null;
      for (const fn of this.drawnListeners) fn();
    });
    m.vectors.observeDeep((events) => {
      const cards = new Set<string>();
      for (const e of events) {
        if (e.target === m.vectors) for (const k of (e as Y.YMapEvent<unknown>).keysChanged) cards.add(k);
        else if (typeof e.path[0] === "string") cards.add(e.path[0]);
      }
      for (const card of cards) {
        this.shapes.delete(card);
        for (const fn of this.shapeListeners.get(card) ?? []) fn();
      }
    });
    void this.start();
  }

  /** The server reset this board. Leave the old copy and its waiting edits in their own slot. */
  private setAside() {
    this.closed = true;
    this.ws?.close();
    toast("This board was reset on the server, so this device's copy was set aside. Reloading…", "warn");
    setTimeout(() => window.location.reload(), 1200);
  }

  /** changes waiting for the server, remembered across a reload */
  private setPending(on: boolean) {
    this.pending = on;
    try {
      if (on) localStorage.setItem(`foundation-pending:${this.copyKey}`, "1");
      else localStorage.removeItem(`foundation-pending:${this.copyKey}`);
    } catch { /* private window */ }
    this.notify();
  }

  // ---------- flowform-server (read-only) ----------

  private startFlowform() {
    const f = this.flowform!;
    const open = flowformOverride?.open ?? tauriOpenRoom;
    this.link = f.link ?? new FlowformRoomLink(currentServer(), this.boardId, this.user.name || null, open);
    this.link.hold({
      board: (update) => this.flowformBoard(update),
      update: (update) => {
        if (this.ready) Y.applyUpdateV2(this.doc, update, FLOWFORM_REMOTE);
      },
      changed: () => this.flowformChanged(),
    });
    if (f.board) this.flowformBoard(f.board);
    else this.flowformChanged();
  }

  /** a whole board: the first one fills this doc; a later one (after a reconnect) is a new BoardSync */
  private flowformBoard(update: Uint8Array) {
    if (this.closed) return;
    if (this.ready) return replaceBoard(this, this.link!, update);
    Y.applyUpdateV2(this.doc, update, FLOWFORM_REMOTE);
    this.wire(false);
    this.flowformChanged();
  }

  private flowformChanged() {
    const st = this.link?.state;
    if (!st) return;
    this.setStatus(st.status === "live" && this.ready ? "live" : st.status === "connecting" || st.status === "syncing" ? "connecting" : "offline");
    // a refusal that is the whole shell's (update required, signed out): its gate or the sign-in page
    if (st.status === "ended" && st.reason === "gate" && this.link?.lastGate) {
      const gate = this.link.lastGate;
      this.link.lastGate = null;
      report(new BackendError(gate, currentServer()));
    }
    this.notify();
  }

  /** where the room is (flowform-server boards; null for any other) */
  roomState(): RoomState | null {
    return this.link ? this.link.state : null;
  }

  /** hand the link on to the board that replaces this one */
  releaseLink() {
    this.keepLink = true;
  }

  private async start() {
    if (this.flowform) return this.startFlowform();
    const origin = SERVER || window.location.origin;
    const base = scopedCopyKey(this.boardId, origin, this.user.id);
    this.copyKey = copyKeyOf(this.boardId, this.user.id);
    // asked while the copy is read, never waited for before it is shown: what is on this device is on the screen first
    const asked = fetchEpoch(this.boardId);
    // left a moment ago, or read ahead (warmBoard): it is in memory, and shows in the frame it was asked for. Never one
    // with changes the server hasn't had: those come from the copy below, with what it needs to send them
    const held = recent.get(this.copyKey);
    if (held && !waitingToSend(this.copyKey)) {
      // (not in the constructor: whoever asked for this board has it to look at first)
      await null;
      if (this.closed) return;
      Y.applyUpdate(this.doc, held, this);
      this.fromDevice = true;
      this.wire(false);
    }
    try {
      this.idb = new IndexeddbPersistence("foundation-board:" + this.copyKey, this.doc);
      await this.idb.whenSynced;
      const saved = await this.idb.get("offline-v1");
      if (this.closed) return;
      const epoch = boardMaps(this.doc).meta.get("epoch") as string | undefined;
      const hasCopy = !!epoch || boardMaps(this.doc).sections.size > 0;
      if (epoch) {
        // IndexedDB may have been evicted while an older waiting mark survived.
        this.pending = waitingToSend(this.copyKey);
        if (this.changes.restore(saved, epoch)) this.pending = true;
        else if (this.pending) this.changes.legacy = true;
      }
      // (a note page has no sections: its words are its board)
      if (boardMaps(this.doc).sections.size > 0 || boardMaps(this.doc).objects.has(NOTE_BODY)) {
        this.fromDevice = true;
        this.wire(false);
      }
      const served = hasCopy ? await asked : null;
      if (this.closed) return;
      // the server's board was made again since this copy: it is never merged into it. The copy, and anything waiting in
      // it, stays in its own slot, and the board starts again in a new one
      if (served && epoch !== served) return this.startAgain(base, served);
    } catch {
      /* no IndexedDB here (a private window): online only */
    }
    if (!this.closed) void this.connect();
  }

  /** the server has another board under this name: this one, and its copy, are put aside for a new one */
  private startAgain(base: string, epoch: string) {
    slots.set(base, epoch);
    try { localStorage.setItem("foundation-epoch:" + base, epoch); } catch { /* private window */ }
    toast("This board was reset on the server, so this device's older copy was set aside.", "warn");
    if (current !== this) return;
    this.destroy();
    recent.delete(this.copyKey);
    // what the grid shows is the old board's: none of it is offered to the new one
    blankStore();
    storeOf = null;
    current = new BoardSync(this.boardId, this.user);
    for (const fn of boardListeners) fn();
  }

  // ---------- transport ----------

  private async connect() {
    if (this.closed) return;
    this.setStatus("connecting");
    const mine = boardMaps(this.doc).meta.get("epoch") as string | undefined;
    // say which board we hold (empty: none yet); the server refuses a copy of a board it has since made again
    let ws: WebSocket;
    try {
      if (this.ready || this.pending || mine) {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 5000);
        const [{ user }, { boards }] = await Promise.all([
          api<{ user: UserInfo | null }>("/api/me", { signal: ctrl.signal, cache: "no-store" }),
          api<{ boards: { id: string; role: string }[] }>("/api/boards", { signal: ctrl.signal, cache: "no-store" }),
        ]).finally(() => { clearTimeout(t); ctrl.abort(); });
        if (this.closed) return;
        if (!mine) return this.setAside();
        const role = access(this.boardId, this.user.id, user, boards);
        this.setReadOnly(role !== "write");
        if (!role || (this.pending && this.readOnly)) throw new Error("Cannot rejoin as this editor");
      }
      // with a bearer (the app on another site's server) this first fetches a one-time ticket for the socket
      ws = await openSocket(`/sync/${encodeURIComponent(this.boardId)}`, `epoch=${encodeURIComponent(mine ?? "")}`);
    } catch {
      // no ticket (offline, or the server is restarting): as if the socket dropped
      if (this.closed) return;
      this.setStatus("offline");
      setTimeout(() => void this.connect(), this.backoff());
      return;
    }
    if (this.closed) return void ws.close();
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    // The server asks for our state first. Hold our answer until we have
    // its own Step 2. Only an unsent batch needs an independent, full copy.
    let server: Y.Doc | null = null;
    let sent: Uint8Array | null = null;
    const ask = (doc: Y.Doc) => {
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      syncProtocol.writeSyncStep1(enc, doc);
      ws.send(encoding.toUint8Array(enc));
    };
    ws.onopen = () => {
      if (this.pending) server = new Y.Doc();
      ask(server ?? this.doc);
      // said afresh: the server passes over a presence it has already heard, and it let go of this one when the last
      // connection closed
      const here = this.awareness.getLocalState();
      if (here) this.awareness.setLocalState(here);
      const aw = encoding.createEncoder();
      encoding.writeVarUint(aw, MSG_AWARENESS);
      encoding.writeVarUint8Array(aw, awarenessProtocol.encodeAwarenessUpdate(this.awareness, [this.doc.clientID]));
      ws.send(encoding.toUint8Array(aw));
    };
    ws.onmessage = (ev) => {
      if (this.closed || this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
      const dec = decoding.createDecoder(new Uint8Array(ev.data as ArrayBuffer));
      const type = decoding.readVarUint(dec);
      if (type === MSG_SYNC) {
        const kind = decoding.readVarUint(dec);
        const body = decoding.readVarUint8Array(dec);
        if (kind === syncProtocol.messageYjsSyncStep1) {
          if (!this.pending && !this.readOnly && aheadOfServer(this.doc, body)) {
            this.changes.legacy = true;
            this.setPending(true);
          }
          return;
        }
        if (kind === syncProtocol.messageYjsUpdate) {
          Y.applyUpdate(server ?? this.doc, body, this);
          return;
        }
        if (kind !== syncProtocol.messageYjsSyncStep2) return;
        if (mine && !server && !this.pending && !this.readOnly && missingDeletes(this.doc, body)) {
          this.changes.legacy = true;
          this.setPending(true);
        }
        if (this.pending && !server) {
          // A local edit landed while the first (incremental) request was in flight.
          server = new Y.Doc();
          return ask(server);
        }
        if (server) {
          Y.applyUpdate(server, body, this);
          if (this.readOnly) return ws.close();
          if (!mine || boardMaps(server).meta.get("epoch") !== mine) return this.setAside();
          if (!sent) {
            sent = this.changes.reconcile(this.doc, server, this);
            const enc = encoding.createEncoder();
            encoding.writeVarUint(enc, MSG_SYNC);
            syncProtocol.writeUpdate(enc, sent);
            ws.send(encoding.toUint8Array(enc));
            // Both servers answer in socket order. Ask for what they kept,
            // including delete sets, before removing the waiting mark.
            ask(server);
            this.sending = true;
            return;
          }
          if (!Y.snapshotContainsUpdate(Y.snapshot(server), sent)) return ws.close();
          Y.applyUpdate(this.doc, Y.encodeStateAsUpdate(server, Y.encodeStateVector(this.doc)), this);
          server.destroy();
          server = null;
          sent = null;
          this.changes.clear();
          void this.idb?.del("offline-v1").catch(() => {});
          this.setPending(false);
        } else Y.applyUpdate(this.doc, body, this);
        this.retry = 0;
        this.fromDevice = false;
        this.sending = true;
        this.wire(true);
        this.setStatus("live");
      } else if (type === MSG_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(this.awareness, decoding.readVarUint8Array(dec), this);
      } else if (type === MSG_TIMELINE) {
        window.dispatchEvent(new CustomEvent("foundation:timeline", { detail: { board: this.boardId, at: decoding.readVarUint(dec) } }));
      }
    };
    ws.onclose = (ev) => {
      server?.destroy();
      this.ws = null;
      this.sending = false;
      if (this.closed) return;
      // an admin changed my role here: the shell reads it again, the socket comes back under it
      if (ev.code === 4001) window.dispatchEvent(new Event("foundation:boards"));
      // the server's board was made again since ours: don't keep offering the old one
      if (ev.code === 4002) return void this.setAside();
      // the server could not read the grid or keep a change (1011): what this window sent may not be there, so it
      // is waiting again until the next handshake hands it over
      if (ev.code === 1011 && this.ready && !this.readOnly && !this.pending) {
        this.changes.legacy = true;
        this.setPending(true);
      }
      // this client is older than the server still works with: the update card says so; there's no point knocking again
      if (ev.code === 4426) {
        window.dispatchEvent(new CustomEvent("foundation:client-too-old"));
        return this.setStatus("offline");
      }
      this.setStatus("offline");
      setTimeout(() => void this.connect(), this.backoff());
    };
  }

  private backoff() {
    return Math.min(15_000, 400 * 2 ** this.retry++) * (0.75 + Math.random() * 0.5);
  }

  private send(data: Uint8Array) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(data);
  }

  private setStatus(s: SyncStatus) {
    if (this.status === s) return;
    this.status = s;
    this.notify();
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
  private notify() {
    for (const fn of this.listeners) fn();
  }

  // ---------- first sync: doc → store (or seed an empty board from the store) ----------

  /** wire the store to the doc, once: `seed` an empty board from the store (the server's first answer only) */
  private wire(seed: boolean) {
    if (this.ready) return;
    this.ready = true;
    if (storeOf !== this.boardId) gridArrives();
    const m = boardMaps(this.doc);
    // the This computer grid is laid by the server as it finds projects: never seeded from the store's starter. A note
    // page has no sections either, and isn't new: its board is only read
    if (m.sections.size === 0 && !m.objects.has(NOTE_BODY) && seed && !this.readOnly && this.boardId !== LOCAL_GRID_ID) {
      // the store still holds the grid that was open before this one: its sections and cards are not this one's
      if (storeOf !== null && storeOf !== this.boardId) blankStore();
      this.pushAll(getState());
    } else {
      this.pullGrid();
      this.pullSections();
      this.pullObjects(null);
      this.pullLinks();
      this.pullCells(null);
    }
    storeOf = this.boardId;
    for (const fn of boardListeners) fn();
    setSyncHook((next, prev) => this.push(next, prev));
    // from here on, what this device changes on the grid can be taken back (and put again): see undo()
    this.gridUndo = new Y.UndoManager([m.grid, m.sections, m.objects, m.links, m.cells, m.noteText, m.cadNotes, m.vectors], {
      trackedOrigins: new Set([LOCAL]),
      captureTimeout: 800,
    });
    this.gridUndo.on("stack-item-added", () => this.notify());
    this.gridUndo.on("stack-item-popped", () => this.notify());
    // the wires alone (the neuron view's history): your connections and disconnections, a step each
    this.wireUndo = new Y.UndoManager([m.links], { trackedOrigins: new Set([LOCAL]), captureTimeout: 0 });
    this.wireUndo.on("stack-item-added", () => this.notify());
    this.wireUndo.on("stack-item-popped", () => this.notify());
    this.unsubWorkbook = workbook.subscribeAll((tableId) => {
      if (!this.applyingCells && tableId) {
        if (this.readOnly) this.revert();
        else this.pushCells(tableId);
      }
    });
  }

  // ---------- store → doc ----------

  private pushAll(st: AppState) {
    this.doc.transact(() => {
      const m = boardMaps(this.doc);
      m.meta.set("schema", BOARD_SCHEMA);
      m.grid.set("tracks", st.grids[ROOT] ?? st.grid);
      for (const s of Object.values(st.allSections)) m.sections.set(s.id, toSectionDoc(s, st.grids[s.id]));
      for (const slice of Object.values(SLICE)) {
        for (const o of Object.values(st[slice]) as AnyObject[]) m.objects.set(o.id, toObjectDoc(o));
      }
      for (const n of Object.values(st.notes)) setNoteText(this.doc, n.id, n.text);
      for (const t of Object.keys(st.tables)) tableCellMap(this.doc, t);
      for (const l of Object.values(st.links)) m.links.set(l.id, l);
    }, LOCAL);
    for (const t of Object.keys(st.tables)) this.pushCells(t);
  }

  setReadOnly(on: boolean) {
    // a flowform-server board stays read-only whatever the role (no write path until M4)
    if (this.flowform) on = true;
    if (this.readOnly === on) return;
    this.readOnly = on;
    this.notify();
  }
  get isReadOnly() {
    return this.readOnly;
  }

  /** a viewer changed something locally: put the board back the way the doc has it */
  private revert() {
    if (this.reverting) return;
    this.reverting = true;
    queueMicrotask(() => {
      try {
        this.pullGrid();
        this.pullSections();
        this.pullObjects(null);
        this.pullLinks();
        this.pullCells(null);
      } finally {
        this.reverting = false;
      }
      viewOnlyNotice(!!this.flowform);
    });
  }

  private push(next: AppState, prev: AppState) {
    if (!this.ready) return;
    if (this.readOnly) {
      // only what everyone shares snaps back; camera, focus and scroll stay local
      const shared = next.grids !== prev.grids || next.allSections !== prev.allSections || next.archivedSections !== prev.archivedSections || next.links !== prev.links || Object.values(SLICE).some((k) => next[k] !== prev[k]);
      if (shared) this.revert();
      return;
    }
    const m = boardMaps(this.doc);
    this.doc.transact(() => {
      // every section at every depth, and every grid's tracks (the board's in "grid", a section's on it)
      if (next.grids[ROOT] && next.grids[ROOT] !== prev.grids[ROOT]) m.grid.set("tracks", next.grids[ROOT]);
      if (next.allSections !== prev.allSections || next.grids !== prev.grids || next.archivedSections !== prev.archivedSections) {
        for (const [id, s] of Object.entries(next.allSections)) {
          const p = prev.allSections[id];
          if (!p || p.name !== s.name || p.c0 !== s.c0 || p.c1 !== s.c1 || p.r0 !== s.r0 || p.r1 !== s.r1 || p.host !== s.host || p.parent !== s.parent || p.mode !== s.mode || p.layout !== s.layout || next.grids[id] !== prev.grids[id])
            m.sections.set(id, toSectionDoc(s, next.grids[id]));
        }
        // an archived section stays in the document (SectionDoc.archived), its cards with it; only a removed one goes
        for (const [id, s] of Object.entries(next.archivedSections)) if (prev.archivedSections[id] !== s) m.sections.set(id, toSectionDoc(s));
        for (const id of Object.keys(prev.allSections)) if (!next.allSections[id] && !next.archivedSections[id]) m.sections.delete(id);
        for (const id of Object.keys(prev.archivedSections)) if (!next.archivedSections[id] && !next.allSections[id]) m.sections.delete(id);
      }
      for (const slice of Object.values(SLICE)) {
        const a = next[slice] as Record<string, AnyObject>;
        const b = prev[slice] as Record<string, AnyObject>;
        if (a === b) continue;
        for (const [id, o] of Object.entries(a)) {
          const was = b[id];
          if (was === o) continue;
          if (slice === "notes") {
            const n = o as AnyObject & { text: string };
            const p = was as (AnyObject & { text: string }) | undefined;
            // typing touches only the text; the card is rewritten only when the card changed
            if (!p || !sameCard(p as unknown as Record<string, unknown>, n as unknown as Record<string, unknown>)) m.objects.set(id, toObjectDoc(o));
            if (!p || p.text !== n.text) setNoteText(this.doc, id, n.text);
          } else {
            m.objects.set(id, toObjectDoc(o));
            // a new table's cell map is made with it, in this same change (see tableCellMap)
            if (slice === "tables" && !was) tableCellMap(this.doc, id);
            if (slice === "panels" && !was && (o as { panel?: string }).panel === "vector") vectorMap(this.doc, id);
          }
        }
        for (const id of Object.keys(b)) {
          if (a[id]) continue;
          if ((slice === "notes" || slice === "tables") && (!this.sending || this.ws?.readyState !== WebSocket.OPEN))
            this.changes.removing(this.doc, id);
          m.objects.delete(id);
          if (slice === "notes") m.noteText.delete(id);
          if (slice === "panels") {
            dropCadNotes(this.doc, id);
            dropVectors(this.doc, id);
          }
        }
      }
      if (next.links !== prev.links) {
        for (const [id, l] of Object.entries(next.links)) if (prev.links[id] !== l) m.links.set(id, l);
        for (const id of Object.keys(prev.links)) if (!next.links[id]) m.links.delete(id);
      }
    }, LOCAL);
  }

  private pushCells(tableId: string) {
    const t = workbook.getTable(tableId);
    const m = boardMaps(this.doc);
    if (!t) {
      if (m.cells.has(tableId)) {
        if (!this.sending || this.ws?.readyState !== WebSocket.OPEN) this.changes.removing(this.doc, tableId);
        this.doc.transact(() => m.cells.delete(tableId), LOCAL);
      }
      return;
    }
    const raw: Record<string, string> = {};
    for (const [k, c] of t.cells) if (c.raw) raw[k] = c.raw;
    if (sameRecord(tableCellsOf(this.doc, tableId), raw)) return;
    // only the cells that differ: someone editing another cell keeps their edit
    this.doc.transact(() => setTableCells(this.doc, tableId, raw), LOCAL);
  }

  // ---------- doc → store ----------

  /** a grid that never had its columns or rows changed stores none: the standard ones, never those of the grid open before it */
  private pullGrid() {
    applyRemote({ grids: { ...getState().grids, [ROOT]: readTracks(this.doc) } });
  }

  /** every section, at every depth; a section with a grid of its own brings its tracks (the store derives what's in view) */
  private pullSections() {
    const st = getState();
    const allSections: Record<string, Section> = {};
    const archivedSections: Record<string, Section> = {};
    const grids: Record<string, GridTracks> = st.grids[ROOT] ? { [ROOT]: st.grids[ROOT] } : {};
    for (const s of boardMaps(this.doc).sections.values()) {
      const { grid, layout: raw, free: _free, mode: _mode, ...rest } = s;
      // one field in the store, read from either the document carries (protocol layout.ts)
      const mode = sectionModeFrom(s);
      if (mode !== "grid") (rest as Section).mode = mode;
      // any device writes a layout: only what is valid in it lays the section out
      const layout = sectionLayoutFrom(raw);
      if (layout) (rest as Section).layout = layout;
      // an archived section is off every grid: kept aside (with its cards) until someone restores it
      if (s.archived) {
        archivedSections[s.id] = { ...rest };
        continue;
      }
      allSections[s.id] = { ...rest };
      if (grid) grids[s.id] = grid;
    }
    applyRemote({ allSections, grids, archivedSections });
  }

  private pullObjects(keys: string[] | null) {
    const st = getState();
    const m = boardMaps(this.doc);
    const slices: Partial<Record<(typeof SLICE)[Kind], Record<string, AnyObject>>> = {};
    const slice = (k: Kind) => (slices[SLICE[k]] ??= { ...(st[SLICE[k]] as Record<string, AnyObject>) });
    if (keys === null) {
      for (const k of Object.keys(SLICE) as Kind[]) slices[SLICE[k]] = {};
      for (const o of m.objects.values()) slice(o.kind)[o.id] = fromObjectDoc(o, this.doc);
    } else {
      for (const id of keys) {
        const o = m.objects.get(id);
        if (o) {
          // a card whose kind changed (a note that became an image, say) leaves its old kind, or it shows twice
          for (const k of Object.keys(SLICE) as Kind[]) {
            if (k !== o.kind && (st[SLICE[k]] as Record<string, AnyObject>)[id]) {
              delete slice(k)[id];
              if (k === "table") workbook.removeTable(id);
            }
          }
          slice(o.kind)[id] = fromObjectDoc(o, this.doc);
        } else {
          for (const k of Object.keys(SLICE) as Kind[]) {
            const rec = st[SLICE[k]] as Record<string, AnyObject>;
            if (rec[id]) {
              delete slice(k)[id];
              if (k === "table") workbook.removeTable(id);
            }
          }
        }
      }
    }
    // the workbook must know every table before cells arrive. These are someone else's changes arriving: the
    // workbook's own change events mustn't be taken for this person's edit and pushed back (a remote resize
    // used to push this tab's cells, stale, over the board's: the rows a server or teammate had just written
    // in the same change were deleted — 2026-11-24, a fed table filled and grown at once came out empty)
    const resized: string[] = [];
    this.applyingCells = true;
    try {
      for (const t of Object.values(slices.tables ?? {}) as Array<{ id: string; name: string; cols: number; rows: number }>) {
        const existing = workbook.getTable(t.id);
        if (!existing) workbook.addTable(t.id, t.name, t.cols, t.rows);
        else {
          if (existing.name !== t.name) workbook.renameTable(t.id, t.name);
          if (existing.cols !== t.cols || existing.rows !== t.rows) {
            workbook.resize(t.id, t.cols, t.rows);
            resized.push(t.id);
          }
        }
      }
    } finally {
      this.applyingCells = false;
    }
    // cards that someone else (or an agent, or an undo) put in another section are seen to go there (quick/fly.ts)
    const gone = keys?.filter((id) => {
      const o = m.objects.get(id);
      const was = o && (st[SLICE[o.kind]] as Record<string, AnyObject> | undefined)?.[id];
      return was && was.sectionId !== o.sectionId;
    });
    seeMoved(gone ?? [], () => applyRemote(slices as Partial<AppState>));
    // cells that came in the same change, before the table grew to hold them: read them again at its new size
    if (resized.length && keys !== null) this.pullCells(resized);
  }

  private pullNoteText(ids: string[]) {
    const st = getState();
    const notes = { ...st.notes };
    let changed = false;
    for (const id of ids) {
      const n = notes[id];
      if (!n) continue;
      const text = noteTextOf(this.doc, n);
      if (text !== n.text) {
        notes[id] = { ...n, text };
        changed = true;
      }
    }
    if (changed) applyRemote({ notes });
  }

  /** a huddle's live state changed: show it on its panel in the store */
  private pullHuddles(ids: string[]) {
    const st = getState();
    const panels = { ...st.panels };
    let changed = false;
    for (const id of ids) {
      const p = panels[id];
      if (!p) continue;
      const huddle = huddleStateOf(this.doc, id);
      if (JSON.stringify(huddle) !== JSON.stringify(p.huddle)) {
        panels[id] = withHuddle(p, huddle);
        changed = true;
      }
    }
    if (changed) applyRemote({ panels });
  }

  private pullLinks() {
    applyRemote({ links: Object.fromEntries(boardMaps(this.doc).links.entries()) });
  }

  private pullCells(keys: string[] | null) {
    const m = boardMaps(this.doc);
    const ids = keys ?? [...m.cells.keys()];
    this.applyingCells = true;
    try {
      for (const tableId of ids) {
        const t = workbook.getTable(tableId);
        if (!t || !m.cells.has(tableId)) continue;
        const raw = tableCellsOf(this.doc, tableId);
        for (const [k, c] of t.cells) if (c.raw && !(k in raw)) setCellKey(tableId, k, "");
        for (const [k, v] of Object.entries(raw)) if (t.cells.get(k)?.raw !== v) setCellKey(tableId, k, v);
      }
    } finally {
      this.applyingCells = false;
    }
  }

  // ---------- writing in a note ----------

  /**
   * A note's shared text, for an editor to bind to (CodeMirror through
   * y-codemirror.next: each keystroke is its own Yjs insert/delete). Null
   * while the board isn't wired yet, or for a viewer.
   */
  noteYText(id: string): Y.Text | null {
    if (this.readOnly || !this.ready) return null;
    const m = boardMaps(this.doc);
    if (!m.noteText.has(id)) {
      // a legacy note with no Y.Text yet: give it one, from what the card shows
      const n = getState().notes[id];
      if (!n) return null;
      this.doc.transact(() => setNoteText(this.doc, id, n.text), QUIET);
    }
    return m.noteText.get(id) ?? null;
  }

  // ---------- undo and redo on the grid ----------

  /**
   * The grid's undo stack: everything *you* changed on this board (a card
   * moved, resized, removed or added, a section split or moved, a wire, a
   * table's cells, a card's flags), never what someone else or an agent did,
   * so taking a step back can't undo a teammate's work. It sits on the board's
   * Y.Doc: an undo is an ordinary change to the shared board (everyone sees the
   * card come back), and the store follows it the way it follows a remote
   * edit. In a note ⌘Z is the note's own (noteUndoManager); from the grid its
   * words come back a phrase at a time, never a keystroke. A new press or key
   * starts a new step (gridStep); the frames of one drag or resize are one.
   */
  private gridUndo: Y.UndoManager | null = null;

  /** close the step in progress: the next change is a step of its own */
  gridStep() {
    this.gridUndo?.stopCapturing();
  }
  get canUndo() {
    return !this.readOnly && (this.gridUndo?.canUndo() ?? false);
  }
  get canRedo() {
    return !this.readOnly && (this.gridUndo?.canRedo() ?? false);
  }
  /** take back your last change on the grid; false when there was none */
  undo(): boolean {
    if (this.readOnly || !this.gridUndo?.canUndo()) return false;
    this.gridUndo.undo();
    return true;
  }
  /** put back what the last undo took; false when there was none */
  redo(): boolean {
    if (this.readOnly || !this.gridUndo?.canRedo()) return false;
    this.gridUndo.redo();
    return true;
  }

  /**
   * The wires' own stack (2026-12-02, the neuron view's history): only what *you* connected or disconnected on
   * this board, each wire a step, so taking a connection back never moves a card. The grid's stack holds the same
   * changes among everything else; this one is the wires alone.
   */
  private wireUndo: Y.UndoManager | null = null;
  get canUndoWire() {
    return !this.readOnly && (this.wireUndo?.canUndo() ?? false);
  }
  get canRedoWire() {
    return !this.readOnly && (this.wireUndo?.canRedo() ?? false);
  }
  undoWire(): boolean {
    if (this.readOnly || !this.wireUndo?.canUndo()) return false;
    this.wireUndo.undo();
    return true;
  }
  redoWire(): boolean {
    if (this.readOnly || !this.wireUndo?.canRedo()) return false;
    this.wireUndo.redo();
    return true;
  }

  private undoers = new Map<string, Y.UndoManager>();

  /**
   * Undo (or redo) in a note takes back only what *you* typed there: other
   * people's words stay. One stack per note, kept while the board is open
   * (across closing and reopening the editor); keystrokes within half a second
   * are one step. Both of the note's editors use it: the formatted words
   * (RichText.tsx) write through the store, as LOCAL, and the markdown editor
   * adds its own origin to it while it's open.
   */
  noteUndoManager(id: string): Y.UndoManager | null {
    const t = boardMaps(this.doc).noteText.get(id);
    let u = this.undoers.get(id);
    if (u && t && u.scope[0] === t) return u;
    u?.destroy();
    this.undoers.delete(id);
    if (!t) return null;
    u = new Y.UndoManager(t, { trackedOrigins: new Set([LOCAL]), captureTimeout: 500 });
    this.undoers.set(id, u);
    return u;
  }

  // ---------- what is drawn on a CAD card's model (protocol cadnotes.ts) ----------

  private drawn: Map<string, CadNote[]> | null = null;
  private drawnListeners = new Set<() => void>();

  /** the notes on a card, oldest first: the same list until one of them changes */
  cadNotes(card: string): CadNote[] {
    return (this.drawn ??= cadNotesByCard(this.doc)).get(card) ?? NONE_DRAWN;
  }
  onCadNotes(fn: () => void) {
    this.drawnListeners.add(fn);
    return () => void this.drawnListeners.delete(fn);
  }
  /** put a note on a card's model, a step of its own for ⌘Z; false when this device can't write the board */
  putCadNote(card: string, note: Omit<CadNote, "by" | "at">): boolean {
    if (this.readOnly) {
      viewOnlyNotice(!!this.flowform);
      return false;
    }
    this.gridStep();
    this.doc.transact(() => setCadNote(this.doc, card, { ...note, by: this.user.name, at: Date.now() }), LOCAL);
    return true;
  }
  /** a note changed (moved, its words or voice): written whole, as it was made (who, when), a step of its own */
  reviseCadNote(card: string, note: CadNote): boolean {
    if (this.readOnly) {
      viewOnlyNotice(!!this.flowform);
      return false;
    }
    this.gridStep();
    this.doc.transact(() => setCadNote(this.doc, card, note), LOCAL);
    return true;
  }
  dropCadNote(card: string, id: string): boolean {
    if (this.readOnly) {
      viewOnlyNotice(!!this.flowform);
      return false;
    }
    this.gridStep();
    this.doc.transact(() => dropCadNote(this.doc, card, id), LOCAL);
    return true;
  }
  /** what was drawn on a copied card comes with the copy, as it was written */
  bringCadNotes(card: string, notes: readonly CadNote[]) {
    if (this.readOnly || !notes.length) return;
    this.doc.transact(() => notes.forEach((n) => setCadNote(this.doc, card, n)), LOCAL);
  }

  // ---------- the shapes of a drawing (protocol vectors.ts) ----------

  private shapes = new Map<string, VectorNode[]>();
  private shapeListeners = new Map<string, Set<() => void>>();

  /** a drawing's shapes, back to front: the same list until one of them changes */
  vectorNodes(card: string): VectorNode[] {
    let list = this.shapes.get(card);
    if (!list) {
      list = vectorNodesOf(this.doc, card);
      this.shapes.set(card, list.length ? list : (list = NO_SHAPES));
    }
    return list;
  }
  onVectorNodes(card: string, fn: () => void) {
    const set = this.shapeListeners.get(card) ?? new Set();
    this.shapeListeners.set(card, set.add(fn));
    return () => {
      set.delete(fn);
      if (!set.size && this.shapeListeners.get(card) === set) this.shapeListeners.delete(card);
    };
  }
  /** write shapes and take others away, a step of its own for ⌘Z; false when this device can't write the board */
  putVectors(card: string, put: readonly VectorNode[], drop: readonly string[] = [], step = true): boolean {
    if (this.readOnly) {
      viewOnlyNotice(!!this.flowform);
      return false;
    }
    if (step) this.gridStep();
    this.doc.transact(() => setVectorNodes(this.doc, card, put, drop), LOCAL);
    return true;
  }

  /** the same picture kept another way (paint/bake.ts): nobody's step, so ⌘Z goes past it to what a person did */
  settleVectors(card: string, put: readonly VectorNode[], drop: readonly string[]): boolean {
    if (this.readOnly) return false;
    this.doc.transact(() => setVectorNodes(this.doc, card, put, drop), QUIET);
    return true;
  }

  // ---------- carets in notes ----------

  /**
   * Where you are writing: the note and your selection, as positions in its
   * shared text (relative, so they stay on the same characters while others
   * type around them). null when you stop writing.
   */
  setCaret(noteId: string | null, anchor = 0, head = anchor) {
    const t = noteId ? boardMaps(this.doc).noteText.get(noteId) : null;
    const next = t
      ? {
          note: noteId,
          anchor: Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(t, anchor)),
          head: Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(t, head)),
        }
      : null;
    const prev = (this.awareness.getLocalState() as { caret?: unknown } | null)?.caret ?? null;
    if (JSON.stringify(prev) === JSON.stringify(next)) return;
    this.awareness.setLocalStateField("caret", next);
  }

  /** other people's carets in a note, as indexes into its text now */
  noteCarets(noteId: string): NoteCaret[] {
    const t = boardMaps(this.doc).noteText.get(noteId);
    if (!t) return [];
    const out: NoteCaret[] = [];
    for (const [clientId, s] of this.awareness.getStates()) {
      if (clientId === this.doc.clientID) continue;
      const c = (s as { caret?: { note: string; anchor: unknown; head: unknown } | null; user?: PeerState["user"] }).caret;
      if (!c || c.note !== noteId || !s.user) continue;
      const at = (j: unknown) => {
        const abs = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(j), this.doc);
        return abs && abs.type === t ? abs.index : null;
      };
      const a = at(c.anchor);
      const h = at(c.head);
      if (a === null || h === null) continue;
      out.push({ clientId, name: s.user.name, color: s.user.color, from: Math.min(a, h), to: Math.max(a, h), head: h });
    }
    return out.sort((x, y) => x.clientId - y.clientId);
  }

  private caretSig = new Map<string, string>();
  private caretListeners = new Map<string, Set<() => void>>();

  /** a note hears only when someone's caret in it moves (not on every pointer move) */
  onNoteCarets(noteId: string, fn: () => void) {
    let s = this.caretListeners.get(noteId);
    if (!s) this.caretListeners.set(noteId, (s = new Set()));
    s.add(fn);
    return () => {
      s!.delete(fn);
    };
  }

  private refreshCarets() {
    const sig = new Map<string, string>();
    for (const [clientId, s] of this.awareness.getStates()) {
      if (clientId === this.doc.clientID) continue;
      const c = (s as { caret?: { note: string } | null }).caret;
      if (!c?.note) continue;
      sig.set(c.note, (sig.get(c.note) ?? "") + clientId + JSON.stringify(c));
    }
    for (const note of new Set([...sig.keys(), ...this.caretSig.keys()])) {
      if (sig.get(note) === this.caretSig.get(note)) continue;
      for (const fn of this.caretListeners.get(note) ?? []) fn();
    }
    this.caretSig = sig;
  }

  // ---------- presence ----------

  setCursor(cursor: { x: number; y: number } | null) {
    const cur = this.awareness.getLocalState() ?? {};
    this.awareness.setLocalStateField("cursor", cursor);
    void cur;
  }

  setFocus(focus: string | null) {
    this.awareness.setLocalStateField("focus", focus);
  }

  peers(): PeerState[] {
    // flowform-server: who's in the room, by name. Cursors aren't drawn: an Electron peer's are in
    // its Flowform canvas's coordinates, not the board's (to be mapped with the canvases' offsets)
    if (this.link) return [...this.link.peers.values()].map((p) => ({ clientId: idNumber(p.clientId), user: { name: p.displayName?.trim() || "Someone", color: colorFor(p.userId ?? p.clientId) }, cursor: null }));
    const out: PeerState[] = [];
    for (const [clientId, s] of this.awareness.getStates()) {
      if (clientId === this.doc.clientID || !s?.user) continue;
      out.push({ clientId, ...(s as Omit<PeerState, "clientId">) });
    }
    return out;
  }

  activity() {
    return boardMaps(this.doc).activity.toArray();
  }

  /** who has worked on this grid, people and agents, the most recent first (kept by the server: protocol `workers`) */
  workers() {
    return workersOf(this.doc);
  }

  destroy() {
    // whole, and the server has all of it: kept in memory, so coming back to it waits for nothing
    if (this.ready && !this.flowform && !this.pending && this.status === "live") remember(this.copyKey, Y.encodeStateAsUpdate(this.doc));
    this.closed = true;
    setSyncHook(null);
    for (const u of this.undoers.values()) u.destroy();
    this.undoers.clear();
    this.gridUndo?.destroy();
    this.gridUndo = null;
    this.wireUndo?.destroy();
    this.wireUndo = null;
    this.unsubWorkbook?.();
    awarenessProtocol.removeAwarenessStates(this.awareness, [this.doc.clientID], "local");
    this.ws?.close();
    if (this.link && !this.keepLink) this.link.close();
    void this.idb?.destroy(); // closes the copy; it stays on the device
    this.doc.destroy();
  }
}

function setCellKey(tableId: string, key: string, raw: string) {
  const [c, r] = key.split(",").map((n) => parseInt(n, 10));
  workbook.setCell(tableId, c, r, raw);
}

function sameRecord(a: Record<string, string>, b: Record<string, string>) {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) if (a[k] !== b[k]) return false;
  return true;
}

/** a note's card, ignoring its text (which lives in its Y.Text) */
function sameCard(a: Record<string, unknown>, b: Record<string, unknown>) {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (k !== "text" && a[k] !== b[k]) return false;
  return true;
}

function toObjectDoc(o: AnyObject): ObjectDoc {
  const doc = { ...o, kind: kindOf(o) } as Record<string, unknown>;
  if (doc.kind === "note") delete doc.text; // in its Y.Text
  if (doc.kind === "panel") delete doc.huddle; // in `huddles`, the server's alone
  // blob: URLs only live in this tab; never share them
  if (typeof doc.src === "string" && (doc.src as string).startsWith("blob:")) doc.src = "";
  return doc as unknown as ObjectDoc;
}

function withHuddle(p: PanelMeta, huddle: HuddleState | undefined): PanelMeta {
  const { huddle: _was, ...rest } = p;
  return huddle ? { ...rest, huddle } : rest;
}

function fromObjectDoc(o: ObjectDoc, doc: Y.Doc): AnyObject {
  const { kind: _k, ...rest } = o as ObjectDoc & Record<string, unknown>;
  const local = getState();
  if (_k === "note") rest.text = noteTextOf(doc, o);
  // a huddle's live state comes from `huddles`; a stale copy on the card (an older build's write) is ignored
  if (_k === "panel") return withHuddle(rest as unknown as PanelMeta, huddleStateOf(doc, o.id));
  // keep a local blob preview while the shared copy has no URL yet
  if (_k === "media" && !rest.src) {
    const mine = local.media[o.id];
    if (mine?.src) rest.src = mine.src;
  }
  return rest as unknown as AnyObject;
}

// ---------- the active board ----------

let current: BoardSync | null = null;
/** the grid whose sections and cards the store holds; null until one is wired (it holds the starter section) */
let storeOf: string | null = null;
const boardListeners = new Set<() => void>();

/** which slot a board's copy is in, once the server has made it again: said here too, for a private window */
const slots = new Map<string, string>();
function copyKeyOf(boardId: string, userId: string): string {
  const origin = SERVER || window.location.origin;
  const base = scopedCopyKey(boardId, origin, userId);
  let reset = slots.get(base) ?? null;
  try { reset ??= localStorage.getItem("foundation-epoch:" + base); } catch { /* private window */ }
  return reset ? scopedCopyKey(boardId, origin, userId, reset) : base;
}
const waitingToSend = (copyKey: string): boolean => {
  try { return localStorage.getItem("foundation-pending:" + copyKey) === "1"; } catch { return false; }
};

/** the last few boards this window had open, whole, by the key of their copy. Gone with the window, and on signing out */
const recent = new Map<string, Uint8Array>();
const RECENT = 6;
function remember(copyKey: string, board: Uint8Array) {
  recent.delete(copyKey);
  recent.set(copyKey, board);
  for (const old of recent.keys()) {
    if (recent.size <= RECENT) break;
    recent.delete(old);
  }
}

/** its tab is pointed at: this device's copy is read now, so a press shows it at once. Asks nothing of the server */
export async function warmBoard(boardId: string) {
  if (!current || flowformBoards() || current.boardId === boardId) return;
  const key = copyKeyOf(boardId, current.user.id);
  if (recent.has(key) || waitingToSend(key)) return;
  try {
    // (one that isn't there is not made)
    const names = await indexedDB.databases?.();
    if (names && !names.some((d) => d.name === "foundation-board:" + key)) return;
    const doc = new Y.Doc();
    const copy = new IndexeddbPersistence("foundation-board:" + key, doc);
    await copy.whenSynced;
    if (boardMaps(doc).sections.size && !recent.has(key) && !waitingToSend(key)) remember(key, Y.encodeStateAsUpdate(doc));
    await copy.destroy();
    doc.destroy();
  } catch { /* no IndexedDB here */ }
}

/** the board whose sections and cards are on the grid now; not yet the one just asked for while that is on its way */
export const shownBoard = (): string | null => storeOf;

export function joinBoard(boardId: string, user: UserInfo): BoardSync {
  if (current && current.boardId === boardId && current.user.id === user.id) return current;
  current?.destroy();
  current = new BoardSync(boardId, user, flowformBoards() ? {} : null);
  for (const fn of boardListeners) fn();
  return current;
}

/** a flowform-server room's new board (after a reconnect): a new BoardSync on a new doc takes the old one's place and link */
function replaceBoard(old: BoardSync, link: FlowformRoomLink, update: Uint8Array) {
  if (current !== old) return;
  old.releaseLink();
  old.destroy();
  current = new BoardSync(old.boardId, old.user, { link, board: update });
  for (const fn of boardListeners) fn();
}

/** a peer's client id (a UUID) as the number PeerState keys on */
function idNumber(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** a peer's colour, steady per person: the colour their own app gives them (backend/mapping.ts) */
const colorFor = colorOf;

export function activeBoard(): BoardSync | null {
  return current;
}
// dev: the live sync, for headless checks
if ((import.meta.env?.DEV || import.meta.env?.VITE_E2E_HOOKS) && typeof window !== "undefined") (window as unknown as { __foundationBoard: () => BoardSync | null }).__foundationBoard = () => current;

export function onBoardChange(fn: () => void) {
  boardListeners.add(fn);
  return () => {
    boardListeners.delete(fn);
  };
}

export type { BoardSync };

let lastNotice = 0;
function viewOnlyNotice(flowform = false) {
  if (Date.now() - lastNotice < 4000) return;
  lastNotice = Date.now();
  toast(
    flowform
      ? "Read-only for now — you can look around, but changes don't stick. Editing boards on flowform-server comes in a later version."
      : "View only — you can look around, but changes don't stick. An admin can make you a member.",
    "warn",
  );
}

async function fetchEpoch(boardId: string): Promise<string | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 2500);
  try {
    return (await api<{ epoch: string }>(`/api/boards/${encodeURIComponent(boardId)}/epoch`, { signal: ctrl.signal })).epoch;
  } catch {
    return null; // offline (or signed out): this device's copy stands
  } finally {
    clearTimeout(t);
  }
}

/** signing out: this device forgets every board copy it kept */
export async function forgetDevice() {
  current?.destroy();
  current = null;
  recent.clear();
  try {
    const dbs = (await indexedDB.databases?.()) ?? [];
    await Promise.all(
      dbs
        .filter((d) => d.name?.startsWith("foundation-board:"))
        .map((d) => new Promise<void>((ok) => {
          const r = indexedDB.deleteDatabase(d.name!);
          r.onsuccess = r.onerror = r.onblocked = () => ok();
        })),
    );
  } catch {
    /* nothing kept */
  }
}
