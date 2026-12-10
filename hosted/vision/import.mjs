#!/usr/bin/env node
/**
 * Values sent back into Vision's WoodForm project (runs inside the machine, `hosted.json` → importer).
 *
 *   node import.mjs                 applies $FOUNDATION_IN/parameters.csv to $VISION_PROJECT
 *   node import.mjs --new <preset>  makes the project from one of WoodForm's starting designs (only if there is none)
 *
 * parameters.csv is the exporter's list of the same name: a header row with at least `name` and `value` (`label` and
 * `unit` are read and ignored), one row per value. A row whose value is empty, or already the project's, changes
 * nothing. The names: name, width, depth, height, clearance, cutter, and per stock
 * stock.<id>.thickness / .sheet_length / .sheet_width (the ids are in the exported list).
 *
 * The design is then read through WoodForm's own schema (`parseDesign`). Anything wrong (a name it doesn't know, a
 * number that isn't one, a design the schema refuses) is exit 2 with one sentence, and the project is not touched.
 * Otherwise, if anything changed: the old file is kept under history/ beside the project (never deleted), the new one
 * is written whole (a temp file, then a rename), and a step goes on the design's own trail (`trail`, what was set and
 * by what), as WoodForm records an agent's change. The same file applied twice changes it once.
 *
 * If $FOUNDATION_IN is a file rather than a folder (the machine's `in` port as Foundation writes it today,
 * apps/server/src/machineio.ts), its content is the list: CSV text, or a table's rows as one line of JSON
 * ([[header…], [row…]]).
 *
 * Environment: VISION_ROOT=/vision, VISION_PROJECT=/work/project.woodform.json, FOUNDATION_IN=/foundation/in.
 * Needs Node >= 22.18. Exit 0 and one JSON line on stdout.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.env.VISION_ROOT || "/vision";
const PROJECT = process.env.VISION_PROJECT || "/work/project.woodform.json";
const IN = process.env.FOUNDATION_IN || "/foundation/in";

const say = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const stop = (code, error) => {
  say({ error });
  process.exit(code);
};

await import(pathToFileURL(join(ROOT, "tools/foundation-tool/hooks.ts")).href);
const wf = await import(pathToFileURL(join(ROOT, "packages/woodform/src/index.ts")).href);

const writeWhole = (path, text) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, text);
  renameSync(`${path}.tmp`, path);
};

// ---------- a new project from a starting design ----------
const newAt = process.argv.indexOf("--new");
if (newAt >= 0) {
  const id = process.argv[newAt + 1] || wf.PRESETS[0].id;
  const preset = wf.PRESETS.find((p) => p.id === id);
  if (!preset) stop(2, `No starting design ${id}; one of: ${wf.PRESETS.map((p) => p.id).join(", ")}.`);
  if (existsSync(PROJECT)) stop(2, `${PROJECT} is there already; a new project is made only where there is none.`);
  writeWhole(PROJECT, `${JSON.stringify(preset.design, null, 2)}\n`);
  say({ project: PROJECT, made: preset.id, name: preset.design.name });
  process.exit(0);
}

// ---------- the list ----------
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push(cell), (cell = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell), rows.push(row), (row = []), (cell = "");
    } else cell += c;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}
function readList() {
  if (!existsSync(IN)) return null;
  const file = statSync(IN).isDirectory() ? join(IN, "parameters.csv") : IN;
  if (!existsSync(file)) return null;
  const text = readFileSync(file, "utf8").trim();
  if (!text) return null;
  if (text.startsWith("[")) {
    try {
      const rows = JSON.parse(text);
      if (Array.isArray(rows) && rows.every(Array.isArray)) return rows.map((r) => r.map((v) => (v == null ? "" : String(v))));
    } catch {
      // not JSON: read as CSV
    }
  }
  return parseCsv(text);
}
const rows = readList();
if (!rows) {
  say({ project: PROJECT, in: IN, changed: [], note: "nothing to apply" });
  process.exit(0);
}
const head = rows[0].map((h) => h.trim().toLowerCase());
const nameCol = head.indexOf("name");
const valueCol = head.indexOf("value");
if (nameCol < 0 || valueCol < 0) stop(2, `The list needs a header row with name and value; it has ${rows[0].join(", ")}.`);

// ---------- the project ----------
if (!existsSync(PROJECT)) stop(2, `There is no project at ${PROJECT}: make one with node import.mjs --new <preset>.`);
const before = readFileSync(PROJECT, "utf8");
const was = wf.parseDesign(JSON.parse(before));
if (!was.ok) stop(2, `${PROJECT} is not a WoodForm design: ${was.why}`);
const d = structuredClone(was.design);

// each settable value: how to read it and how to set it
const num = (name, v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) stop(2, `${name} must be a number of millimetres; it was "${v}".`);
  return n;
};
const fields = {
  name: { get: () => d.name, set: (v) => (d.name = v) },
  width: { get: () => d.space.w, set: (v, k) => (d.space.w = num(k, v)) },
  depth: { get: () => d.space.d, set: (v, k) => (d.space.d = num(k, v)) },
  height: { get: () => d.space.h, set: (v, k) => (d.space.h = num(k, v)) },
  clearance: { get: () => d.clearance, set: (v, k) => (d.clearance = num(k, v)) },
  cutter: { get: () => d.tooling.flat_d, set: (v, k) => (d.tooling.flat_d = num(k, v)) },
};
for (const s of d.stocks) {
  fields[`stock.${s.id}.thickness`] = { get: () => s.t, set: (v, k) => (s.t = num(k, v)) };
  fields[`stock.${s.id}.sheet_length`] = { get: () => s.sheet.l, set: (v, k) => (s.sheet.l = num(k, v)) };
  fields[`stock.${s.id}.sheet_width`] = { get: () => s.sheet.w, set: (v, k) => (s.sheet.w = num(k, v)) };
}

const changed = [];
for (const r of rows.slice(1)) {
  const name = (r[nameCol] ?? "").trim();
  const value = (r[valueCol] ?? "").trim();
  if (!name || value === "") continue;
  const f = fields[name];
  if (!f) stop(2, `This project has no value called ${name}. It has: ${Object.keys(fields).join(", ")}.`);
  const from = f.get();
  if (String(from) === value || (typeof from === "number" && Number(value) === from)) continue;
  f.set(value, name);
  changed.push({ name, from, to: f.get() });
}
if (!changed.length) {
  say({ project: PROJECT, in: IN, changed: [] });
  process.exit(0);
}

const now = Date.now();
d.trail = [
  ...d.trail,
  { by: "Foundation", title: "Values set from a Foundation table", detail: changed.map((c) => `${c.name} ${c.from} → ${c.to}`).join("; "), atMs: now, kind: "set" },
];
const next = wf.parseDesign(d);
if (!next.ok) stop(2, `WoodForm would not take those values: ${next.why}. The project is as it was.`);

writeWhole(join(dirname(PROJECT), "history", `${new Date(now).toISOString().replace(/[:.]/g, "-")}.woodform.json`), before);
writeWhole(PROJECT, `${JSON.stringify(next.design, null, 2)}\n`);
const t = wf.tally(wf.checkDesign(next.design));
say({ project: PROJECT, in: IN, changed, fail: t.fail, warn: t.warn });
