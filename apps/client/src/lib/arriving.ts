/**
 * A grid comes in from the middle out (2026-12-31, Josh: "we need loaders, or silhouettes to progressively load and make
 * loading more smooth and snappy between grids"). Every card of a grid just opened used to be made in one go, a third of
 * a second in which nothing moved. Now each stands at once as its silhouette (components/Silhouette.tsx: its place, its
 * size, its name, what kind it is), and the real ones take their places a few a frame, the nearest to the middle of the
 * view first. How many a frame is what the last ones cost.
 *
 * Only a grid that has just come in waits: once all of it is here, a card that is added is simply there.
 */
import { useLayoutEffect, useState } from "react";

/** a frame is late past this: fewer cards next time; well inside it: more */
const LATE_MS = 26;
const EASY_MS = 18;
const MOST_A_FRAME = 12;
/** the grid is all here once nothing has asked to come in for this long */
const QUIET_MS = 400;

interface Waiting {
  /** how far from the middle of the view it is, asked when its turn is decided */
  far(): number;
  tell(): void;
}

let coming = false;
let here = new Set<string>();
const waiting = new Map<string, Waiting>();
let frame = 0;
let quiet: ReturnType<typeof setTimeout> | undefined;
let many = 1;
let was = 0;

/** a grid is about to be shown: its cards wait their turn */
export function gridArrives() {
  coming = typeof requestAnimationFrame === "function";
  here = new Set();
  many = 2;
  was = 0;
  settle();
}

function settle() {
  clearTimeout(quiet);
  quiet = setTimeout(() => {
    if (waiting.size) return settle();
    coming = false;
    here = new Set();
  }, QUIET_MS);
}

function letIn(id: string) {
  const w = waiting.get(id);
  here.add(id);
  waiting.delete(id);
  w?.tell();
}

/** the next few to come in: the nearest first */
export function nextIn(all: Array<{ id: string; far: number }>, n: number): string[] {
  return [...all].sort((a, b) => a.far - b.far).slice(0, n).map((w) => w.id);
}
/** how many come in on the next frame, from how long the last one took */
export const paceOf = (n: number, took: number): number => (took > LATE_MS ? Math.max(1, n >> 1) : took < EASY_MS ? Math.min(MOST_A_FRAME, n * 2) : n);

function step(now: number) {
  frame = 0;
  if (was) many = paceOf(many, now - was);
  was = now;
  for (const id of nextIn([...waiting].map(([id, w]) => ({ id, far: w.far() })), many)) letIn(id);
  if (waiting.size) frame = requestAnimationFrame(step);
  else was = 0;
}

/** true once the card may be drawn; until then its silhouette stands for it. `far` is asked only while it waits.
 *  It takes its place in the queue as it is put on the page, not in an effect after it: those can wait for a paint, and
 *  a grid that seemed to have no one waiting was taken for a grid that was all here */
export function useArrived(id: string, far: () => number): boolean {
  const [ready, setReady] = useState(() => !coming || here.has(id));
  useLayoutEffect(() => {
    if (ready) return;
    if (!coming || here.has(id)) return setReady(true);
    waiting.set(id, { far, tell: () => setReady(true) });
    settle();
    frame ||= requestAnimationFrame(step);
    return () => void waiting.delete(id);
  }, [id, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return ready;
}

/** it is pointed at or pressed while it waits: it comes in now */
export function comeIn(id: string) {
  if (waiting.has(id)) letIn(id);
}
