import { useCallback, useSyncExternalStore } from "react";
import type { VectorNode } from "@foundation/protocol";
import { activeBoard } from "../sync/board";

const NONE: VectorNode[] = [];
/** a drawing's shapes, live: only this card's changes draw it again */
export function useDrawing(card: string): VectorNode[] {
  const board = activeBoard();
  return useSyncExternalStore(
    useCallback((fn: () => void) => board?.onVectorNodes(card, fn) ?? (() => {}), [board, card]),
    () => board?.vectorNodes(card) ?? NONE,
  );
}
