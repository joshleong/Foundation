// Out: the stock list as items.csv under $FOUNDATION_OUT.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const app = process.env.FOUNDATION_APP ?? "/foundation/app";
const out = process.env.FOUNDATION_OUT ?? "/foundation/out";
const cell = (v) => (/[",\r\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const items = JSON.parse(readFileSync(join(app, "items.json"), "utf8"));
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "items.csv"), ["id,name,count", ...items.map((i) => [i.id, i.name, i.count].map(cell).join(","))].join("\n") + "\n");
console.log(`${items.length} items`);
