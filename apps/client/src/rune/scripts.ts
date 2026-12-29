/**
 * Dev only: Rune's look, live. The .rhai files in apps/rune/ui are handed to the running wasm when Rune
 * mounts, and again whenever one is saved: no Rust build and no page reload (docs/rune-script.md).
 *
 * Every wasm carries its scripts inside it, so doing nothing is always right: a build without the `hot`
 * feature has no setScripts and is left alone. A production build has none of this (import.meta.env.DEV).
 */

import { useEffect, useSyncExternalStore } from "react";

/** what a `hot` wasm exports beside the rest (apps/rune, `npm run rune:build -- --dev`) */
export interface HotModule {
  /** every file, every time; "" when they took, else the error as JSON */
  setScripts(json: string): string;
  scriptStatus(): string;
}

export interface ScriptError {
  message: string;
  file?: string;
  line?: number;
}

export interface ScriptState {
  /** goes up on every set of scripts that took */
  generation: number;
  /** the parts a script draws; the rest are view.rs's */
  components: string[];
  /** what is wrong now: the files last handed over didn't compile, or a part failed while drawing */
  error: ScriptError | null;
}

// ---------- the pure parts (test/rune-scripts.test.ts) ----------

export const isHot = (mod: object): mod is HotModule => typeof (mod as Partial<HotModule>).setScripts === "function" && typeof (mod as Partial<HotModule>).scriptStatus === "function";

/** the glob's { path: source } as setScripts takes it: by file name, in name order. Null with no files: the wasm keeps its own */
export function scriptPayload(files: Record<string, string>): string | null {
  const named = Object.entries(files).map(([path, source]) => [path.slice(path.lastIndexOf("/") + 1), source] as const);
  if (!named.length) return null;
  return JSON.stringify(Object.fromEntries(named.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))));
}

function readError(v: unknown): ScriptError | null {
  if (!v || typeof v !== "object") return null;
  const { message, file, line } = v as Record<string, unknown>;
  return {
    message: typeof message === "string" && message ? message : "The scripts were refused, without a reason",
    ...(typeof file === "string" && file ? { file } : {}),
    ...(typeof line === "number" ? { line } : {}),
  };
}

/** what setScripts answered: null when the scripts took */
export function parseResult(result: string): ScriptError | null {
  if (!result) return null;
  try {
    return readError(JSON.parse(result)) ?? { message: result };
  } catch {
    return { message: result };
  }
}

/** what scriptStatus answered; null when it can't be read */
export function parseStatus(status: string): ScriptState | null {
  try {
    const s = JSON.parse(status) as Partial<ScriptState> | null;
    if (typeof s?.generation !== "number") return null;
    return { generation: s.generation, components: Array.isArray(s.components) ? s.components : [], error: readError(s.error) };
  } catch {
    return null;
  }
}

/** `board.rhai:12 Unknown token`: as much of the place as is known */
export const errorLine = (e: ScriptError) => `${e.file ? `${e.file}${e.line === undefined ? "" : `:${e.line}`} ` : ""}${e.message}`;

// ---------- the live part ----------

let state: ScriptState | null = null;
let live: HotModule | null = null;
let files: Record<string, string> | null = null;
/** the files last handed over didn't compile: the wasm draws the ones before them */
let refused: ScriptError | null = null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** `saved`: files were just handed over, so an error is said even if it's the one before */
function settle(next: ScriptState, saved: boolean) {
  const was = state?.error ? errorLine(state.error) : "";
  const now = next.error ? errorLine(next.error) : "";
  if (now && (saved || now !== was)) console.error(`rune scripts: ${now}`);
  else if (was && !now) console.info(`rune scripts: recovered (generation ${next.generation})`);
  if (state && JSON.stringify(next) === JSON.stringify(state)) return;
  state = next;
  listeners.forEach((fn) => fn());
}

/** ask the wasm how its scripts stand: a script can compile and still fail while it draws */
function look(saved = false) {
  if (!live) return;
  try {
    const s = parseStatus(live.scriptStatus());
    const base = s ?? state ?? { generation: 0, components: [], error: null };
    settle({ ...base, error: refused ?? s?.error ?? null }, saved);
  } catch (e) {
    settle({ ...(state ?? { generation: 0, components: [] }), error: { message: `scriptStatus: ${e instanceof Error ? e.message : String(e)}` } }, saved);
  }
}

function send() {
  const payload = files && scriptPayload(files);
  if (!live) return;
  if (payload) {
    try {
      refused = parseResult(live.setScripts(payload));
    } catch (e) {
      refused = { message: `setScripts: ${e instanceof Error ? e.message : String(e)}` };
    }
  }
  look(!!payload);
}

/**
 * Keep a mounted module's scripts the ones on disk, until the returned function is called. A module
 * without setScripts (built without `hot`) is left as it is.
 */
export function liveScripts(mod: object): () => void {
  if (!isHot(mod)) return () => {};
  live = mod;
  if (import.meta.env.DEV) {
    if (files) send();
    else
      void import("./scriptFiles").then((m) => {
        files ??= m.SCRIPT_FILES;
        if (live === mod) send();
      });
  }
  // what fails while drawing is known only once a frame has drawn
  const watch = setInterval(look, 1000);
  return () => {
    clearInterval(watch);
    if (live === mod) live = null;
  };
}

/** how the scripts stand, or null when they aren't live (a build without `hot`, or Rune hasn't mounted) */
export const getScripts = () => state;
export function useScripts(): ScriptState | null {
  useEffect(() => look(), []);
  return useSyncExternalStore(subscribe, getScripts);
}

// only the dev server has import.meta.hot: a saved script re-runs scriptFiles.ts and stops here, so the page
// stays and Rune is handed them all again
if (import.meta.hot) {
  (window as unknown as { __runeScripts: unknown }).__runeScripts = getScripts;
  import.meta.hot.accept("./scriptFiles", (m) => {
    if (!m) return;
    files = (m as unknown as typeof import("./scriptFiles")).SCRIPT_FILES;
    send();
  });
}
