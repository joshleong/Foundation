/**
 * The visual clipboard's store: this device's captures, with their marks, notes and voice.
 *
 * Kept in the origin's IndexedDB, which the main window, the tray's small window and the capture
 * stage all share, and told between them over a BroadcastChannel: a capture taken on the stage is
 * on the clipboard in the other two at once. It's this device's and this person's, never sent
 * anywhere by itself: a clip leaves only when a person drags it out.
 *
 * In Foundation's desktop app each change is also written out as files (shell.ts): the capture
 * into the Screenshots folder, and its voice note, notes and small picture into the app's own
 * folder, so the system's drag has real files to carry. A clip that falls off the clipboard, or is
 * taken off it, keeps its file in Screenshots. A meeting has no file there: its sound is in the app's folder.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { heldClips, notesMarkdown, parseClip, type Clip, type ClipPart } from "./clip";
import { captureShell, forgetClipFiles, saveClipPart, saveToScreenshots } from "./shell";

const DB_NAME = "foundation-capture";
const CLIPS = "clips";
const PARTS = "parts";

let db: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(CLIPS, { keyPath: "id" });
      req.result.createObjectStore(PARTS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return db;
}

const done = <T>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => ((req.onsuccess = () => resolve(req.result)), (req.onerror = () => reject(req.error))));
const settled = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => ((tx.oncomplete = () => resolve()), (tx.onerror = tx.onabort = () => reject(tx.error))));
const partKey = (id: string, part: ClipPart) => `${id}/${part}`;
const ALL_PARTS: ClipPart[] = ["original", "image", "thumb", "voice", "video"];

export type Parts = Partial<Record<ClipPart, Blob>>;

let clips: Clip[] = [];
let loaded = false;
/** bumped whenever a clip's bytes change, so a picture of it is read again */
const revs = new Map<string, number>();
const listeners = new Set<() => void>();
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(DB_NAME);

function emit() {
  listeners.forEach((l) => l());
}

async function read(): Promise<void> {
  const d = await open();
  const rows = await done(d.transaction(CLIPS).objectStore(CLIPS).getAll());
  clips = heldClips(rows.map(parseClip).filter((c): c is Clip => c !== null)).kept;
  loaded = true;
  emit();
}

function changed(id: string | null, tell = true) {
  if (id) revs.set(id, (revs.get(id) ?? 0) + 1);
  if (tell) channel?.postMessage({ id });
  return read();
}

channel?.addEventListener("message", (e) => void changed((e.data as { id?: string } | null)?.id ?? null, false));

export const getClips = () => clips;
export const clipsLoaded = () => loaded;
export const revOf = (id: string) => revs.get(id) ?? 0;

export function useClips(): Clip[] {
  useEffect(() => {
    if (!loaded) void read().catch(() => {});
  }, []);
  return useSyncExternalStore(
    (cb) => (listeners.add(cb), () => void listeners.delete(cb)),
    getClips,
    getClips,
  );
}

export async function partOf(id: string, part: ClipPart): Promise<Blob | null> {
  const d = await open();
  const v = await done(d.transaction(PARTS).objectStore(PARTS).get(partKey(id, part)));
  return v instanceof Blob ? v : null;
}

/** an address for one of a clip's parts, for an <img>, <video> or <audio>; null until read (or if it has none) */
export function usePartUrl(id: string | null, part: ClipPart): string | null {
  // subscribing to the list is what makes a changed clip's picture read again
  useClips();
  const rev = id ? revOf(id) : 0;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return setUrl(null);
    let made: string | null = null;
    let gone = false;
    void partOf(id, part).then((blob) => {
      if (gone || !blob) return;
      made = URL.createObjectURL(blob);
      setUrl(made);
    });
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id, part, rev]);
  return url;
}

/** what a drag of this clip carries, as files: the capture, its voice note, its notes */
export async function filesOf(clip: Clip, notes = true): Promise<File[]> {
  const main = clip.kind === "audio" ? null : await partOf(clip.id, clip.kind === "video" ? "video" : "image");
  const voice = clip.voice ? await partOf(clip.id, "voice") : null;
  const stem = clip.name.replace(/\.[a-z0-9]+$/i, "");
  return [
    ...(main ? [new File([main], clip.name, { type: clip.kind === "video" ? "video/webm" : "image/png", lastModified: clip.at })] : []),
    ...(voice ? [new File([voice], `${stem} voice.webm`, { type: "audio/webm", lastModified: clip.at })] : []),
    ...(notes ? [new File([notesMarkdown(clip)], `${stem} notes.md`, { type: "text/markdown", lastModified: clip.at })] : []),
  ];
}

/** write a clip's files out through the desktop shell, where there is one; a page alone has no folder to write to */
async function writeOut(clip: Clip, parts: Parts, notes: boolean): Promise<void> {
  if (!(await captureShell())) return;
  const main = clip.kind === "video" ? parts.video : clip.kind === "image" ? parts.image : undefined;
  await Promise.all([
    main && saveToScreenshots(clip.name, main),
    parts.thumb && saveClipPart(clip.id, "thumb", parts.thumb),
    parts.voice && saveClipPart(clip.id, "voice", parts.voice),
    notes && saveClipPart(clip.id, "notes", new Blob([notesMarkdown(clip)], { type: "text/markdown" })),
  ]);
}

const putParts = (tx: IDBTransaction, id: string, parts: Parts) => {
  for (const [part, blob] of Object.entries(parts)) if (blob) tx.objectStore(PARTS).put(blob, partKey(id, part as ClipPart));
};

async function put(clip: Clip, parts: Parts): Promise<void> {
  const d = await open();
  const tx = d.transaction([CLIPS, PARTS], "readwrite");
  tx.objectStore(CLIPS).put(clip);
  putParts(tx, clip.id, parts);
  await settled(tx);
}

async function drop(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const d = await open();
  const tx = d.transaction([CLIPS, PARTS], "readwrite");
  for (const id of ids) {
    tx.objectStore(CLIPS).delete(id);
    for (const part of ALL_PARTS) tx.objectStore(PARTS).delete(partKey(id, part));
  }
  await settled(tx);
  if (await captureShell()) await Promise.all(ids.map((id) => forgetClipFiles(id).catch(() => {})));
}

/** a new capture goes on the clipboard (and out to Screenshots); the oldest pictures make room.
 * Once this resolves it is kept here; a folder that refused it is what `FileFailure` says. */
export async function addClip(clip: Clip, parts: Parts): Promise<void> {
  await put(clip, parts);
  await read();
  const all = await done((await open()).transaction(CLIPS).objectStore(CLIPS).getAll());
  await drop(heldClips(all.map(parseClip).filter((c): c is Clip => c !== null)).dropped.map((c) => c.id));
  await changed(clip.id);
  await writeOut(clip, parts, true).catch((e) => {
    throw new FileFailure(e);
  });
}

/** the clip is on the clipboard; only its copy in a folder could not be written */
export class FileFailure extends Error {
  constructor(cause: unknown) {
    super(`It is on the clipboard, but its file could not be written: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
}

export type ClipPatch = Partial<Pick<Clip, "note" | "marks" | "voice" | "title" | "ms" | "moments" | "lines" | "missed" | "grid">>;

/** change a clip: its words, its marks (with the redrawn picture), its voice, the note it keeps on a grid.
 * Read and written in one transaction: a transcript still landing never undoes a note being typed.
 * A function is given the clip as it is stored now, so a list can be added to and not replaced. */
export async function patchClip(id: string, change: ClipPatch | ((now: Clip) => ClipPatch), parts: Parts = {}): Promise<Clip | null> {
  const d = await open();
  const tx = d.transaction([CLIPS, PARTS], "readwrite");
  const now = parseClip(await done(tx.objectStore(CLIPS).get(id)));
  if (!now) return null;
  const patch = typeof change === "function" ? change(now) : change;
  const next: Clip = { ...now, ...patch };
  for (const k of ["voice", "grid"] as const) if (k in patch && !patch[k]) delete next[k];
  tx.objectStore(CLIPS).put(next);
  putParts(tx, id, parts);
  await settled(tx);
  let out = parts;
  if ("voice" in patch && !patch.voice) {
    const gone = d.transaction(PARTS, "readwrite");
    gone.objectStore(PARTS).delete(partKey(id, "voice"));
    await settled(gone);
    // the shell keeps a clip's side files in one folder: empty it, then write back what the clip still has
    if (await captureShell()) {
      await forgetClipFiles(id).catch(() => {});
      out = { ...parts, thumb: parts.thumb ?? (await partOf(id, "thumb")) ?? undefined };
    }
  }
  await changed(id);
  await writeOut(next, out, true);
  return next;
}

/** take clips off the clipboard. Their files in the Screenshots folder stay. */
export async function removeClips(ids: string[]): Promise<void> {
  await drop(ids);
  await changed(null);
}
