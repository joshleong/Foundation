/** Every icon a menu names is drawn (src/components/menuGlyphs.tsx), but for the few that are type on purpose. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { DRAWINGS, markOf } from "../src/components/menuGlyphs";

const TYPE = new Set(["Σ", "x̄", "ƒ", "MCP", " "]);
const SRC = join(import.meta.dirname, "../src");
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : /\.tsx?$/.test(f) ? [join(dir, f)] : []));

test("no menu line falls back to a typed character", () => {
  const missing: string[] = [];
  for (const f of files(join(SRC))) {
    if (/[\\/](design|chat|cad|quick)[\\/]/.test(f)) continue;
    for (const m of readFileSync(f, "utf8").matchAll(/icon: "([^"]{1,3})",\s*(?:short|label|hint|action|sub|disabled)/gu)) if (!TYPE.has(m[1]!) && !markOf(m[1])) missing.push(`${f.slice(SRC.length + 1)}: ${m[1]}`);
  }
  assert.deepEqual(missing, []);
});

test("each drawing stays on its 16 units and is a path a browser can read", () => {
  for (const [name, g] of Object.entries(DRAWINGS) as [string, { d: string; f?: string }][])
    for (const d of [g.d, g.f ?? "M0 0"]) {
      assert.match(d, /^M[\d\s.,MLHVCSQTAZmlhvcsqtaz-]+$/, name);
      for (const n of d.match(/\d+\.?\d*|\.\d+/g) ?? []) assert.ok(Number(n) <= 16, `${name}: ${n}`);
    }
});
