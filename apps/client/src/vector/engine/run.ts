/**
 * The drawing engine in the page. It is fetched the first time a drawing asks for it. The outline work (joining, cutting)
 * answers in the page, at once; a plugin runs in a worker, and is stopped when it takes too long.
 */
import upright from "../../../../rune/fonts/HankenGrotesk-Latin.ttf?url";
import uprightExt from "../../../../rune/fonts/HankenGrotesk-LatinExt.ttf?url";
import italic from "../../../../rune/fonts/HankenGrotesk-Latin-Italic.ttf?url";
import italicExt from "../../../../rune/fonts/HankenGrotesk-LatinExt-Italic.ttf?url";
import { ScriptTrouble, startEngine, type Ask, type Engine, type Outlined } from "./engine";
import wasmUrl from "./engine.wasm?url";
import type { FromWorker, ToWorker } from "./engine.worker";

/** the longest a plugin runs */
const PATIENCE = 10_000;

interface Parts {
  wasm: WebAssembly.Module;
  faces: Array<{ bytes: ArrayBuffer; italic: boolean }>;
}
let parts: Promise<Parts> | null = null;
function fetched(): Promise<Parts> {
  parts ??= (async () => {
    const bytes = async (url: string) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`the drawing engine didn't load (${r.status})`);
      return r.arrayBuffer();
    };
    const [wasm, ...faces] = await Promise.all([bytes(wasmUrl).then((b) => WebAssembly.compile(b)), bytes(upright), bytes(uprightExt), bytes(italic), bytes(italicExt)]);
    return { wasm, faces: faces.map((b, i) => ({ bytes: b, italic: i > 1 })) };
  })();
  // a page that was offline can ask again
  parts.catch(() => (parts = null));
  return parts;
}

let here: Promise<Engine> | null = null;
function inPage(): Promise<Engine> {
  here ??= fetched().then((p) => startEngine(p.wasm, p.faces));
  here.catch(() => (here = null));
  return here;
}
export const outline = async (ask: Omit<Extract<Ask, { op: "outline" }>, "op">): Promise<Outlined> => (await inPage()).ask<Outlined>({ op: "outline", ...ask });
export const letters = async (ask: Omit<Extract<Ask, { op: "letters" }>, "op">): Promise<{ d: string; missing: number; w: number }> => (await inPage()).ask({ op: "letters", ...ask });

// ---------- plugins, in the worker

let worker: Worker | null = null;
let count = 0;
const waiting = new Map<number, { ok(v: unknown): void; no(e: Error): void; timer: ReturnType<typeof setTimeout> }>();

function dropWorker(why: Error) {
  worker?.terminate();
  worker = null;
  for (const w of waiting.values()) (clearTimeout(w.timer), w.no(why));
  waiting.clear();
}
async function theWorker(): Promise<Worker> {
  const p = await fetched();
  if (worker) return worker;
  const w = (worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module", name: "drawing engine" }));
  w.postMessage({ start: { wasm: p.wasm, faces: p.faces } } satisfies ToWorker);
  w.addEventListener("message", (e: MessageEvent<FromWorker>) => {
    const { n, ok, trouble } = e.data;
    const asked = waiting.get(n);
    if (!asked) return;
    waiting.delete(n);
    clearTimeout(asked.timer);
    if (trouble) asked.no(new ScriptTrouble(trouble.message, trouble.line));
    else asked.ok(ok);
  });
  w.addEventListener("error", (e) => w === worker && dropWorker(new Error(e.message || "the drawing engine stopped")));
  return w;
}
export async function inWorker<T>(ask: Ask): Promise<T> {
  const w = await theWorker();
  const n = ++count;
  return new Promise<T>((ok, no) => {
    waiting.set(n, { ok: ok as (v: unknown) => void, no, timer: setTimeout(() => dropWorker(new ScriptTrouble("It took too long and was stopped. Try fewer pieces.", 0)), PATIENCE) });
    w.postMessage({ n, ask } satisfies ToWorker);
  });
}
