/**
 * A table, full size: the spreadsheet (2026-12-03; worked over 2026-12-31, Josh: "let's get it up to excel level of
 * functionality and capabilties … the design needs a fundamental re-work as well"). The same table as its card, over its
 * grid, in the same workbook.
 *
 * This is its frame: one slim line with the way back, where it is, its name and what can be done to the whole of it; the
 * sheet (Sheet.tsx); and the grid's other tables as tabs along the foot.
 */
import { useMemo, useRef, useState } from "react";
import { BackToGrid } from "../components/BackToGrid";
import { openContextMenu } from "../components/ContextMenu";
import { Loading } from "../components/Loading";
import { MenuGlyph } from "../components/menuGlyphs";
import { workbook } from "../engine/workbook";
import { cellWords } from "../lib/cellLook";
import { yearColumns } from "../lib/cellText";
import { keys } from "../lib/keys";
import { useWayBack } from "../lib/wayBack";
import { createTable, renameTable, requestSnap, useAppState, type AppState, type TableMeta } from "../state/store";
import { floorInsets, setUi, toast, useUi } from "../state/ui";
import { activeBoard } from "../sync/board";
import { Sheet } from "./Sheet";
import type { PanelTab } from "./SheetPanel";
import { fromCsvText, toCsvText, toTsv } from "./sheetOps";
import "../components/menu-glyphs.css";
import "../notes/notepage.css";
import "./sheet.css";

const PANEL_KEY = "foundation.sheet-panel";
const panelWas = (): PanelTab | null => {
  try {
    const v = localStorage.getItem(PANEL_KEY);
    return v === "functions" || v === "names" || v === "flow" || v === "rules" ? v : null;
  } catch {
    return null;
  }
};

/** the table's cells as they show, without the blank rows at its end */
function shownRows(t: TableMeta): string[][] {
  const years = yearColumns(workbook.getTable(t.id)?.cells ?? []);
  const rows = Array.from({ length: t.rows }, (_, r) => Array.from({ length: t.cols }, (_, c) => cellWords(workbook.getCell(t.id, c, r), {}, years.has(c))));
  while (rows.length && rows[rows.length - 1].every((v) => v === "")) rows.pop();
  return rows;
}

export function SheetPage({ board, tableId, gridName }: { board: string; tableId: string; gridName: string }) {
  const ui = useUi();
  const st = useAppState();
  const insets = floorInsets(ui);
  const table = st.tables[tableId];
  const close = () => setUi({ tableOpen: null });
  const scroller = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  /** how the sheet takes cells brought in from a file: at the picked cell, as a paste (set by Sheet.tsx) */
  const take = useRef<((text: string) => void) | null>(null);
  const canWrite = ui.role !== "viewer" && !activeBoard()?.isReadOnly;
  const [panel, setPanelState] = useState<PanelTab | null>(panelWas);
  const [finding, setFinding] = useState(false);
  const setPanel = (p: PanelTab | null) => {
    setPanelState(p);
    try {
      if (p) localStorage.setItem(PANEL_KEY, p);
      else localStorage.removeItem(PANEL_KEY);
    } catch {
      // a private window keeps nothing: the panel is closed next time
    }
  };
  // Esc or Back: the grid as it was (lib/wayBack.ts); inside the sheet itself, Esc first lets go of what is being written or picked
  useWayBack(close, scroller);
  const path: { id: string; name: string }[] = [];
  for (let s = table ? st.sections[table.sectionId] : undefined, n = 0; s && n < 16; s = s.parent ? st.sections[s.parent] : undefined, n++) path.unshift({ id: s.id, name: s.name });

  const more = (x: number, y: number) => {
    if (!table) return;
    const csv = () => toCsvText(shownRows(table));
    openContextMenu(x, y, [
      {
        label: "Copy as CSV",
        action: () => {
          const n = shownRows(table).length;
          void navigator.clipboard.writeText(csv()).then(
            () => toast(`${table.name} copied as CSV: ${n} ${n === 1 ? "row" : "rows"}`),
            () => toast("The clipboard isn't available here", "bad"),
          );
        },
      },
      {
        label: "Download as CSV",
        action: () => {
          const url = URL.createObjectURL(new Blob(["\ufeff", csv()], { type: "text/csv;charset=utf-8" }));
          const a = document.createElement("a");
          a.href = url;
          a.download = `${table.name.replace(/[\\/:*?"<>|]/g, " ").trim() || "table"}.csv`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 10_000);
        },
      },
      { label: "Bring in a CSV…", hint: "From the picked cell on", disabled: !canWrite, action: () => file.current?.click() },
    ]);
  };

  return (
    <div className="sheet-page" role="dialog" aria-label={table?.name || "Sheet"} style={{ left: insets.left, right: insets.right, top: insets.top, bottom: insets.bottom }} data-sheet={tableId}>
      <header className="sheet-head">
        <BackToGrid onClick={close} />
        <nav className="note-page-path" aria-label="Where it is">
          <button type="button" className="note-page-crumb is-grid" onClick={close} data-tip="Back to the grid">
            {gridName}
          </button>
          {path.map((s) => (
            <button key={s.id} type="button" className="note-page-crumb" onClick={() => (close(), requestSnap({ kind: "section", id: s.id }))}>
              {s.name}
            </button>
          ))}
        </nav>
        {table && (
          <>
            <span className="sheet-title-box" data-words={table.name}>
              <input
                className="sheet-title"
                defaultValue={table.name}
                key={table.name}
                readOnly={!canWrite}
                spellCheck={false}
                aria-label="The table's name"
                onInput={(e) => void (e.currentTarget.parentElement!.dataset.words = e.currentTarget.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  const el = e.target as HTMLInputElement;
                  if (e.key === "Escape") (e.preventDefault(), (el.value = table.name));
                  if (e.key === "Escape" || e.key === "Enter") (el.blur(), scroller.current?.focus());
                }}
                onBlur={(e) => {
                  const next = e.target.value.trim();
                  if (next && next !== table.name && renameTable(tableId, next)) return;
                  if (next && next !== table.name) toast(`Another table is already called ${next}: formulas find a table by its name`, "bad");
                  e.target.value = table.name;
                  e.target.parentElement!.dataset.words = table.name;
                }}
                data-own-esc
              />
            </span>
            <span className="sheet-size">
              {table.cols} × {table.rows}
            </span>
            <span className="sheet-head-acts">
              <button type="button" className={`rich-btn${finding ? " is-on" : ""}`} aria-label="Find and replace" aria-pressed={finding} data-tip="Find and replace" data-kbd={keys("mod+F")} onClick={() => setFinding(!finding)} data-sheet-find-open>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden>
                  <path d="M7 11.6a4.6 4.6 0 1 0 0-9.2 4.6 4.6 0 0 0 0 9.2zM10.4 10.4l3.2 3.2" />
                </svg>
              </button>
              <button type="button" className={`rich-btn${panel ? " is-on" : ""}`} aria-label="Functions, names and rules" aria-pressed={!!panel} data-tip="Functions, names and rules" onClick={() => setPanel(panel ? null : canWrite ? "functions" : "flow")} data-sheet-panel-open>
                <MenuGlyph mark="functions" />
              </button>
              <button type="button" className="rich-btn" aria-label="Show it on the grid" data-tip="Show it on the grid" onClick={() => (close(), requestSnap({ kind: "object", id: tableId }))} data-sheet-show>
                <MenuGlyph mark="onGrid" />
              </button>
              <button type="button" className="rich-btn" aria-label="More: CSV in and out" aria-haspopup="menu" data-tip="CSV in and out" onClick={(e) => more(e.currentTarget.getBoundingClientRect().left, e.currentTarget.getBoundingClientRect().bottom + 4)} data-sheet-more>
                <MenuGlyph mark="dots" />
              </button>
            </span>
          </>
        )}
      </header>
      {table ? (
        <Sheet key={tableId} board={board} table={table} st={st} close={close} scroller={scroller} panel={panel && (canWrite || panel === "flow") ? panel : null} setPanel={setPanel} finding={finding} setFinding={setFinding} take={take} />
      ) : (
        <div className="note-page-wait sheet-wait">{Object.keys(st.sections).length ? "This table isn't on the grid any more." : <Loading size="small">Opening the table…</Loading>}</div>
      )}
      <SheetTabs board={board} st={st} current={tableId} canWrite={canWrite} />
      <input
        ref={file}
        type="file"
        accept=".csv,.tsv,text/csv,text/tab-separated-values"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void f.text().then((text) => take.current?.(toTsv(fromCsvText(text))));
        }}
      />
    </div>
  );
}

/** the grid's tables along the foot, section by section: the one open is marked, and a new one goes beside it */
function SheetTabs({ board, st, current, canWrite }: { board: string; st: AppState; current: string; canWrite: boolean }) {
  const groups = useMemo(() => {
    const by = new Map<string, TableMeta[]>();
    for (const t of Object.values(st.tables).sort((a, b) => a.bornAt - b.bornAt)) {
      if (!st.sections[t.sectionId]) continue;
      if (!by.has(t.sectionId)) by.set(t.sectionId, []);
      by.get(t.sectionId)!.push(t);
    }
    return [...by.entries()].sort((a, b) => (st.sections[a[0]]?.name ?? "").localeCompare(st.sections[b[0]]?.name ?? ""));
  }, [st.tables, st.sections]);
  if (!groups.length) return null;
  const here = st.tables[current];
  return (
    <nav className="sheet-tabs" aria-label="This grid's tables">
      {groups.map(([sec, tables]) => (
        <div key={sec} className="sheet-tab-group" role="group" aria-label={st.sections[sec]?.name}>
          <span className="sheet-tab-section">{st.sections[sec]?.name}</span>
          {tables.map((t) => (
            <button key={t.id} type="button" className={`sheet-tab${t.id === current ? " is-on" : ""}`} aria-current={t.id === current ? "page" : undefined} onClick={() => setUi({ tableOpen: { board, table: t.id } })} data-sheet-tab={t.id}>
              {t.name}
            </button>
          ))}
          {canWrite && here?.sectionId === sec && (
            <button type="button" className="rich-btn sheet-tab-new" aria-label="New table in this section" data-tip="New table in this section" onClick={() => setUi({ tableOpen: { board, table: createTable(sec, undefined, undefined, { quiet: true }).id } })} data-sheet-tab-new>
              +
            </button>
          )}
        </div>
      ))}
    </nav>
  );
}
