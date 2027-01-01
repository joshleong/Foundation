/**
 * The panel that opens beside the full-size sheet, closed until asked for (2026-12-31, Josh: "the formula panel doesn't
 * make sense, should we have one that can be opened up"). Four pages: the functions, each with what it does; the names a
 * formula can use; what the cell and the table read and feed; and the conditional formatting rules.
 */
import { useMemo, useState } from "react";
import { CELL_TEST_WORDS, CELL_TONES, isMarkRule, MARK_RULE_WORDS, MARK_RULES, readMarks, type CellMark, type CellTestOp, type CellTone, type MarkRuleOp } from "@foundation/protocol";
import { openContextMenu } from "../components/ContextMenu";
import { channelsOf } from "../components/ChannelNubs";
import { FUNCTIONS } from "../engine/formula";
import { workbook, type Precedent } from "../engine/workbook";
import { TONE_NAMES } from "../lib/cellLook";
import { hasHeaderRow, requestSnap, setTableMarks, type AppState, type TableMeta } from "../state/store";
import { setUi } from "../state/ui";
import { a1, bracketName, FUNCTION_KINDS, quoteName, rangeA1, type Pos, type Range } from "./sheetOps";
import { readPlace } from "./sheetRefs";
import "../components/table-rules.css";

export type PanelTab = "functions" | "names" | "flow" | "rules";
const TABS: Array<[PanelTab, string]> = [["functions", "Functions"], ["names", "Names"], ["flow", "Reads"], ["rules", "Rules"]];

const nameOfAny = (st: AppState, id: string) => (st.tables[id] ?? st.maps[id] ?? st.notes[id] ?? st.panels[id] ?? st.media[id] ?? st.sections[id])?.name ?? "something that's gone";

export function SheetPanel({ tab, setTab, board, table, st, version, canWrite, at, sel, whole, precedents, go, insert, close }: {
  tab: PanelTab;
  setTab(t: PanelTab | null): void;
  board: string;
  table: TableMeta;
  st: AppState;
  version: number;
  canWrite: boolean;
  at: Pos;
  sel: Range;
  /** whole columns are picked: a new rule covers them however long they grow */
  whole: boolean;
  precedents: Precedent[];
  go(p: Precedent): void;
  insert(ref: string): void;
  close(): void;
}) {
  return (
    <aside className="sheet-side" aria-label="Beside the sheet" onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), e.preventDefault(), setTab(null))} data-own-esc data-sheet-panel={tab}>
      <div className="sheet-side-head" role="tablist" aria-label="What the panel shows">
        {TABS.filter(([t]) => canWrite || t === "flow").map(([t, label]) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className="sheet-side-tab" onClick={() => setTab(t)} data-sheet-panel-tab={t}>
            {label}
          </button>
        ))}
        <button type="button" className="rich-btn sheet-side-close" aria-label="Close the panel" data-tip="Close the panel" onClick={() => setTab(null)} data-sheet-panel-close>
          ✕
        </button>
      </div>
      <div className="sheet-side-body" role="tabpanel">
        {tab === "functions" && <Functions insert={insert} />}
        {tab === "names" && <Names table={table} st={st} version={version} insert={insert} />}
        {tab === "flow" && <Flow board={board} table={table} st={st} at={at} precedents={precedents} go={go} close={close} />}
        {tab === "rules" && <Rules table={table} sel={sel} whole={whole} />}
      </div>
    </aside>
  );
}

function Functions({ insert }: { insert(ref: string): void }) {
  const [find, setFind] = useState("");
  const want = find.trim().toLowerCase();
  const kinds = FUNCTION_KINDS.map((k) => ({ ...k, names: k.names.filter((n) => !want || n.toLowerCase().includes(want) || FUNCTIONS[n].about.toLowerCase().includes(want)) })).filter((k) => k.names.length);
  return (
    <>
      <input className="sheet-find" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()} placeholder="Find a function, or what it does" aria-label="Find a function" spellCheck={false} />
      {kinds.map((k) => (
        <section key={k.label} className="sheet-side-part">
          <h3 className="sheet-side-title">{k.label}</h3>
          {k.names.map((n) => (
            <button key={n} type="button" className="sheet-function" onPointerDown={(e) => e.preventDefault()} onClick={() => insert(`${n}(`)} data-sheet-function={n}>
              <span>
                <b>{n}</b>({FUNCTIONS[n].args})
              </span>
              <i>{FUNCTIONS[n].about}</i>
            </button>
          ))}
        </section>
      ))}
      {!kinds.length && <p className="sheet-none">No function does “{find.trim()}”</p>}
    </>
  );
}

type Name = { label: string; ref: string };
function Names({ table, st, version, insert }: { table: TableMeta; st: AppState; version: number; insert(ref: string): void }) {
  const [find, setFind] = useState("");
  const id = table.id;
  const groups = useMemo(() => {
    const want = find.trim().toLowerCase();
    const heads = (t: TableMeta, most: number) => {
      const out: string[] = [];
      for (let c = 0; c < t.cols && out.length < most; c++) {
        const h = workbook.getCell(t.id, c, 0);
        if (h && typeof h.value === "string" && h.value.trim() && !h.raw.startsWith("=")) out.push(h.value);
      }
      return out;
    };
    const tables: Name[] = [];
    for (const t of Object.values(st.tables)) {
      if (t.id === id) continue;
      const hs = heads(t, 8);
      if (!hs.length) tables.push({ label: t.name, ref: `${quoteName(t.name)}!A1` });
      for (const h of hs) tables.push({ label: `${t.name} · ${h}`, ref: `${quoteName(t.name)}!${bracketName(h)}` });
    }
    const cards: Name[] = [];
    for (const n of Object.values(st.notes)) if (n.name) cards.push({ label: `${n.name} · text`, ref: `${quoteName(n.name)}!text` });
    for (const p of Object.values(st.panels)) for (const port of p.ports) cards.push({ label: `${p.name} · ${port.name}`, ref: `${quoteName(p.name)}!${bracketName(port.name)}` });
    const all: Array<[string, Name[]]> = [
      ["Columns here", heads(table, table.cols).map((h) => ({ label: h, ref: `[${h.replace(/[[\]]/g, "")}]` }))],
      ["Other tables", tables],
      ["Notes and cards", cards],
      ["Sections", Object.values(st.sections).map((s) => ({ label: `${s.name} · cards`, ref: `${quoteName(s.name)}!cards` }))],
    ];
    return all.map(([label, list]) => [label, list.filter((x) => !want || x.label.toLowerCase().includes(want)).slice(0, 40)] as const).filter(([, list]) => list.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [find, id, version, table, st.tables, st.notes, st.panels, st.sections]);
  return (
    <>
      <input className="sheet-find" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()} placeholder="Find a column, a table, a card" spellCheck={false} aria-label="Find a name" />
      {groups.map(([label, list]) => (
        <section key={label} className="sheet-side-part">
          <h3 className="sheet-side-title">{label}</h3>
          <div className="sheet-names">
            {list.map((x) => (
              <button key={x.ref} type="button" className="sheet-chip" onPointerDown={(e) => e.preventDefault()} onClick={() => insert(x.ref)} data-tip={`Writes ${x.ref}`} data-sheet-name={x.ref}>
                {x.label}
              </button>
            ))}
          </div>
        </section>
      ))}
      {!groups.length && <p className="sheet-none">Nothing here is called that</p>}
    </>
  );
}

const HOW = { formula: "by formula", map: "as pins on a map", chart: "as a chart", wire: "by wire" } as const;

function Flow({ board, table, st, at, precedents, go, close }: { board: string; table: TableMeta; st: AppState; at: Pos; precedents: Precedent[]; go(p: Precedent): void; close(): void }) {
  const active = workbook.getCell(table.id, at.c, at.r);
  const channels = channelsOf(table.id);
  const here = (p: Precedent) => p.kind === "cells" && p.tableId === table.id;
  const say = (p: Precedent) => (p.kind === "cells" ? `${here(p) ? "" : `${nameOfAny(st, p.tableId)}!`}${rangeA1(p)}` : `${nameOfAny(st, p.id)} · ${p.path.join(".")}`);
  const list = (items: ReturnType<typeof channelsOf>["in"]) =>
    items.length ? (
      <ul className="sheet-list">
        {items.map((c, i) => {
          const isTable = !!st.tables[c.other];
          return (
            <li key={`${c.other}:${c.how}:${i}`}>
              <button type="button" className={`sheet-chip is-${c.how}`} onClick={() => (isTable ? setUi({ tableOpen: { board, table: c.other } }) : (close(), requestSnap(st.sections[c.other] ? { kind: "section", id: c.other } : { kind: "object", id: c.other })))} data-tip={isTable ? "Open that table" : "Show it on the grid"}>
                {nameOfAny(st, c.other)}
                <i>{c.label ? `${HOW[c.how]} · ${c.label}` : HOW[c.how]}</i>
              </button>
            </li>
          );
        })}
      </ul>
    ) : (
      <p className="sheet-none">Nothing</p>
    );
  return (
    <>
      <section className="sheet-side-part">
        <h3 className="sheet-side-title">{a1(at.c, at.r)} reads</h3>
        {precedents.length ? (
          <ul className="sheet-list">
            {[...precedents].sort((a, b) => Number(here(b)) - Number(here(a))).map((p, i) => (
              <li key={i}>
                <button type="button" className="sheet-chip is-reads" onClick={() => go(p)} data-tip={here(p) ? "Select what it reads" : p.kind === "cells" ? "Open that table" : "Show it on the grid"}>
                  {say(p)}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sheet-none">{active?.raw.startsWith("=") ? "No other cell" : "Nothing: it holds no formula"}</p>
        )}
      </section>
      <section className="sheet-side-part">
        <h3 className="sheet-side-title">This table reads</h3>
        {list(channels.in)}
      </section>
      <section className="sheet-side-part">
        <h3 className="sheet-side-title">This table feeds</h3>
        {list(channels.out)}
      </section>
    </>
  );
}

const TESTS: CellTestOp[] = ["gt", "lt", "between", "is", "isNot", "contains", "without", "starts", "ends", "filled", "empty", "ticked"];
const wordsOf = (o: CellTestOp | MarkRuleOp) => (isRule(o) ? MARK_RULE_WORDS[o] : CELL_TEST_WORDS[o]);
const isRule = (op: string): op is MarkRuleOp => (MARK_RULES as readonly string[]).includes(op);

function Rules({ table, sel, whole }: { table: TableMeta; sel: Range; whole: boolean }) {
  const marks = readMarks(table.marks);
  /** which rule is being changed: its place in the list, or "new" */
  const [edit, setEdit] = useState<number | "new" | null>(marks.length ? null : "new");
  const save = (next: CellMark[]) => setTableMarks(table.id, next);
  const move = (i: number, by: number) => {
    const next = [...marks];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    save(next);
  };
  return (
    <>
      <p className="sheet-none">A rule colours the cells it is true for. Where two are, the higher one shows.</p>
      {marks.length > 0 && (
        <ul className="sheet-rules" aria-label="This table's rules">
          {marks.map((m, i) =>
            edit === i ? (
              <li key={i}>
                <RuleForm table={table} from={m} at={rangeOfMark(m, table)} whole={m.r0 === undefined} onSave={(next) => (save(marks.map((x, j) => (j === i ? next : x))), setEdit(null))} onCancel={() => setEdit(null)} />
              </li>
            ) : (
              <li key={i} className="sheet-rule" data-sheet-rule>
                <button type="button" className="sheet-rule-open" onClick={() => setEdit(i)} data-tip="Change this rule">
                  <span className="table-rules-swatch" data-tone={m.tone} aria-hidden />
                  <span>
                    <b>{sayRule(m)}</b>
                    <i>{placeOfMark(m, table)}</i>
                  </span>
                </button>
                <button type="button" className="rich-btn" aria-label="Higher" data-tip="Higher" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button type="button" className="rich-btn" aria-label="Lower" data-tip="Lower" disabled={i === marks.length - 1} onClick={() => move(i, 1)}>↓</button>
                <button type="button" className="rich-btn" aria-label="Take this rule off" data-tip="Take this rule off" onClick={() => save(marks.filter((_, j) => j !== i))} data-sheet-rule-off>✕</button>
              </li>
            ),
          )}
        </ul>
      )}
      {edit === "new" ? (
        <RuleForm key={rangeA1(sel)} table={table} at={sel} whole={whole} onSave={(next) => (save([...marks, next]), setEdit(null))} onCancel={marks.length ? () => setEdit(null) : undefined} />
      ) : (
        <button type="button" className="f-pill" onClick={() => setEdit("new")} data-sheet-rule-new>
          Add a rule
        </button>
      )}
    </>
  );
}

const rangeOfMark = (m: CellMark, t: TableMeta): Range => ({ c0: m.col, c1: m.to ?? m.col, r0: m.r0 ?? (hasHeaderRow(t) ? 1 : 0), r1: m.r1 ?? t.rows - 1 });
const colsA1 = (c0: number, c1: number) => `${a1(c0, 0).slice(0, -1)}:${a1(c1, 0).slice(0, -1)}`;
const placeOfMark = (m: CellMark, t: TableMeta) => (m.r0 === undefined ? `Columns ${colsA1(m.col, m.to ?? m.col)}`.replace(/^Columns (\w+):\1$/, "Column $1") : rangeA1(rangeOfMark(m, t)));
const sayRule = (m: CellMark) => {
  const w = isMarkRule(m.test) ? MARK_RULE_WORDS[m.test.op] : CELL_TEST_WORDS[m.test.op];
  const upto = !isMarkRule(m.test) && m.test.op === "between" ? ` and ${m.test.upto ?? ""}` : "";
  return `${w.label}${w.needs ? ` ${m.test.value ?? ""}` : ""}${upto}`;
};

function RuleForm({ table, from, at, whole, onSave, onCancel }: { table: TableMeta; from?: CellMark; at: Range; whole: boolean; onSave(m: CellMark): void; onCancel?(): void }) {
  // one cell picked means its column: a rule is seldom about one cell
  const start = whole || (!from && at.c0 === at.c1 && at.r0 === at.r1) ? colsA1(at.c0, at.c1) : rangeA1(at);
  const [place, setPlace] = useState(start);
  const [op, setOp] = useState<CellTestOp | MarkRuleOp>(from?.test.op ?? "gt");
  const [value, setValue] = useState(from?.test.value ?? "");
  const [upto, setUpto] = useState(from && !isMarkRule(from.test) ? (from.test.upto ?? "") : "");
  const [tone, setTone] = useState<CellTone>(from?.tone ?? "good");
  const columns = /^\s*\$?[a-z]{1,3}\s*(:\s*\$?[a-z]{1,3}\s*)?$/i.test(place);
  const g = readPlace(columns && !place.includes(":") ? `${place.trim()}:${place.trim()}` : place, table);
  const needs = (isRule(op) ? MARK_RULE_WORDS[op] : CELL_TEST_WORDS[op]).needs;
  const counts = op === "top" || op === "bottom";
  const ok = !!g && (!needs || (value.trim() !== "" && (!counts || Number(value) >= 1))) && (op !== "between" || upto.trim() !== "");
  const save = () => {
    if (!ok || !g) return;
    const test = isRule(op) ? { op, ...(needs ? { value: value.trim() } : {}) } : { op, ...(needs ? { value: value.trim() } : {}), ...(op === "between" ? { upto: upto.trim() } : {}) };
    onSave({ col: g.c0, ...(g.c1 > g.c0 ? { to: g.c1 } : {}), ...(columns ? {} : { r0: g.r0, r1: g.r1 }), test, tone } as CellMark);
  };
  const choose = (next: CellTestOp | MarkRuleOp) => {
    setOp(next);
    if ((next === "top" || next === "bottom") && !(Number(value) >= 1)) setValue("10");
  };
  const pickOp = (el: HTMLElement) => {
    const b = el.getBoundingClientRect();
    const line = (o: CellTestOp | MarkRuleOp) => ({ icon: o === op ? "✓" : "", label: wordsOf(o).label, action: () => choose(o) });
    openContextMenu(b.left, b.bottom + 4, [...TESTS.map(line), { divider: true }, ...MARK_RULES.map(line)]);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") save();
    if (e.key !== "Escape") e.stopPropagation();
  };
  return (
    <div className="sheet-rule-form" data-sheet-rule-form>
      <label>
        Cells
        <input className="sheet-find" value={place} onChange={(e) => setPlace(e.target.value)} onKeyDown={keys} spellCheck={false} aria-invalid={!g} data-sheet-rule-place />
      </label>
      <div className="sheet-rule-field">
        <span id="sheet-rule-op">When the cell is</span>
        <button type="button" className="sheet-find sheet-rule-op" aria-haspopup="menu" aria-labelledby="sheet-rule-op sheet-rule-op-now" onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()} onClick={(e) => pickOp(e.currentTarget)} data-sheet-rule-op={op}>
          <span id="sheet-rule-op-now">{wordsOf(op).label}</span>
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M2 3.5 5 6.5 8 3.5" />
          </svg>
        </button>
      </div>
      {needs && (
        <label>
          {counts ? "How many" : op === "between" ? "From" : "Compared with"}
          <input className="sheet-find" value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={keys} spellCheck={false} data-sheet-rule-value />
        </label>
      )}
      {op === "between" && (
        <label>
          Up to
          <input className="sheet-find" value={upto} onChange={(e) => setUpto(e.target.value)} onKeyDown={keys} spellCheck={false} data-sheet-rule-upto />
        </label>
      )}
      <div className="table-rules-tones" role="radiogroup" aria-label="Its colour">
        {CELL_TONES.map((t) => (
          <button key={t} type="button" role="radio" aria-checked={tone === t} aria-label={TONE_NAMES[t]} data-tip={TONE_NAMES[t]} className="table-rules-tone" data-tone={t} onClick={() => setTone(t)} />
        ))}
      </div>
      <div className="sheet-rule-acts">
        {onCancel && (
          <button type="button" className="f-pill is-quiet" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="button" className="f-pill" disabled={!ok} onClick={save} data-sheet-rule-save>
          {from ? "Save" : "Add this rule"}
        </button>
      </div>
    </div>
  );
}
