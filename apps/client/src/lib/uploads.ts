/**
 * Every upload goes through here: a queue (three at a time, so a dropped
 * folder of 200 files doesn't open 200 requests) and the state the upload
 * tray shows (shell/UploadTray.tsx). A failed upload waits in the tray for
 * Retry; its card waits with it. Dismissing the tray gives up on what failed.
 */

import { useCallback, useSyncExternalStore } from "react";
import { uploadFile, type UploadedFile } from "./api";

export type UploadState = "waiting" | "sending" | "done" | "failed";

export interface UploadItem {
  id: number;
  name: string;
  /** where it came from inside a dropped folder ("Renders/front.png") */
  path?: string;
  /** Tiny local crop for this section’s receipt. Never published to the board. */
  preview?: string;
  size: number;
  loaded: number;
  state: UploadState;
  error?: string;
}

interface UploadTrayState {
  items: UploadItem[];
  folded: boolean;
}

const CONCURRENCY = 3;
export const PREVIEW_LIMIT = 3;

interface Job {
  scope: string;
  id: number;
  file: File;
  board: string;
  onProgress?: (f: number) => void;
  onFail?: (error: string) => void;
  resolve: (f: UploadedFile) => void;
  reject: (e: Error) => void;
}

// One network queue, independent receipts. An upload or a failure in one section
// cannot hold another open or be abandoned by dismissing its neighbour.
const trays = new Map<string, UploadTrayState>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const listeners = new Map<string, Set<() => void>>();
const jobs = new Map<number, Job>();
const queue: Job[] = [];
let active = 0;
let seq = 0;

export const uploadScope = (board: string, section: string) => JSON.stringify([board, section]);

function emit(scope: string, state?: UploadTrayState) {
  if (state) trays.set(scope, state);
  else trays.delete(scope);
  listeners.get(scope)?.forEach((fn) => fn());
}

function patch({ scope, id }: Job, change: Partial<UploadItem>) {
  const tray = trays.get(scope)!;
  const items = tray.items.map((it) => it.id === id ? { ...it, ...change } : it);
  emit(scope, { items, folded: change.state === "failed" ? false : tray.folded });
}

export function useUploads(scope: string) {
  const subscribe = useCallback((fn: () => void) => {
    const group = listeners.get(scope) ?? new Set();
    listeners.set(scope, group);
    group.add(fn);
    return () => {
      group.delete(fn);
      if (!group.size) listeners.delete(scope);
    };
  }, [scope]);
  const get = () => trays.get(scope);
  return useSyncExternalStore(subscribe, get, get);
}

/** totals for the tray's head */
export function uploadTotals(items: UploadItem[]) {
  let size = 0;
  let loaded = 0;
  let done = 0;
  let failed = 0;
  for (const it of items) {
    size += it.size;
    loaded += it.state === "done" ? it.size : it.loaded;
    if (it.state === "done") done++;
    if (it.state === "failed") failed++;
  }
  const busy = items.length - done - failed;
  return { size, loaded, done, failed, busy, total: items.length, fraction: size ? loaded / size : busy ? 0 : 1 };
}

/**
 * Upload a file through the queue. Resolves when it lands; a failure waits
 * for Retry (the promise stays open) and rejects only when it's given up.
 */
export function queueUpload(file: File, board: string, opts: {
  sectionId: string;
  path?: string;
  preview?: string;
  onProgress?: (f: number) => void;
  onFail?: (error: string) => void;
}): Promise<UploadedFile> {
  const scope = uploadScope(board, opts.sectionId);
  clearTimeout(timers.get(scope));
  timers.delete(scope);
  const tray = trays.get(scope);
  const previous = tray?.items ?? [];
  const preview = opts.preview && previous.filter((it) => it.preview).length < PREVIEW_LIMIT ? opts.preview : undefined;
  const item: UploadItem = { id: ++seq, name: file.name, path: opts.path, preview, size: file.size, loaded: 0, state: "waiting" };
  const images = file.type.startsWith("image/");
  emit(scope, { items: [...previous, item], folded: images && (tray?.folded ?? true) });
  return new Promise((resolve, reject) => {
    const job: Job = { scope, id: item.id, file, board, onProgress: opts.onProgress, onFail: opts.onFail, resolve, reject };
    jobs.set(item.id, job);
    queue.push(job);
    pump();
  });
}

function pump() {
  while (active < CONCURRENCY && queue.length) {
    const job = queue.shift()!;
    active++;
    patch(job, { state: "sending", loaded: 0, error: undefined });
    let last = 0;
    uploadFile(job.file, job.board, (f) => {
      const now = performance.now();
      // the tray redraws at most ~12 times a second per file
      if (now - last < 80 && f < 1) return;
      last = now;
      patch(job, { loaded: Math.round(f * job.file.size) });
      job.onProgress?.(f);
    })
      .then((up) => {
        patch(job, { state: "done", loaded: job.file.size });
        jobs.delete(job.id);
        job.resolve(up);
      })
      .catch((e: Error) => {
        // a refusal (view only, too big) won't change on retry; a dropped connection might
        patch(job, { state: "failed", error: e.message || "upload failed" });
        job.onFail?.(e.message || "upload failed");
      })
      .finally(() => {
        active--;
        pump();
        settle(job.scope);
      });
  }
}

/** Successful receipts leave by themselves. A failed file keeps its own tray until retry or dismissal. */
function settle(scope: string) {
  const tray = trays.get(scope);
  if (!tray || timers.has(scope) || !tray.items.every((it) => it.state === "done")) return;
  timers.set(scope, setTimeout(() => dismissUploads(scope), 2600));
}

export function retryUpload(id: number) {
  const job = jobs.get(id);
  if (!job || !trays.get(job.scope)?.items.some((it) => it.id === id && it.state === "failed")) return;
  patch(job, { state: "waiting", loaded: 0, error: undefined });
  job.onProgress?.(0);
  queue.push(job);
  pump();
}

export function foldUploads(scope: string, folded: boolean) {
  const tray = trays.get(scope);
  if (tray) emit(scope, { ...tray, folded });
}

export function dismissUploads(scope: string) {
  const tray = trays.get(scope);
  if (!tray || tray.items.some((it) => it.state === "sending" || it.state === "waiting")) return;
  clearTimeout(timers.get(scope));
  timers.delete(scope);
  for (const it of tray.items) {
    if (it.state !== "failed") continue;
    const job = jobs.get(it.id);
    jobs.delete(it.id);
    job?.reject(new Error(it.error ?? "upload failed"));
  }
  emit(scope);
}

// ---------- a card's own upload (this screen only, never the board) ----------
//
// A picture or video shows at once from its local copy while it uploads; its card carries a bar of how far
// it has got, so a big video plainly says it's still going up (the tray says it too, for every file).

export interface CardUpload {
  fraction: number;
  /** why it stopped: it waits in the tray for Retry */
  error?: string;
}

const cardUploads = new Map<string, CardUpload>();
const cardListeners = new Set<() => void>();

export function setCardUpload(id: string, up: CardUpload | null) {
  if (up) cardUploads.set(id, up);
  else cardUploads.delete(id);
  for (const l of cardListeners) l();
}

function onCardUploads(fn: () => void) {
  cardListeners.add(fn);
  return () => {
    cardListeners.delete(fn);
  };
}

/** how far this card's file has got up to the server, or null when it isn't uploading from here */
export function useCardUpload(id: string): CardUpload | null {
  const get = () => cardUploads.get(id) ?? null;
  return useSyncExternalStore(onCardUploads, get, get);
}
