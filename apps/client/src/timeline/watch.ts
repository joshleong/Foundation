/**
 * "Watch the build" (docs/timeline.md "Watching a build"): one at a time in this window, on the open grid's timeline
 * of the full server. It reads the grid's whole history once, in fine steps, and every event this reader may have,
 * page by page; works out what is on the grid after each change (build.ts); and gives the grid's playhead a pace to
 * follow (logic.ts buildPace). What is drawn from it: each section (BuildSection.tsx), the marks of who is at work
 * (BuildMarks.tsx), the strip and the camera (BuildWatch.tsx).
 *
 * Reading only: two GETs. The live document is read to tell which cards are already as they are now, never written.
 */

import { useSyncExternalStore } from "react";
import type * as Y from "yjs";
import { boardMaps, decodeTake, TakePlayer, type TimelineEvent, type TimelineSlice } from "@foundation/protocol";
import { api, ApiError, fetchFile } from "../lib/api";
import { isServerImagePath } from "../lib/imageCache";
import { loadImageTier } from "../lib/imageLod";
import { fetchCapabilities } from "../lib/capabilities";
import { FLOWFORM } from "../backend/line";
import { activeBoard, onBoardChange } from "../sync/board";
import { getState, levelUp } from "../state/store";
import { setUi } from "../state/ui";
import { GRID, closeTimeline, getTimeline, holdWhole, openGridTimeline, type Playhead } from "./model";
import { buildBeats, buildCaptions, buildScript, buildSteps, planSays, planShots, shotAt, standsOf, workingAt, type BuildSay, type BuildScript, type BuildStep, type Caption, type Rect, type SaidLine, type Shot, type Stand, type Who } from "./build";
import { buildPace, type Pace } from "./logic";

/** the finest history the server gives (apps/server/src/timeline.ts HISTORY_STEPS_MAX) */
const STEPS = 4000;
/** the events come 2,000 at a time, newest first: a build of a few hours is a handful of pages */
const PAGE = 2000;
const PAGES = 12;

/** what was read: the same however long it is played over */
export interface BuildRead {
  player: TakePlayer;
  events: TimelineEvent[];
  names: Map<string, string>;
  script: BuildScript;
  /** when each change was kept */
  at: number[];
  /** by section: the changes that touch it, and every card that was ever in it */
  touched: Map<string, { ks: number[]; cards: Set<string> }>;
  /** the changes that touch a wire, or a card's coming and going (a wire is drawn with both its ends) */
  wired: number[];
  /** each agent's colour: the order they came in */
  hues: Map<string, number>;
  makers: Who[];
}
/** how it is played: worked out again for another length, or another window */
export interface BuildPlan {
  pace: Pace;
  steps: BuildStep[];
  says: BuildSay[];
  stands: Stand[];
  shots: Shot[];
  captions: Caption[];
  /** the lines said that are shown, one at a time */
  lines: SaidLine[];
}
export interface Watch {
  board: string;
  state: "reading" | "ready" | "error";
  /** its pictures are still coming: it starts when they are in */
  waiting: boolean;
  why?: string;
  minutes: number;
  /** opened from an address: leaving it closes the timeline too */
  link: boolean;
  /** the timeline's band is out under the strip */
  lanes: boolean;
  /** the camera goes with the work, until a person takes it */
  following: boolean;
  head: Playhead | null;
  read: BuildRead | null;
  plan: BuildPlan | null;
}
export interface Geometry {
  sectionRect: (id: string) => Rect | null;
  /** the scale a section draws its cards at */
  fit: (id: string) => number;
  cardRect: (id: string) => Rect | null;
  whole: Rect;
  view: { w: number; h: number };
}

let watch: Watch | null = null;
let ctrl: AbortController | null = null;
const subs = new Set<() => void>();
const patch = (p: Partial<Watch>) => {
  if (!watch) return;
  watch = { ...watch, ...p };
  for (const f of subs) f();
};
export const getWatch = () => watch;
export function subscribeWatch(fn: () => void) {
  subs.add(fn);
  return () => void subs.delete(fn);
}
export const useWatch = () => useSyncExternalStore(subscribeWatch, getWatch);

/** a watched build's place in the playing, told at each boundary `key` names: only what crosses one draws again */
export function useBuildKey<T extends string | number>(key: (w: Watch, p: number, k: number) => T, none: T): T {
  return useSyncExternalStore(
    subscribeBuild,
    () => {
      const w = watch;
      return w?.plan && w.head ? key(w, w.head.playingAt, kOf(w)) : none;
    },
    () => none,
  );
}
function subscribeBuild(fn: () => void) {
  let off = watch?.head?.subscribe(fn);
  const offWatch = subscribeWatch(() => {
    off?.();
    off = watch?.head?.subscribe(fn);
    fn();
  });
  return () => {
    off?.();
    offWatch();
  };
}
/** how many changes are on the grid at the playhead */
export const kOf = (w: Watch) => (w.read && w.head && w.head.t !== null ? w.read.player.indexAt(w.head.t) : 0);

/** every event this reader may have, oldest first: read back from now a page at a time, as the timeline itself is */
async function allEvents(board: string, to: number, signal: AbortSignal): Promise<TimelineSlice> {
  const seen = new Set<string>();
  const pages: TimelineEvent[][] = [];
  const sections = new Map<string, TimelineSlice["sections"][number]>();
  let until = to;
  let first: TimelineSlice | null = null;
  for (let i = 0; i < PAGES; i++) {
    const s = await api<TimelineSlice>(`/api/boards/${encodeURIComponent(board)}/timeline?from=0&to=${until}&limit=${PAGE}`, { signal, cache: "no-store" });
    if (s.board !== board) throw new Error("This timeline belongs to another Grid.");
    first ??= s;
    for (const x of s.sections) if (!sections.has(x.id)) sections.set(x.id, x);
    // the pages meet at a moment, and may both hold what happened then
    const fresh = s.events.filter((e) => !seen.has(e.id));
    for (const e of fresh) seen.add(e.id);
    pages.unshift(fresh);
    const oldest = s.events[0]?.at;
    if (!s.more || oldest === undefined) break;
    until = oldest < until ? oldest : until - 1;
  }
  return { ...first!, events: pages.flat(), sections: [...sections.values()], more: undefined };
}

async function read(board: string, signal: AbortSignal): Promise<{ read: BuildRead; slice: TimelineSlice }> {
  const caps = await fetchCapabilities();
  if (caps.grids === "sync") throw new Error("A shared Grid can't be watched being built yet. Its timeline still plays.");
  const slice = await allEvents(board, Date.now() + 60_000, signal);
  const res = await fetchFile(`/api/boards/${encodeURIComponent(board)}/history?from=0&to=${Math.ceil(slice.now) + 1}&steps=${STEPS}`, { signal, cache: "no-store" });
  if (!res.ok) throw new ApiError(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error ?? res.statusText);
  const frames = decodeTake(new Uint8Array(await res.arrayBuffer()));
  signal.throwIfAborted();
  if (frames.head.board !== board) throw new Error("This history belongs to another Grid.");
  if (!frames.updates.length) throw new Error("Nothing has been built on this grid since its history began.");
  const now = activeBoard();
  if (!now || now.boardId !== board) throw new DOMException("another grid", "AbortError");
  const at = frames.updates.map((u) => u.at);
  const script = buildScript(frames, now.doc);
  // a checkpoint is the whole grid: about thirty of them, however many changes there are
  const player = new TakePlayer(frames, Math.max(24, Math.ceil(at.length / 32)));
  const touched: BuildRead["touched"] = new Map();
  const ks = new Map<string, Set<number>>();
  const touch = (section: string, k: number, card?: string) => {
    let t = touched.get(section);
    if (!t) touched.set(section, (t = { ks: [], cards: new Set() }));
    if (card) t.cards.add(card);
    let s = ks.get(section);
    if (!s) ks.set(section, (s = new Set()));
    s.add(k);
  };
  const wired = new Set<number>();
  for (const [id, list] of script.cards)
    list.forEach((s, i) => {
      const was = i ? list[i - 1].section : null;
      if (was) touch(was, s.k, id);
      if (s.section) touch(s.section, s.k, id);
      wired.add(s.k);
    });
  for (const [id, list] of script.sections) for (const s of list) touch(id, s.k);
  for (const list of script.wires.values()) for (const s of list) wired.add(s.k);
  const sorted = (s: Iterable<number>) => [...s].sort((a, b) => a - b);
  for (const [id, t] of touched) t.ks = sorted(ks.get(id)!);
  const { steps } = buildSteps(slice.events, at, (t) => t);
  const tally = new Map<string, { who: Who; n: number }>();
  for (const s of steps) {
    if (s.who.kind === "system") continue;
    const m = tally.get(s.who.key) ?? { who: s.who, n: 0 };
    m.n++;
    tally.set(s.who.key, m);
  }
  const agents = [...tally.values()].filter((m) => m.who.kind === "agent");
  return {
    slice,
    read: {
      player,
      events: slice.events,
      names: new Map(slice.sections.map((s) => [s.id, s.name])),
      script,
      at,
      touched,
      wired: sorted(wired),
      hues: new Map(agents.map((m, i) => [m.who.key, i % 6])),
      // the agents who built it; with none, the people
      makers: (agents.length ? agents : [...tally.values()]).sort((a, b) => b.n - a.n).map((m) => m.who),
    },
  };
}

/** start watching the open grid being built */
export function startWatch(opts: { minutes?: number; link?: boolean } = {}) {
  const board = activeBoard()?.boardId;
  if (!board || FLOWFORM) return;
  if (watch?.board === board) return replayWatch();
  stopWatch();
  // from the top of the grid: the build is of all of it
  for (let i = 0; i < 8 && getState().level; i++) levelUp();
  ctrl = new AbortController();
  const { signal } = ctrl;
  const had = !!getTimeline(GRID);
  watch = { board, state: "reading", waiting: true, minutes: opts.minutes ?? 3, link: !!opts.link && !had, lanes: false, following: true, head: null, read: null, plan: null };
  setUi({ presenting: true, watching: true, command: false, engaged: null });
  document.body.classList.add("is-presenting", "is-watching");
  if (getTimeline(GRID)?.huddlesOnly) closeTimeline(GRID);
  openGridTimeline();
  patch({});
  read(board, signal)
    .then(({ read: got, slice }) => {
      if (signal.aborted) return got.player.destroy();
      const from = got.at[0] - 1;
      const tl = holdWhole(GRID, { slice, player: got.player, from, to: Math.max(got.at[got.at.length - 1] + 1, slice.now) });
      if (!tl) return stopWatch();
      tl.head.pause();
      tl.head.setSpeed(1);
      patch({ state: "ready", head: tl.head, read: got });
    })
    .catch((e: Error) => {
      if (signal.aborted || e.name === "AbortError") return;
      patch({ state: "error", why: e instanceof ApiError && e.status === 404 ? "This server keeps no history for this grid, or the grid isn't one you can see." : e.message });
    });
}

/** the pictures on this grid at any moment of the build, small, so none is an empty frame when its card comes in */
const PICTURE_W = 512;
const PICTURES_WAIT = 10_000;
async function loadPictures(r: BuildRead, signal: AbortSignal) {
  const srcs = new Set<string>();
  const from = (doc: Y.Doc) => {
    for (const o of boardMaps(doc).objects.values()) if (o?.kind === "media" && o.media === "image" && typeof o.src === "string" && isServerImagePath(o.src)) srcs.add(o.src);
  };
  // as it ended, and as it is: a picture that came and went in between loads when its card is drawn
  from(r.player.docAt(r.at[r.at.length - 1]));
  const now = activeBoard()?.doc;
  if (now) from(now);
  await Promise.race([Promise.allSettled([...srcs].map((src) => loadImageTier(src, PICTURE_W, { priority: 1, signal }))), new Promise((done) => setTimeout(done, PICTURES_WAIT))]);
}

/** the grid as the window has it: the pace, the shots and the words are worked out (again), and the moment is kept */
export function planWatch(geo: Geometry) {
  const w = watch;
  if (!w?.read || !w.head) return;
  const { read: r, head } = w;
  const pace = buildPace(buildBeats(r.events, r.at), { length: w.minutes * 60_000, from: r.at[0] - 1, to: Math.max(r.at[r.at.length - 1] + 1, r.player.frames.head.to ?? 0) });
  const { steps, says } = buildSteps(r.events, r.at, pace.playAt);
  const shots = planShots(steps, { ...geo, length: pace.length });
  const first = !w.plan;
  const captions = buildCaptions(steps, shots);
  const p = head.playingAt;
  const longer = w.plan && w.plan.pace.length !== pace.length;
  patch({ plan: { pace, steps, says, lines: planSays(says, captions, shots), stands: standsOf(r.player.frames.cursors, pace.playAt), shots, captions } });
  head.setPace(pace);
  // the same length again (the grid settled, the window changed): the playing goes on from where it was
  if (!first) return longer ? undefined : head.seekPlaying(p);
  head.seekPlaying(0);
  const { signal } = ctrl!;
  void loadPictures(r, signal).then(() => {
    if (!signal.aborted && watch?.read === r) head.play(), patch({ waiting: false });
  });
}

export function setWatchMinutes(minutes: number) {
  patch({ minutes });
}
export function setWatchFollowing(following: boolean) {
  if (watch && watch.following !== following) patch({ following });
}
export function toggleWatchLanes() {
  if (watch) patch({ lanes: !watch.lanes });
}
export function replayWatch() {
  if (!watch?.head) return;
  watch.head.pause();
  watch.head.seekPlaying(0);
  patch({ following: true });
  watch.head.play();
}

/** back to the grid as it is, with its chrome */
export function stopWatch() {
  if (!watch) return;
  const { head, link } = watch;
  ctrl?.abort();
  ctrl = null;
  watch = null;
  document.body.classList.remove("is-presenting", "is-watching");
  setUi({ presenting: false, watching: false });
  head?.pause();
  head?.setPace(null);
  head?.seek(null);
  if (link) closeTimeline(GRID);
  const url = new URL(window.location.href);
  if (url.searchParams.has("watch")) {
    url.searchParams.delete("watch");
    url.searchParams.delete("minutes");
    window.history.replaceState(null, "", url);
  }
  for (const f of subs) f();
}

/** `?board=<id>&watch=build` (and `&minutes=`): the address asks for this grid's build */
export function askedToWatch(board: string | undefined, search = window.location.search): { minutes?: number } | null {
  if (FLOWFORM || !board) return null;
  const q = new URLSearchParams(search);
  if (q.get("watch") !== "build" || q.get("board") !== board) return null;
  const n = Number(q.get("minutes"));
  return { minutes: n >= 0.25 && n <= 15 ? n : undefined };
}

/** who is at work at the playhead, and what the camera holds */
export function atWork(w: Watch, p: number) {
  if (!w.plan) return { working: [], shot: null };
  return { working: workingAt(w.plan.steps, w.plan.says, w.plan.stands, p), shot: shotAt(w.plan.shots, p) };
}

// another grid is another build
if (typeof window !== "undefined") {
  onBoardChange(() => {
    if (watch && activeBoard()?.boardId !== watch.board) stopWatch();
  });
  if (import.meta.env?.DEV || import.meta.env?.VITE_E2E_HOOKS) (window as unknown as { __watch: unknown }).__watch = { get: getWatch, k: () => (watch ? kOf(watch) : null), start: startWatch, stop: stopWatch };
}
