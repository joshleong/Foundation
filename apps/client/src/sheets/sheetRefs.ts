/**
 * The cells a formula names, as it is being typed (sheets/FormulaField.tsx colours each and SheetGrid outlines the
 * cells in the same colour), and what F4 and the arrow keys do to the one at the caret. Pure: test/sheet-grid.test.ts.
 */
import { colToName } from "../engine/formula";
import { a1, rangeA1, rangeOf, type Pos, type Range } from "./sheetOps";

export interface RefToken {
  from: number;
  to: number;
  text: string;
  /** the table it names, or null for this one */
  table: string | null;
  range: Range;
  /** which of the reference colours it wears: the same words, the same colour */
  tint: number;
}

/** how many colours references take in turn (sheet.css `[data-tint]`) */
export const TINTS = 6;

const REF = /((?:'[^']+'|[A-Za-z_][A-Za-z0-9_]*)!)?\$?([A-Za-z]{1,3})\$?(\d{1,5})(?::\$?([A-Za-z]{1,3})\$?(\d{1,5}))?(?![A-Za-z0-9_(!])/y;

const colOf = (name: string) => [...name.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

/** every cell or block a formula names, in order; text in quotes and [column names] are passed over */
export function refsIn(text: string): RefToken[] {
  if (!text.startsWith("=")) return [];
  const out: RefToken[] = [];
  const tints = new Map<string, number>();
  for (let i = 1; i < text.length; ) {
    const ch = text[i];
    if (ch === '"' || ch === "[") {
      const end = text.indexOf(ch === '"' ? '"' : "]", i + 1);
      if (end < 0) break;
      i = end + 1;
      continue;
    }
    REF.lastIndex = i;
    const m = /[A-Za-z$'_]/.test(ch) ? REF.exec(text) : null;
    if (m && Number(m[3]) > 0) {
      const a: Pos = { c: colOf(m[2]), r: Number(m[3]) - 1 };
      const b: Pos = m[4] ? { c: colOf(m[4]), r: Number(m[5]) - 1 } : a;
      const key = m[0].replace(/\$/g, "").toUpperCase();
      if (!tints.has(key)) tints.set(key, tints.size % TINTS);
      out.push({ from: i, to: i + m[0].length, text: m[0], table: m[1] ? m[1].slice(0, -1).replace(/^'|'$/g, "") : null, range: rangeOf(a, b), tint: tints.get(key)! });
      i += m[0].length;
      continue;
    }
    // past the whole word, so a function's or a name's tail isn't read as a cell
    const word = /^(?:'[^']*'|[A-Za-z_][A-Za-z0-9_.]*)/.exec(text.slice(i));
    i += word ? word[0].length : 1;
  }
  return out;
}

/** F4: the reference at the caret goes A1 → $A$1 → A$1 → $A1 → A1; null when there is none there */
export function cycleRef(text: string, caret: number): { text: string; caret: number } | null {
  const ref = refsIn(text).find((x) => caret >= x.from && caret <= x.to);
  if (!ref) return null;
  const bang = ref.text.indexOf("!");
  const head = bang < 0 ? "" : ref.text.slice(0, bang + 1);
  const ends = ref.text.slice(bang + 1).split(":").map((s) => /^(\$?)([A-Za-z]+)(\$?)(\d+)$/.exec(s)!);
  const now = `${ends[0][1]}|${ends[0][3]}`;
  const [c, r] = now === "|" ? ["$", "$"] : now === "$|$" ? ["", "$"] : now === "|$" ? ["$", ""] : ["", ""];
  const next = head + ends.map((m) => `${c}${m[2]}${r}${m[4]}`).join(":");
  return { text: text.slice(0, ref.from) + next + text.slice(ref.to), caret: ref.from + next.length };
}

/** a reference as a formula writes it for a pointed block: whole columns and rows by their cells */
export const pointText = (from: Pos, to: Pos) => rangeA1(rangeOf(from, to));
export const cellText = (p: Pos) => a1(p.c, p.r);

/** what the name box takes: `C7`, `B2:D9`, `C` or `C:E` (whole columns), `7:9` (whole rows) */
export function readPlace(text: string, t: { cols: number; rows: number }): Range | null {
  const s = text.trim().toUpperCase().replace(/\$/g, "");
  let m = /^([A-Z]{1,3})(\d{1,5})(?::([A-Z]{1,3})(\d{1,5}))?$/.exec(s);
  if (m && Number(m[2]) > 0) return rangeOf({ c: colOf(m[1]), r: Number(m[2]) - 1 }, m[3] ? { c: colOf(m[3]), r: Math.max(1, Number(m[4])) - 1 } : { c: colOf(m[1]), r: Number(m[2]) - 1 });
  m = /^([A-Z]{1,3})(?::([A-Z]{1,3}))?$/.exec(s);
  if (m) return rangeOf({ c: colOf(m[1]), r: 0 }, { c: colOf(m[2] ?? m[1]), r: t.rows - 1 });
  m = /^(\d{1,5}):(\d{1,5})$/.exec(s);
  if (m && Number(m[1]) > 0 && Number(m[2]) > 0) return rangeOf({ c: 0, r: Number(m[1]) - 1 }, { c: t.cols - 1, r: Number(m[2]) - 1 });
  return null;
}

export const colName = colToName;
