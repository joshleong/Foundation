import { useMemo, useSyncExternalStore } from "react";
import type { BoardSync } from "../sync/board";

export function shareGridOffset(board: Pick<BoardSync, "user" | "awareness">, minutes: number | null) {
  if (minutes === null && !board.awareness.getLocalState()?.gridOffset) return;
  board.awareness.setLocalStateField("gridOffset", minutes === null ? undefined : { userId: board.user.id, minutes });
}

export function utcLabel(minutes: number) {
  if (!minutes) return "UTC";
  const rest = Math.abs(minutes) % 60;
  return "UTC" + (minutes < 0 ? "−" : "+") + Math.floor(Math.abs(minutes) / 60) + (rest ? ":" + String(rest).padStart(2, "0") : "");
}

const noOffsets: ReadonlyMap<string, number> = new Map();

/** Self-reported, for display only. Windows on the same account may disagree. */
export function gridOffsets(states: Iterable<Record<string, unknown>>) {
  let offsets: Map<string, number> | undefined;
  let conflicts: Set<string> | undefined;
  for (const { gridOffset } of states) {
    if (!gridOffset || typeof gridOffset !== "object") continue;
    const { userId, minutes } = gridOffset as { userId?: unknown; minutes?: unknown };
    if (typeof userId !== "string" || !userId || typeof minutes !== "number" ||
        !Number.isInteger(minutes) || minutes < -720 || minutes > 840 || minutes % 15) continue;
    offsets ??= new Map();
    if (offsets.has(userId) && offsets.get(userId) !== minutes) (conflicts ??= new Set()).add(userId);
    offsets.set(userId, minutes);
  }
  if (conflicts) for (const id of conflicts) offsets?.delete(id);
  return offsets ?? noOffsets;
}

/** Awareness also changes when a cursor moves. Keep the previous snapshot on those updates. */
export function useGridOffsets(board: BoardSync | null) {
  const store = useMemo(() => {
    let last = noOffsets;
    return {
      subscribe: (notify: () => void) => board?.subscribe(notify) ?? (() => {}),
      snapshot: () => {
        if (!board || board.status !== "live") return null;
        const next = gridOffsets(board.awareness.getStates().values());
        if (last === next || (last.size === next.size && [...next].every(([id, offset]) => last.get(id) === offset))) return last;
        last = next;
        return next;
      },
    };
  }, [board]);
  return useSyncExternalStore(store.subscribe, store.snapshot);
}
