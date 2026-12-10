// In: template names and descriptions (recipes.csv) and model labels and notes (models.csv) from $FOUNDATION_IN,
// written into the copy of Creation in $FOUNDATION_APP by id. Ids, versions, parameters and graphs are never
// changed, and a row whose id Creation doesn't have is left out. Each value is replaced where it stands in the file,
// so the rest of the file keeps its formatting and Creation's dev server shows the change.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const app = process.env.FOUNDATION_APP ?? "/foundation/app";
const inDir = process.env.FOUNDATION_IN ?? "/foundation/in";

function parse(text) {
  const rows = [];
  let row = [];
  let f = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') (f += '"'), i++;
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"' && f === "") q = true;
    else if (c === ",") row.push(f), (f = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(f), (f = ""), rows.push(row), (row = []);
    } else f += c;
  }
  if (f || row.length) row.push(f), rows.push(row);
  return rows.filter((r) => r.some((x) => x !== ""));
}

/** records from a CSV under $FOUNDATION_IN, or null when it isn't there */
function records(file) {
  const p = join(inDir, file);
  if (!existsSync(p)) return null;
  const [head = [], ...rows] = parse(readFileSync(p, "utf8"));
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ""])));
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Set `key` of the item with this id, in the file's own text: the item's span runs from its `"id": "<id>"` to the
 * next item's id; the old value's literal is replaced there. Falls back to rewriting the file when it can't be found.
 */
function setIn(text, list, id, key, value) {
  const item = list.find((x) => x.id === id);
  if (!item || typeof item[key] !== "string" || item[key] === value) return { text, changed: false };
  const at = text.search(new RegExp(`"id"\\s*:\\s*${esc(JSON.stringify(id))}`));
  const ids = list.map((x) => x.id);
  const nextId = ids[ids.indexOf(id) + 1];
  const end = nextId === undefined ? text.length : text.slice(at + 1).search(new RegExp(`"id"\\s*:\\s*${esc(JSON.stringify(nextId))}`)) + at + 1;
  const span = text.slice(at, end);
  const re = new RegExp(`("${key}"\\s*:\\s*)${esc(JSON.stringify(item[key]))}`);
  item[key] = value;
  if (at < 0 || !re.test(span)) return { text: null, changed: true };
  return { text: text.slice(0, at) + span.replace(re, (_m, lead) => lead + JSON.stringify(value)) + text.slice(end), changed: true };
}

function apply(path, pick, rows, keys) {
  const file = join(app, path);
  let text = readFileSync(file, "utf8");
  const doc = JSON.parse(text);
  const list = pick(doc);
  let changed = 0;
  let rewrite = false;
  for (const r of rows) {
    for (const key of keys) {
      if (!(key in r) || r[key] === "") continue;
      const got = setIn(rewrite ? "" : text, list, r.id, key, r[key]);
      if (!got.changed) continue;
      changed++;
      if (got.text === null) rewrite = true;
      else if (!rewrite) text = got.text;
    }
  }
  if (!changed) return 0;
  if (rewrite) text = JSON.stringify(doc, null, 2) + "\n";
  // what was written reads back as what was meant
  const back = pick(JSON.parse(text));
  for (const r of rows) for (const key of keys) if (key in r && r[key] !== "" && back.find((x) => x.id === r.id) && back.find((x) => x.id === r.id)[key] !== r[key]) throw new Error(`${path}: ${r.id}.${key} didn't take`);
  writeFileSync(file, text);
  return changed;
}

const said = [];
const recipes = records("recipes.csv");
if (recipes) said.push(`${apply("recipes/catalog.json", (d) => d, recipes, ["name", "description"])} recipe values`);
const models = records("models.csv");
if (models) said.push(`${apply("src/model-catalog.json", (d) => d.models, models, ["label", "note"])} model values`);
console.log(said.join(", ") || "nothing to apply");
