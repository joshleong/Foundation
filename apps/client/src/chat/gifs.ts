/**
 * The GIF shelf's data on this page (the server's half: apps/server/src/chatgifs.ts), and when a GIF may move: only
 * while it is on screen, never by itself for someone who asked for less motion, and never after they paused it.
 */

import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import type { ChatGif } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { getChat } from "./model";
import { CHAT_REMOTE, chatApi } from "./server";
import { chatCan } from "./serverLogic";

export const gifsHere = () => !FLOWFORM && chatCan(CHAT_REMOTE, getChat().features, "gifs");

/** the GIFs this person can open: kept first, or best found first */
export async function findGifs(q: string): Promise<{ gifs: ChatGif[]; more: boolean }> {
  const r = await chatApi<{ gifs: ChatGif[]; more: boolean }>(`/api/chat/gifs?q=${encodeURIComponent(q)}`);
  tell((m) => r.gifs.forEach((g) => m.set(g.file.id, g.kept)));
  return r;
}

// ---------------------------------------------------------------- kept or not, as far as this page has heard

let kept: ReadonlyMap<string, boolean> = new Map();
let asked = false;
const subs = new Set<() => void>();
function tell(change: (m: Map<string, boolean>) => void) {
  const next = new Map(kept);
  change(next);
  kept = next;
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
export const useKept = (id: string): boolean => useSyncExternalStore(subscribe, () => kept.get(id) ?? false, () => false);
/** asked once, when a hand first comes near a GIF */
export function askKept() {
  if (asked || !gifsHere()) return;
  asked = true;
  void findGifs("").catch(() => (asked = false));
}
export async function keepGif(id: string, on: boolean): Promise<void> {
  const r = await chatApi<{ kept: boolean }>(`/api/chat/gifs/${encodeURIComponent(id)}/keep`, { method: "POST", body: JSON.stringify({ on }) });
  tell((m) => m.set(id, r.kept));
}

// ---------------------------------------------------------------- moving

const less = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
const onLess = (f: () => void) => (less?.addEventListener("change", f), () => less?.removeEventListener("change", f));
export const useLessMotion = (): boolean => useSyncExternalStore(onLess, () => !!less?.matches, () => false);

/** is it on screen (once it has been, `was` stays true: its picture may load) */
export function useOnScreen(box: RefObject<Element | null>): { here: boolean; was: boolean } {
  const [at, setAt] = useState({ here: false, was: false });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (typeof IntersectionObserver !== "function") return setAt({ here: true, was: true });
    const io = new IntersectionObserver((es) => {
      const here = es[es.length - 1].isIntersecting;
      setAt((a) => (a.here === here ? a : { here, was: a.was || here }));
    });
    io.observe(el);
    return () => io.disconnect();
  }, [box]);
  return at;
}

/** a GIF in the page: whether it moves now, and the press that stops or starts it */
export function useGif(box: RefObject<Element | null>): { runs: boolean; on: boolean; toggle(): void } {
  const quiet = useLessMotion();
  const [want, setWant] = useState<boolean | null>(null);
  const { here } = useOnScreen(box);
  const on = want ?? !quiet;
  return { runs: on && here, on, toggle: () => setWant(!on) };
}
