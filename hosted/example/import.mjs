// In: items.csv under $FOUNDATION_IN, applied by id. Only names and counts change; rows it doesn't know are left out.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const app = process.env.FOUNDATION_APP ?? "/foundation/app";
const file = join(process.env.FOUNDATION_IN ?? "/foundation/in", "items.csv");
if (!existsSync(file)) process.exit(0);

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
    } else if (c === '"') q = true;
    else if (c === ",") row.push(f), (f = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(f), (f = ""), rows.push(row), (row = []);
    } else f += c;
  }
  if (f || row.length) row.push(f), rows.push(row);
  return rows.filter((r) => r.some((x) => x !== ""));
}

const [head, ...rows] = parse(readFileSync(file, "utf8"));
const at = (name) => head.indexOf(name);
const items = JSON.parse(readFileSync(join(app, "items.json"), "utf8"));
let changed = 0;
for (const r of rows) {
  const item = items.find((i) => i.id === r[at("id")]);
  if (!item) continue;
  const name = at("name") >= 0 ? r[at("name")] : item.name;
  const count = at("count") >= 0 && r[at("count")] !== "" && Number.isFinite(Number(r[at("count")])) ? Number(r[at("count")]) : item.count;
  if (name !== item.name || count !== item.count) (item.name = name), (item.count = count), changed++;
}
if (changed) writeFileSync(join(app, "items.json"), JSON.stringify(items, null, 2) + "\n");
console.log(`${changed} changed`);
