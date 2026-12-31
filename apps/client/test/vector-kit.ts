/** The drawing engine as the tests start it: the wasm the client ships, and the app's own face. */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { startEngine, type Engine } from "../src/vector/engine/engine";

const at = (...p: string[]) => join(import.meta.dirname, "..", ...p);
const face = (n: string, italic: boolean) => ({ bytes: readFileSync(at("../rune/fonts", `HankenGrotesk-${n}.ttf`)), italic });
let started: Promise<Engine> | null = null;
export const engine = () =>
  (started ??= WebAssembly.compile(readFileSync(at("src/vector/engine/engine.wasm"))).then((w) => startEngine(w, [face("Latin", false), face("LatinExt", false), face("Latin-Italic", true), face("LatinExt-Italic", true)])));
export const PLUGINS = readdirSync(at("src/vector/plugins")).filter((f) => f.endsWith(".rhai"));
export const sourceOf = (file: string) => readFileSync(at("src/vector/plugins", file), "utf8");
