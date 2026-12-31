/**
 * Freefall, as the desktop shell runs it (src-tauri/src/freefall.rs): what it has done here and what it is doing now.
 * The shell reads Freefall's own log and says it again whole each time it grows, so what is held here is only a copy.
 */
import { useSyncExternalStore } from "react";
import { invoke, onShell } from "./shell";
import { withRun, type FreefallModel, type Run } from "./freefallRun";

let runs: Run[] = [];
const heard = new Set<() => void>();
const set = (next: Run[]) => {
  runs = next;
  heard.forEach((f) => f());
};
let begun = false;

/** asks once what there is, and listens from then on. Only in the window the shell lets start it */
function begin() {
  if (begun) return;
  begun = true;
  void onShell<Run>("freefall", (run) => set(withRun(runs, run))).then(refresh);
  // a page loaded again may have been showing it when it went
  void freefallWatch(false);
}
const refresh = () => invoke<Run[]>("freefall_runs").then(set, () => {});

const subscribe = (f: () => void) => (heard.add(f), () => void heard.delete(f));
export function useFreefall(there: boolean): Run[] {
  if (there) begin();
  return useSyncExternalStore(subscribe, () => runs);
}

export const freefallStart = async (task: string, model: FreefallModel) => set(withRun(runs, await invoke<Run>("freefall_start", { task, model, share: model !== "practice" })));
export const freefallStop = () => invoke<void>("freefall_stop");
export const freefallClear = () => invoke<void>("freefall_clear").then(refresh);
/** its section is on screen or isn't: what it says comes up over the taskbar only while it isn't */
export const freefallWatch = (on: boolean) => invoke<void>("freefall_watch", { on }).catch(() => {});
/** the note is this high, or away with 0; answers whether it is up */
export const freefallNote = (height: number) => invoke<boolean>("freefall_note", { height, ratio: devicePixelRatio });
