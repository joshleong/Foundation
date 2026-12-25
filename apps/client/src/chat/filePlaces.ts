/**
 * Which grids a file in a message is on (apps/server/src/chatplaces.ts), asked of the server for what is drawn: the
 * files that come on screen together go in one request, and each is asked about once until something here changes it.
 * Foundation's own server only: a chat server of its own has no grids.
 */

import { useEffect, useSyncExternalStore } from "react";
import type { ChatFilePlace, ChatFileSaid } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { api } from "../lib/api";
import { goChat } from "../lib/place";
import { toast } from "../state/ui";
import { restOf } from "./logic";
import { CHAT_REMOTE } from "./server";

export const filePlacesHere = !FLOWFORM && !CHAT_REMOTE;
/** as many as the server answers for at once */
const ASK = 60;
const NONE: ChatFilePlace[] = [];

const known = new Map<string, ChatFilePlace[]>();
const waiting = new Set<string>();
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  const ids = [...waiting].slice(0, ASK);
  ids.forEach((id) => waiting.delete(id));
  if (waiting.size) timer = setTimeout(flush, 0);
  if (!ids.length) return;
  api<{ places: Record<string, ChatFilePlace[]> }>(`/api/chat/file-places?ids=${ids.map(encodeURIComponent).join(",")}`)
    .then((r) => {
      for (const id of ids) known.set(id, r.places[id] ?? NONE);
      subs.forEach((f) => f());
    })
    .catch(() => {}); // the message is drawn without them
}
export function askPlaces(id: string) {
  waiting.add(id);
  timer ??= setTimeout(flush, 60);
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export function useFilePlaces(id: string | null): ChatFilePlace[] {
  const list = useSyncExternalStore(subscribe, () => (id && known.get(id)) || NONE, () => NONE);
  useEffect(() => {
    if (id && filePlacesHere && !known.has(id)) askPlaces(id);
  }, [id]);
  return list;
}

/** the archived file a card on a grid shows, if it shows one */
export function fileOnCard(o: object): string | null {
  const { fileId, src } = o as { fileId?: unknown; src?: unknown };
  return typeof fileId === "string" ? fileId : typeof src === "string" ? (/^\/files\/([\w-]+)/.exec(src)?.[1] ?? null) : null;
}

/** from a card back to the message that carried its file: the newest one I can read */
export async function openSaid(file: string) {
  try {
    const [at] = (await api<{ said: ChatFileSaid[] }>(`/api/chat/files/${encodeURIComponent(file)}/said`)).said;
    if (at) goChat("chat", restOf({ channel: at.channel.id, at: at.seq }));
    else toast("It isn't in a conversation you can read");
  } catch (e) {
    toast((e as Error).message, "bad");
  }
}
