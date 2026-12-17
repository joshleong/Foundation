/** Private to this signed-in editor and this incarnation of the Grid. A shared Grid
 * never receives WebRTC recordings, raw Yjs history or another person's microphone. */
import { boardMaps, encodeTake, TakePlayer, type CursorSample, type ReplayTimeline, type TakeFrames } from "@foundation/protocol";
import { withWebmDuration } from "../utils/webmDuration";
import { activeBoard } from "../sync/board";
import { SERVER } from "../lib/api";
import type { SavedHuddles } from "./savedHuddles";

export type DeviceSession = SavedHuddles["sessions"][number] & {
  scope: string;
  sectionId: string;
  owner: string;
  agents: string[];
  changes: number;
  clips: number;
  partial?: string;
  finished?: boolean;
  sharedId?: string;
};

export type Action =
  | { at: number; kind: "base" | "update"; bytes: Uint8Array }
  | { at: number; kind: "scene"; who: CursorSample["who"] }
  | { at: number; kind: "event"; type: string; by: string }
  | { at: number; kind: "media"; clip: string; screen: boolean; end: number; bytes: Blob };

export function deviceScope(board: string) {
  const active = activeBoard();
  if (!active || active.boardId !== board || !active.user.id) return;
  const epoch = boardMaps(active.doc).meta.get("epoch");
  return JSON.stringify([SERVER || location.origin, active.user.id, board, epoch ?? null]);
}

let handle: Promise<IDBDatabase> | undefined;
function db() {
  if (!handle) handle = new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("foundation-huddle-takes", 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore("sessions", { keyPath: "id" }).createIndex("scope", "scope");
      open.result.createObjectStore("actions");
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      open.result.onversionchange = () => { open.result.close(); handle = undefined; };
      resolve(open.result);
    };
  });
  return handle;
}

async function read<T>(store: string, query: (s: IDBObjectStore) => IDBRequest<T>) {
  const database = await db();
  return new Promise<T>((resolve, reject) => {
    const req = query(database.transaction(store).objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Incremental checkpoints. A crash can't invalidate a previous batch, or repeat an append.
export async function checkpoint(session: DeviceSession, seq: number, actions: Action[]) {
  const database = await db();
  const tx = database.transaction(["sessions", "actions"], "readwrite");
  tx.objectStore("sessions").put(session);
  if (actions.length) tx.objectStore("actions").put(actions, [session.scope, session.id, seq]);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

export async function deviceSessions(board: string) {
  const scope = deviceScope(board);
  if (!scope) return [];
  const sessions = await read<DeviceSession[]>("sessions", s => s.index("scope").getAll(scope));
  if (scope !== deviceScope(board)) return [];
  return sessions.filter(s => s.board_id === board && s.scope === scope);
}

/** Read only after the authenticated history lookup succeeds. Media stays out of timeline lists. */
export async function readDeviceTake(board: string, id: string) {
  const scope = deviceScope(board);
  if (!scope) throw new Error("Open the recording’s Grid to replay it.");
  const session = await read<DeviceSession | undefined>("sessions", s => s.get(id));
  if (!session || session.scope !== scope || session.board_id !== board) throw new Error("Recording unavailable on this device.");
  const batches = await read<Action[][]>("actions", s => s.getAll(IDBKeyRange.bound([scope, id, 0], [scope, id, Number.MAX_SAFE_INTEGER])));
  if (scope !== deviceScope(board)) throw new Error("The active Grid changed.");
  return { session, actions: batches.flat().sort((a, b) => a.at - b.at) };
}

export function deviceFrames(s: DeviceSession, actions: Action[]): TakeFrames {
  const frames: TakeFrames = {
    head: { id: s.id, board: s.board_id, section: s.sectionId, from: s.started_at, to: s.ended_at, updates: 0, truncated: s.partial },
    base: new Uint8Array(), updates: [], cursors: [],
  };
  for (const a of actions) {
    if (a.kind === "base") frames.base = a.bytes;
    if (a.kind === "update") frames.updates.push({ at: a.at, update: a.bytes });
    if (a.kind === "scene") frames.cursors.push({ at: a.at, who: a.who });
  }
  frames.head.updates = frames.updates.length;
  return frames;
}

/** Portable Grid history only. Never write object URLs, local user scope or AV bytes into the header. */
export function exportGridTake({ frames }: TakePlayer, timeline: ReplayTimeline) {
  const head = { ...frames.head, events: timeline.events, lines: timeline.lines,
    media: timeline.media.map(({ url: _, ...clip }) => clip) };
  const data = encodeTake({ ...frames, head });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data.buffer as ArrayBuffer], { type: "application/octet-stream" }));
  link.download = "Foundation-" + head.from + ".frt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

/** Build a detached replay. Seeking applies immutable updates to a fresh Y.Doc.
 * Nothing in the recording can issue a tool call, join a room or edit the live Grid. */
export async function openDeviceReplay(board: string, id: string, summary: ReplayTimeline) {
  const { session: s, actions } = await readDeviceTake(board, id);
  const frames = deviceFrames(s, actions);
  const players = new Map<string, TakePlayer>();
  const timeline: ReplayTimeline = { ...summary, people: s.people, agents: s.agents, lines: s.lines,
    session: { ...summary.session, startedAt: s.started_at, endedAt: s.ended_at },
    changes: frames.updates.map(u => ({ take: id, at: u.at })), events: [], takes: [], media: [], recordings: [] };
  if (frames.base.length) {
    players.set(id, new TakePlayer(frames));
    timeline.takes.push({ ...frames.head, sectionName: null, boardName: s.name, truncated: s.partial ?? null,
      bytes: frames.updates.reduce((n, u) => n + u.update.byteLength, frames.base.length) });
  }
  const clips = new Map<string, Extract<Action, { kind: "media" }>[]>();
  for (const a of actions) {
    if (a.kind === "event") timeline.events.push({ at: a.at, type: a.type, by: a.by, board, section: s.sectionId });
    if (a.kind === "media") {
      const chunks = clips.get(a.clip) ?? [];
      chunks.push(a);
      clips.set(a.clip, chunks);
    }
  }
  const media = await Promise.all(Array.from(clips, async ([clip, parts]) => {
    const start = parts[0], end = parts[parts.length - 1].end;
    const blob = new Blob(parts.map(p => p.bytes), { type: start.bytes.type });
    return { clip, start, end, blob: blob.type.includes("webm") ? await withWebmDuration(blob, end - start.at) : blob };
  }));
  if (s.scope !== deviceScope(board)) {
    for (const p of players.values()) p.destroy();
    throw new Error("The active Grid changed.");
  }
  for (const { clip, start, end, blob } of media) {
    timeline.media.push({ fileId: clip, person: s.owner, startedAt: start.at, endedAt: end,
      offset: start.at - s.started_at, kind: start.screen ? "screen" : undefined, url: URL.createObjectURL(blob) });
    timeline.recordings.push({ by: s.owner, startedAt: start.at, stoppedAt: end });
  }
  return { timeline, players, dispose() {
    for (const m of timeline.media) URL.revokeObjectURL(m.url);
    for (const p of players.values()) p.destroy();
  } };
}
