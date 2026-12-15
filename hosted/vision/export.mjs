#!/usr/bin/env node
/**
 * Vision's WoodForm project, out as four lists (runs inside the machine, `hosted.json` → exporter).
 *
 *   node export.mjs                       reads $VISION_PROJECT, writes four CSVs under $FOUNDATION_OUT
 *
 * The project is one WoodForm design (`vision.woodform/1`, Vision's packages/woodform/src/schema.ts): an organiser
 * for a drawer or a cabinet. Everything below is computed by Vision's own package from that file, as Vision's
 * WoodForm view and its Foundation tool do (tools/foundation-tool/woodform.ts): the parts, the nest on sheets, the
 * draft G-code's times, the checks. Nothing here does its own geometry.
 *
 *   parameters.csv   one row per value a person may set (the same names import.mjs takes back)
 *   cutlist.csv      one row per kind of part to cut: how many, its size, its stock, what is cut into it
 *   sheets.csv       one row per sheet the parts are nested on: stock, how full, its programs' cutting time
 *   checks.csv       one row per check WoodForm makes of the design: ok, warn or fail, in words
 *
 * Each file is written whole (a temp file, then a rename), with a header row, CRLF-free, values quoted only when
 * they hold a comma, a quote or a newline. The same project gives byte-identical files.
 *
 * Environment (the loader's, docs/hosted-apps.md): FOUNDATION_APP (Vision's committed tree, its workspace installed
 * by setup), FOUNDATION_OUT. VISION_PROJECT (default /work/project.woodform.json) is where the project is kept in the
 * machine (setup makes it from WoodForm's "workshop" starting design).
 * Needs Node >= 22.18 (Vision's hooks use module.registerHooks and Node's own type stripping).
 * Exit 0 and one JSON line on stdout; exit 2 and `{ "error" }` when the project is missing or does not read.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { listsOf } from "./lists.mjs";

const ROOT = process.env.FOUNDATION_APP || "/foundation/app";
const PROJECT = process.env.VISION_PROJECT || "/work/project.woodform.json";
const OUT = process.env.FOUNDATION_OUT || "/foundation/out";

const stop = (code, error) => {
  process.stdout.write(`${JSON.stringify({ error })}\n`);
  process.exit(code);
};

// Vision's packages are bundler-style TypeScript: its own hooks let plain Node load them (imported for their effect first)
await import(pathToFileURL(join(ROOT, "tools/foundation-tool/hooks.ts")).href);
const wf = await import(pathToFileURL(join(ROOT, "packages/woodform/src/index.ts")).href);

if (!existsSync(PROJECT)) stop(2, `There is no project at ${PROJECT}: make one with node import.mjs --new <preset>.`);
let raw;
try {
  raw = JSON.parse(readFileSync(PROJECT, "utf8"));
} catch (e) {
  stop(2, `${PROJECT} is not JSON: ${e.message}`);
}
const parsed = wf.parseDesign(raw);
if (!parsed.ok) stop(2, `${PROJECT} is not a WoodForm design: ${parsed.why}`);
const d = parsed.design;

const csv = (rows) => rows.map((r) => r.map((v) => (typeof v === "string" && /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : String(v))).join(",")).join("\n") + "\n";

// ---------- the four lists: Vision's own functions (lists.mjs, shared with the page) ----------
const { lists, nest, found } = listsOf(wf, d);

// ---------- the disk: each file whole ----------
if (existsSync(OUT) && !statSync(OUT).isDirectory()) stop(2, `${OUT} is a file; the exporter writes a folder of CSVs there.`);
mkdirSync(OUT, { recursive: true });
for (const [name, rows] of Object.entries(lists)) {
  const path = join(OUT, `${name}.csv`);
  writeFileSync(`${path}.tmp`, csv(rows));
  renameSync(`${path}.tmp`, path);
}
const t = wf.tally(found);
process.stdout.write(
  `${JSON.stringify({ project: PROJECT, name: d.name, space: d.space, out: OUT, rows: Object.fromEntries(Object.entries(lists).map(([k, r]) => [k, r.length - 1])), sheets: nest.sheets.length, fail: t.fail, warn: t.warn })}\n`,
);
