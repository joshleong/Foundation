/**
 * A checklist card (2026-12-10, Josh: "pull out the information for the certification as a stack of rule cards
 * actually and checks that we can use, as a new primitive instead of a table … those are more like checklists and
 * rules than tables"). Plan card *primitive-checklist*.
 *
 * The card is a "checklist" panel: its title and where its items came from (`ChecklistDoc`). Its items are not on
 * the card: they are the board's `checklists` map, card id → `CheckItem[]`, written by the server alone (boards.ts
 * SERVER_MAPS), so who checked a line, and when, is the session's to say (apps/server checklists.ts), never a
 * socket's or a request's. Each item is a rule (a thing that must stay true) or a check (a thing to verify), with
 * where it applies and where it was read from; its state is open, pass, fail or not applicable.
 *
 * Its `rows` port carries the items as records, so the same list can still be wired into a table.
 *
 * Rules and tests on live rows (2026-12-11, Josh: "create new primitives such as rules cards and test cards based on
 * the data structures in the Airform Cert … collections of them that are connected to the PartForm database … easy to
 * understand the UL certification rules, and the tests that we are running to verify them"). A checklist takes a
 * wire into its `parts` port (a table's rows, or any list of records). Then:
 *  - a rule's `scope` says which of those rows it covers (a column and the values that put a row in it);
 *  - a test (`kind: "check"`, called a test on the card) `verifies` a rule, and its `test` is run on every row in
 *    the rule's scope: a column and what must be true of it (filled in, is, one of, matches, at least, at most);
 *  - `runChecklist` runs them, pure: how many rows each rule covers and each test passed and failed, and which.
 * A test with a `test` on wired rows takes its state from the run, not a press; a rule with tests takes theirs.
 * Nothing about a run is stored: the rows are the table's, and the run is made wherever the card is drawn.
 */

export const CHECK_KINDS = ["rule", "check"] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];
export const CHECK_STATES = ["open", "pass", "fail", "na"] as const;
export type CheckState = (typeof CHECK_STATES)[number];

/** who did something to an item, as the session said */
export interface CheckWho {
  name: string;
  /** the account id of a person; null for an agent */
  id: string | null;
  kind: "person" | "agent";
}

/** which of the wired rows a rule covers: rows whose `column` is one of `is` (case and spaces ignored) */
export interface CheckScope {
  column: string;
  is: string[];
}

export const TEST_OPS = ["present", "is", "one_of", "matches", "at_least", "at_most"] as const;
export type TestOp = (typeof TEST_OPS)[number];

/** a test run on each row in scope: the column it reads and what must be true of it */
export interface CheckTest {
  column: string;
  op: TestOp;
  /** what it compares with: a word, a list "V-0, V-1", a pattern, a number */
  value?: string;
}

/**
 * What a rule guards against (2026-12-12, Josh: "apply appropriate icons for the UL rules such as flame ratings and
 * electricity"). Each has its own line icon on the card. An item may say its own; otherwise `hazardOf` reads it off
 * the rule a test verifies, then off the item's words, so a list made before this has its icons too.
 */
export const CHECK_HAZARDS = ["fire", "shock", "heat", "refrigerant", "mechanical", "enclosure", "marking", "emc", "material", "documents"] as const;
export type CheckHazard = (typeof CHECK_HAZARDS)[number];
export const HAZARD_WORD: Record<CheckHazard, string> = {
  fire: "Flame",
  shock: "Electrical",
  heat: "Temperature",
  refrigerant: "Refrigerant",
  mechanical: "Mechanical",
  enclosure: "Enclosure",
  marking: "Marking",
  emc: "EMC",
  material: "Material",
  documents: "Documents",
};

/** the words that say a hazard, in the order they are tried: "UL 94 V-0 plastics" is flame before it is material */
const HAZARD_WORDS: Array<[CheckHazard, RegExp]> = [
  ["fire", /flam|flame|fire|ul ?94|\bv-?[012]\b|\b5va\b|\bhb\b|burn|glow.?wire|ignit|smoke/i],
  ["refrigerant", /refrigerant|\br-?32\b|\br-?290\b|\br-?454b?\b|\ba2l\b|\ba3\b|charge/i],
  ["marking", /mark|label|rating plate|nameplate|warning|instruction/i],
  ["shock", /electr|voltage|dielectric|hi-?pot|insulat|earth|ground|leakage|current|shock|wiring|cord|creepage|clearance|\bamps?\b|\bvolts?\b|\bvac\b/i],
  ["heat", /temperat|thermal|heat|°c|\brti\b|overheat|cooling/i],
  ["mechanical", /mechanic|impact|drop|vibrat|strength|sharp|guard|blade|stabilit|tip.?over|load/i],
  ["enclosure", /enclosure|\bip ?\d|ingress|housing|opening|water|moisture|rain/i],
  ["emc", /\bemc\b|\bemi\b|interference|\bfcc\b|radio/i],
  ["material", /material|resin|plastic|polymer|grade|metal|alloy|finish|coating/i],
  ["documents", /file ?no|certificat|datasheet|document|record|listing|yellow ?card|\bul file\b|report|vendor|supplier/i],
];

/** the hazard an item guards against: its own, its rule's, or read off its words; null when nothing says one */
export function hazardOf(item: CheckItem, items: readonly CheckItem[] = []): CheckHazard | null {
  if (item.hazard) return item.hazard;
  const rule = item.kind === "check" && item.verifies ? items.find((x) => x.id === item.verifies && x.kind === "rule") : undefined;
  // a test guards what its rule guards: it wears the rule's icon
  if (rule) return hazardOf(rule);
  const words = [item.clause, item.title, item.group, item.scope?.column, item.test?.column, item.test?.value, item.detail].filter(Boolean).join(" ");
  for (const [h, re] of HAZARD_WORDS) if (re.test(words)) return h;
  // a rule whose own words say nothing: what its tests read ("UL file", "Flame rating")
  if (item.kind === "rule") {
    const tests = items.filter((x) => x.kind === "check" && x.verifies === item.id);
    const theirs = tests.map((t) => [t.title, t.test?.column, t.test?.value].filter(Boolean).join(" ")).join(" ");
    for (const [h, re] of HAZARD_WORDS) if (theirs && re.test(theirs)) return h;
  }
  return null;
}

export interface CheckItem {
  id: string;
  kind: CheckKind;
  /** what it guards against (an icon on the card); absent: read off its words (`hazardOf`) */
  hazard?: CheckHazard;
  /** where in the standard it is: "UL 94 §8", "UL 60335-2-40 cl. 22.117" */
  clause?: string;
  /** the rule or the check, in a sentence */
  title: string;
  /** more words: what it means, how to verify it */
  detail?: string;
  /** what it applies to: "critical parts", "A7 outdoor unit", "every submission" */
  appliesTo?: string;
  /** a heading it is grouped under on the card ("Naming", "UL 60335-2-40") */
  group?: string;
  /** a rule: which of the wired rows it covers (absent: every row) */
  scope?: CheckScope;
  /** a test: the rule it verifies (an item id on the same card) */
  verifies?: string;
  /** a test: what it checks on each row in scope */
  test?: CheckTest;
  /**
   * a next step: what on the grid says it is done (`whenMet`). Its state is then the grid's to say, live: pass once the
   * grid has it, open until then, for whoever picks it up
   */
  when?: CheckWhen;
  /** a next step: who it is for */
  for?: StepFor;
  /** where it was read from: a page's name and address */
  source?: { label: string; url?: string };
  state: CheckState;
  /** a word on the last state change ("datasheet on file") */
  note?: string;
  /** who set the state, and when (ms); absent while it was never set */
  by?: CheckWho;
  at?: number;
  addedBy: CheckWho;
  addedAt: number;
}

/** what a checklist card says about itself (the items are the board's `checklists` map) */
export interface ChecklistDoc {
  /** where its items came from, when they came from one place: a card on the grid, a page */
  from?: { label: string; card?: string; url?: string };
  /**
   * the CAD card its rows are the parts of: a body in the model (or a group of them) is named as a row's cell in
   * `by` (a part number), so picking a rule, a test or a part lights those bodies (`partsLit`)
   */
  model?: ChecklistModel;
}
export interface ChecklistModel {
  /** a CAD file card on the same grid */
  card: string;
  /** the rows' column whose values name the model's bodies */
  by: string;
}

export const CHECKLIST_W = 440;
export const CHECKLIST_H = 600;
/** the out port that carries the items as rows */
export const CHECKLIST_PORT = "rows";
/** the in port its rules and tests read, row by row (a table's rows, a connector's list) */
export const CHECKLIST_IN = "parts";
/** a checklist drawn as rules splitting into their tests is wider */
export const CHECKLIST_FLOW_W = 900;
export const CHECKLIST_FLOW_H = 1040;
/** and wider again with its model beside it (ChecklistModel.tsx) */
export const CHECKLIST_MODEL_W = 640;
export const CHECKLIST_MAX_ITEMS = 500;

export const CHECK_STATE_WORD: Record<CheckState, string> = { open: "Open", pass: "Passes", fail: "Fails", na: "Doesn't apply" };

export function checklistCounts(items: readonly CheckItem[]): Record<CheckState, number> & { total: number; rules: number; checks: number } {
  const c = { open: 0, pass: 0, fail: 0, na: 0, total: items.length, rules: 0, checks: 0 };
  for (const i of items) {
    c[i.state]++;
    if (i.kind === "rule") c.rules++;
    else c.checks++;
  }
  return c;
}

/** the items by group, in their order; items with no group come first, under "" */
export function checklistGroups(items: readonly CheckItem[]): Array<{ group: string; items: CheckItem[] }> {
  const out = new Map<string, CheckItem[]>();
  for (const i of items) {
    const g = i.group?.trim() ?? "";
    if (!out.has(g)) out.set(g, []);
    out.get(g)!.push(i);
  }
  const groups = [...out.entries()].map(([group, items]) => ({ group, items }));
  return groups.sort((a, b) => (a.group === "" ? -1 : b.group === "" ? 1 : 0));
}

/** the items as records, for the `rows` port and for a table */
export function checklistRecords(items: readonly CheckItem[]): Array<Record<string, string>> {
  return items.map((i) => ({
    Kind: i.kind === "rule" ? "Rule" : "Test",
    Group: i.group ?? "",
    Title: i.title,
    "Applies to": i.appliesTo ?? "",
    State: CHECK_STATE_WORD[i.state],
    "Checked by": i.by?.name ?? "",
    Detail: i.detail ?? "",
    Source: i.source?.label ?? "",
  }));
}

// ---------- rules and tests on live rows ----------

export type CheckRow = Record<string, string>;

const cellText = (v: unknown): string => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

/**
 * What arrived on the `parts` port, as columns and rows: a table's rows (a header row, then rows of text), a list of
 * records, or a connector's `{ rows }`. Anything else is no rows.
 */
export function checkRowsFrom(v: unknown): { columns: string[]; rows: CheckRow[] } {
  const box = v && typeof v === "object" && !Array.isArray(v) && Array.isArray((v as { rows?: unknown }).rows) ? (v as { rows: unknown[] }).rows : v;
  if (!Array.isArray(box) || !box.length) return { columns: [], rows: [] };
  if (Array.isArray(box[0])) {
    const head = (box[0] as unknown[]).map((h, i) => cellText(h).trim() || `Column ${i + 1}`);
    const rows: CheckRow[] = [];
    for (const r of box.slice(1)) {
      if (!Array.isArray(r) || r.every((c) => cellText(c).trim() === "")) continue;
      const row: CheckRow = {};
      head.forEach((h, i) => (row[h] = cellText(r[i]).trim()));
      rows.push(row);
    }
    return { columns: head, rows };
  }
  const columns: string[] = [];
  const rows: CheckRow[] = [];
  for (const r of box) {
    if (!r || typeof r !== "object") continue;
    const row: CheckRow = {};
    for (const [k, val] of Object.entries(r as Record<string, unknown>)) {
      if (!columns.includes(k)) columns.push(k);
      row[k] = cellText(val).trim();
    }
    rows.push(row);
  }
  return { columns, rows };
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const bare = (s: string) => norm(s).replace(/[^a-z0-9]/g, "");

/** the row's cell for a column named loosely ("file no" finds "File No."), or "" */
export function cellOf(row: CheckRow, column: string): string {
  if (column in row) return row[column];
  const want = bare(column);
  for (const [k, v] of Object.entries(row)) if (bare(k) === want) return v;
  return "";
}

const BLANK = new Set(["", "-", "—", "–", "n/a", "na", "none", "tbd", "?"]);
const num = (s: string) => {
  const t = s.replace(/[^0-9.eE+-]/g, "");
  const n = Number(t);
  return t && Number.isFinite(n) ? n : null;
};
const listOf = (s = "") =>
  s
    .split(/[,;|]/)
    .map((x) => x.trim())
    .filter(Boolean);

/** whether a row is in a rule's scope */
export function inScope(row: CheckRow, scope: CheckScope | undefined): boolean {
  if (!scope) return true;
  const v = norm(cellOf(row, scope.column));
  return scope.is.some((x) => norm(x) === v);
}

/** whether a row passes a test */
export function passes(row: CheckRow, t: CheckTest): boolean {
  const v = cellOf(row, t.column);
  switch (t.op) {
    case "present":
      return !BLANK.has(norm(v));
    case "is":
      return norm(v) === norm(t.value ?? "");
    case "one_of":
      return listOf(t.value).map(norm).includes(norm(v));
    case "matches":
      try {
        return new RegExp(t.value ?? "", "i").test(v);
      } catch {
        return false;
      }
    case "at_least":
    case "at_most": {
      const a = num(v);
      const b = num(t.value ?? "");
      if (a === null || b === null) return false;
      return t.op === "at_least" ? a >= b : a <= b;
    }
  }
}

/** a test in words: "File no. is filled in", "Flame rating is one of V-0, V-1" */
export function testWords(t: CheckTest): string {
  const c = t.column;
  switch (t.op) {
    case "present":
      return `${c} is filled in`;
    case "is":
      return `${c} is ${t.value ?? ""}`;
    case "one_of":
      return `${c} is one of ${listOf(t.value).join(", ")}`;
    case "matches":
      return `${c} matches ${t.value ?? ""}`;
    case "at_least":
      return `${c} is at least ${t.value ?? ""}`;
    case "at_most":
      return `${c} is at most ${t.value ?? ""}`;
  }
}

/** a scope in words: "Critical is Yes", "Project is A7 or S1" */
export function scopeWords(s: CheckScope): string {
  const is = s.is.length > 1 ? `${s.is.slice(0, -1).join(", ")} or ${s.is[s.is.length - 1]}` : (s.is[0] ?? "");
  return `${s.column} is ${is}`;
}

/** a row's name for the card and a lane's words: its first two cells that say something */
export function rowLabel(row: CheckRow, columns: readonly string[]): string {
  const said = columns.map((c) => row[c] ?? "").filter((v) => v && !BLANK.has(norm(v)));
  return said.slice(0, 2).join(" · ") || "a row";
}

export interface TestRun {
  /** rows the test was run on (its rule's scope) */
  checked: number;
  pass: number;
  fail: number;
  /** the rows that failed (the first 50), with what they had in the column */
  failing: Array<{ label: string; value: string; row: CheckRow }>;
}
export interface ChecklistRun {
  columns: string[];
  /** the rows that arrived */
  total: number;
  /** each rule's rows: the ones its scope covers */
  rules: Map<string, CheckRow[]>;
  tests: Map<string, TestRun>;
  /** each item's state now: a test with a `test` from its run, a rule with such tests from theirs, the rest as pressed */
  state: Map<string, CheckState>;
  /** the items whose state came from the rows */
  live: Set<string>;
}

/** the tests that verify each rule, in order; and the tests that verify none */
export function testsByRule(items: readonly CheckItem[]): { byRule: Map<string, CheckItem[]>; loose: CheckItem[] } {
  const rules = new Set(items.filter((i) => i.kind === "rule").map((i) => i.id));
  const byRule = new Map<string, CheckItem[]>();
  const loose: CheckItem[] = [];
  for (const i of items) {
    if (i.kind !== "check") continue;
    if (i.verifies && rules.has(i.verifies)) {
      if (!byRule.has(i.verifies)) byRule.set(i.verifies, []);
      byRule.get(i.verifies)!.push(i);
    } else loose.push(i);
  }
  return { byRule, loose };
}

/** run every rule and test on the rows that arrived (nothing wired: every state is as pressed) */
export function runChecklist(items: readonly CheckItem[], arrived: { columns: string[]; rows: CheckRow[] } | null, grid?: GridFacts): ChecklistRun {
  const run: ChecklistRun = { columns: arrived?.columns ?? [], total: arrived?.rows.length ?? 0, rules: new Map(), tests: new Map(), state: new Map(), live: new Set() };
  for (const i of items) run.state.set(i.id, i.state);
  // a next step is done when the grid has what it waits for
  if (grid)
    for (const i of items)
      if (i.when) {
        run.state.set(i.id, whenMet(i.when, grid) ? "pass" : "open");
        run.live.add(i.id);
      }
  if (!arrived) return run;
  for (const r of items) if (r.kind === "rule") run.rules.set(r.id, arrived.rows.filter((row) => inScope(row, r.scope)));
  for (const t of items) {
    if (t.kind !== "check" || !t.test) continue;
    const rows = (t.verifies && run.rules.get(t.verifies)) || arrived.rows;
    const tr: TestRun = { checked: rows.length, pass: 0, fail: 0, failing: [] };
    for (const row of rows) {
      if (passes(row, t.test)) tr.pass++;
      else {
        tr.fail++;
        if (tr.failing.length < 50) tr.failing.push({ label: rowLabel(row, arrived.columns), value: cellOf(row, t.test.column), row });
      }
    }
    run.tests.set(t.id, tr);
    run.state.set(t.id, !tr.checked ? "na" : tr.fail ? "fail" : "pass");
    run.live.add(t.id);
  }
  for (const [ruleId, tests] of testsByRule(items).byRule) {
    if (!tests.some((t) => run.live.has(t.id))) continue;
    const states = tests.map((t) => run.state.get(t.id) ?? t.state);
    run.live.add(ruleId);
    run.state.set(ruleId, states.includes("fail") ? "fail" : states.includes("open") ? "open" : states.every((s) => s === "na") ? "na" : "pass");
  }
  return run;
}

// ---------- the parts in the model ----------

/** how a part stands under what is picked: failing, passing, or with nothing that reads it yet */
export type PartTone = "pass" | "fail" | "open";
/** what is picked on a checklist to light its parts: a rule or test, one part (its key), a hazard's rules, or nothing (every part) */
export type CheckFocus = { item: string } | { part: string } | { hazard: CheckHazard } | null;
export interface LitPart {
  /** the row's cell in the model's column, as written ("05502-10074") */
  name: string;
  /** the row in words ("05502-10074 · Compressor") */
  label: string;
  tone: PartTone;
  /** what it fails, with what it had: "Flame rating: HB" */
  fails: string[];
}

/** a part's key as a model names it: "PF-1002", "pf 1002" and "PF1002" are one part (a body named "PF-1002_3" too) */
export const partKey = (s: string) => bare(s);

const WORST: Record<PartTone, number> = { pass: 0, open: 1, fail: 2 };

/**
 * The parts a pick lights, by `partKey`: a test's rows (pass or fail on it), a rule's rows (fail where any of its tests
 * fails on that row, pass where every test that reads rows passes, open where none does), one part (as it stands on
 * every rule that covers it), and with nothing picked every part some rule covers, at its worst. A row with no cell in
 * `by` is no part. Pure: the model's bodies are matched to the keys where it is drawn.
 */
export function partsLit(items: readonly CheckItem[], run: ChecklistRun, arrived: { columns: string[]; rows: CheckRow[] } | null, by: string, focus: CheckFocus): Map<string, LitPart> {
  const out = new Map<string, LitPart>();
  if (!arrived) return out;
  const { byRule } = testsByRule(items);
  const add = (row: CheckRow, tone: PartTone, fails: string[]) => {
    const name = cellOf(row, by);
    if (BLANK.has(norm(name))) return;
    const key = partKey(name);
    const had = out.get(key);
    if (!had) out.set(key, { name, label: rowLabel(row, arrived.columns), tone, fails: [...fails] });
    else {
      if (WORST[tone] > WORST[had.tone]) had.tone = tone;
      for (const f of fails) if (!had.fails.includes(f)) had.fails.push(f);
    }
  };
  const failsOf = (row: CheckRow, tests: readonly CheckItem[]) => tests.filter((t) => t.test && !passes(row, t.test)).map((t) => `${t.test!.column}: ${cellOf(row, t.test!.column) || "empty"}`);
  const onRule = (r: CheckItem) => {
    const tests = (byRule.get(r.id) ?? []).filter((t) => t.test);
    for (const row of run.rules.get(r.id) ?? []) {
      const fails = failsOf(row, tests);
      add(row, fails.length ? "fail" : tests.length ? "pass" : "open", fails);
    }
  };
  const picked = focus && "item" in focus ? items.find((i) => i.id === focus.item) : undefined;
  if (focus && "hazard" in focus) for (const r of items) r.kind === "rule" && hazardOf(r, items) === focus.hazard && onRule(r);
  else if (picked?.kind === "rule") onRule(picked);
  else if (picked) {
    const rows = (picked.verifies && run.rules.get(picked.verifies)) || arrived.rows;
    for (const row of rows) {
      const fails = picked.test ? failsOf(row, [picked]) : [];
      add(row, !picked.test ? "open" : fails.length ? "fail" : "pass", fails);
    }
  } else {
    for (const r of items) if (r.kind === "rule") onRule(r);
    if (focus && "part" in focus) for (const k of [...out.keys()]) if (k !== partKey(focus.part)) out.delete(k);
  }
  return out;
}

/**
 * What several checklists that name one model say of its parts together, by `partKey`: a part at the worst any of them
 * puts it, with everything it fails.
 */
export function modelRules(lists: ReadonlyArray<{ items: readonly CheckItem[]; arrived: { columns: string[]; rows: CheckRow[] } | null; by: string }>): Map<string, LitPart> {
  const out = new Map<string, LitPart>();
  for (const l of lists)
    for (const [key, p] of partsLit(l.items, runChecklist(l.items, l.arrived), l.arrived, l.by, null)) {
      const had = out.get(key);
      if (!had) out.set(key, p);
      else out.set(key, { ...had, tone: WORST[p.tone] > WORST[had.tone] ? p.tone : had.tone, fails: [...new Set([...had.fails, ...p.fails])] });
    }
  return out;
}

/**
 * The part keys a body in the model can stand for: its own name and the names of the groups it sits in, each also
 * without the tail a glTF writer adds to make repeated names unique ("05501-10386_2", "PF-1002.001"). Nearest first.
 */
export function bodyKeys(names: readonly string[]): string[] {
  const out: string[] = [];
  for (const n of names) for (const k of [partKey(n), partKey(n.trim().replace(/[_.]\d{1,3}$/, ""))]) if (k && !out.includes(k)) out.push(k);
  return out;
}

// ---------- next steps the grid answers ----------

export const STEP_FOR = ["person", "agent", "anyone"] as const;
export type StepFor = (typeof STEP_FOR)[number];
export const STEP_FOR_WORD: Record<StepFor, string> = { person: "For a person", agent: "For an agent", anyone: "For anyone" };

export const WHEN_HAS = ["cad", "table", "checklist", "card"] as const;
/**
 * What on the grid says a step is done: a card of a kind (a CAD model, a table, a checklist, any card), its name
 * containing `name` (any case), a table with a column `column` (filled in on every row: `filled`; blank on every row:
 * `empty`), a checklist that shows its parts in a model (`model`: any, or one whose name contains it) or reads a
 * table's rows (`rows`).
 */
export interface CheckWhen {
  has: (typeof WHEN_HAS)[number];
  name?: string;
  column?: string;
  filled?: boolean;
  empty?: boolean;
  model?: boolean | string;
  rows?: boolean;
}

/** what a step can be answered from: each card on the grid, as much as a step asks about */
export interface GridFact {
  kind: "cad" | "table" | "checklist" | "other";
  name: string;
  /** a table's header, and its columns filled in on every row and blank on every row */
  columns?: string[];
  filled?: string[];
  empty?: string[];
  /** a checklist names its model (and that model card's name) / reads a table's rows */
  model?: boolean;
  modelName?: string;
  rows?: boolean;
}

/** a table as a step reads it: its header, and which columns every row fills in or leaves blank */
export function tableFact(name: string, box: unknown): GridFact {
  const { columns, rows } = checkRowsFrom(box);
  const every = (c: string, blank: boolean) => rows.length > 0 && rows.every((r) => BLANK.has(norm(r[c] ?? "")) === blank);
  return { kind: "table", name, columns, filled: columns.filter((c) => every(c, false)), empty: columns.filter((c) => every(c, true)) };
}
export type GridFacts = readonly GridFact[];

/** whether the grid has what a step waits for */
export function whenMet(w: CheckWhen, grid: GridFacts): boolean {
  const named = (f: GridFact) => !w.name || norm(f.name).includes(norm(w.name));
  return grid.some(
    (f) =>
      (w.has === "card" || f.kind === w.has) &&
      named(f) &&
      (!w.column || (f.columns ?? []).some((c) => bare(c) === bare(w.column!))) &&
      (!w.column || !w.filled || (f.filled ?? []).some((c) => bare(c) === bare(w.column!))) &&
      (!w.column || !w.empty || (f.empty ?? []).some((c) => bare(c) === bare(w.column!))) &&
      (!w.model || (f.model === true && (typeof w.model !== "string" || norm(f.modelName ?? "").includes(norm(w.model))))) &&
      (!w.rows || f.rows === true),
  );
}

/** what a step waits for, in words: "a CAD model on this grid named “ODU”" */
export function whenWords(w: CheckWhen): string {
  const what = { cad: "a CAD model", table: "a table", checklist: "a checklist", card: "a card" }[w.has];
  const bits = [what + " on this grid"];
  if (w.name) bits.push(`named “${w.name}”`);
  if (w.column) bits.push(w.filled ? `with “${w.column}” filled in on every row` : w.empty ? `with “${w.column}” blank on every row` : `with a column “${w.column}”`);
  if (w.model) bits.push(typeof w.model === "string" ? `that shows its parts in a model named “${w.model}”` : "that shows its parts in a model");
  if (w.rows) bits.push("reading a table's rows");
  return bits.join(" ");
}
