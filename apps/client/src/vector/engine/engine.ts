/**
 * The drawing engine (crates/foundation-vector, built to engine.wasm by `npm run vector:build`), started from its bytes:
 * the page, its worker and the tests all speak to it through this. One ask in JSON, one answer in JSON.
 */
import type { VectorNode } from "@foundation/protocol";

interface Exports {
  memory: WebAssembly.Memory;
  take(long: number): number;
  give(at: number, long: number): void;
  ask(at: number, long: number): bigint;
  face(at: number, long: number, italic: number): number;
}

/** what went wrong in a script, and on which line (0: no place) */
export class ScriptTrouble extends Error {
  constructor(message: string, readonly line: number) {
    super(message);
  }
}

export type OutlineDo = "unite" | "cut" | "common" | "apart" | "grow" | "drawn" | "simpler" | "round" | "plain";
export type Ask =
  | { op: "about"; source: string }
  /** `root` is the group the shapes are for: they are named after it */
  | { op: "draw"; source: string; root: string; with: unknown }
  | { op: "stand"; source: string; with: unknown }
  | { op: "outline"; do: OutlineDo; a: string; a_evenodd?: boolean; b?: string; b_evenodd?: boolean; by?: number; round?: boolean; cap?: string; join?: string; dash?: number[]; only?: Array<[number, number]> }
  | { op: "letters"; chars: string; size: number; weight?: number; italic?: boolean; letter?: number };
export interface Drawn {
  nodes: VectorNode[];
  notes: string[];
  w?: number;
  h?: number;
}
export interface Outlined {
  d: string;
  evenodd: boolean;
}

export interface Engine {
  ask<T>(ask: Ask): T;
}

export async function startEngine(wasm: WebAssembly.Module, faces: Array<{ bytes: ArrayBuffer | Uint8Array; italic: boolean }>): Promise<Engine> {
  const { exports } = (await WebAssembly.instantiate(wasm, {})) as unknown as { exports: Exports };
  const put = (bytes: Uint8Array): [number, number] => {
    const at = exports.take(bytes.length);
    new Uint8Array(exports.memory.buffer, at, bytes.length).set(bytes);
    return [at, bytes.length];
  };
  for (const f of faces) exports.face(...put(new Uint8Array(f.bytes)), f.italic ? 1 : 0);
  return {
    ask<T>(ask: Ask): T {
      const said = exports.ask(...put(new TextEncoder().encode(JSON.stringify(ask))));
      const [at, long] = [Number(said >> 32n), Number(said & 0xffffffffn)];
      const text = new TextDecoder().decode(new Uint8Array(exports.memory.buffer, at, long));
      exports.give(at, long);
      const { ok, trouble } = JSON.parse(text) as { ok?: T; trouble?: { line: number; message: string } };
      if (trouble) throw new ScriptTrouble(trouble.message, trouble.line);
      return ok as T;
    },
  };
}
