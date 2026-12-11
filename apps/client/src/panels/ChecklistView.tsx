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

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { boardMaps, CHECK_STATE_WORD, checklistCounts, checklistGroups, uid, type CheckItem, type CheckKind, type CheckState, type ChecklistDoc } from "@foundation/protocol";
import type { PanelMeta } from "../state/store";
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

/** a checklist card on the grid: the server's items, and the person's presses */
export function ChecklistBody({ panel }: { panel: PanelMeta }) {
  const items = useChecklistItems(panel.id);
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
  { id: "check", word: "Checks" },
];
const keep = (f: Filter) => (i: CheckItem) => f === "all" || (f === "open" ? i.state === "open" : f === "fail" ? i.state === "fail" : i.kind === f);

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
  /** the design page's clock */
  now?: number;
}

export function ChecklistFace({ items, from, readOnly, onState, onAdd, now }: ChecklistFaceProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const [kind, setKind] = useState<CheckKind>("rule");
  const [text, setText] = useState("");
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
            {counts.rules && counts.checks ? " · " : ""}
            {counts.checks ? `${counts.checks} check${counts.checks === 1 ? "" : "s"}` : ""}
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
        <div className="checklist-filters" role="tablist" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={`checklist-filter${filter === f.id ? " is-on" : ""}`} onClick={() => setFilter(f.id)} data-checklist-filter={f.id}>
              {f.word}
            </button>
          ))}
        </div>
      </div>

      <div className="checklist-stack" onWheel={(e) => e.currentTarget.scrollHeight > e.currentTarget.clientHeight && e.stopPropagation()}>
        {!items.length && <p className="checklist-empty">No rules or checks yet{readOnly ? "." : ": add the first below."}</p>}
        {items.length > 0 && !groups.length && <p className="checklist-empty">Nothing here is {filter === "fail" ? "failing" : filter === "open" ? "open" : `a ${filter}`}.</p>}
        {groups.map((g) => (
          <section key={g.group || "-"} className="checklist-group">
            {g.group && <h4 className="checklist-group-name">{g.group}</h4>}
            {g.items.map((i) => (
              <article key={i.id} className="checklist-item" data-state={i.state} data-kind={i.kind} data-checklist-item={i.id}>
                <div className="checklist-item-top">
                  <span className="checklist-kind">{i.kind === "rule" ? "Rule" : "Check"}</span>
                  {i.appliesTo && <span className="checklist-applies">{i.appliesTo}</span>}
                  <span className="checklist-state" data-checklist-state={i.state}>
                    {CHECK_STATE_WORD[i.state]}
                  </span>
                </div>
                <p className="checklist-title">{i.title}</p>
                {i.detail && <p className="checklist-detail">{i.detail}</p>}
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
                  {!readOnly && onState && (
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
      </div>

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
          <button type="button" className="checklist-add-kind" onClick={() => setKind(kind === "rule" ? "check" : "rule")} data-tip="Rule: must stay true · Check: to verify" data-checklist-add-kind>
            {kind === "rule" ? "Rule" : "Check"}
          </button>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder={kind === "rule" ? "Add a rule…" : "Add a check…"}
            aria-label="Add an item"
            data-checklist-add
          />
        </form>
      )}
    </div>
  );
}
