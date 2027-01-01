/**
 * The coding sessions on this computer (protocol codesessions.ts), asked for while the side menu or a town of them shows.
 *
 * Two ways to them, one list. In the desktop app the app reads them itself (src-tauri/src/code_sessions.rs), whichever
 * server it is signed in to, and they stay in the window. For an admin they are there from the start (2026-12-31, Josh:
 * "Sessions should be loaded by default for me"), until they press *Hide sessions*; anyone else presses *Show sessions* once. In a
 * browser at a server's own computer that server reads them, for the person who connected the computer.
 */

import { useEffect, useSyncExternalStore } from "react";
import { CODE_LINK, codeSessionLink, type CodeSession, type CodeSessions } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { call, inDesktopApp } from "../backend/native";
import { api } from "./api";

const SHOWN = "foundation-code-sessions";
const EVERY = 10_000;
export const appReads = () => !FLOWFORM && inDesktopApp();

/** what was pressed on this computer, if anything */
const pressed = () => {
  try {
    return localStorage.getItem(SHOWN);
  } catch {
    return null;
  }
};

export interface CodeSessionsView {
  /** null until the first answer */
  found: CodeSessions | null;
  /** nothing is read: in the app while they are hidden, at a server until the computer is connected */
  off: "app" | "server" | null;
  error: string | null;
  show(on: boolean): void;
}

// one list for the menu and every town of them, read while anything shows it
let now: { on: boolean; found: CodeSessions | null; connected: boolean; error: string | null } = { on: pressed() === "on", found: null, connected: true, error: null };
const heard = new Set<() => void>();
const tell = (next: Partial<typeof now>) => {
  now = { ...now, ...next };
  heard.forEach((f) => f());
};
let showing = 0;
let timer = 0;
let looking = false;
const may = () => !appReads() || now.on;
const wants = () => showing > 0 && may();
async function look() {
  clearTimeout(timer);
  if (looking) return;
  looking = true;
  try {
    const got = appReads() ? (JSON.parse(await call<string>("", "code_sessions")) as CodeSessions & { error?: string }) : await api<CodeSessions & { connected: boolean; error?: string }>("/api/local/code-sessions");
    if (got.error) throw new Error(got.error);
    const same = now.found && Array.isArray(got.sessions) && JSON.stringify([now.found.sources, now.found.sessions]) === JSON.stringify([got.sources, got.sessions]);
    // hidden while it looked: what it found is let go
    if (may()) tell({ connected: !("connected" in got) || !!got.connected, found: same ? now.found : Array.isArray(got.sessions) ? got : null, error: null });
  } catch (e) {
    if (may()) tell({ error: (e as Error).message });
  }
  looking = false;
  if (wants()) timer = window.setTimeout(look, EVERY);
}
const stop = () => clearTimeout(timer);
const show = (on: boolean) => {
  try {
    localStorage.setItem(SHOWN, on ? "on" : "off");
  } catch { /* it lasts as long as the page */ }
  tell({ on, ...(on ? {} : { found: null }) });
  if (wants()) void look();
  else stop();
};
/** the window opened in the app: an admin's own are read at once, so that they are there when the menu or a town asks */
export function readAtStart(admin: boolean) {
  if (!appReads()) return;
  if (admin && !pressed()) tell({ on: true });
  if (now.on && !now.found) void look();
}

export function useCodeSessions(live: boolean): CodeSessionsView {
  const { on, found, connected, error } = useSyncExternalStore((f) => (heard.add(f), () => void heard.delete(f)), () => now);
  useEffect(() => {
    if (!live) return;
    if (showing++ === 0 && wants()) void look();
    return () => {
      if (--showing === 0) stop();
    };
  }, [live]);
  const app = appReads();
  return { found, off: app && !on ? "app" : !app && !connected ? "server" : null, error, show };
}

/** open a session in its own app; an error in words when there is no way to */
export async function openCodeSession(s: CodeSession): Promise<void> {
  const link = codeSessionLink(s);
  if (!link || !CODE_LINK.test(link.url)) throw new Error("There is no link to this session.");
  if (appReads()) await call<void>("", "open_code_session", { link: link.url });
  else window.location.assign(link.url);
}
