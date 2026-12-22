import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { KIND_NAME, gridPath, useConfirmedGrids, type BoardRow } from "../lib/grids";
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

/** Keep the containing section readable even when several parent grids precede it. */
export function GridMatchLabel({ icon, name, where, selected }: Pick<Match, "icon" | "name" | "where"> & { selected: boolean }) {
  const end = where.lastIndexOf(" › ");
  return (
    <>
      <span className="pane-glyph" aria-hidden>{icon}</span>
      <span className="pane-label">
        <span className="grid-hit-name">{name}</span>
        <small>
          {end >= 0 && <><bdi>{where.slice(0, end)}</bdi><span aria-hidden> › </span></>}
          <bdi>{end < 0 ? where : where.slice(end + 3)}</bdi>
        </small>
      </span>
      {selected && <svg className="grid-enter" width="16" height="16" viewBox="0 0 16 16" aria-hidden>
        <path d="M13 3.5v5a2 2 0 0 1-2 2H3m3-3-3 3 3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>}
    </>
  );
}

/** Search the same local indexes as the tree. No new requests and no changes
 * to a person's arrangement, folded sections, or saved board. */
export function FindInGrids({ grids, notes, tables, onSwitch, children, sort }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [picked, setPicked] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useId();
  const available = useConfirmedGrids() !== null;
  const term = query.trim().toLocaleLowerCase();
  const matches = useMemo(() => {
    const direct: Match[] = [];
    if (!term || !available) return direct;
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
  }, [available, term, grids, notes, tables, onSwitch]);
  const counts = useMemo(() => {
    const n: Counts = { All: matches.length, Grids: 0, Notes: 0, Tables: 0 };
    for (const m of matches) n[m.kind]++;
    return n;
  }, [matches]);
  const results = filter === "All" ? matches : matches.filter((m) => m.kind === filter);
  // The index refreshes as people work. If an explicit pick disappears,
  // wait for another arrow press instead of opening its former neighbour.
  const selected = picked === null ? (results.length ? 0 : -1) : results.findIndex((r) => r.key === picked);
  const status = !available ? "Grid list unavailable"
    : !results.length ? (filter === "All" ? "No matching grids, notes or tables" : "No matching " + filter.toLowerCase())
    : selected < 0 ? "Selection unavailable. Choose another result."
    : results.length + (results.length === 1 ? " result" : " results");
  useLayoutEffect(() => {
    if (selected >= 0 && picked !== null) document.getElementById(list + "-" + selected)?.scrollIntoView({ block: "nearest" });
  }, [list, selected, picked]);
  function change(value: string) {
    setQuery(value);
    if (!value.trim()) setFilter("All");
    setPicked(null);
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
                if (filter !== "All") { setFilter("All"); setPicked(null); }
                else if (query) change("");
                else input.current?.blur();
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (selected >= 0) choose(results[selected]);
              } else if (results.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                e.preventDefault();
                const next = e.key === "ArrowDown" ? (selected + 1) % results.length
                  : (selected <= 0 ? results.length : selected) - 1;
                setPicked(results[next].key);
              }
            }}
          />
          {query && <button type="button" aria-label="Clear search" onClick={() => { change(""); input.current?.focus(); }}>
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
              <path d="m4 4 6 6m0-6-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>}
        </div>
        {!term && sort}
      </div>
      {term && (matches.length > 0 || filter !== "All") && (
        <GridFilters active={filter} counts={counts} onChange={(kind) => {
          setFilter(kind);
          setPicked(null);
          input.current?.focus();
        }} />
      )}
      <div hidden={!!term} className="grid-browse">{children}</div>
      {term && (
        <>
          <div className="grid-find-count" role="status">{status}</div>
          <div id={list} key={term + ":" + filter} className="grid-results" role="listbox" aria-label="Search results">
            {results.map((r, i) => (
              <button key={r.key} id={list + "-" + i} type="button" className="pane-row grid-hit" role="option" tabIndex={-1}
                aria-selected={i === selected} aria-label={r.name + ", " + r.kind + ", " + r.where} onClick={() => choose(r)} data-tip={r.name + " · " + r.where}>
                <GridMatchLabel icon={r.icon} name={r.name} where={r.where} selected={i === selected} />
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
