#!/usr/bin/env node
/**
 * Look at a vector plugin without the app: run its script in the drawing engine and draw what it answers, as the editor
 * draws it (vector/VectorFace.tsx), into an SVG or a PNG. docs/plugins.md.
 *
 *   npm run plugin:look -- <name or file.rhai> [--with '{"dial": …}'] [--look "Night"] [--out look.png] [--size 1600]
 *                          [--page 200x300] [--picked]   (--picked: hands a small mark in, for a plugin that changes shapes)
 *
 * It says what the plugin is, its notes, how many shapes it drew and how long it took.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { dialValues, outlineOf, pluginAboutFrom, vectorNodesFrom, type VectorNode } from "../packages/protocol/src/index.ts";
import { startEngine, ScriptTrouble, type Drawn } from "../apps/client/src/vector/engine/engine.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const client = join(root, "apps", "client");
const args = process.argv.slice(2);
const flag = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined);
const which = args[0];
if (!which) throw new Error("Which plugin? npm run plugin:look -- pattern");
const file = existsSync(which) ? resolve(which) : join(client, "src", "vector", "plugins", `${which}.rhai`);
const source = readFileSync(file, "utf8");
const face = (n: string, italic: boolean) => ({ bytes: readFileSync(join(root, "apps", "rune", "fonts", `HankenGrotesk-${n}.ttf`)), italic });
const engine = await startEngine(await WebAssembly.compile(readFileSync(join(client, "src", "vector", "engine", "engine.wasm"))), [face("Latin", false), face("LatinExt", false), face("Latin-Italic", true), face("LatinExt-Italic", true)]);

/** the editor's own drawing of the shapes; pictures (which need the app) are left as their waiting colour */
async function drawn(props: object): Promise<string> {
  const built = await build({
    stdin: { contents: 'import { createElement } from "react"; import { renderToStaticMarkup } from "react-dom/server"; import { VectorFace, PictureSource } from "./src/vector/VectorFace"; export const draw = (p) => renderToStaticMarkup(createElement(PictureSource.Provider, { value: new Map() }, createElement(VectorFace, p)));', resolveDir: client, loader: "tsx" },
    bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", banner: { js: `import { createRequire } from "node:module"; const require = createRequire(${JSON.stringify(import.meta.url)});` },
    plugins: [{ name: "no app", setup: (b) => { b.onResolve({ filter: /lib\/fileSrc$/ }, () => ({ path: "fileSrc", namespace: "none" })); b.onLoad({ filter: /.*/, namespace: "none" }, () => ({ contents: "export const useFileSrc = () => null;" })); } }],
  });
  const { draw } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0]!.text).toString("base64")}`);
  return draw(props);
}

try {
  const about = pluginAboutFrom(engine.ask({ op: "about", source }));
  if (!about) throw new Error("about() doesn't say what it is: name, kind, dials");
  console.log(`${about.name} ${about.version} (${about.kind}, ${about.shelf}): ${about.dials.length} dials, ${about.looks.length} looks`);
  const [w, h] = flag("page")?.split("x").map(Number) ?? [about.size?.w ?? 640, about.size?.h ?? 400];
  const look = flag("look");
  const set = { ...(look ? about.looks.find((l) => l.name === look)?.set : {}), ...JSON.parse(flag("with") ?? "{}") };
  if (look && !about.looks.some((l) => l.name === look)) throw new Error(`No look "${look}": ${about.looks.map((l) => l.name).join(", ")}`);
  const mark: VectorNode[] = [{ id: "a", type: "ellipse", at: 0, x: 0, y: 0, w: 40, h: 40, fills: [{ kind: "solid", color: "#325bb4" }] }, { id: "b", type: "rect", at: 1, x: 14, y: 4, w: 12, h: 32, fills: [{ kind: "solid", color: "#d9a441" }] }];
  const picked = { nodes: mark, w: 40, h: 40, outline: [[outlineOf(mark[0]!), false]] };
  const given = Object.fromEntries(about.dials.filter((d) => d.kind === "art" && args.includes("--picked")).map((d) => [d.id, picked]));
  const values = { ...dialValues(about, set), ...given, w, h, mm: !!about.size?.mm, ...(about.kind === "change" ? { picked } : {}) };
  if (about.kind === "stand") {
    console.log(JSON.stringify(engine.ask({ op: "stand", source, with: values }), null, 2));
    process.exit(0);
  }
  const t = performance.now();
  const got = engine.ask<Drawn>({ op: "draw", source, root: "made", with: values });
  const nodes = vectorNodesFrom(got.nodes).map((n) => (n.in === "made" ? { ...n, in: undefined, ...(about.kind === "change" ? { x: n.x + w / 2 - 20, y: n.y + h / 2 - 20 } : {}) } : n));
  console.log(`${nodes.length} shapes in ${Math.round(performance.now() - t)} ms${nodes.length === got.nodes.length ? "" : `, ${got.nodes.length - nodes.length} of what it answered can't be read as shapes`}`);
  for (const n of got.notes) console.log(`  it says: ${n}`);
  const out = flag("out");
  if (out) {
    const art = { w: got.w ?? w, h: got.h ?? h };
    const wide = Number(flag("size") ?? 1400);
    const k = wide / Math.max(art.w, art.h);
    const svg = await drawn({ nodes, art, width: art.w * k, height: art.h * k });
    if (out.endsWith(".svg")) writeFileSync(out, svg);
    else {
      const { chromium } = await import("playwright");
      const browser = await chromium.launch();
      const page = await browser.newPage({ viewport: { width: Math.ceil(art.w * k), height: Math.ceil(art.h * k) } });
      const font = readFileSync(join(root, "apps", "rune", "fonts", "HankenGrotesk-Latin.ttf")).toString("base64");
      await page.setContent(`<style>@font-face{font-family:HG;src:url(data:font/ttf;base64,${font});font-weight:100 900}:root{--font-sans:HG}body{margin:0;background:#fff}svg{display:block}</style>${svg}`);
      await page.evaluate("document.fonts.ready");
      await page.screenshot({ path: out });
      await browser.close();
    }
    console.log(`-> ${out}`);
  }
} catch (e) {
  console.error(e instanceof ScriptTrouble && e.line ? `${file}:${e.line}: ${e.message}` : (e as Error).message);
  process.exit(1);
}
