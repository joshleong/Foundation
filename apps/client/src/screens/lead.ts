/**
 * Follow me (docs/screens.md): a room screen's view rides along with this window's. The window with a
 * grid open (ScreenLead.tsx) says so here; the Clipboard's pane asks here and never needs the grid
 * itself (the tray's window has none, so there it isn't offered).
 *
 * What travels (view.ts) is one rectangle of the grid, in the grid's own units, in this window's presence
 * (`view`), and the picture open full size in it, if one is (`picture`). The screen fits the rectangle to
 * its own size, so a laptop and a wall show the same part.
 */
import { useSyncExternalStore } from "react";
import { showOnScreen, type Screen } from "./api";

/** the grid open in this window, and the presence it has there */
export interface LeadWindow {
  board: string;
  client: number;
}

interface LeadState {
  window: LeadWindow | null;
  /** the screens following this window */
  screens: Array<Pick<Screen, "id" | "name">>;
}

let state: LeadState = { window: null, screens: [] };
const subs = new Set<() => void>();
function put(next: Partial<LeadState>) {
  state = { ...state, ...next };
  for (const fn of subs) fn();
}
const subscribe = (fn: () => void) => {
  subs.add(fn);
  return () => void subs.delete(fn);
};
export const useLead = () => useSyncExternalStore(subscribe, () => state);

/** the window opened a grid, or left it: whoever followed it there no longer does */
export function setLeadWindow(w: LeadWindow | null) {
  if (w?.board === state.window?.board && w?.client === state.window?.client) return;
  put({ window: w, screens: [] });
}

export async function followMe(s: Pick<Screen, "id" | "name">) {
  const w = state.window;
  if (!w) throw new Error("Open a grid in this window first.");
  await showOnScreen(s.id, w.board, { follow: w.client });
  put({ screens: [...state.screens.filter((x) => x.id !== s.id), { id: s.id, name: s.name }] });
}

/** the screen keeps the grid and goes back to the whole of it */
export async function stopFollowing(id: string) {
  const w = state.window;
  dropFollower(id);
  if (w) await showOnScreen(id, w.board);
}
export function dropFollower(id: string) {
  if (state.screens.some((x) => x.id === id)) put({ screens: state.screens.filter((x) => x.id !== id) });
}
