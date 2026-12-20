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
  sort?: ReactNode;
}

const filters = ["All", "Grids", "Notes", "Tables"] as const;
type Filter = (typeof filters)[number];
type Counts = Record<Filter, number>;

export function GridFilters({ active, counts, onChange }: { active: Filter; counts: Counts; onChange?(kind: Filter): void }) {
  return (
    <div className="grid-filters" role="group" aria-label="Filter results by type">
      {filters.map((kind) => (
        <button key={kind} type="button" aria-pressed={kind === active} aria-label={kind}
          tabIndex={onChange ? undefined : -1}
          disabled={kind !== "All" && !counts[kind] && kind !== active}
          onClick={() => onChange?.(kind)} data-tip={kind + " · " + counts[kind]}>
          {kind}<span aria-hidden>{counts[kind]}</span>
        </button>
      ))}
    </div>
  );
}

type Match = { kind: Exclude<Filter, "All">; key: string; name: string; where: string; icon: ReactNode; open(): void };

/** Search the same local indexes as the tree. No new requests and no changes
 * to a person's arrangement, folded sections, or saved board. */
export function FindInGrids({ grids, notes, tables, onSwitch, children, sort }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useId();
  const term = query.trim().toLocaleLowerCase();
  const matches = useMemo(() => {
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
      add({ kind: "Grids", key: grid.id, name: grid.name, where: [KIND_NAME[grid.kind ?? "grid"], ...parents].join(" · "),
        icon: <SpaceGlyph space={grid} />, open: () => onSwitch(grid.id) });
      for (const n of notes[grid.id] ?? []) {
        add({ kind: "Notes", key: grid.id + ":note:" + n.id, name: n.name || "A note",
          where: [path, n.sectionPath].filter(Boolean).join(" › "),
          icon: <PageGlyph />, open: () => openGridNote(grid.id, n) });
      }
      for (const t of tables[grid.id] ?? []) {
        add({ kind: "Tables", key: grid.id + ":table:" + t.id, name: t.name || "A table",
          where: [path, t.sectionPath].filter(Boolean).join(" › "),
          icon: <SheetGlyph />, open: () => openSheet(grid.id, t.id) });
      }
    }
    return direct.concat(related);
  }, [term, grids, notes, tables, onSwitch]);
  const counts = useMemo(() => {
    const n: Counts = { All: matches.length, Grids: 0, Notes: 0, Tables: 0 };
    for (const m of matches) n[m.kind]++;
    return n;
  }, [matches]);
  const results = filter === "All" ? matches : matches.filter((m) => m.kind === filter);
  const selected = Math.min(index, results.length - 1);
  function change(value: string) {
    setQuery(value);
    if (!value.trim()) setFilter("All");
    setIndex(0);
  }
  function choose(result: Match) {
    input.current?.blur();
    change("");
    result.open();
  }
  return (
    <>
      <div className="grid-find-bar">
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
                if (filter !== "All") { setFilter("All"); setIndex(0); }
                else if (query) change("");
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
        {!term && sort}
      </div>
      {term && (matches.length > 0 || filter !== "All") && (
        <GridFilters active={filter} counts={counts} onChange={(kind) => {
          setFilter(kind);
          setIndex(0);
          input.current?.focus();
        }} />
      )}
      <div hidden={!!term} className="grid-browse">{children}</div>
      {term && (
        <>
          <div className="grid-find-count" role="status">{results.length ? results.length + (results.length === 1 ? " result" : " results") : filter === "All" ? "No matching grids, notes or tables" : "No matching " + filter.toLowerCase()}</div>
          <div id={list} key={term + ":" + filter} className="grid-results" role="listbox" aria-label="Search results">
            {results.map((r, i) => (
              <button key={r.key} id={list + "-" + i} type="button" className="pane-row grid-hit" role="option" tabIndex={-1}
                aria-selected={i === selected} aria-label={r.name + ", " + r.kind + ", " + r.where} onClick={() => choose(r)} data-tip={r.name + " · " + r.where}>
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
