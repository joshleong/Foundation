/**
 * The servers this phone has used: their addresses only, newest first, in the app's own storage. No name, no
 * person and no session is kept here (the session is the server's cookie, in the webview's cookie store).
 */

import { parseAddress } from "./address.ts";

const KEY = "foundation-phone.servers";
const MOST = 8;

interface Storage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function usedServers(store: Storage): string[] {
  try {
    const list: unknown = JSON.parse(store.getItem(KEY) ?? "[]");
    if (!Array.isArray(list)) return [];
    // read as untrusted: only addresses this phone would accept today, each once
    const origins = list.flatMap((v) => {
      const p = typeof v === "string" ? parseAddress(v) : null;
      return p?.ok ? [p.origin] : [];
    });
    return [...new Set(origins)].slice(0, MOST);
  } catch {
    return [];
  }
}

function write(store: Storage, list: string[]): string[] {
  try {
    store.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage is full or blocked: the list is a convenience */
  }
  return list;
}

export const rememberServer = (store: Storage, origin: string) => write(store, [origin, ...usedServers(store).filter((o) => o !== origin)].slice(0, MOST));

export const forgetServer = (store: Storage, origin: string) => write(store, usedServers(store).filter((o) => o !== origin));
