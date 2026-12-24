/**
 * Asks the cut-out worker (pictureCutWorker.ts) for a picture without its background. Free and on this computer: the
 * picture is read from our own server and nothing is sent anywhere. The worker goes a while after its last picture, with
 * the memory a large one took.
 */

import { fetchFile } from "./api";
import type { CutAsk, CutReply } from "./pictureCutWorker";

const IDLE_MS = 30_000;
let worker: Worker | null = null;
let seq = 0;
let idle = 0;
const waiting = new Map<number, (r: CutReply) => void>();

const stop = () => {
  worker?.terminate();
  worker = null;
  for (const [id, done] of waiting) done({ id, ok: false, why: "unread" });
  waiting.clear();
};

function start(): Worker {
  const w = new Worker(new URL("./pictureCutWorker.ts", import.meta.url), { type: "module" });
  w.onmessage = (e: MessageEvent<CutReply>) => {
    waiting.get(e.data.id)?.(e.data);
    waiting.delete(e.data.id);
    window.clearTimeout(idle);
    if (!waiting.size) idle = window.setTimeout(stop, IDLE_MS);
  };
  w.onerror = stop;
  return w;
}

export async function cutOut(src: string, how: Omit<CutAsk, "id" | "blob">): Promise<CutReply> {
  const id = ++seq;
  try {
    const res = await fetchFile(src);
    if (!res.ok) return { id, ok: false, why: "unread" };
    const blob = await res.blob();
    window.clearTimeout(idle);
    worker ??= start();
    const w = worker;
    return await new Promise((done) => {
      waiting.set(id, done);
      w.postMessage({ id, blob, ...how } satisfies CutAsk);
    });
  } catch {
    return { id, ok: false, why: "unread" };
  }
}
