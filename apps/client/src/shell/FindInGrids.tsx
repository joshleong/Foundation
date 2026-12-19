import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { KIND_NAME, gridPath, type BoardRow } from "../lib/grids";
import { openGridNote, type GridNote } from "../notes/gridNotes";
import { openSheet, type GridTable } from "../sheets/gridTables";
import { PageGlyph } from "../components/NoteView";
import { SheetGlyph } from "../sheets/GridTablesTree";
import { SpaceGlyph } from "./SpaceGlyph";

interface Props {
  grids: BoardRow[];
  notes: Record<string, GridNote[]>;
  tables: Record<string, GridTable[]>;
  onSwitch(id: string): void;
  children: ReactNode;
}

type Match = { key: string; name: string; where: string; icon: ReactNode; open(): void };

/** Search the same local indexes as the tree. No new requests and no changes
 * to a person's arrangement, folded sections, or saved board. */
export function FindInGrids({ grids, notes, tables, onSwitch, children }: Props) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useId();
  const term = query.trim().toLocaleLowerCase();
  const results = useMemo(() => {
    const direct: Match[] = [];
    if (!term) return direct;
    const related: Match[] = [];
    const add = (item: Match) => {
      if (item.name.toLocaleLowerCase().includes(term)) direct.push(item);
      else if (item.where.toLocaleLowerCase().includes(term)) related.push(item);
    };
    for (const grid of grids) {
      const parents = gridPath(grid, grids).map((g) => g.name);
      const path = [...parents, grid.name].join(" › ");
      add({ key: grid.id, name: grid.name, where: [KIND_NAME[grid.kind ?? "grid"], ...parents].join(" · "),
        icon: <SpaceGlyph space={grid} />, open: () => onSwitch(grid.id) });
      for (const n of notes[grid.id] ?? []) {
        add({ key: grid.id + ":note:" + n.id, name: n.name || "A note",
          where: [path, n.sectionPath].filter(Boolean).join(" › "),
          icon: <PageGlyph />, open: () => openGridNote(grid.id, n) });
      }
      for (const t of tables[grid.id] ?? []) {
        add({ key: grid.id + ":table:" + t.id, name: t.name || "A table",
          where: [path, t.sectionPath].filter(Boolean).join(" › "),
          icon: <SheetGlyph />, open: () => openSheet(grid.id, t.id) });
      }
    }
    return direct.concat(related);
  }, [term, grids, notes, tables, onSwitch]);
  const selected = Math.min(index, results.length - 1);
  function change(value: string) {
    setQuery(value);
    setIndex(0);
  }
  function choose(result: Match) {
    input.current?.blur();
    change("");
    result.open();
  }
  return (
    <>
      <div className="grid-find">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
          <circle cx="6.8" cy="6.8" r="4.6" /><path d="m10.3 10.3 3.4 3.4" />
        </svg>
        <input ref={input} value={query} role="combobox" aria-label="Find in grids" placeholder="Find in grids"
          autoComplete="off" aria-autocomplete="list" aria-expanded={!!term} aria-controls={term ? list : undefined}
          aria-activedescendant={selected < 0 ? undefined : list + "-" + selected}
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            e.stopPropagation();
            if (e.key === "Escape") {
              e.preventDefault();
              if (query) change("");
              else input.current?.blur();
            } else if (selected >= 0 && e.key === "Enter") {
              e.preventDefault();
              choose(results[selected]);
            } else if (selected >= 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
              e.preventDefault();
              const next = (selected + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length;
              setIndex(next);
              document.getElementById(list + "-" + next)?.scrollIntoView({ block: "nearest" });
            }
          }}
        />
        {query && <button type="button" aria-label="Clear search" onClick={() => { change(""); input.current?.focus(); }}>×</button>}
      </div>
      <div hidden={!!term} className="grid-browse">{children}</div>
      {term && (
        <>
          <div className="grid-find-count" role="status">{results.length ? results.length + (results.length === 1 ? " result" : " results") : "No matching grids, notes or tables"}</div>
          <div id={list} role="listbox" aria-label="Search results">
            {results.map((r, i) => (
              <button key={r.key} id={list + "-" + i} type="button" className="pane-row grid-hit" role="option" tabIndex={-1}
                aria-selected={i === selected} onClick={() => choose(r)} data-tip={r.name + " · " + r.where}>
                <span className="pane-glyph" aria-hidden>{r.icon}</span>
                <span className="pane-label">{r.name}<small>{r.where}</small></span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
