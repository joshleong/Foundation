/**
 * A town of sessions as this screen shows it (protocol sessiontown.ts): the ground is the grid's, and the projects on it
 * and the agents in them are this person's own coding sessions, read as the side menu's Sessions are. Where a project
 * settled is kept on this device. Nothing of it is written to the grid.
 */
import { useMemo, useSyncExternalStore } from "react";
import { boardMaps, dressTown, isSessionTown, settle, townProjects, type City, type CodeSession, type Settled } from "@foundation/protocol";
import { useCodeSessions, type CodeSessionsView } from "../lib/codeSessions";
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
/** the towns share the projects out between them, once for all of them */
let last: { board: string; sessions: readonly CodeSession[]; towns: City[]; projects: ReturnType<typeof townProjects>; settled: Settled } | null = null;
function shared(sessions: readonly CodeSession[]) {
  const board = activeBoard()?.boardId ?? "";
  const towns = townsNow().sort((a, b) => a.head.at - b.head.at);
  if (last?.board === board && last.sessions === sessions && last.towns.length === towns.length && last.towns.every((t, i) => t === towns[i])) return last;
  const projects = townProjects(sessions);
  const was = kept(board);
  const settled = settle(towns, projects, was);
  keep(board, was, settled);
  return (last = { board, sessions, towns, projects, settled });
}

export interface SessionTown extends CodeSessionsView {
  /** the town with its projects and agents in it, or its ground as founded while there is nothing to show */
  city: City | null;
}
/** any other city comes back as it is */
export function useSessionTown(city: City | null): SessionTown {
  const is = Boolean(city && isSessionTown(city));
  const view = useCodeSessions(is);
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

/** the way in from the grid to one building, taken by the town as it opens */
let going: { card: string; building: string } | null = null;
export const goInto = (card: string, building: string) => void (going = { card, building });
export const goingInto = (card: string): string | null => {
  const at = going?.card === card ? going.building : null;
  if (at) going = null;
  return at;
};
