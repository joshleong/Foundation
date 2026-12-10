/**
 * A column's filter and its marks, set from its menu (2026-12-09, Josh: "there also needs to be sort functions, filter,
 * conditional formatting"). One small card under the column's letter: what to test the cells for (tablecells.ts
 * CellTest), what to test them against, and for a mark its tone. A filter applies as it is chosen; a mark is added.
 * It leaves the way every overlay does (lib/wayBack.ts): Esc, Done, or a press anywhere else.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CELL_TEST_WORDS, MARK_TONES, readMarks, type CellTest, type CellTestOp, type MarkTone } from "@foundation/protocol";
import { colToName } from "../engine/formula";
import { useWayBack } from "../lib/wayBack";
import { setColumnFilter, setColumnMarks, type TableMeta } from "../state/store";
import "./table-rules.css";

export type RuleKind = "filter" | "marks";

const TONE_WORDS: Record<MarkTone, string> = { good: "Green", warn: "Amber", bad: "Red", info: "Blue", violet: "Violet" };

/** the tests a column offers: a checkbox column's are ticked or not; the others don't apply to it */
function testsFor(checkbox: boolean): CellTestOp[] {
  return checkbox ? ["ticked", "unticked"] : ["filled", "empty", "contains", "is", "isNot", "gt", "lt", "gte", "lte"];
}

export function TableRules({ table, kind, col, at, checkbox, onClose }: { table: TableMeta; kind: RuleKind; col: number; at: { x: number; y: number }; checkbox: boolean; onClose(): void }) {
  const root = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useWayBack(onClose, first);
  const filter = table.filters?.[col] ?? null;
  const marks = readMarks(table.marks).filter((m) => m.col === col);
  const ops = testsFor(checkbox);
  const [test, setTest] = useState<CellTest>(kind === "filter" && filter ? filter : { op: ops[0] });
  const [tone, setTone] = useState<MarkTone>("good");
  const [pos, setPos] = useState(at);
  const name = colToName(col);

  // a press anywhere else closes it
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [onClose]);

  // kept inside the window
  useLayoutEffect(() => {
    const r = root.current?.getBoundingClientRect();
    if (!r) return;
    const x = Math.max(8, Math.min(at.x, innerWidth - r.width - 8));
    const y = at.y + r.height > innerHeight - 8 ? Math.max(8, at.y - r.height - 40) : at.y;
    if (x !== pos.x || y !== pos.y) setPos({ x, y });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at.x, at.y]);

  const needs = CELL_TEST_WORDS[test.op].needs;
  const choose = (next: CellTest) => {
    setTest(next);
    if (kind === "filter" && (!CELL_TEST_WORDS[next.op].needs || next.value?.trim())) setColumnFilter(table.id, col, next);
  };

  return createPortal(
    <div
      ref={root}
      className="table-rules"
      role="dialog"
      aria-label={kind === "filter" ? `Filter column ${name}` : `Marks on column ${name}`}
      data-table-rules={kind}
      style={{ left: pos.x, top: pos.y }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="f-eyebrow">{kind === "filter" ? `Show rows where ${name}` : `Mark cells in ${name} that`}</div>
      <div className="table-rules-ops" role="group">
        {ops.map((op, i) => (
          <button key={op} ref={i === 0 ? first : undefined} type="button" className="f-pill table-rules-op" aria-pressed={test.op === op} onClick={() => choose({ op, ...(CELL_TEST_WORDS[op].needs ? { value: test.value ?? "" } : {}) })} data-rule-op={op}>
            {CELL_TEST_WORDS[op].label}
          </button>
        ))}
      </div>
      {needs && (
        <input
          className="f-input table-rules-value"
          aria-label="What to compare with"
          placeholder={test.op === "contains" ? "Some words" : "A value"}
          value={test.value ?? ""}
          autoFocus
          spellCheck={false}
          onChange={(e) => choose({ op: test.op, value: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter" && kind === "marks") add();
            else if (e.key === "Enter") onClose();
          }}
          data-rule-value
        />
      )}
      {kind === "marks" && (
        <>
          <div className="table-rules-tones" role="radiogroup" aria-label="Its colour">
            {MARK_TONES.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={tone === t} aria-label={TONE_WORDS[t]} data-tip={TONE_WORDS[t]} className="table-rules-tone" data-tone={t} onClick={() => setTone(t)} />
            ))}
          </div>
          {marks.length > 0 && (
            <ul className="table-rules-list" aria-label="Marks on this column">
              {marks.map((m, i) => (
                <li key={i} data-tone={m.tone}>
                  <span className="table-rules-swatch" data-tone={m.tone} aria-hidden />
                  <span>
                    {CELL_TEST_WORDS[m.test.op].label}
                    {m.test.value ? ` “${m.test.value}”` : ""}
                  </span>
                  <button type="button" className="icon-btn" aria-label="Take this mark off" data-tip="Take this mark off" onClick={() => setColumnMarks(table.id, col, marks.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <div className="table-rules-foot">
        {kind === "filter" ? (
          <button type="button" className="f-pill is-quiet" disabled={!filter} onClick={() => setColumnFilter(table.id, col, null)} data-rule-clear>
            Show all rows
          </button>
        ) : (
          <button type="button" className="f-pill is-quiet" disabled={!marks.length} onClick={() => setColumnMarks(table.id, col, [])} data-rule-clear>
            Take all off
          </button>
        )}
        {kind === "marks" ? (
          <button type="button" className="f-pill" disabled={needs && !test.value?.trim()} onClick={add} data-rule-add>
            Add mark
          </button>
        ) : (
          <button type="button" className="f-pill" onClick={onClose} data-rule-done>
            Done
          </button>
        )}
      </div>
    </div>,
    document.body,
  );

  function add() {
    if (needs && !test.value?.trim()) return;
    setColumnMarks(table.id, col, [...marks, { test: { op: test.op, ...(needs ? { value: test.value!.trim() } : {}) }, tone }]);
  }
}
