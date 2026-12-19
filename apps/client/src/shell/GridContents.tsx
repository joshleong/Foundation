/**
 * What is on a grid, under its row in the side menu's All Grids (2026-12-04, Josh: "you should be able to see the
 * notes, sheets, and nested grids in a drop down on those grids as well like in the note view"). The grids inside
 * it are the tree's own rows (SidePane.tsx); this is the rest: its notes and its sheets, under the section they
 * sit in (a section inside a section named by its path), the rows Notes and Tables draw (notes/GridNotesTree.tsx,
 * sheets/GridTablesTree.tsx). A note opens full size over its grid (a page's card opens the page), a sheet opens
 * as a sheet. The open grid's sections start unfolded; another grid's start folded, so a long tree stays short.
 */

import { useState } from "react";
import type { BoardRow } from "../lib/grids";
import { getUi, toast, useUi } from "../state/ui";
import { getState, renameTable } from "../state/store";
import { activeBoard } from "../sync/board";
import { PageGlyph } from "../components/NoteView";
import { openGridNote, type GridNote } from "../notes/gridNotes";
import { SheetGlyph } from "../sheets/GridTablesTree";
import { openSheet, sayTable, type GridTable } from "../sheets/gridTables";
import { ChevronGlyph, SectionGlyph, SpaceGlyph } from "./SpaceGlyph";
import { PaneRename } from "./PaneRename";
import { motion } from "motion/react";
import { orderedPaths, parentPath, placePath, setOrder, useGridOrder, zoneOf, type Beside } from "../lib/gridOrder";
import { Grip, settleSpring } from "./MenuGrip";

const SECTION_DRAG = "application/x-foundation-menu-section";

interface Props {
  grid: BoardRow;
  depth: number;
  /** this is the grid that's open */
  current: boolean;
  notes: GridNote[];
  tables: GridTable[];
  /** the note pages this person has, to say whether a page's card can be renamed here */
  pages: BoardRow[];
  canWrite: boolean;
  onRename(id: string, name: string): void;
}

export function GridContents({ grid: g, depth, current, notes, tables, pages, canWrite, onRename }: Props) {
  const ui = useUi();
  /** sections whose fold was changed by hand, by path: the rest follow the grid (open on the one that's open) */
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  /** a section's name dragged above or below a sibling's: this person's own order for the grid's sections (lib/gridOrder.ts) */
  const gridOrder = useGridOrder();
  const orderKey = `sections:${g.id}`;
  const [held, setHeld] = useState<string | null>(null);
  const [beside, setBeside] = useState<{ path: string; at: Beside } | null>(null);
  const mine = canWrite && g.role !== "viewer";
  const canRenameNote = (n: GridNote) => canWrite && !!n.ref && pages.some((p) => p.id === n.ref && p.role !== "viewer");
  const renameSheet = (t: GridTable, name: string) => {
    // a table is renamed on its own grid's board: the double-click opened it, and it is here by the time a name is typed
    if (activeBoard()?.boardId !== g.id || !getState().tables[t.id]) return toast(`${g.name} is still opening: try the name again in a moment`, "bad");
    if (getUi().role === "viewer") return toast(`You can read ${g.name}, not change it`, "bad");
    if (!renameTable(t.id, name)) toast(`Another table is already called ${name}: formulas find a table by its name`, "bad");
  };

  // section by section, in the order of their paths; what stands on the grid outside any section comes first
  // (2026-12-15: or as this person put them, a section's own inside it wherever it goes)
  const all = [...new Set([...notes.map((n) => n.sectionPath), ...tables.map((t) => t.sectionPath)])];
  const paths = orderedPaths(all, gridOrder[orderKey]);
  const canBeside = (target: string) => !!held && held !== target && parentPath(held) === parentPath(target);

  const noteRow = (n: GridNote, d: number) => (
    <div key={n.id} className="space-row grid-note-row" style={{ ["--depth" as string]: d } as React.CSSProperties} data-grid-note-row={n.id}>
      <span className="grid-caret is-none" aria-hidden />
      {renaming === n.id ? (
        <PaneRename
          name={n.name}
          glyph={<SpaceGlyph space={{ kind: "note" }} />}
          onDone={(name) => {
            setRenaming(null);
            if (name && n.ref) onRename(n.ref, name);
          }}
        />
      ) : (
        <button
          type="button"
          className={`pane-row space-open${ui.noteOpen?.note === n.id ? " is-current" : ""}`}
          onClick={() => openGridNote(g.id, n)}
          onDoubleClick={() => canRenameNote(n) && setRenaming(n.id)}
          data-tip={n.ref ? `${n.name} · a page, on ${g.name} as a card · opens the page${canRenameNote(n) ? " · double-click to rename" : ""}` : `${n.name} · a note on ${g.name}${n.sectionPath ? ` › ${n.sectionPath}` : ""}${n.preview ? ` · ${n.preview}` : ""}`}
        >
          <span className="pane-glyph" aria-hidden>
            {n.ref ? <SpaceGlyph space={{ kind: "note" }} /> : <PageGlyph />}
          </span>
          <span className="pane-label" title={n.name}>
            {n.name || "A note"}
          </span>
        </button>
      )}
    </div>
  );

  const sheetRow = (t: GridTable, d: number) => (
    <div key={t.id} className="space-row grid-note-row" style={{ ["--depth" as string]: d } as React.CSSProperties} data-grid-table-row={t.id}>
      <span className="grid-caret is-none" aria-hidden />
      {renaming === t.id ? (
        <PaneRename
          name={t.name}
          glyph={<SheetGlyph />}
          onDone={(name) => {
            setRenaming(null);
            if (name) renameSheet(t, name);
          }}
        />
      ) : (
        <button
          type="button"
          className={`pane-row space-open${ui.tableOpen?.table === t.id ? " is-current" : ""}`}
          onClick={() => openSheet(g.id, t.id)}
          onDoubleClick={() => mine && setRenaming(t.id)}
          data-tip={`${t.name} · a sheet on ${g.name}${t.sectionPath ? ` › ${t.sectionPath}` : ""} · ${sayTable(t)}${t.headers ? ` · ${t.headers}` : ""}${mine ? " · double-click to rename" : ""}`}
        >
          <span className="pane-glyph" aria-hidden>
            <SheetGlyph />
          </span>
          <span className="pane-label" title={t.name}>
            {t.name || "A table"}
          </span>
          <span className="pane-when">{t.rows}</span>
        </button>
      )}
    </div>
  );

  return (
    <div className="grid-contents" data-grid-contents={g.id}>
      {paths.map((path) => {
        const ns = notes.filter((n) => n.sectionPath === path);
        const ts = tables.filter((t) => t.sectionPath === path);
        const n = ns.length + ts.length;
        // the section holding what is open full size stays open, so the menu shows where you are (2026-12-15)
        const holdsOpen = ns.some((x) => ui.noteOpen?.board === g.id && ui.noteOpen.note === x.id) || ts.some((x) => ui.tableOpen?.board === g.id && ui.tableOpen.table === x.id);
        const open = !path || holdsOpen || current !== flipped.has(path);
        const name = path.split(" › ").pop() || path;
        // one step in from the grid's own row: what it holds stands under it, apart from the kind groups' names
        const d = depth + 1;
        return (
          <motion.div key={path} className={`grid-note-section${held === path ? " is-dragging" : ""}`} role="group" aria-label={path || g.name} layout="position" layoutDependency={paths.join("\n")} transition={settleSpring}>
            {path && (
              <div
                className={`grid-note-where${beside?.path === path ? ` is-${beside.at}` : ""}`}
                style={{ ["--depth" as string]: d } as React.CSSProperties}
                data-menu-section={path}
                onDragOver={(e) => {
                  if (!canBeside(path)) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  const r = e.currentTarget.getBoundingClientRect();
                  const at = zoneOf(e.clientY, r.top, r.height, false) as Beside;
                  if (beside?.path !== path || beside.at !== at) setBeside({ path, at });
                }}
                onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && beside?.path === path && setBeside(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = held;
                  const at = beside?.path === path ? beside.at : "before";
                  setHeld(null);
                  setBeside(null);
                  if (id && canBeside(path)) setOrder(orderKey, placePath(all, gridOrder[orderKey], id, path, at));
                }}
              >
                <button
                  type="button"
                  className="grid-note-where-btn"
                  draggable
                  onDragStart={(e) => {
                    e.stopPropagation();
                    e.dataTransfer.setData(SECTION_DRAG, path);
                    e.dataTransfer.effectAllowed = "move";
                    setHeld(path);
                  }}
                  onDragEnd={() => (setHeld(null), setBeside(null))}
                  aria-expanded={open}
                  aria-label={open ? `Fold what is in ${path}` : `Unfold what is in ${path}`}
                  data-tip={`${g.name} › ${path} · ${[ns.length ? `${ns.length} ${ns.length === 1 ? "note" : "notes"}` : "", ts.length ? `${ts.length} ${ts.length === 1 ? "sheet" : "sheets"}` : ""].filter(Boolean).join(", ")} · drag to move the section here`}
                  onClick={() =>
                    setFlipped((s) => {
                      const next = new Set(s);
                      if (next.has(path)) next.delete(path);
                      else next.add(path);
                      return next;
                    })
                  }
                >
                  <Grip />
                  <span className={`grid-caret${open ? " is-open" : ""}`} aria-hidden>
                    <ChevronGlyph />
                  </span>
                  <SectionGlyph />
                  <span className="grid-note-where-name">{name}</span>
                  {!open && <span className="pane-when">{n}</span>}
                </button>
              </div>
            )}
            {open && ns.map((x) => noteRow(x, d))}
            {open && ts.map((x) => sheetRow(x, d))}
          </motion.div>
        );
      })}
    </div>
  );
}
