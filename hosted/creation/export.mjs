// Out: Creation's flow templates, their parameters and its model catalogue, as CSVs under $FOUNDATION_OUT.
// Runs inside the machine, on the copy of Creation in $FOUNDATION_APP (never on a checkout on the host).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const app = process.env.FOUNDATION_APP ?? "/foundation/app";
const out = process.env.FOUNDATION_OUT ?? "/foundation/out";
const read = (p) => JSON.parse(readFileSync(join(app, p), "utf8"));
const cell = (v) => {
  const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (head, rows) => [head.join(","), ...rows.map((r) => r.map(cell).join(","))].join("\n") + "\n";

const recipes = read("recipes/catalog.json");
const models = read("src/model-catalog.json").models;

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "recipes.csv"), csv(["id", "name", "description", "version", "parameters"], recipes.map((r) => [r.id, r.name, r.description, r.version, Object.keys(r.parameters ?? {}).length])));
writeFileSync(
  join(out, "parameters.csv"),
  csv(
    ["recipe", "parameter", "type", "default"],
    recipes.flatMap((r) => Object.entries(r.parameters ?? {}).map(([k, p]) => [r.id, k, p.type, p.default])),
  ),
);
writeFileSync(join(out, "models.csv"), csv(["id", "label", "source", "output", "licence", "note"], models.map((m) => [m.id, m.label, m.source, m.output, m.licence, m.note])));
console.log(`${recipes.length} recipes, ${models.length} models`);
