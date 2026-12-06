/**
 * The grid's marks (2026-12-05, Josh: "I don't see them visualize that they worked on something, even if it is visual
 * that fades with time, or leave notes and their thoughts"): what agents read, changed and made, as the server derives
 * them for this person (`GET /api/boards/:id/marks`, protocol TrailMark). The cards draw them (TrailMarks.tsx).
 *
 * Kept fresh by the timeline's own push (the server's "something new" on the board's socket, the `foundation:timeline`
 * event): a window reads the marks again within 1.5 s of it, as the person it is, so a run that went private leaves
 * this window too. No poll. Ages move in steps on one coarse clock (60 s), never by a running animation.
 */

import { useSyncExternalStore } from "react";
import type { TrailMark, TrailMarks } from "@foundation/protocol";
import { api } from "../lib/api";
import { FAR_ZOOM, onCamera } from "../state/camera";

// ---------- the store ----------

interface State {
  board: string | null;
  marks: TrailMark[];
  /** by card, for the cards' own lookups */
  byCard: Map<string, TrailMark[]>;
  /** the coarse clock the ages are read against */
  now: number;
  /** marks shown at all (this person's switch) */
  on: boolean;
  /** the grid is drawn small: only the edge trace */
  far: boolean;
  /** the run whose path is drawn */
  path: { run: string; agent: string; crew: number } | null;
}

const ON_KEY = "foundation-trail-marks";
const readOn = () => {
  try {
    return localStorage.getItem(ON_KEY) !== "off";
  } catch {
    return true;
  }
};

let state: State = { board: null, marks: [], byCard: new Map(), now: Date.now(), on: typeof window === "undefined" ? true : readOn(), far: false, path: null };
const subs = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

const EMPTY: TrailMark[] = [];

function index(marks: TrailMark[]) {
  const byCard = new Map<string, TrailMark[]>();
  for (const m of marks) {
    const list = byCard.get(m.card);
    if (list) list.push(m);
    else byCard.set(m.card, [m]);
  }
  return byCard;
}

/** the marks to draw: given (the design page, tests) or read from the server */
export function setTrailMarks(board: string | null, marks: TrailMark[], now = Date.now()) {
  const path = state.path && marks.some((m) => m.run === state.path!.run) ? state.path : null;
  set({ board, marks, byCard: index(marks), now, path });
}

let reading: AbortController | null = null;
async function read(board: string) {
  reading?.abort();
  const ctrl = (reading = new AbortController());
  try {
    const r = await api<TrailMarks>(`/api/boards/${encodeURIComponent(board)}/marks`, { signal: ctrl.signal } as never);
    if (ctrl.signal.aborted || state.board !== board) return;
    // the clock only moves forward here: a read never takes the ages back
    setTrailMarks(board, r.marks, Math.max(state.now, Date.now()));
  } catch {
    /* kept as they were: the next push reads again */
  }
}

let pushTimer = 0;
let lastRead = 0;
let clock = 0;
let unCamera: (() => void) | null = null;
const onPush = (ev: Event) => {
  const board = (ev as CustomEvent<{ board: string }>).detail?.board;
  if (!state.board || board !== state.board || pushTimer) return;
  // at most one read in 1.5 s, however busy the grid (the last push of a stretch is always read)
  pushTimer = window.setTimeout(() => {
    pushTimer = 0;
    lastRead = Date.now();
    void read(state.board!);
  }, Math.max(150, 1500 - (Date.now() - lastRead)));
};

/** GridViewport's host: this window follows this grid's marks while it is open (one listener, one 60 s clock) */
export function followTrailMarks(board: string): () => void {
  set({ board, marks: [], byCard: new Map(), path: null });
  lastRead = Date.now();
  void read(board);
  window.addEventListener("foundation:timeline", onPush);
  clock = window.setInterval(() => set({ now: Date.now() }), 60_000);
  unCamera = onCamera((c) => {
    const far = c.scale < FAR_ZOOM;
    if (far !== state.far) set({ far });
  });
  return () => {
    window.removeEventListener("foundation:timeline", onPush);
    window.clearInterval(clock);
    window.clearTimeout(pushTimer);
    pushTimer = 0;
    unCamera?.();
    unCamera = null;
    reading?.abort();
    if (state.board === board) set({ board: null, marks: [], byCard: new Map(), path: null });
  };
}

/** the person's switch: marks on or off, remembered on this device */
export function setTrailMarksOn(on: boolean) {
  try {
    localStorage.setItem(ON_KEY, on ? "on" : "off");
  } catch {
    /* kept for this window */
  }
  set({ on, path: on ? state.path : null });
}

export function showPath(p: State["path"]) {
  set({ path: p });
}

/** for tests and the design page: the clock the ages are read against */
export function setTrailNow(now: number) {
  set({ now });
}

export const trailState = () => state;

// the test hooks (dev, and a build made for the e2e checks): the clock the ages are read against
if ((import.meta.env?.DEV || import.meta.env?.VITE_E2E_HOOKS) && typeof window !== "undefined") (window as unknown as { __trailMarks: unknown }).__trailMarks = { state: () => state, setNow: setTrailNow };

export function useTrail<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => pick(state));
}

/** one card's marks (a stable empty list when none) */
export function useCardMarks(card: string): TrailMark[] {
  return useTrail((s) => s.byCard.get(card) ?? EMPTY);
}
