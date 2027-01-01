/**
 * The coding sessions on this computer (protocol codesessions.ts), asked for while the side menu or a town of them shows.
 *
 * Two ways to them, one list. In the desktop app the app reads them itself (src-tauri/src/code_sessions.rs), whichever
 * server it is signed in to, once a person presses *Show sessions* on this computer; they stay in the window. In a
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

const shown = () => {
  try {
    return localStorage.getItem(SHOWN) === "on";
  } catch {
    return false;
  }
};

export interface CodeSessionsView {
  /** null until the first answer */
  found: CodeSessions | null;
  /** nothing is read until a person asks: in the app by its button, at a server by connecting the computer */
  off: "app" | "server" | null;
  error: string | null;
  show(on: boolean): void;
}

// one list for the menu and every town of them, read while anything shows it
let now: { on: boolean; found: CodeSessions | null; connected: boolean; error: string | null } = { on: shown(), found: null, connected: true, error: null };
const heard = new Set<() => void>();
const tell = (next: Partial<typeof now>) => {
  now = { ...now, ...next };
  heard.forEach((f) => f());
};
let showing = 0;
let timer = 0;
/** an answer to a look begun before the last stop is nobody's */
let round = 0;
const wants = () => showing > 0 && (!appReads() || now.on);
async function look() {
  const mine = ++round;
  clearTimeout(timer);
  try {
    const got = appReads() ? (JSON.parse(await call<string>("", "code_sessions")) as CodeSessions & { error?: string }) : await api<CodeSessions & { connected: boolean; error?: string }>("/api/local/code-sessions");
    if (mine !== round) return;
    if (got.error) throw new Error(got.error);
    const same = now.found && Array.isArray(got.sessions) && JSON.stringify([now.found.sources, now.found.sessions]) === JSON.stringify([got.sources, got.sessions]);
    tell({ connected: !("connected" in got) || !!got.connected, found: same ? now.found : Array.isArray(got.sessions) ? got : null, error: null });
  } catch (e) {
    if (mine !== round) return;
    tell({ error: (e as Error).message });
  }
  if (wants()) timer = window.setTimeout(look, EVERY);
}
const stop = () => {
  round++;
  clearTimeout(timer);
};
const show = (on: boolean) => {
  try {
    if (on) localStorage.setItem(SHOWN, "on");
    else localStorage.removeItem(SHOWN);
  } catch { /* it lasts as long as the page */ }
  tell({ on, ...(on ? {} : { found: null }) });
  if (wants()) void look();
  else stop();
};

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
