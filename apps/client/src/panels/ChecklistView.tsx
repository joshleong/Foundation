/**
 * A checklist card (2026-12-10; protocol checklists.ts, server checklists.ts): rules and checks as a stack of cards.
 * Josh: certification is "more like checklists and rules than tables", and a table's columns couldn't be widened
 * enough to read a rule.
 *
 * Each item is a small card of its own, read top to bottom: RULE or CHECK, the sentence whole (never cut), what it
 * applies to, its source page. Its state is its left edge's tone (open the line, passes ok, fails bad, doesn't apply
 * dim) and four presses: Passes · Fails · N/A, and Open again. Who set it and when, under it. Items sit under their
 * group (a standard, a programme). The head counts them and filters them (All, Open, Fails, Rules, Checks), and says
 * where they came from. A viewer sees the same without presses. Writes go through the server's tools, which say
 * who did them (the session); the items are the board's `checklists` map.
 */

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  hazardOf,
  boardMaps,
  cellOf,
  CHECK_STATE_WORD,
  CHECKLIST_IN,
  checklistCounts,
  checklistGroups,
  checkRowsFrom,
  runChecklist,
  uid,
  type CheckItem,
  type CheckKind,
  type CheckRow,
  type CheckState,
  type ChecklistDoc,
  type CheckFocus,
  type GridFact,
  STEP_FOR_WORD,
  TABLE_PORT,
  whenWords,
  tableFact,
} from "@foundation/protocol";
import { getState, sourceValueOf, subscribe, type PanelMeta } from "../state/store";
import { workbook } from "../engine/workbook";
import { ChecklistFlow, type FlowSource } from "./ChecklistFlow";
import { ChecklistModel } from "./ChecklistModel";
import { fileOf } from "./fileCard";
import { useTableRowPick } from "../state/tablePick";
import type { Model } from "../cad/model";
import { HazardIcon } from "./HazardIcon";
import "./checklist-flow.css";
import { useActiveBoard } from "../shell/Presence";
import { toast, useUi } from "../state/ui";
import { api } from "../lib/api";
import { openExternal } from "../utils/media";
import "./checklist.css";

const NONE: CheckItem[] = [];

function useChecklistItems(id: string): CheckItem[] {
  const board = useActiveBoard();
  const sub = useCallback(
    (fn: () => void) => {
      if (!board) return () => {};
      const m = boardMaps(board.doc).checklists;
      const on = (e: { keysChanged: Set<string> }) => e.keysChanged.has(id) && fn();
      m.observe(on);
      return () => m.unobserve(on);
    },
    [board, id],
  );
  return useSyncExternalStore(sub, () => (board ? (boardMaps(board.doc).checklists.get(id) ?? NONE) : NONE));
}

/** the wire into a checklist's `parts` port, as "panel|port", or "" */
function partsEnd(id: string): string {
  for (const l of Object.values(getState().links)) if (l.to.panel === id && l.to.port === CHECKLIST_IN) return `${l.from.panel}|${l.from.port}`;
  return "";
}

/** the rows on a checklist's `parts` wire, live: they follow the table's cells or the card's output as they change */
function useArrived(id: string): { arrived: { columns: string[]; rows: CheckRow[] } | null; source: FlowSource | null; end: { panel: string; port: string } | null } {
  const end = useSyncExternalStore(subscribe, () => partsEnd(id));
  const [fromPanel, fromPort] = end.split("|");
  // a card's output is a value of its own: the same object until it changes
  const output = useSyncExternalStore(subscribe, () => (fromPanel ? getState().panels[fromPanel]?.outputs?.[fromPort] : undefined));
  const [tick, setTick] = useState(0);
  useEffect(() => (fromPanel ? workbook.subscribeAll((t) => (!t || t === fromPanel) && setTick((n) => n + 1)) : undefined), [fromPanel]);
  return useMemo(() => {
    if (!fromPanel) return { arrived: null, source: null, end: null };
    const st = getState();
    const table = st.tables[fromPanel];
    const name = table?.name ?? st.panels[fromPanel]?.name ?? "the rows";
    const feeder = table && Object.values(st.links).find((l) => l.to.panel === fromPanel);
    const how = feeder ? `live from ${st.panels[feeder.from.panel]?.name ?? "a card"}` : table?.copiedFrom ? `copied from ${table.copiedFrom.label}` : table ? "a table on this grid" : "live";
    return { arrived: checkRowsFrom(sourceValueOf({ panel: fromPanel, port: fromPort })), source: { name, how }, end: { panel: fromPanel, port: fromPort } };
  }, [fromPanel, fromPort, output, tick]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * What is on the grid, as much as a next step asks about (protocol `whenMet`), live: a CAD card, a table and its
 * header, a checklist and whether it shows a model or reads rows. Read only while the card has a step.
 */
function gridFactsNow(): GridFact[] {
  const st = getState();
  const fed = new Set(Object.values(st.links).filter((l) => l.to.port === CHECKLIST_IN).map((l) => l.to.panel));
  const out: GridFact[] = [];
  for (const t of Object.values(st.tables)) {
    out.push(tableFact(t.name ?? "", sourceValueOf({ panel: t.id, port: TABLE_PORT })));
  }
  for (const p of Object.values(st.panels)) {
    if (p.panel === "checklist") {
      const shown = p.checks?.model && st.panels[p.checks.model.card];
      out.push({ kind: "checklist", name: p.name, model: Boolean(shown), modelName: shown ? shown.name : undefined, rows: fed.has(p.id) });
    }
    else if (p.panel === "file" && CAD_MODEL.test(fileOf(p).name)) out.push({ kind: "cad", name: p.name });
    else out.push({ kind: "other", name: p.name });
  }
  for (const n of Object.values(st.notes)) out.push({ kind: "other", name: (n as { name?: string }).name ?? "" });
  return out;
}
const CAD_MODEL = /\.(step|stp|iges|igs|stl|obj|glb|3mf)$/i;
const NO_FACTS: GridFact[] = [];

function useGridFacts(on: boolean): GridFact[] {
  const [tick, setTick] = useState(0);
  useEffect(() => (on ? workbook.subscribeAll(() => setTick((n) => n + 1)) : undefined), [on]);
  const sig = useSyncExternalStore(subscribe, () => (on ? JSON.stringify(gridFactsNow()) : ""));
  return useMemo(() => (sig ? (JSON.parse(sig) as GridFact[]) : NO_FACTS), [sig, tick]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** a checklist card on the grid: the server's items, the rows on its `parts` wire, and the person's presses */
export function ChecklistBody({ panel }: { panel: PanelMeta }) {
  const items = useChecklistItems(panel.id);
  const { arrived, source, end } = useArrived(panel.id);
  const grid = useGridFacts(items.some((i) => i.when));
  const model = panel.checks?.model;
  // a row picked in the parts table picks its part in the model
  const pickedRow = useTableRowPick(model && end && getState().tables[end.panel] ? end.panel : null);
  const pickedPart = useMemo(() => {
    if (!model || !end || pickedRow === null || pickedRow < 1) return null;
    const box = sourceValueOf(end);
    if (!Array.isArray(box) || !Array.isArray(box[0]) || !Array.isArray(box[pickedRow])) return null;
    const row: CheckRow = {};
    (box[0] as unknown[]).forEach((h, i) => (row[String(h ?? "").trim()] = String((box[pickedRow] as unknown[])[i] ?? "").trim()));
    return cellOf(row, model.by) || null;
  }, [model, end, pickedRow, arrived]); // eslint-disable-line react-hooks/exhaustive-deps
  const board = useActiveBoard();
  const viewer = useUi().role === "viewer";
  const call = async (tool: string, input: Record<string, unknown>) => {
    try {
      await api(`/api/boards/${encodeURIComponent(board?.boardId ?? "company")}/tools/${tool}`, { method: "POST", json: { card: panel.id, ...input, request_id: uid("ck") } });
    } catch (e) {
      toast((e as Error).message, "bad");
    }
  };
  return (
    <ChecklistFace
      items={items}
      from={panel.checks?.from}
      model={model}
      pickedPart={pickedPart}
      grid={grid}
      arrived={arrived}
      source={source}
      readOnly={viewer}
      onState={(item, state) => void call("set_checklist_item", { item, state })}
      onAdd={(kind, title) => call("add_checklist_items", { items: [{ kind, title }] })}
    />
  );
}

/** "now", "5 min ago", "3 h ago", "12 Dec" */
function ago(at: number, now = Date.now()): string {
  const s = Math.max(0, now - at) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86_400) return `${Math.round(s / 3600)} h ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

type Filter = "all" | "open" | "fail" | "rule" | "check";
const FILTERS: Array<{ id: Filter; word: string }> = [
  { id: "all", word: "All" },
  { id: "open", word: "Open" },
  { id: "fail", word: "Fails" },
  { id: "rule", word: "Rules" },
  { id: "check", word: "Tests" },
];
const keep = (f: Filter) => (i: CheckItem) => f === "all" || (f === "open" ? i.state === "open" : f === "fail" ? i.state === "fail" : i.kind === f);
type View = "flow" | "list";

const PRESSES: Array<{ state: CheckState; mark: string; word: string }> = [
  { state: "pass", mark: "✓", word: "Passes" },
  { state: "fail", mark: "✕", word: "Fails" },
  { state: "na", mark: "–", word: "Doesn't apply" },
];

export interface ChecklistFaceProps {
  items: readonly CheckItem[];
  from?: ChecklistDoc["from"];
  readOnly?: boolean;
  onState?: (item: string, state: CheckState) => void;
  onAdd?: (kind: CheckKind, title: string) => Promise<void> | void;
  /** the rows on its `parts` wire (null: nothing wired), and the card they came from */
  arrived?: { columns: string[]; rows: CheckRow[] } | null;
  source?: FlowSource | null;
  /** the design page's clock */
  now?: number;
  /** the CAD card its parts are in, drawn beside the rules and tests */
  model?: ChecklistDoc["model"];
  /** a part picked elsewhere (a row in the parts table) */
  pickedPart?: string | null;
  /** what is on the grid, for its next steps */
  grid?: GridFact[];
  /** the model itself, made here (#/design) */
  modelGiven?: { name: string; model: Model };
}

export function ChecklistFace({ items: stored, from, readOnly, onState, onAdd, now, arrived = null, source = null, model, pickedPart = null, modelGiven, grid }: ChecklistFaceProps) {
  const [focus, setFocus] = useState<CheckFocus>(null);
  const [hover, setHover] = useState<CheckFocus>(null);
  useEffect(() => {
    if (pickedPart) setFocus({ part: pickedPart });
  }, [pickedPart]);
  const partOf = useCallback((row: CheckRow) => (model ? cellOf(row, model.by) : ""), [model]);
  const [filter, setFilter] = useState<Filter>("all");
  const [kind, setKind] = useState<CheckKind>("rule");
  const [text, setText] = useState("");
  const run = useMemo(() => runChecklist(stored, arrived, grid), [stored, arrived, grid]);
  const steps = stored.filter((i) => i.when).length;
  // a card of next steps only: no flow to draw, and nothing to filter but what is still waiting
  const onlySteps = steps > 0 && steps === stored.length;
  // each item as it stands now: a test run on the rows says its own state
  const items = useMemo(() => stored.map((i) => (run.state.get(i.id) === i.state ? i : { ...i, state: run.state.get(i.id)! })), [stored, run]);
  const flows = Boolean(arrived) || stored.some((i) => i.verifies || i.scope || i.test);
  const [view, setView] = useState<View | null>(null);
  const shown: View = view ?? (flows ? "flow" : "list");
  const counts = checklistCounts(items);
  const groups = useMemo(() => checklistGroups(items.filter(keep(filter))), [items, filter]);
  const done = counts.pass + counts.na;
  const pct = (n: number) => `${counts.total ? (n / counts.total) * 100 : 0}%`;
  return (
    <div className="checklist" data-checklist onPointerDown={(e) => (e.target as Element).closest("button,input,a") && e.stopPropagation()}>
      <div className="checklist-head">
        <div className="checklist-sum">
          <b className="checklist-done" data-checklist-done>
            {done} of {counts.total}
          </b>
          <span>
            {counts.rules ? `${counts.rules} rule${counts.rules === 1 ? "" : "s"}` : ""}
            {counts.rules && counts.checks - steps ? " · " : ""}
            {counts.checks - steps ? `${counts.checks - steps} test${counts.checks - steps === 1 ? "" : "s"}` : ""}
            {steps && counts.checks - steps + counts.rules ? " · " : ""}
            {steps ? `${steps} next step${steps === 1 ? "" : "s"}` : ""}
            {counts.fail ? <em className="checklist-fails"> · {counts.fail} failing</em> : null}
          </span>
        </div>
        <div className="checklist-meter" aria-hidden>
          <i className="is-pass" style={{ width: pct(counts.pass) }} />
          <i className="is-na" style={{ width: pct(counts.na) }} />
          <i className="is-fail" style={{ width: pct(counts.fail) }} />
        </div>
        {from && (
          <p className="checklist-from" data-checklist-from>
            From{" "}
            {from.url ? (
              <a href={from.url} onClick={(e) => (e.preventDefault(), void openExternal(from.url!))}>
                {from.label} ↗
              </a>
            ) : (
              <b>{from.label}</b>
            )}
          </p>
        )}
        {!onlySteps && <div className="checklist-views" role="tablist" aria-label="Draw it as">
          {(["flow", "list"] as const).map((v) => (
            <button key={v} type="button" role="tab" aria-selected={shown === v} className={`checklist-filter${shown === v ? " is-on" : ""}`} onClick={() => setView(v)} data-checklist-view={v}>
              {v === "flow" ? "Rules → tests" : "List"}
            </button>
          ))}
        </div>}
        {shown === "list" && <div className="checklist-filters" role="tablist" aria-label="Show">
          {FILTERS.filter((f) => !onlySteps || f.id === "all" || f.id === "open").map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={`checklist-filter${filter === f.id ? " is-on" : ""}`} onClick={() => setFilter(f.id)} data-checklist-filter={f.id}>
              {onlySteps && f.id === "open" ? "Waiting" : f.word}
            </button>
          ))}
        </div>}
      </div>

      {shown === "flow" && !model && (
        <div className="checklist-stack is-flow" onWheel={(e) => e.currentTarget.scrollHeight > e.currentTarget.clientHeight && e.stopPropagation()}>
          <ChecklistFlow items={stored} run={run} source={source} rows={arrived?.rows ?? []} readOnly={readOnly} onState={onState} />
        </div>
      )}
      {shown === "flow" && model && (
        <div className="checklist-split" data-checklist-split>
          <div className="checklist-stack is-flow" onWheel={(e) => e.currentTarget.scrollHeight > e.currentTarget.clientHeight && e.stopPropagation()}>
            <ChecklistFlow items={stored} run={run} source={source} rows={arrived?.rows ?? []} readOnly={readOnly} onState={onState} focus={focus} onFocus={setFocus} onHover={setHover} partOf={partOf} />
          </div>
          <ChecklistModel link={model} items={stored} run={run} arrived={arrived} focus={focus} hover={hover} onFocus={setFocus} given={modelGiven} />
        </div>
      )}

      {shown === "list" && <div className="checklist-stack" onWheel={(e) => e.currentTarget.scrollHeight > e.currentTarget.clientHeight && e.stopPropagation()}>
        {!items.length && <p className="checklist-empty">No rules or checks yet{readOnly ? "." : ": add the first below."}</p>}
        {items.length > 0 && !groups.length && <p className="checklist-empty">Nothing here is {filter === "fail" ? "failing" : filter === "open" ? "open" : `a ${filter}`}.</p>}
        {groups.map((g) => (
          <section key={g.group || "-"} className="checklist-group">
            {g.group && <h4 className="checklist-group-name">{g.group}</h4>}
            {g.items.map((i) => (
              <article key={i.id} className="checklist-item" data-state={i.state} data-kind={i.kind} data-checklist-item={i.id}>
                <div className="checklist-item-top">
                  <span className="checklist-kind">
                    {i.when ? <StepIcon /> : <HazardIcon hazard={hazardOf(i, items)} size={13} />}
                    {i.when ? "Next step" : i.kind === "rule" ? "Rule" : "Test"}
                  </span>
                  {i.for && <span className="checklist-for" data-for={i.for}>{STEP_FOR_WORD[i.for]}</span>}
                  {i.clause && <span className="checklist-applies">{i.clause}</span>}
                  {i.appliesTo && <span className="checklist-applies">{i.appliesTo}</span>}
                  <span className="checklist-state" data-checklist-state={i.state}>
                    {i.when ? (i.state === "pass" ? "Done" : "Waiting") : CHECK_STATE_WORD[i.state]}
                  </span>
                </div>
                <p className="checklist-title">{i.title}</p>
                {i.detail && <p className="checklist-detail">{i.detail}</p>}
                {i.when && (
                  <p className="checklist-when" data-checklist-when={i.state === "pass" ? "met" : "waiting"}>
                    <i aria-hidden />
                    {i.state === "pass" ? "Seen on the grid: " : "Done when there is "}
                    {whenWords(i.when)}
                  </p>
                )}
                <div className="checklist-item-foot">
                  <span className="checklist-who">
                    {i.by && i.at ? (
                      <>
                        {i.by.name} · {ago(i.at, now)}
                        {i.note ? <> · “{i.note}”</> : null}
                      </>
                    ) : i.source ? (
                      i.source.url ? (
                        <a href={i.source.url} onClick={(e) => (e.preventDefault(), void openExternal(i.source!.url!))}>
                          {i.source.label} ↗
                        </a>
                      ) : (
                        i.source.label
                      )
                    ) : null}
                  </span>
                  {!readOnly && onState && !i.when && (
                    <span className="checklist-presses">
                      {PRESSES.map((p) => (
                        <button
                          key={p.state}
                          type="button"
                          className={`checklist-press is-${p.state}${i.state === p.state ? " is-on" : ""}`}
                          aria-pressed={i.state === p.state}
                          aria-label={i.state === p.state ? `${p.word}: press to open it again` : p.word}
                          data-tip={i.state === p.state ? "Open it again" : p.word}
                          onClick={() => onState(i.id, i.state === p.state ? "open" : p.state)}
                          data-checklist-press={p.state}
                        >
                          {p.mark}
                        </button>
                      ))}
                    </span>
                  )}
                </div>
              </article>
            ))}
          </section>
        ))}
      </div>}

      {!readOnly && onAdd && (
        <form
          className="checklist-add"
          onSubmit={(e) => {
            e.preventDefault();
            const t = text.trim();
            if (!t) return;
            void Promise.resolve(onAdd(kind, t)).then(() => setText(""));
          }}
        >
          <button type="button" className="checklist-add-kind" onClick={() => setKind(kind === "rule" ? "check" : "rule")} data-tip="Rule: must stay true · Test: to verify it" data-checklist-add-kind>
            {kind === "rule" ? "Rule" : "Test"}
          </button>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder={kind === "rule" ? "Add a rule…" : "Add a test…"}
            aria-label="Add an item"
            data-checklist-add
          />
        </form>
      )}
    </div>
  );
}

/** a next step: an arrow out of a ring */
function StepIcon() {
  return (
    <svg width={13} height={13} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="8" cy="8" r="6" />
      <path d="M5.5 8h5M8.5 5.5 11 8l-2.5 2.5" />
    </svg>
  );
}
