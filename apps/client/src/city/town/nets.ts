/** The ways between towns as the grid has laid them (ways.tsx), for whoever draws them (WayPlates.tsx), and which of them are drawn now: a town leaves the last of what runs on those to them. And which towns an agent is at work in, as the grid knows it (shell/AgentLayer.tsx). */
import { useSyncExternalStore } from "react";
import { HAND, type WayNet } from "./between";
import { runOf } from "./traffic";

let nets: readonly WayNet[] = [];
const heard = new Set<() => void>();
export function setNets(now: readonly WayNet[]) {
  if (!now.length && !nets.length) return;
  nets = now;
  heard.forEach((f) => f());
}
export const netsNow = () => nets;
export function onNets(f: () => void): () => void {
  heard.add(f);
  return () => void heard.delete(f);
}
let atWork = "";
const told = new Set<() => void>();
export function setAtWork(ids: readonly string[]) {
  const now = [...ids].sort().join("\n");
  if (now === atWork) return;
  atWork = now;
  told.forEach((f) => f());
}
/** is an agent changing this town now */
export const useAtWork = (id: string) => useSyncExternalStore((f) => (told.add(f), () => void told.delete(f)), () => atWork.split("\n").includes(id));
const drawn = new Set<string>();
export function setDrawn(ways: readonly string[], are: boolean) {
  for (const w of ways) {
    if (are) drawn.add(w);
    else drawn.delete(w);
    document.querySelectorAll<SVGGElement>(`[data-wire="${CSS.escape(w)}"]`).forEach((g) => g.classList.toggle("is-solid", are));
  }
}
/** how far within a town a way has what runs on it */
export const handed = (way: string): number => (drawn.has(way) ? HAND[runOf(way)?.way ?? "highway"] : 0);
