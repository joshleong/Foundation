/**
 * The T3 this window has (2026-12-31, Josh: "it should start progressively by default for me, or at least when I open up
 * the panels, I want to always keep track of all my sessions from foundation").
 *
 * T3 runs coding agents in a computer's own folders, with its sign-ins, so it is always some computer's. At a server on
 * this computer it is that server's (/api/t3host), where a person presses Start. In the desktop app, signed in to a server on another
 * computer, it is the app's own (src-tauri/src/t3_here.rs): one a person left on comes back as the window opens, and
 * for an admin opening T3 or Sessions is the press that starts it otherwise, until they press Stop; anyone else presses
 * Start. No thread starts by itself.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { FLOWFORM } from "../backend/line";
import { call, inDesktopApp } from "../backend/native";
import type { T3Host } from "../shell/AgentsPane";
import { t3Where, type T3Where } from "../t3/where";
import { refreshAvailable, useAvailable, type Available } from "./agentsAvailable";
import { api, SERVER } from "./api";
import { DEFAULT_CAPABILITIES, onCapabilities, useCapabilities, type ServerCapabilities } from "./capabilities";

export interface T3Now {
  /** whose it is: the server's, this app's own, or none that this window can have */
  where: T3Where;
  state: Available["t3"];
  host: T3Host | null;
}

const whose = (caps: Pick<ServerCapabilities, "loaded" | "local">) => t3Where(caps, !FLOWFORM && inDesktopApp(), SERVER || window.location.origin);

let caps: Pick<ServerCapabilities, "loaded" | "local"> = DEFAULT_CAPABILITIES;
onCapabilities((c) => (caps = c));
const mine = () => whose(caps) === "app";

// ---------- the app's own ----------

let here: { state: Available["t3"]; host: T3Host | null } = { state: "off", host: null };
const heard = new Set<() => void>();
/** Stop was pressed in this window: opening a panel doesn't start it again */
let stopped = false;
async function ask(does: "look" | "start" | "stop" | "open" | "archive", thread?: string) {
  const got = JSON.parse(await call<string>("", "t3_here", { does, thread: thread ?? null })) as T3Host & { url?: string; error?: string };
  if (got.error) throw new Error(got.error);
  if (does !== "open") {
    here = { state: got.state, host: got };
    heard.forEach((f) => f());
  }
  return got;
}
const failed = (e: unknown) => {
  const words = e instanceof Error ? e.message : String(e);
  here = { state: "error", host: { ...(here.host ?? { agents: [], work: [], since: 0 }), state: "error", detail: words } as T3Host };
  heard.forEach((f) => f());
};

// ---------- whichever it is ----------

export const refreshT3 = (): Promise<void> => (mine() ? ask("look").then(() => {}, failed) : refreshAvailable());
export async function pressT3(what: "start" | "stop"): Promise<void> {
  if (!mine()) return void (await api(`/api/t3host/${what}`, { method: "POST" }), await refreshAvailable());
  stopped = what === "stop";
  await ask(what);
}
/** opening a panel starts it for an admin; anyone else presses Start */
let byOpening = false;
let opened = false;
let opening = false;
/** the window opened: one left on comes back with the first look */
export function t3AtStart(admin: boolean) {
  byOpening = admin;
  if (opened) openingT3();
  void refreshT3();
}
/** a person opened something of T3's: the app's own starts, unless they stopped it */
export function openingT3() {
  opened = true;
  if (!byOpening || !mine() || stopped || opening || here.state === "running" || here.state === "starting") return;
  opening = true;
  void ask("look")
    .then((s) => (s.state === "off" && !stopped ? ask("start") : s))
    .catch(failed)
    .finally(() => (opening = false));
}
/** a one-time link to its page, at a thread when given one */
export const t3Link = async (thread?: string): Promise<string> => (mine() ? (await ask("open", thread)).url! : (await api<{ url: string }>("/api/t3host/open", { method: "POST", json: thread ? { thread } : {} })).url);
export const archiveT3 = async (ids: string[]): Promise<void> => {
  for (const id of ids) await (mine() ? ask("archive", id) : api(`/api/t3host/threads/${encodeURIComponent(id)}/archive`, { method: "POST", json: {} }));
  await refreshT3();
};

let watching = 0;
let timer = 0;
const tick = () => {
  void refreshT3().finally(() => {
    clearTimeout(timer);
    if (watching) timer = window.setTimeout(tick, mine() && here.state !== "running" ? 1500 : 6000);
  });
};
/** how it stands; `live` while something shows it, which keeps it fresh */
export function useT3(live = false): T3Now {
  const where = whose(useCapabilities());
  const server = useAvailable();
  const app = useSyncExternalStore((f) => (heard.add(f), () => void heard.delete(f)), () => here);
  useEffect(() => {
    if (!live || !where) return;
    if (watching++ === 0) tick();
    return () => {
      if (--watching === 0) clearTimeout(timer);
    };
  }, [live, where]);
  return useMemo(() => (where === "app" ? { where, ...app } : where ? { where, state: server.t3, host: server.host } : { where, state: "off", host: null }), [where, app, server.t3, server.host]);
}
