/** whether the grid has a step to undo or redo, kept as it changes (the sheet's two buttons) */
import { useSyncExternalStore } from "react";
import { activeBoard } from "../sync/board";

const none = () => {};
export function useGridSteps(): { undo: boolean; redo: boolean } {
  const now = useSyncExternalStore(
    (fn) => activeBoard()?.subscribe(fn) ?? none,
    () => {
      const b = activeBoard();
      return (b?.canUndo ? 1 : 0) + (b?.canRedo ? 2 : 0);
    },
  );
  return { undo: !!(now & 1), redo: !!(now & 2) };
}
