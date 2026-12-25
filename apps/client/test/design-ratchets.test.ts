/**
 * Design scale, checklist, CSS collision, layer cardinality, and instruction-sync ratchets
 * (plan #368, #375; jstack principles: ratchet-do-not-remind, one-source-many-outputs).
 *
 * Every ceiling is set at today's measured count and may only go down.
 * When a cleanup drops a count below its ceiling, lower the ceiling in the same commit.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const SRC = fileURLToPath(new URL("../src", import.meta.url));
const TOKENS = fileURLToPath(new URL("../../../packages/ui/src/tokens.css", import.meta.url));
const SKIP = new Set(["login/asciiWind2.js"]);

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));

const allFiles = walk(SRC)
  .map((f) => relative(SRC, f).split(sep).join("/"))
  .filter((f) => /\.(css|tsx?|jsx?)$/.test(f) && !/\.test\./.test(f) && !SKIP.has(f));

const cssFiles = allFiles.filter((f) => f.endsWith(".css"));
const tsxFiles = allFiles.filter((f) => /\.(ts|tsx)$/.test(f));

const read = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const blank = (m: string) => m.replace(/[^\n]/g, " ");
const stripCss = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, blank);
const stripScript = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|\s)\/\/.*$/gm, (m, pre: string) => pre + blank(m.slice(pre.length)));

function parseDecls(src: string) {
  const out: Array<{ selector: string; prop: string; value: string }> = [];
  const stack: string[] = [];
  let start = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") {
      stack.push(src.slice(start, i).trim().replace(/\s+/g, " "));
      start = i + 1;
    } else if (ch === ";" || ch === "}") {
      const body = src.slice(start, i);
      const colon = body.indexOf(":");
      const sel = stack[stack.length - 1];
      if (colon > 0 && sel !== undefined && !sel.startsWith("@")) {
        out.push({ selector: sel, prop: body.slice(0, colon).trim(), value: body.slice(colon + 1).trim() });
      }
      if (ch === "}") stack.pop();
      start = i + 1;
    }
  }
  return out;
}

const SPACE_SCALE = new Set(["0", "0px", "1px", "2px", "4px", "8px", "12px", "16px", "24px", "32px"]);
const TYPE_SCALE = new Set(["11px", "12px", "13px", "14px", "16px", "20px", "24px", "32px", "40px"]);
const RADIUS_SCALE = new Set(["0", "0px", "3px", "5px", "8px", "18px", "999px", "9999px"]);

function measure() {
  let offScaleSpacing = 0;
  let offScaleFontSize = 0;
  let offScaleRadius = 0;
  let rawBoxShadow = 0;
  let rawDuration = 0;
  let rawEasing = 0;
  let importantDecls = 0;
  let ungatedHover = 0;
  const selectorFiles = new Map<string, Set<string>>();

  for (const file of cssFiles) {
    const clean = stripCss(read(join(SRC, file)));
    const isModule = file.endsWith(".module.css");

    // Hover gating
    const totalHover = (clean.match(/:hover\b/g) || []).length;
    const gatedBlocks = clean.match(/@media\s*\(\s*hover\s*:\s*hover\s*\)\s*\{(?:[^{}]|\{[^{}]*\})*\}/g) || [];
    let gatedHover = 0;
    for (const b of gatedBlocks) gatedHover += (b.match(/:hover\b/g) || []).length;
    ungatedHover += Math.max(0, totalHover - gatedHover);

    // Cross-file global selector collisions (skip CSS Modules, @-rules, keyframe stops)
    if (!isModule) {
      for (const m of clean.matchAll(/(?:^|[}\n;])\s*([^{}@;]+?)\s*\{/g)) {
        const rawSel = m[1]!.trim().replace(/\s+/g, " ");
        if (!rawSel || rawSel.startsWith("@") || /^(?:\d+(?:\.\d+)?%|from|to)(?:\s*,\s*(?:\d+(?:\.\d+)?%|from|to))*$/.test(rawSel)) continue;
        for (const s of rawSel.split(",").map((x) => x.trim()).filter(Boolean)) {
          if (/^(?:\d+(?:\.\d+)?%|from|to)$/.test(s)) continue;
          if (!selectorFiles.has(s)) selectorFiles.set(s, new Set());
          selectorFiles.get(s)!.add(file);
        }
      }
    }

    for (const d of parseDecls(clean)) {
      if (d.value.includes("!important")) importantDecls++;
      if (/^(padding|margin|gap|row-gap|column-gap)(-(top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?$/.test(d.prop)) {
        for (const m of d.value.matchAll(/(?<![\w.-])-?\d+(?:\.\d+)?px\b/g)) {
          const px = m[0].replace(/^-/, "");
          if (!SPACE_SCALE.has(px)) offScaleSpacing++;
        }
      }
      if (d.prop === "font-size") {
        const m = d.value.match(/^(\d+(?:\.\d+)?px)$/);
        if (m && !TYPE_SCALE.has(m[1]!)) offScaleFontSize++;
      }
      if (d.prop === "border-radius") {
        for (const m of d.value.matchAll(/\b\d+(?:\.\d+)?px\b/g)) {
          if (!RADIUS_SCALE.has(m[0])) offScaleRadius++;
        }
      }
      if (
        d.prop === "box-shadow" &&
        d.value !== "none" &&
        !/^var\(--(?:shadow|pick-ring|field)-/.test(d.value)
      ) {
        rawBoxShadow++;
      }
      if (/^(transition|animation)(-duration|-timing-function)?$/.test(d.prop)) {
        rawDuration += (d.value.match(/(?<![\w.-])\d+(?:\.\d+)?m?s\b/g) || []).length;
        rawEasing += (d.value.match(/(?<![\w-])(?:linear|ease|ease-in|ease-out|ease-in-out)(?![\w-])|cubic-bezier\([^)]+\)/g) || []).length;
      }
    }
  }

  let selectorCollisions = 0;
  for (const files of selectorFiles.values()) {
    if (files.size > 1) selectorCollisions++;
  }

  let titleAttrs = 0;
  let nativeSelects = 0;
  let extraRoleMenus = 0;
  let inlineStyles = 0;

  for (const file of tsxFiles) {
    const clean = stripScript(read(join(SRC, file)));
    const isDesign = file.startsWith("design/");
    if (!isDesign) {
      titleAttrs += (clean.match(/\btitle=/g) || []).length;
      nativeSelects += (clean.match(/<select[\s>]/g) || []).length;
      if (file !== "components/ContextMenu.tsx") {
        extraRoleMenus += (clean.match(/role=["']menu["']/g) || []).length;
      }
    }
    inlineStyles += (clean.match(/\bstyle=\{\{/g) || []).length;
  }

  const tokensSrc = stripCss(read(TOKENS));
  const zLayerTokens = new Set([...tokensSrc.matchAll(/(--z-[\w-]+)\s*:/g)].map((m) => m[1]!)).size;

  return {
    offScaleSpacing,
    offScaleFontSize,
    offScaleRadius,
    rawBoxShadow,
    rawDuration,
    rawEasing,
    importantDecls,
    selectorCollisions,
    ungatedHover,
    titleAttrs,
    nativeSelects,
    extraRoleMenus,
    inlineStyles,
    zLayerTokens,
  };
}

const counts = measure();

/** Non-increasing ceilings; lower in the same commit whenever a cleanup drops a count. */
const CEILINGS: Record<keyof typeof counts, number> = {
  offScaleSpacing: 521,
  offScaleFontSize: 0,
  offScaleRadius: 6,
  rawBoxShadow: 388,
  rawDuration: 201,
  rawEasing: 76,
  importantDecls: 58,
  selectorCollisions: 148,
  ungatedHover: 382,
  titleAttrs: 269,
  nativeSelects: 54,
  extraRoleMenus: 11,
  inlineStyles: 740,
  zLayerTokens: 63,
};

test("AGENTS.md and CLAUDE.md stay identical (one source for agent rules)", () => {
  const claude = read(join(ROOT, "CLAUDE.md")).trim();
  const agents = read(join(ROOT, "AGENTS.md")).trim();
  assert.equal(agents, claude, "AGENTS.md drifted from CLAUDE.md: keep both identical");
});

for (const [metric, ceiling] of Object.entries(CEILINGS) as Array<[keyof typeof counts, number]>) {
  test(`design ratchet: ${metric} <= ${ceiling}`, () => {
    const actual = counts[metric];
    assert.ok(actual <= ceiling, `${metric} rose to ${actual} (ceiling ${ceiling}). Fix the new violation instead of raising the ceiling.`);
    if (actual < ceiling) console.log(`# Lower ${metric} ceiling in design-ratchets.test.ts from ${ceiling} to ${actual}`);
  });
}
