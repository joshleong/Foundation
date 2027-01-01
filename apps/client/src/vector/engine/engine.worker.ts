/** Plugins run here, off the page: one that is slow holds nothing up, and one that never ends is let go of with its worker (run.ts). */
import { ScriptTrouble, startEngine, type Ask, type Engine } from "./engine";

export type ToWorker = { start: { wasm: WebAssembly.Module; faces: Array<{ bytes: ArrayBuffer; italic: boolean }> } } | { n: number; ask: Ask };
export type FromWorker = { n: number; ok?: unknown; trouble?: { message: string; line: number } };

let engine: Promise<Engine> | null = null;
addEventListener("message", async (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if ("start" in m) return void (engine = startEngine(m.start.wasm, m.start.faces));
  const say = (s: FromWorker) => postMessage(s);
  try {
    say({ n: m.n, ok: (await engine!).ask(m.ask) });
  } catch (err) {
    say({ n: m.n, trouble: { message: (err as Error).message, line: err instanceof ScriptTrouble ? err.line : 0 } });
  }
});
