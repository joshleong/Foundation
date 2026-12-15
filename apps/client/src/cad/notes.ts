/**
 * What is drawn on a card's model, and the way to add to it: the board's (sync/board.ts: shared with everyone on the
 * grid, undone with ⌘Z), or, for a part that is on no board (#/design), a list held here.
 */
import { useSyncExternalStore } from "react";
import type { CadNote } from "@foundation/protocol";
import { activeBoard, onBoardChange } from "../sync/board";
import { useUi } from "../state/ui";

const held = new Map<string, CadNote[]>();
const fns = new Set<() => void>();
const NONE: CadNote[] = [];

export function holdCadNotes(card: string, notes: CadNote[]) {
  held.set(card, notes);
  fns.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  let off = activeBoard()?.onCadNotes(fn);
  const offBoard = onBoardChange(() => {
    off?.();
    off = activeBoard()?.onCadNotes(fn);
    fn();
  });
  fns.add(fn);
  return () => {
    off?.();
    offBoard();
    fns.delete(fn);
  };
}

export const cadNotes = (card: string): CadNote[] => held.get(card) ?? activeBoard()?.cadNotes(card) ?? NONE;

export function useCadNotes(card: string): CadNote[] {
  return useSyncExternalStore(subscribe, () => cadNotes(card));
}
/** a viewer looks at what is drawn; only someone who can write the grid draws */
export function useCanDraw(card: string): boolean {
  const viewer = useUi().role === "viewer";
  return held.has(card) || !viewer;
}

export function putCadNote(card: string, note: Omit<CadNote, "by" | "at">) {
  const here = held.get(card);
  if (here) holdCadNotes(card, [...here, { ...note, by: "You", at: Date.now() }]);
  else activeBoard()?.putCadNote(card, note);
}
/** a note changed (moved, its words or voice): written whole, keeping who made it and when */
export function reviseCadNote(card: string, note: CadNote) {
  const here = held.get(card);
  if (here) holdCadNotes(card, here.map((n) => (n.id === note.id ? note : n)));
  else activeBoard()?.reviseCadNote(card, note);
}
export function dropCadNote(card: string, id: string) {
  const here = held.get(card);
  if (here)
    holdCadNotes(
      card,
      here.filter((n) => n.id !== id),
    );
  else activeBoard()?.dropCadNote(card, id);
}

/** "Ada and Bo", "Ada, Bo and 2 more" */
export function writersOf(notes: readonly CadNote[]): string {
  const names = [...new Set(notes.map((n) => n.by || "someone"))];
  return names.length <= 2 ? names.join(" and ") : `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}
