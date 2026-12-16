import { useSyncExternalStore } from "react";

/** A local appearance preference. Shared files, model colors and Grid history never change. */
export type CardPaper = "grey" | "blue" | "yellow";
const key = "foundation.card-paper";
const read = (value: string | null): CardPaper => value === "blue" || value === "yellow" ? value : "grey";
const listeners = new Set<() => void>();
let current: CardPaper = "grey";
if (typeof window !== "undefined") {
  try { current = read(window.localStorage.getItem(key)); } catch { /* Private storage */ }
  window.addEventListener("storage", e => {
    if (e.key === key || e.key === null) update(read(e.newValue));
  });
}
function update(value: CardPaper) {
  if (current === value) return;
  current = value;
  listeners.forEach(f => f());
}
export function setCardPaper(value: CardPaper) {
  try { window.localStorage.setItem(key, value); } catch { /* Keep the choice in this window. */ }
  update(value);
}
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};
const none = () => () => {};
const snapshot = () => current;
const plain = (): CardPaper => "grey";
export function useCardPaper(enabled = true) {
  return useSyncExternalStore(enabled ? subscribe : none, enabled ? snapshot : plain, plain);
}

export function usePaperColor(enabled: boolean) {
  const value = useCardPaper(enabled);
  return value === "grey" ? undefined : value;
}
