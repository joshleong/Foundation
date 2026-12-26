/**
 * A grid's menu asks for the room's screens: the Clipboard opens on Screens with that grid picked, so Show puts up
 * the grid that was asked about, not the one open here. Closing the Clipboard forgets it.
 */
import { useSyncExternalStore } from "react";
import { getUi, onUiChange, setUi } from "../state/ui";

let asked: string | null = null;
let off: (() => void) | undefined;
const subs = new Set<() => void>();
const subscribe = (fn: () => void) => {
  subs.add(fn);
  return () => void subs.delete(fn);
};
function put(next: string | null) {
  asked = next;
  for (const fn of subs) fn();
}
export function askForScreen(board: string) {
  put(board);
  setUi({ tool: "capture" });
  off ??= onUiChange(() => {
    if (getUi().tool === "capture") return;
    off?.();
    off = undefined;
    put(null);
  });
}
export const useAsked = () => useSyncExternalStore(subscribe, () => asked);
