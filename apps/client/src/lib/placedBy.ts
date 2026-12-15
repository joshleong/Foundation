/**
 * Who put a card on the grid (protocol placed.ts): the server's word, read from the open board's `placed` map. Nothing
 * here writes it (the server alone does, from the socket's session). A board with no such map (an older one, a
 * flowform-server room on the Beta line) has no entries, and nothing is shown.
 */

import { useSyncExternalStore } from "react";
import { placedMap, placedOf, type PlacedDoc } from "@foundation/protocol";
import { activeBoard, onBoardChange, type BoardSync } from "../sync/board";

const listeners = new Set<() => void>();
let following: BoardSync | null = null;
let stopMap: (() => void) | null = null;
let stopBoards: (() => void) | null = null;
/** read entries, by card id, for the board followed now (cleared on any change, so a snapshot is stable between) */
let cache = new Map<string, PlacedDoc | null>();

function changed() {
  cache = new Map();
  for (const fn of listeners) fn();
}

function follow() {
  const b = activeBoard();
  if (b === following) return;
  stopMap?.();
  stopMap = null;
  following = b;
  if (b) {
    const map = placedMap(b.doc);
    map.observe(changed);
    stopMap = () => map.unobserve(changed);
  }
  changed();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  if (!stopBoards) {
    stopBoards = onBoardChange(follow);
    follow();
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size) return;
    stopBoards?.();
    stopBoards = null;
    stopMap?.();
    stopMap = null;
    following = null;
  };
}

/** who put this card here, if the server said */
export function placedBy(id: string): PlacedDoc | null {
  const b = activeBoard();
  if (!b) return null;
  if (b !== following) return placedOf(b.doc, id) ?? null;
  if (!cache.has(id)) cache.set(id, placedOf(b.doc, id) ?? null);
  return cache.get(id)!;
}

export const usePlacedBy = (id: string) => useSyncExternalStore(subscribe, () => placedBy(id));

/** the signed-in person, by id, on the open board */
export const isMe = (by: string) => activeBoard()?.user.id === by;

/** "9 Dec", or "9 Dec 2025" from another year */
export function dayWords(at: number, now = Date.now()): string {
  const d = new Date(at);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

/** a person by name, or "you" */
export const whoWords = (p: PlacedDoc) => (isMe(p.by) ? "you" : p.name);

/** "Put here by Josh Leong · 9 Dec" */
export const placedWords = (p: PlacedDoc, now = Date.now()) => `Put here by ${whoWords(p)} · ${dayWords(p.at, now)}`;
