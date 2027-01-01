/**
 * A town of sessions as this screen shows it (protocol sessiontown.ts): the ground is the grid's, and the projects on it
 * and the agents in them are this person's own coding sessions, read as the side menu's Sessions are. Where a project
 * settled is kept on this device. Nothing of it is written to the grid.
 *
 * The threads of Foundation's own T3 are agents in it too (2026-12-31, Josh: "make a big connection with the t3 client
 * and the city"), each in its project's building beside the rest; a press on one opens it in T3.
 */
import { useMemo, useSyncExternalStore } from "react";
import { boardMaps, dressTown, isSessionTown, placeOfSession, plannedTown, settle, townProjects, type City, type CodeSession, type CodeSessions, type SessionPlace, type Settled } from "@foundation/protocol";
import { useCodeSessions, type CodeSessionsView } from "../lib/codeSessions";
import { useT3 } from "../lib/t3";
import { threadSessions, type T3Work } from "../t3/threads";
import { getState, subscribe } from "../state/store";
import { activeBoard } from "../sync/board";
import { cityNowOn } from "./cities";

const KEEP = "foundation-session-town:";
const kept = (board: string): Settled => {
  try {
    return JSON.parse(localStorage.getItem(KEEP + board) ?? "{}") as Settled;
  } catch {
    return {};
  }
};
const keep = (board: string, was: Settled, now: Settled) => {
  // a project not seen this month keeps its place until another needs it
  const taken = new Set(Object.values(now));
  const next = JSON.stringify({ ...Object.fromEntries(Object.entries(was).filter(([, at]) => !taken.has(at))), ...now });
  try {
    if (next !== JSON.stringify(was)) localStorage.setItem(KEEP + board, next);
  } catch { /* it is worked out again next time */ }
};

const townsNow = (): City[] => Object.values(getState().panels).flatMap((p) => {
  const c = p.panel === "city" ? cityNowOn(p.id) : null;
  return c && isSessionTown(c) ? [c] : [];
});
const watchTowns = (f: () => void) => {
  const b = activeBoard();
  const m = b && boardMaps(b.doc).cities;
  m?.observe(f);
  const off = subscribe(f);
  return () => {
    m?.unobserve(f);
    off();
  };
};
interface Shared {
  board: string;
  sessions: readonly CodeSession[];
  towns: City[];
  projects: ReturnType<typeof townProjects>;
  settled: Settled;
}
const last = new Map<string, Shared>();
/** the towns share the projects out between them, once for all of them */
function shared(sessions: readonly CodeSession[], board = activeBoard()?.boardId ?? "", towns = townsNow().sort((a, b) => a.head.at - b.head.at)): Shared {
  const had = last.get(board);
  if (had?.sessions === sessions && had.towns.length === towns.length && had.towns.every((t, i) => t === towns[i])) return had;
  const projects = townProjects(sessions);
  const was = kept(board);
  const settled = settle(towns, projects, was);
  keep(board, was, settled);
  const now = { board, sessions, towns, projects, settled };
  last.set(board, now);
  return now;
}

/** every agent of this person's: the sessions found on this computer, and Foundation's own T3's threads. One list for all who ask */
let joined: { found: CodeSessions; threads: string; all: CodeSessions } | null = null;
function join(found: CodeSessions | null, work: readonly T3Work[]): CodeSessions | null {
  if (!found) return null;
  const own = threadSessions(work, Date.now());
  const threads = JSON.stringify(own);
  if (joined?.found === found && joined.threads === threads) return joined.all;
  const ids = new Set(own.map((s) => s.id));
  const sessions = [...own, ...found.sessions.filter((s) => s.tool !== "t3" || !ids.has(s.id))].sort((a, b) => b.at - a.at);
  joined = { found, threads, all: own.length ? { ...found, sessions } : found };
  return joined.all;
}
export function useMySessions(live: boolean): CodeSessionsView {
  const view = useCodeSessions(live);
  const { state, host } = useT3(live);
  const work = state === "running" ? host?.work : undefined;
  const found = useMemo(() => join(view.found, (work ?? []) as T3Work[]), [view.found, work]);
  return { ...view, found };
}

export interface SessionTown extends CodeSessionsView {
  /** the town with its projects and agents in it, or its ground as founded while there is nothing to show */
  city: City | null;
}
/** any other city comes back as it is */
export function useSessionTown(city: City | null): SessionTown {
  const is = Boolean(city && isSessionTown(city));
  const view = useMySessions(is);
  const towns = useSyncExternalStore(watchTowns, () => (is ? townsNow().map((t) => `${t.id}:${t.buildings.length}`).sort().join() : ""));
  const sessions = view.found?.sessions;
  const dressed = useMemo(() => {
    if (!is || !city || !sessions) return city;
    const s = shared(sessions);
    return dressTown(city, s.projects, s.settled, Date.now());
  }, [is, city, sessions, towns]);
  return { ...view, city: dressed };
}

export const sessionsOf = (c: City): CodeSession[] => c.citizens.flatMap((z) => z.session ?? []);
/** "7 projects, 276 sessions, 2 running" */
export function townWords(c: City): string {
  const all = sessionsOf(c);
  const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;
  const [on, waits] = [all.filter((s) => s.working && !s.waiting).length, all.filter((s) => s.waiting).length];
  return [n(new Set(c.citizens.flatMap((z) => (z.session ? z.work! : []))).size, "project"), n(all.length, "session"), on ? `${on} running` : "", waits ? `${waits} waiting for you` : ""].filter(Boolean).join(" · ");
}

/** a grid with no town of sessions still has somewhere to show an agent: a city and a suburb of this screen's own, kept on this device */
let home: City[] | null = null;
const homeTowns = () =>
  (home ??= (["capital", "making"] as const).map((work, i) => plannedTown({ id: `home-${work}`, work, seed: 11 + i, by: { name: "You", kind: "person" }, at: Date.UTC(2026, 11, 31), of: "sessions" })));
export interface AgentPlace extends SessionPlace {
  /** its town stands on this grid; otherwise it is this screen's own */
  onGrid: boolean;
}
/** where a session's agent is, on this grid first */
export function useAgentPlace(s: CodeSession | null): AgentPlace | null {
  const sessions = useMySessions(Boolean(s)).found?.sessions;
  const towns = useSyncExternalStore(watchTowns, () => townsNow().map((t) => `${t.id}:${t.buildings.length}`).sort().join());
  const [tool, id] = [s?.tool, s?.id];
  return useMemo(() => {
    if (!tool || !id || !sessions) return null;
    const look = (at: Shared) => placeOfSession(at.towns.map((t) => dressTown(t, at.projects, at.settled, Date.now())), { tool, id });
    const here = look(shared(sessions));
    if (here) return { ...here, onGrid: true };
    const own = look(shared(sessions, "", homeTowns()));
    return own && { ...own, onGrid: false };
  }, [tool, id, sessions, towns]);
}

/** the way in from the grid to one building, or to someone in it, taken by the town as it opens */
let going: { card: string; building: string; agent?: string } | null = null;
export const goInto = (card: string, building: string, agent?: string) => void (going = { card, building, agent });
export const goingInto = (card: string) => {
  const at = going?.card === card ? going : null;
  if (at) going = null;
  return at;
};
