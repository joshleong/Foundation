/**
 * How tall the grid's timeline stands for this person (2026-12-28, Josh: "the timeline interface can expand larger"):
 * its lanes alone, or tall, with the story of what happened under them. Their own setting: kept on the server
 * (`timeline.size`, apps/server/src/prefs.ts) so it follows them to another device, and on this one so it is right before
 * the server answers. Foundation Beta's server keeps no such preference, and its band has no tall state.
 */

import { useSyncExternalStore } from "react";
import { FLOWFORM } from "../backend/line";
import { api } from "../lib/api";

export type TimelineSize = "lanes" | "tall";
const KEY = "foundation.timeline-size";
const PREF = "timeline.size";

let size: TimelineSize = !FLOWFORM && typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "tall" ? "tall" : "lanes";
/** pressed here: an answer still on its way doesn't undo it */
let pressed = false;
const subs = new Set<() => void>();

function keep(next: TimelineSize) {
  if (next === size) return;
  size = next;
  try {
    localStorage.setItem(KEY, next);
  } catch { /* private window: this tab only */ }
  subs.forEach((f) => f());
}

let loading: Promise<void> | null = null;
function load() {
  if (FLOWFORM || loading) return;
  loading = api<{ prefs?: Record<string, unknown> }>("/api/prefs").then(
    (r) => {
      const v = r.prefs?.[PREF];
      if (!pressed && (v === "lanes" || v === "tall")) keep(v);
    },
    () => {
      loading = null;
    },
  );
}

export function setTimelineSize(next: TimelineSize) {
  pressed = true;
  keep(next);
  if (FLOWFORM) return;
  void api("/api/prefs", { method: "POST", json: { key: PREF, value: next } }).catch(() => undefined);
}

export function useTimelineSize(): TimelineSize {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      load();
      return () => subs.delete(fn);
    },
    () => size,
    () => "lanes",
  );
}
