/**
 * Control, as the desktop shell runs it (src-tauri/src/control.rs): what it has done here and what it is doing now.
 * The shell says a run again whole each time it changes, so what is held here is only a copy.
 */
import { useSyncExternalStore } from "react";
import { invoke, onShell } from "./shell";
import { withRun, type ControlWho, type Hands, type Run } from "./controlRun";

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
  void onShell<Run>("control", (run) => set(withRun(runs, run))).then(refresh);
  // a page loaded again may have been showing it when it went
  void controlWatch(false);
}
const refresh = () => invoke<Run[]>("control_runs").then(set, () => {});

const subscribe = (f: () => void) => (heard.add(f), () => void heard.delete(f));
export function useControl(there: boolean): Run[] {
  if (there) begin();
  return useSyncExternalStore(subscribe, () => runs);
}

export const controlStart = async (task: string, who: ControlWho, hands: Hands) => set(withRun(runs, await invoke<Run>("control_start", { ask: { task, who, hands, share: who !== "practice" } })));
export const controlStop = () => invoke<void>("control_stop");
/** the person's yes or no to the step it is asking about */
export const controlAnswer = (run: Run, yes: boolean) => invoke<boolean>("control_answer", { id: run.id, n: run.asks?.n ?? 0, yes }).catch(() => false);
export const controlClear = () => invoke<void>("control_clear").then(refresh);
/** its section is on screen or isn't: what it says comes up over the taskbar only while it isn't */
export const controlWatch = (on: boolean) => invoke<void>("control_watch", { on }).catch(() => {});
/** the note is this high, or away with 0; answers whether it is up */
export const controlNote = (height: number) => invoke<boolean>("control_note", { height, ratio: devicePixelRatio });
