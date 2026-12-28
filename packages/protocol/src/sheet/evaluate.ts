/**
 * The formula evaluator and its functions (the parser is formula.ts).
 *
 * A formula reads cells and ranges, and names: a column by its header, or a
 * field of a card on the grid. What a name stands for is the context's to say;
 * a list (a column's rows, an array on a port) is taken whole by a function.
 *
 * Money in a cell is its amount, read as a chart reads it (numbers.ts): $4,200 is 4200. Amounts in two currencies, or
 * a sum and a price ($10 and $45/MWh), are never added into one number: that is #VALUE, as a chart refuses them.
 */

import { FormulaError, colToName, type AstNode, type CellRef, type CellValue, type NameRef, type RangeRef } from "./formula.ts";
import { readMoney, type ReadNumber } from "../numbers.ts";

/** what a name gives: one value, or a list (a column's rows, an array on a port) */
export type NameValue = CellValue | CellValue[];

export interface EvalContext {
  /** resolve a single cell's computed value */
  getCell(ref: CellRef): CellValue;
  /** resolve every value in a range (row-major) */
  getRange(range: RangeRef): CellValue[];
  /** resolve a name: a column by header, or a field of a card on the grid */
  getName?(ref: NameRef): NameValue;
  /** the clock, so TODAY and NOW can be tested */
  now?(): Date;
  /** the cell the formula is in, for ROW() and COLUMN() */
  here?: { col: number; row: number };
}

let money = true;
/** whether formulas read money. Set once, at load: the Beta line's sheets keep reading it as text (client engine/workbook.ts) */
export const setFormulaMoney = (on: boolean) => void (money = on);
const moneyOf = (v: CellValue): ReadNumber | null => (money && typeof v === "string" ? readMoney(v) : null);
/** amounts about to become one number: all in one currency (bare numbers go with any) */
function oneCurrency(vals: CellValue[]) {
  let unit = "";
  for (const v of vals) {
    const u = moneyOf(v)?.unit;
    if (u && unit && u !== unit) throw new FormulaError("#VALUE", `${unit} and ${u} don't add up to one number`);
    unit ||= u ?? "";
  }
}

function toNum(v: CellValue): number {
  if (v === null || v === "") return 0;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v === "TRUE") return 1;
  if (v === "FALSE") return 0;
  const n = Number(v.replace(/,/g, ""));
  if (v.trim() !== "" && !isNaN(n)) return n;
  const m = moneyOf(v);
  if (!m) throw new FormulaError("#VALUE", `'${v}' is not a number`);
  return m.value;
}

function toStr(v: CellValue): string {
  if (v === null) return "";
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return String(v);
}

function truthy(v: CellValue): boolean {
  if (typeof v === "boolean") return v;
  if (v === "TRUE") return true;
  if (v === "FALSE" || v === "" || v === null) return false;
  return toNum(v) !== 0;
}

function numeric(v: CellValue): number | null {
  if (v === null || v === "" || typeof v === "boolean") return null;
  if (typeof v === "number") return v;
  const n = Number(v.replace(/,/g, ""));
  return v.trim() !== "" && !isNaN(n) ? n : (moneyOf(v)?.value ?? null);
}

function flattenNumeric(vals: CellValue[]): number[] {
  oneCurrency(vals);
  const out: number[] = [];
  for (const v of vals) {
    const n = numeric(v);
    if (n !== null) out.push(n);
  }
  return out;
}

const blank = (v: CellValue) => v === null || v === "";
const isNum = (v: CellValue) => typeof v === "number" || moneyOf(v) !== null;

/** two values as a spreadsheet compares them: numbers as numbers, text without regard to case */
function compare(l: CellValue, r: CellValue): number {
  const ln = numeric(l);
  const rn = numeric(r);
  const [lm, rm] = [moneyOf(l), moneyOf(r)];
  if (ln !== null && rn !== null && !(lm && rm && lm.unit !== rm.unit)) return ln - rn;
  if (typeof l === "string" || typeof r === "string") return toStr(l).localeCompare(toStr(r), undefined, { sensitivity: "accent" });
  return toNum(l) - toNum(r);
}

function nameValue(ref: NameRef, ctx: EvalContext): NameValue {
  if (!ctx.getName) throw new FormulaError("#NAME", `unknown name ${ref.path[0]}`);
  return ctx.getName(ref);
}

/** one value under a sign */
function negated(op: string, v: CellValue): number {
  const n = toNum(v);
  return op === "-" ? -n : n;
}

/** two values under an operator */
function combined(op: string, left: CellValue, right: CellValue): CellValue {
  if (op === "&") return toStr(left) + toStr(right);
  if (["=", "<>", "<", ">", "<=", ">="].includes(op)) {
    const cmp = compare(left, right);
    switch (op) {
      case "=":
        return cmp === 0;
      case "<>":
        return cmp !== 0;
      case "<":
        return cmp < 0;
      case ">":
        return cmp > 0;
      case "<=":
        return cmp <= 0;
      default:
        return cmp >= 0;
    }
  }
  const l = toNum(left);
  const r = toNum(right);
  if (op === "+" || op === "-") oneCurrency([left, right]);
  switch (op) {
    case "+":
      return l + r;
    case "-":
      return l - r;
    case "*":
      return l * r;
    case "/":
      if (r === 0) throw new FormulaError("#DIV/0");
      return l / r;
    case "%":
      if (r === 0) throw new FormulaError("#DIV/0");
      return l % r;
    case "^":
      return Math.pow(l, r);
  }
  throw new FormulaError("#ERR", `bad op ${op}`);
}

export function evaluate(node: AstNode, ctx: EvalContext): CellValue {
  switch (node.kind) {
    case "num":
      return node.value;
    case "str":
      return node.value;
    case "ref":
      return ctx.getCell(node.ref);
    case "name": {
      const v = nameValue(node.ref, ctx);
      if (!Array.isArray(v)) return v;
      if (v.length === 1) return v[0];
      throw new FormulaError("#VALUE", "a list outside a function: wrap it in SUM, COUNT, JOIN");
    }
    case "range":
      throw new FormulaError("#VALUE", "range outside function");
    case "unary":
      return negated(node.op, evaluate(node.operand, ctx));
    case "binary":
      return combined(node.op, evaluate(node.left, ctx), evaluate(node.right, ctx));
    case "call":
      return callFunction(node.name, node.args, ctx);
  }
}

/** a block of values, row by row */
interface Block {
  w: number;
  h: number;
  cells: CellValue[];
}

/**
 * An argument as a block: a range's cells, a name's list (one column), and arithmetic or a comparison over them cell by
 * cell, so (A2:A9="Open")*C2:C9 is eight numbers. One value, row or column goes with every cell across from it. Only a
 * function takes a block: in a cell of its own, a range still has no single value. What comes out carries no currency, so
 * a block that is signed, added to or taken from is in one; × and ÷ may turn one currency into another.
 */
function blockOf(a: AstNode | undefined, ctx: EvalContext): Block {
  if (!a) throw new FormulaError("#ERR", "missing argument");
  switch (a.kind) {
    case "range": {
      const cells = ctx.getRange(a.range);
      const w = a.range.c1 - a.range.c0 + 1;
      return { w, h: Math.ceil(cells.length / w), cells };
    }
    case "name": {
      const v = nameValue(a.ref, ctx);
      const cells = Array.isArray(v) ? v : [v];
      return { w: 1, h: cells.length, cells };
    }
    case "unary": {
      const b = blockOf(a.operand, ctx);
      oneCurrency(b.cells);
      return { ...b, cells: b.cells.map((v) => negated(a.op, v)) };
    }
    case "binary": {
      const l = blockOf(a.left, ctx);
      const r = blockOf(a.right, ctx);
      if (a.op === "+" || a.op === "-") oneCurrency([...l.cells, ...r.cells]);
      const along = (m: number, n: number) => {
        if (m === n || n === 1) return m;
        if (m === 1) return n;
        throw new FormulaError("#VALUE", "ranges of different sizes");
      };
      const w = along(l.w, r.w);
      const h = along(l.h, r.h);
      const at = (b: Block, x: number, y: number) => b.cells[(b.h === 1 ? 0 : y) * b.w + (b.w === 1 ? 0 : x)] ?? null;
      const cells: CellValue[] = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push(combined(a.op, at(l, x, y), at(r, x, y)));
      return { w, h, cells };
    }
    default:
      return { w: 1, h: 1, cells: [evaluate(a, ctx)] };
  }
}

const listOf = (a: AstNode | undefined, ctx: EvalContext): CellValue[] => blockOf(a, ctx).cells;

/** an argument as rows of cells (a range keeps its shape; a list is one column) */
function gridOf(a: AstNode | undefined, ctx: EvalContext): CellValue[][] {
  const { w, h, cells } = blockOf(a, ctx);
  return Array.from({ length: h }, (_, y) => cells.slice(y * w, y * w + w));
}

function argValues(args: AstNode[], ctx: EvalContext): CellValue[] {
  const out: CellValue[] = [];
  for (const a of args) out.push(...listOf(a, ctx));
  return out;
}

/** a criterion as COUNTIF takes it: ">5", "<>done", "=x", a value to equal, or text with * and ? */
function criterion(c: CellValue): (v: CellValue) => boolean {
  if (typeof c === "string") {
    const m = /^(<=|>=|<>|<|>|=)(.*)$/.exec(c);
    if (m) {
      const rhsRaw = m[2];
      const n = numeric(rhsRaw);
      const rhs: CellValue = n !== null ? n : rhsRaw;
      return (v) => {
        if (m[1] === "=" || m[1] === "<>") {
          const same = blank(v) ? rhsRaw === "" : compare(v, rhs) === 0;
          return m[1] === "=" ? same : !same;
        }
        if (blank(v) || (typeof rhs === "number") !== (numeric(v) !== null)) return false;
        const cmp = compare(v, rhs);
        return m[1] === "<" ? cmp < 0 : m[1] === ">" ? cmp > 0 : m[1] === "<=" ? cmp <= 0 : cmp >= 0;
      };
    }
    if (/[*?]/.test(c)) {
      const re = new RegExp("^" + c.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i");
      return (v) => re.test(toStr(v));
    }
  }
  return (v) => !blank(v) && compare(v, c) === 0;
}

const DAY_MS = 86_400_000;
/** a date as a cell holds it: ISO text (2026-12-03), or anything Date reads */
function toDate(v: CellValue): Date {
  const s = toStr(v).trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const d = iso ? new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3])) : new Date(s);
  if (!s || isNaN(d.getTime())) throw new FormulaError("#VALUE", `'${s}' is not a date`);
  return d;
}
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

type Fn = (args: AstNode[], ctx: EvalContext) => CellValue;
const one = (args: AstNode[], ctx: EvalContext, i = 0): CellValue => {
  if (!args[i]) throw new FormulaError("#ERR", "missing argument");
  return evaluate(args[i], ctx);
};
const num = (args: AstNode[], ctx: EvalContext, i = 0) => toNum(one(args, ctx, i));
const str = (args: AstNode[], ctx: EvalContext, i = 0) => toStr(one(args, ctx, i));
const nums = (args: AstNode[], ctx: EvalContext) => flattenNumeric(argValues(args, ctx));
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const math =
  (f: (x: number) => number): Fn =>
  (a, c) => {
    const v = f(num(a, c));
    if (!isFinite(v)) throw new FormulaError("#NUM");
    return v;
  };
const digits = (a: AstNode[], c: EvalContext) => Math.pow(10, a.length > 1 ? num(a, c, 1) : 0);

function variance(xs: number[]): number {
  if (xs.length < 2) throw new FormulaError("#DIV/0");
  const m = sum(xs) / xs.length;
  return sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1);
}

/** the numbers kept where the criterion holds on the list beside them */
function pick(args: AstNode[], ctx: EvalContext): number[] {
  if (args.length < 2) throw new FormulaError("#ERR", "(range, criterion, [values])");
  const over = listOf(args[0], ctx);
  const test = criterion(evaluate(args[1], ctx));
  const vals = args[2] ? listOf(args[2], ctx) : over;
  return flattenNumeric(over.map((v, i) => (test(v) ? (vals[i] ?? null) : null)));
}

const mean = (xs: number[]) => {
  if (!xs.length) throw new FormulaError("#DIV/0");
  return sum(xs) / xs.length;
};

/** every function a formula can call, by name (the sheet's function list reads this too) */
export const FUNCTIONS: Record<string, { fn: Fn; args: string; about: string }> = {
  SUM: { fn: (a, c) => sum(nums(a, c)), args: "values…", about: "Adds numbers" },
  AVERAGE: { fn: (a, c) => mean(nums(a, c)), args: "values…", about: "The mean of the numbers" },
  MIN: { fn: (a, c) => Math.min(...nums(a, c), Infinity) % Infinity || 0, args: "values…", about: "The smallest number" },
  MAX: { fn: (a, c) => Math.max(...nums(a, c), -Infinity) % Infinity || 0, args: "values…", about: "The largest number" },
  COUNT: { fn: (a, c) => argValues(a, c).filter((v) => numeric(v) !== null).length, args: "values…", about: "How many are numbers" },
  COUNTA: { fn: (a, c) => argValues(a, c).filter((v) => !blank(v)).length, args: "values…", about: "How many aren't empty" },
  COUNTBLANK: { fn: (a, c) => argValues(a, c).filter(blank).length, args: "values…", about: "How many are empty" },
  COUNTUNIQUE: {
    fn: (a, c) => new Set(argValues(a, c).filter((v) => !blank(v)).map((v) => toStr(v).toLowerCase())).size,
    args: "values…",
    about: "How many different values",
  },
  PRODUCT: { fn: (a, c) => nums(a, c).reduce((x, y) => x * y, 1), args: "values…", about: "Multiplies numbers" },
  MEDIAN: {
    fn: (a, c) => {
      const xs = nums(a, c).sort((x, y) => x - y);
      if (!xs.length) throw new FormulaError("#NUM");
      const m = xs.length >> 1;
      return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2;
    },
    args: "values…",
    about: "The middle number",
  },
  VAR: { fn: (a, c) => variance(nums(a, c)), args: "values…", about: "Sample variance" },
  STDEV: { fn: (a, c) => Math.sqrt(variance(nums(a, c))), args: "values…", about: "Sample standard deviation" },
  SUMPRODUCT: {
    fn: (a, c) => {
      const lists = a.map((x) => listOf(x, c));
      const n = Math.max(0, ...lists.map((l) => l.length));
      if (lists.some((l) => l.length !== n)) throw new FormulaError("#VALUE", "lists of different lengths");
      let total = 0;
      for (let i = 0; i < n; i++) total += lists.reduce((p, l) => p * (numeric(l[i]) ?? 0), 1);
      return total;
    },
    args: "list, list…",
    about: "Multiplies lists row by row and adds the results",
  },
  COUNTIF: {
    fn: (a, c) => {
      if (a.length !== 2) throw new FormulaError("#ERR", "COUNTIF(range, criterion)");
      return listOf(a[0], c).filter(criterion(evaluate(a[1], c))).length;
    },
    args: 'range, ">5"',
    about: "How many match",
  },
  SUMIF: { fn: (a, c) => sum(pick(a, c)), args: "range, criterion, [values]", about: "Adds the values whose row matches" },
  AVERAGEIF: { fn: (a, c) => mean(pick(a, c)), args: "range, criterion, [values]", about: "The mean of the values whose row matches" },

  IF: {
    fn: (a, c) => {
      if (a.length < 2 || a.length > 3) throw new FormulaError("#ERR", "IF(cond, then, else)");
      if (truthy(evaluate(a[0], c))) return evaluate(a[1], c);
      return a.length === 3 ? evaluate(a[2], c) : 0;
    },
    args: "condition, then, [else]",
    about: "One value or another",
  },
  IFS: {
    fn: (a, c) => {
      for (let i = 0; i + 1 < a.length; i += 2) if (truthy(evaluate(a[i], c))) return evaluate(a[i + 1], c);
      throw new FormulaError("#N/A");
    },
    args: "condition, value, …",
    about: "The value of the first condition that holds",
  },
  IFERROR: {
    fn: (a, c) => {
      try {
        return one(a, c);
      } catch (e) {
        if (e instanceof FormulaError) return a[1] ? evaluate(a[1], c) : "";
        throw e;
      }
    },
    args: "value, [instead]",
    about: "The value, or something else if it's an error",
  },
  AND: { fn: (a, c) => argValues(a, c).every(truthy), args: "conditions…", about: "True when all are" },
  OR: { fn: (a, c) => argValues(a, c).some(truthy), args: "conditions…", about: "True when any is" },
  NOT: { fn: (a, c) => !truthy(one(a, c)), args: "condition", about: "The opposite" },
  ISBLANK: { fn: (a, c) => blank(one(a, c)), args: "value", about: "True when empty" },
  ISNUMBER: { fn: (a, c) => isNum(one(a, c)), args: "value", about: "True for a number" },
  ISTEXT: {
    fn: (a, c) => {
      const v = one(a, c);
      return typeof v === "string" && v !== "" && !isNum(v);
    },
    args: "value",
    about: "True for text",
  },

  ROUND: { fn: (a, c) => Math.round(num(a, c) * digits(a, c)) / digits(a, c), args: "number, [digits]", about: "Rounds to so many decimals" },
  ROUNDUP: {
    fn: (a, c) => {
      const x = num(a, c) * digits(a, c);
      return (x < 0 ? Math.floor(x) : Math.ceil(x)) / digits(a, c);
    },
    args: "number, [digits]",
    about: "Rounds away from zero",
  },
  ROUNDDOWN: { fn: (a, c) => Math.trunc(num(a, c) * digits(a, c)) / digits(a, c), args: "number, [digits]", about: "Rounds towards zero" },
  ABS: { fn: math(Math.abs), args: "number", about: "Without its sign" },
  SIGN: { fn: math(Math.sign), args: "number", about: "-1, 0 or 1" },
  INT: { fn: math(Math.floor), args: "number", about: "Down to a whole number" },
  FLOOR: { fn: math(Math.floor), args: "number", about: "Down to a whole number" },
  CEILING: { fn: math(Math.ceil), args: "number", about: "Up to a whole number" },
  SQRT: {
    fn: (a, c) => {
      const v = num(a, c);
      if (v < 0) throw new FormulaError("#NUM");
      return Math.sqrt(v);
    },
    args: "number",
    about: "Square root",
  },
  POWER: { fn: (a, c) => Math.pow(num(a, c), num(a, c, 1)), args: "number, power", about: "Raised to a power" },
  MOD: {
    fn: (a, c) => {
      const d = num(a, c, 1);
      if (d === 0) throw new FormulaError("#DIV/0");
      const x = num(a, c);
      return x - d * Math.floor(x / d);
    },
    args: "number, divisor",
    about: "What's left after dividing",
  },
  EXP: { fn: math(Math.exp), args: "number", about: "e raised to it" },
  LN: { fn: math(Math.log), args: "number", about: "Natural logarithm" },
  LOG: {
    fn: (a, c) => {
      const base = a.length > 1 ? num(a, c, 1) : 10;
      return math((x) => Math.log(x) / Math.log(base))(a, c);
    },
    args: "number, [base]",
    about: "Logarithm, base 10 unless said",
  },
  PI: { fn: () => Math.PI, args: "", about: "π" },

  CONCAT: { fn: (a, c) => argValues(a, c).map(toStr).join(""), args: "values…", about: "Joins text" },
  JOIN: {
    fn: (a, c) =>
      argValues(a.slice(1), c)
        .filter((v) => !blank(v))
        .map(toStr)
        .join(str(a, c)),
    args: "separator, values…",
    about: "Joins what isn't empty with a separator",
  },
  LEN: { fn: (a, c) => str(a, c).length, args: "text", about: "How many characters" },
  LEFT: { fn: (a, c) => str(a, c).slice(0, a.length > 1 ? Math.max(0, num(a, c, 1)) : 1), args: "text, [count]", about: "Its first characters" },
  RIGHT: {
    fn: (a, c) => {
      const n = a.length > 1 ? Math.max(0, num(a, c, 1)) : 1;
      return n ? str(a, c).slice(-n) : "";
    },
    args: "text, [count]",
    about: "Its last characters",
  },
  MID: {
    fn: (a, c) => {
      const from = Math.max(0, num(a, c, 1) - 1);
      return str(a, c).slice(from, from + Math.max(0, num(a, c, 2)));
    },
    args: "text, start, count",
    about: "Characters from its middle",
  },
  UPPER: { fn: (a, c) => str(a, c).toUpperCase(), args: "text", about: "In capitals" },
  LOWER: { fn: (a, c) => str(a, c).toLowerCase(), args: "text", about: "In small letters" },
  TRIM: { fn: (a, c) => str(a, c).trim().replace(/\s+/g, " "), args: "text", about: "Without spare spaces" },
  SUBSTITUTE: { fn: (a, c) => str(a, c).split(str(a, c, 1)).join(str(a, c, 2)), args: "text, find, replace", about: "Swaps one piece of text for another" },
  FIND: {
    fn: (a, c) => {
      const i = str(a, c, 1).toLowerCase().indexOf(str(a, c).toLowerCase());
      if (i < 0) throw new FormulaError("#VALUE", "not found");
      return i + 1;
    },
    args: "find, text",
    about: "Where one text starts in another",
  },
  VALUE: { fn: (a, c) => toNum(one(a, c)), args: "text", about: "Text as a number" },
  TEXT: {
    fn: (a, c) => {
      const v = one(a, c);
      const d = a.length > 1 ? num(a, c, 1) : null;
      return d === null || typeof v !== "number" ? toStr(v) : v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
    },
    args: "value, [decimals]",
    about: "A number as text, with thousands and so many decimals",
  },

  TODAY: { fn: (_a, c) => isoDay(c.now?.() ?? new Date()), args: "", about: "Today's date" },
  NOW: { fn: (_a, c) => (c.now?.() ?? new Date()).toISOString().slice(0, 16).replace("T", " "), args: "", about: "The date and time now (UTC)" },
  DATE: { fn: (a, c) => isoDay(new Date(Date.UTC(num(a, c), num(a, c, 1) - 1, num(a, c, 2)))), args: "year, month, day", about: "A date" },
  YEAR: { fn: (a, c) => toDate(one(a, c)).getUTCFullYear(), args: "date", about: "Its year" },
  MONTH: { fn: (a, c) => toDate(one(a, c)).getUTCMonth() + 1, args: "date", about: "Its month" },
  DAY: { fn: (a, c) => toDate(one(a, c)).getUTCDate(), args: "date", about: "Its day of the month" },
  DAYS: {
    fn: (a, c) => Math.round((toDate(one(a, c)).getTime() - toDate(one(a, c, 1)).getTime()) / DAY_MS),
    args: "end, start",
    about: "Days from one date to another",
  },
  EDATE: {
    fn: (a, c) => {
      const d = toDate(one(a, c));
      d.setUTCMonth(d.getUTCMonth() + num(a, c, 1));
      return isoDay(d);
    },
    args: "date, months",
    about: "A date so many months on",
  },

  MATCH: {
    fn: (a, c) => {
      const key = one(a, c);
      const i = listOf(a[1], c).findIndex((v) => !blank(v) && compare(v, key) === 0);
      if (i < 0) throw new FormulaError("#N/A");
      return i + 1;
    },
    args: "value, range",
    about: "Where a value sits in a list",
  },
  INDEX: {
    fn: (a, c) => {
      const grid = gridOf(a[0], c);
      const r = num(a, c, 1);
      const col = a.length > 2 ? num(a, c, 2) : 1;
      // one row: the index runs along it
      const v = grid.length === 1 && a.length === 2 ? grid[0][r - 1] : grid[r - 1]?.[col - 1];
      if (v === undefined) throw new FormulaError("#REF");
      return v;
    },
    args: "range, row, [column]",
    about: "The value at a place in a range",
  },
  VLOOKUP: {
    fn: (a, c) => {
      if (a.length < 3) throw new FormulaError("#ERR", "VLOOKUP(value, range, column)");
      const key = one(a, c);
      const col = num(a, c, 2);
      const row = gridOf(a[1], c).find((r) => !blank(r[0]) && compare(r[0], key) === 0);
      if (!row) throw new FormulaError("#N/A");
      if (col < 1 || col > row.length) throw new FormulaError("#REF");
      return row[col - 1];
    },
    args: "value, range, column",
    about: "Finds a row by its first cell and gives another cell of it",
  },
  XLOOKUP: {
    fn: (a, c) => {
      if (a.length < 3) throw new FormulaError("#ERR", "XLOOKUP(value, look in, give from, [if none])");
      const key = one(a, c);
      const i = listOf(a[1], c).findIndex((v) => !blank(v) && compare(v, key) === 0);
      if (i < 0) {
        if (a[3]) return evaluate(a[3], c);
        throw new FormulaError("#N/A");
      }
      return listOf(a[2], c)[i] ?? null;
    },
    args: "value, look in, give from, [if none]",
    about: "Finds a value in one list and gives the one beside it in another",
  },
};

/**
 * More of a spreadsheet's functions (2026-12-09, Josh: "implement the typical spreadsheet features ... there's an open
 * source project that you can look at for the functions"). Their behaviour follows formula.js (MIT,
 * github.com/formulajs/formulajs), written here in this engine's terms. Nothing random: the server computes the same
 * value the browser shows.
 */
function pickMany(args: AstNode[], ctx: EvalContext, withValues: boolean): CellValue[] {
  const values = withValues ? listOf(args[0], ctx) : null;
  const rest = withValues ? args.slice(1) : args;
  if (rest.length < 2 || rest.length % 2) throw new FormulaError("#ERR", "(range, criterion, range, criterion…)");
  const lists = [] as Array<{ over: CellValue[]; test: (v: CellValue) => boolean }>;
  for (let i = 0; i < rest.length; i += 2) lists.push({ over: listOf(rest[i], ctx), test: criterion(evaluate(rest[i + 1], ctx)) });
  const n = lists[0].over.length;
  if (lists.some((l) => l.over.length !== n) || (values && values.length !== n)) throw new FormulaError("#VALUE", "ranges of different sizes");
  const out: CellValue[] = [];
  for (let i = 0; i < n; i++) if (lists.every((l) => l.test(l.over[i]))) out.push(values ? values[i] : lists[0].over[i]);
  return out;
}
const kth = (a: AstNode[], c: EvalContext, from: "top" | "bottom") => {
  const xs = flattenNumeric(listOf(a[0], c)).sort((x, y) => (from === "top" ? y - x : x - y));
  const k = num(a, c, 1);
  if (k < 1 || k > xs.length) throw new FormulaError("#NUM");
  return xs[Math.ceil(k) - 1];
};
function percentile(xs: number[], p: number): number {
  if (!xs.length || p < 0 || p > 1) throw new FormulaError("#NUM");
  xs.sort((x, y) => x - y);
  const at = p * (xs.length - 1);
  const lo = Math.floor(at);
  return xs[lo] + (xs[Math.min(lo + 1, xs.length - 1)] - xs[lo]) * (at - lo);
}
const gcd2 = (x: number, y: number): number => (y ? gcd2(y, x % y) : Math.abs(x));
function fact(n: number): number {
  if (n < 0) throw new FormulaError("#NUM");
  let r = 1;
  for (let i = 2; i <= Math.floor(n); i++) r *= i;
  return r;
}
const weekday = (d: Date) => d.getUTCDay();
function isWorkday(d: Date, holidays: Set<string>) {
  const w = weekday(d);
  return w !== 0 && w !== 6 && !holidays.has(isoDay(d));
}
/** the payment that pays off `pv` over `n` periods at `rate`, as PMT gives it (an outgoing payment is negative) */
function payment(rate: number, n: number, pv: number, fv = 0, type = 0): number {
  if (n === 0) throw new FormulaError("#NUM");
  if (rate === 0) return -(pv + fv) / n;
  const f = Math.pow(1 + rate, n);
  return (-rate * (pv * f + fv)) / ((1 + rate * type) * (f - 1));
}

export const MORE_FUNCTIONS: Record<string, { fn: Fn; args: string; about: string }> = {
  SUMIFS: { fn: (a, c) => sum(flattenNumeric(pickMany(a, c, true))), args: "values, range, criterion, …", about: "Adds the values whose row matches every criterion" },
  COUNTIFS: { fn: (a, c) => pickMany(a, c, false).length, args: "range, criterion, …", about: "How many rows match every criterion" },
  AVERAGEIFS: { fn: (a, c) => mean(flattenNumeric(pickMany(a, c, true))), args: "values, range, criterion, …", about: "The mean of the values whose row matches every criterion" },
  MAXIFS: { fn: (a, c) => Math.max(...flattenNumeric(pickMany(a, c, true)), -Infinity) % Infinity || 0, args: "values, range, criterion, …", about: "The largest value whose row matches" },
  MINIFS: { fn: (a, c) => Math.min(...flattenNumeric(pickMany(a, c, true)), Infinity) % Infinity || 0, args: "values, range, criterion, …", about: "The smallest value whose row matches" },
  LARGE: { fn: (a, c) => kth(a, c, "top"), args: "values, k", about: "The k-th largest number" },
  SMALL: { fn: (a, c) => kth(a, c, "bottom"), args: "values, k", about: "The k-th smallest number" },
  RANK: {
    fn: (a, c) => {
      const x = num(a, c);
      const xs = flattenNumeric(listOf(a[1], c));
      const up = a.length > 2 && num(a, c, 2) !== 0;
      if (!xs.includes(x)) throw new FormulaError("#N/A");
      return xs.filter((y) => (up ? y < x : y > x)).length + 1;
    },
    args: "number, values, [ascending]",
    about: "Its place among the numbers, largest first",
  },
  MODE: {
    fn: (a, c) => {
      const counts = new Map<number, number>();
      for (const x of nums(a, c)) counts.set(x, (counts.get(x) ?? 0) + 1);
      let best: number | null = null;
      let n = 1;
      for (const [x, k] of counts) if (k > n) (best = x), (n = k);
      if (best === null) throw new FormulaError("#N/A");
      return best;
    },
    args: "values…",
    about: "The number that comes most often",
  },
  PERCENTILE: { fn: (a, c) => percentile(flattenNumeric(listOf(a[0], c)), num(a, c, 1)), args: "values, fraction", about: "The value below which that fraction falls" },
  QUARTILE: { fn: (a, c) => percentile(flattenNumeric(listOf(a[0], c)), Math.floor(num(a, c, 1)) / 4), args: "values, 0…4", about: "A quartile of the numbers" },
  VARP: {
    fn: (a, c) => {
      const xs = nums(a, c);
      const m = mean(xs);
      return sum(xs.map((x) => (x - m) ** 2)) / xs.length;
    },
    args: "values…",
    about: "Variance of a whole population",
  },
  STDEVP: {
    fn: (a, c) => {
      const xs = nums(a, c);
      const m = mean(xs);
      return Math.sqrt(sum(xs.map((x) => (x - m) ** 2)) / xs.length);
    },
    args: "values…",
    about: "Standard deviation of a whole population",
  },
  GEOMEAN: {
    fn: (a, c) => {
      const xs = nums(a, c);
      if (!xs.length || xs.some((x) => x <= 0)) throw new FormulaError("#NUM");
      return Math.exp(sum(xs.map(Math.log)) / xs.length);
    },
    args: "values…",
    about: "The geometric mean",
  },
  SUMSQ: { fn: (a, c) => sum(nums(a, c).map((x) => x * x)), args: "values…", about: "Adds the squares" },
  AVERAGEA: { fn: (a, c) => mean(argValues(a, c).filter((v) => !blank(v)).map((v) => numeric(v) ?? (truthy2(v) ? 1 : 0))), args: "values…", about: "The mean, text counting as 0" },

  TRUNC: { fn: (a, c) => Math.trunc(num(a, c) * digits(a, c)) / digits(a, c), args: "number, [digits]", about: "Cuts off its decimals" },
  EVEN: { fn: math((x) => (x < 0 ? -1 : 1) * Math.ceil(Math.abs(x) / 2) * 2), args: "number", about: "Up to an even whole number" },
  ODD: {
    fn: math((x) => {
      const s = x < 0 ? -1 : 1;
      const v = Math.ceil(Math.abs(x));
      return s * (v % 2 ? v : v + 1);
    }),
    args: "number",
    about: "Up to an odd whole number",
  },
  MROUND: {
    fn: (a, c) => {
      const m = num(a, c, 1);
      if (m === 0) return 0;
      return Math.round(num(a, c) / m) * m;
    },
    args: "number, multiple",
    about: "To the nearest multiple",
  },
  QUOTIENT: {
    fn: (a, c) => {
      const d = num(a, c, 1);
      if (d === 0) throw new FormulaError("#DIV/0");
      return Math.trunc(num(a, c) / d);
    },
    args: "number, divisor",
    about: "The whole part of a division",
  },
  GCD: { fn: (a, c) => nums(a, c).map(Math.floor).reduce(gcd2, 0), args: "numbers…", about: "Greatest common divisor" },
  LCM: { fn: (a, c) => nums(a, c).map(Math.floor).reduce((x, y) => (x && y ? Math.abs(x * y) / gcd2(x, y) : 0), 1), args: "numbers…", about: "Least common multiple" },
  FACT: { fn: (a, c) => fact(num(a, c)), args: "number", about: "Factorial" },
  COMBIN: {
    fn: (a, c) => {
      const n = Math.floor(num(a, c));
      const k = Math.floor(num(a, c, 1));
      if (n < 0 || k < 0 || k > n) throw new FormulaError("#NUM");
      return Math.round(fact(n) / (fact(k) * fact(n - k)));
    },
    args: "n, k",
    about: "Ways to choose k of n",
  },
  SIN: { fn: math(Math.sin), args: "radians", about: "Sine" },
  COS: { fn: math(Math.cos), args: "radians", about: "Cosine" },
  TAN: { fn: math(Math.tan), args: "radians", about: "Tangent" },
  ASIN: { fn: math(Math.asin), args: "number", about: "Arcsine, in radians" },
  ACOS: { fn: math(Math.acos), args: "number", about: "Arccosine, in radians" },
  ATAN: { fn: math(Math.atan), args: "number", about: "Arctangent, in radians" },
  ATAN2: { fn: (a, c) => Math.atan2(num(a, c, 1), num(a, c)), args: "x, y", about: "The angle of a point, in radians" },
  DEGREES: { fn: math((x) => (x * 180) / Math.PI), args: "radians", about: "Radians as degrees" },
  RADIANS: { fn: math((x) => (x * Math.PI) / 180), args: "degrees", about: "Degrees as radians" },

  PROPER: { fn: (a, c) => str(a, c).toLowerCase().replace(/(^|[^\p{L}'])(\p{L})/gu, (_m, p: string, l: string) => p + l.toUpperCase()), args: "text", about: "Each word with a capital" },
  REPT: {
    fn: (a, c) => {
      const n = Math.floor(num(a, c, 1));
      if (n < 0 || n > 10_000) throw new FormulaError("#VALUE");
      return str(a, c).repeat(n);
    },
    args: "text, times",
    about: "Text repeated",
  },
  EXACT: { fn: (a, c) => str(a, c) === str(a, c, 1), args: "text, text", about: "True when the two are the same, case and all" },
  SEARCH: {
    fn: (a, c) => {
      const from = a.length > 2 ? Math.max(1, num(a, c, 2)) - 1 : 0;
      const re = new RegExp(str(a, c).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, "."), "i");
      const m = re.exec(str(a, c, 1).slice(from));
      if (!m) throw new FormulaError("#VALUE", "not found");
      return m.index + from + 1;
    },
    args: "find, text, [start]",
    about: "Where one text starts in another (* and ? match anything)",
  },
  REPLACE: {
    fn: (a, c) => {
      const s = str(a, c);
      const at = Math.max(1, num(a, c, 1)) - 1;
      return s.slice(0, at) + str(a, c, 3) + s.slice(at + Math.max(0, num(a, c, 2)));
    },
    args: "text, start, count, new",
    about: "Puts new text over part of it",
  },
  CHAR: { fn: (a, c) => String.fromCharCode(num(a, c)), args: "code", about: "The character with that code" },
  CODE: {
    fn: (a, c) => {
      const s = str(a, c);
      if (!s) throw new FormulaError("#VALUE");
      return s.charCodeAt(0);
    },
    args: "text",
    about: "The code of its first character",
  },
  CLEAN: { fn: (a, c) => str(a, c).replace(/[\x00-\x1f]/g, ""), args: "text", about: "Without characters that don't print" },
  FIXED: {
    fn: (a, c) => {
      const d = a.length > 1 ? num(a, c, 1) : 2;
      const plain = a.length > 2 && truthy2(one(a, c, 2));
      const v = num(a, c);
      return plain ? v.toFixed(Math.max(0, d)) : v.toLocaleString("en-US", { minimumFractionDigits: Math.max(0, d), maximumFractionDigits: Math.max(0, d) });
    },
    args: "number, [decimals], [no commas]",
    about: "A number as text, with so many decimals",
  },
  SPLIT: {
    fn: (a, c) => {
      const parts = str(a, c).split(str(a, c, 1));
      const i = a.length > 2 ? num(a, c, 2) : 1;
      const v = parts[i - 1];
      if (v === undefined) throw new FormulaError("#REF");
      return v;
    },
    args: "text, separator, [which]",
    about: "One piece of text split by a separator",
  },

  ISERROR: {
    fn: (a, c) => {
      try {
        one(a, c);
        return false;
      } catch (e) {
        if (e instanceof FormulaError) return true;
        throw e;
      }
    },
    args: "value",
    about: "True when it's an error",
  },
  ISEVEN: { fn: (a, c) => Math.floor(Math.abs(num(a, c))) % 2 === 0, args: "number", about: "True for an even number" },
  ISODD: { fn: (a, c) => Math.floor(Math.abs(num(a, c))) % 2 === 1, args: "number", about: "True for an odd number" },
  ISLOGICAL: { fn: (a, c) => typeof one(a, c) === "boolean", args: "value", about: "True for TRUE or FALSE" },
  XOR: { fn: (a, c) => argValues(a, c).filter(truthy).length % 2 === 1, args: "conditions…", about: "True when an odd number are" },
  TRUE: { fn: () => true, args: "", about: "True" },
  FALSE: { fn: () => false, args: "", about: "False" },
  SWITCH: {
    fn: (a, c) => {
      const v = one(a, c);
      let i = 1;
      for (; i + 1 < a.length; i += 2) if (compare(v, evaluate(a[i], c)) === 0) return evaluate(a[i + 1], c);
      if (i < a.length) return evaluate(a[i], c);
      throw new FormulaError("#N/A");
    },
    args: "value, case, result, …, [else]",
    about: "The result for the case it matches",
  },
  CHOOSE: {
    fn: (a, c) => {
      const i = Math.floor(num(a, c));
      if (i < 1 || i >= a.length) throw new FormulaError("#VALUE");
      return evaluate(a[i], c);
    },
    args: "which, value, value…",
    about: "The value at that place in the list",
  },
  HLOOKUP: {
    fn: (a, c) => {
      if (a.length < 3) throw new FormulaError("#ERR", "HLOOKUP(value, range, row)");
      const key = one(a, c);
      const grid = gridOf(a[1], c);
      const at = (grid[0] ?? []).findIndex((v) => !blank(v) && compare(v, key) === 0);
      if (at < 0) throw new FormulaError("#N/A");
      const row = grid[num(a, c, 2) - 1];
      if (!row) throw new FormulaError("#REF");
      return row[at] ?? null;
    },
    args: "value, range, row",
    about: "Finds a column by its first cell and gives another cell of it",
  },
  ROWS: {
    fn: (a) => {
      if (a[0]?.kind !== "range") return 1;
      return a[0].range.r1 - a[0].range.r0 + 1;
    },
    args: "range",
    about: "How many rows",
  },
  COLUMNS: {
    fn: (a) => {
      if (a[0]?.kind !== "range") return 1;
      return a[0].range.c1 - a[0].range.c0 + 1;
    },
    args: "range",
    about: "How many columns",
  },
  ROW: {
    fn: (a, c) => {
      if (a[0]?.kind === "ref") return a[0].ref.row + 1;
      if (a[0]?.kind === "range") return a[0].range.r0 + 1;
      if (a.length || !c.here) throw new FormulaError("#VALUE");
      return c.here.row + 1;
    },
    args: "cell (optional)",
    about: "The row's number: of the cell named, else of this cell",
  },
  COLUMN: {
    fn: (a, c) => {
      if (a[0]?.kind === "ref") return a[0].ref.col + 1;
      if (a[0]?.kind === "range") return a[0].range.c0 + 1;
      if (a.length || !c.here) throw new FormulaError("#VALUE");
      return c.here.col + 1;
    },
    args: "cell (optional)",
    about: "The column's number (A is 1): of the cell named, else of this cell",
  },
  ADDRESS: {
    fn: (a, c) => {
      const row = Math.floor(num(a, c, 0));
      const col = Math.floor(num(a, c, 1));
      if (row < 1 || col < 1) throw new FormulaError("#VALUE");
      // 1 $A$1 · 2 A$1 · 3 $A1 · 4 A1, as spreadsheets number them
      const mode = a.length > 2 ? Math.floor(num(a, c, 2)) : 1;
      if (mode < 1 || mode > 4) throw new FormulaError("#VALUE");
      const name = colToName(col - 1);
      return `${mode === 1 || mode === 3 ? "$" : ""}${name}${mode <= 2 ? "$" : ""}${row}`;
    },
    args: "row, column, kind (1 $A$1 … 4 A1)",
    about: "A cell's address as text",
  },
  N: { fn: (a, c) => numeric(one(a, c)) ?? (one(a, c) === true ? 1 : 0), args: "value", about: "It as a number, else 0" },

  WEEKDAY: {
    fn: (a, c) => {
      const d = weekday(toDate(one(a, c)));
      const kind = a.length > 1 ? num(a, c, 1) : 1;
      return kind === 2 ? ((d + 6) % 7) + 1 : kind === 3 ? (d + 6) % 7 : d + 1;
    },
    args: "date, [1: Sunday first, 2: Monday first]",
    about: "Its day of the week, as a number",
  },
  WEEKNUM: {
    fn: (a, c) => {
      const d = toDate(one(a, c));
      const jan1 = Date.UTC(d.getUTCFullYear(), 0, 1);
      const firstDay = new Date(jan1).getUTCDay();
      return Math.floor(((d.getTime() - jan1) / DAY_MS + firstDay) / 7) + 1;
    },
    args: "date",
    about: "Its week of the year",
  },
  ISOWEEKNUM: {
    fn: (a, c) => {
      const d = toDate(one(a, c));
      const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 4 - (d.getUTCDay() || 7)));
      return Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / DAY_MS + 1) / 7);
    },
    args: "date",
    about: "Its ISO week of the year",
  },
  EOMONTH: {
    fn: (a, c) => {
      const d = toDate(one(a, c));
      return isoDay(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + num(a, c, 1) + 1, 0)));
    },
    args: "date, months",
    about: "The last day of the month so many months on",
  },
  DATEVALUE: { fn: (a, c) => isoDay(toDate(one(a, c))), args: "text", about: "Text as a date" },
  WORKDAY: {
    fn: (a, c) => {
      const d = toDate(one(a, c));
      let n = Math.trunc(num(a, c, 1));
      const holidays = new Set(a[2] ? listOf(a[2], c).filter((v) => !blank(v)).map((v) => isoDay(toDate(v))) : []);
      const step = n < 0 ? -1 : 1;
      let guard = 0;
      while (n !== 0) {
        d.setUTCDate(d.getUTCDate() + step);
        if (isWorkday(d, holidays)) n -= step;
        if (++guard > 100_000) throw new FormulaError("#NUM");
      }
      return isoDay(d);
    },
    args: "start, days, [holidays]",
    about: "The date so many working days on",
  },
  NETWORKDAYS: {
    fn: (a, c) => {
      const from = toDate(one(a, c));
      const to = toDate(one(a, c, 1));
      const holidays = new Set(a[2] ? listOf(a[2], c).filter((v) => !blank(v)).map((v) => isoDay(toDate(v))) : []);
      const step = to >= from ? 1 : -1;
      let n = 0;
      for (let guard = 0; ; guard++) {
        if (isWorkday(from, holidays)) n += step;
        if (isoDay(from) === isoDay(to) || guard > 100_000) break;
        from.setUTCDate(from.getUTCDate() + step);
      }
      return n;
    },
    args: "start, end, [holidays]",
    about: "Working days between two dates, both counted",
  },
  DATEDIF: {
    fn: (a, c) => {
      const from = toDate(one(a, c));
      const to = toDate(one(a, c, 1));
      if (to < from) throw new FormulaError("#NUM");
      const unit = str(a, c, 2).toUpperCase();
      const months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth() - (to.getUTCDate() < from.getUTCDate() ? 1 : 0);
      if (unit === "D") return Math.round((to.getTime() - from.getTime()) / DAY_MS);
      if (unit === "M") return months;
      if (unit === "Y") return Math.floor(months / 12);
      throw new FormulaError("#NUM", 'unit "D", "M" or "Y"');
    },
    args: 'start, end, "D" | "M" | "Y"',
    about: "Whole days, months or years between two dates",
  },

  PMT: { fn: (a, c) => payment(num(a, c), num(a, c, 1), num(a, c, 2), a[3] ? num(a, c, 3) : 0, a[4] ? num(a, c, 4) : 0), args: "rate, periods, present value, [future], [type]", about: "The payment each period on a loan" },
  FV: {
    fn: (a, c) => {
      const rate = num(a, c);
      const n = num(a, c, 1);
      const pmt = num(a, c, 2);
      const pv = a[3] ? num(a, c, 3) : 0;
      const type = a[4] ? num(a, c, 4) : 0;
      if (rate === 0) return -(pv + pmt * n);
      const f = Math.pow(1 + rate, n);
      return -(pv * f + (pmt * (1 + rate * type) * (f - 1)) / rate);
    },
    args: "rate, periods, payment, [present value], [type]",
    about: "What it's worth at the end",
  },
  PV: {
    fn: (a, c) => {
      const rate = num(a, c);
      const n = num(a, c, 1);
      const pmt = num(a, c, 2);
      const fv = a[3] ? num(a, c, 3) : 0;
      const type = a[4] ? num(a, c, 4) : 0;
      if (rate === 0) return -(fv + pmt * n);
      const f = Math.pow(1 + rate, n);
      return -(fv + (pmt * (1 + rate * type) * (f - 1)) / rate) / f;
    },
    args: "rate, periods, payment, [future], [type]",
    about: "What it's worth now",
  },
  NPV: {
    fn: (a, c) => {
      const rate = num(a, c);
      return flattenNumeric(argValues(a.slice(1), c)).reduce((t, v, i) => t + v / Math.pow(1 + rate, i + 1), 0);
    },
    args: "rate, cash flows…",
    about: "Net present value of cash flows",
  },
};

function truthy2(v: CellValue): boolean {
  try {
    return truthy(v);
  } catch {
    return false;
  }
}

Object.assign(FUNCTIONS, MORE_FUNCTIONS);

const ALIASES: Record<string, string> = { AVG: "AVERAGE", CEIL: "CEILING", POW: "POWER", TEXTJOIN: "JOIN", CONCATENATE: "CONCAT", "STDEV.S": "STDEV", "STDEV.P": "STDEVP", "VAR.S": "VAR", "VAR.P": "VARP", "MODE.SNGL": "MODE", "PERCENTILE.INC": "PERCENTILE", "QUARTILE.INC": "QUARTILE", "RANK.EQ": "RANK" };

function callFunction(name: string, args: AstNode[], ctx: EvalContext): CellValue {
  const f = FUNCTIONS[ALIASES[name] ?? name];
  if (!f) throw new FormulaError("#NAME", `unknown function ${name}`);
  const v = f.fn(args, ctx);
  if (typeof v === "number" && isNaN(v)) throw new FormulaError("#NUM");
  return v;
}
