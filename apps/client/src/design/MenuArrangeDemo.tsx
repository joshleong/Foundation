import type { CSSProperties, ReactNode } from "react";
import { GridFilters, GridMatchLabel } from "../shell/FindInGrids";
import { SheetGlyph } from "../sheets/GridTablesTree";
import { ChevronGlyph, ContentsGlyph, SectionGlyph, SpaceGlyph } from "../shell/SpaceGlyph";
import type { SpaceKind } from "../lib/grids";
import { HuddleGroup } from "../shell/SideHuddles";
import type { HuddlePlace } from "../lib/huddlePlaces";

const HUDDLES: HuddlePlace[] = [
  { board: "supply", portal: "h1", name: "Fan shroud review", who: "Ada, Kai", live: true },
  { board: "design", portal: "h2", name: "Design", who: "Mira", live: true },
  { board: "supply", portal: "h3", name: "Standup", who: "", live: false },
];

/**
 * All Grids, arranged by hand and sorted (DESIGN §5 Side menu, 2026-12-15, Josh: "I also don't see the left panel all
 * grids section as movable or re-arrangle or re-sortable by different types"). The side menu's own classes
 * (shell/SidePane.tsx, shell/GridContents.tsx, shell/spaces.css), held still: at rest with the grip out under the
 * pointer, and mid-drag with what's held faded and the line where it lands.
 */
const depth = (d: number) => ({ ["--depth" as string]: d }) as CSSProperties;

function Row({ id, name, kind = "grid", d = 0, caret, current, held, at, count }: { id: string; name: string; kind?: SpaceKind; d?: number; caret?: boolean; current?: boolean; held?: boolean; at?: "before" | "after"; count?: number }) {
  return (
    <div className={`space-row${current ? " is-current" : ""}${held ? " is-dragging" : ""}${at ? ` is-${at}` : ""}`} style={depth(d)} draggable>
      {caret ? (
        <button type="button" className="grid-caret is-open" tabIndex={-1} aria-label={`Fold ${name}`}><ChevronGlyph /></button>
      ) : (
        <span className="grid-caret is-none" aria-hidden />
      )}
      <button type="button" className="pane-row space-open" tabIndex={-1}>
        <span className="pane-glyph" aria-hidden>
          <SpaceGlyph space={{ id, kind }} />
        </span>
        <span className="pane-label">{name}</span>
      </button>
      {count !== undefined && (
        <button type="button" tabIndex={-1} aria-label={`Show notes and tables in ${name}`} className="grid-reveal" aria-expanded={!!caret}>
          <ContentsGlyph size={14} /><span className="pane-when">{count}</span>
        </button>
      )}
    </div>
  );
}
function Kind({ name, n, at, children }: { name: string; n: number; at?: "before" | "after"; children?: ReactNode }) {
  return (
    <div className="grid-kind">
      <button type="button" className={`grid-kind-head${at ? ` is-${at}` : ""}`} tabIndex={-1}>
          <span className="grid-caret is-open" aria-hidden>
          <ChevronGlyph />
        </span>
        <SpaceGlyph space={{ kind: name === "Apps" ? "app" : "grid" }} size={14} />
        <span className="grid-kind-name">{name}</span>
        <span className="pane-when">{n}</span>
      </button>
      {children}
    </div>
  );
}
function Where({ name, d, at, held }: { name: string; d: number; at?: "before" | "after"; held?: boolean }) {
  return (
    <div className={`grid-note-section${held ? " is-dragging" : ""}`}>
    <div className={`grid-note-where${at ? ` is-${at}` : ""}`} style={depth(d)}>
      <button type="button" className="grid-note-where-btn" tabIndex={-1}>
          <span className="grid-caret" aria-hidden>
          <ChevronGlyph />
        </span>
        <SectionGlyph />
        <span className="grid-note-where-name">{name}</span>
        <span className="pane-when">3</span>
      </button>
    </div>
    </div>
  );
}
function Sort({ by, kind }: { by: string; kind: boolean }) {
  return (
    <div className="grid-sort-line">
      <button type="button" className="grid-sort" tabIndex={-1}>
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden>
          <path d="M2 3h8M2 6h5.5M2 9h3" />
        </svg>
        <span>{by}</span>
        {kind && <span className="grid-sort-by">· by kind</span>}
        <svg className="pane-seg-chev" width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M1 2.5l3 3 3-3" />
        </svg>
      </button>
    </div>
  );
}

export function MenuArrangeDemo() {
  const pane = { width: 260, padding: "var(--space-4) 0", borderRadius: "var(--radius-pane)" } as CSSProperties;
  return (
    <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "flex-start" }} data-design-menu-arrange>
      <div>
        <div className="side-pane f-paper" style={pane}>
          <section className="pane-group">
            <div className="grid-find-bar">
              <div className="grid-find">
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
                  <circle cx="6.8" cy="6.8" r="4.6" /><path d="m10.3 10.3 3.4 3.4" />
                </svg>
                <input aria-label="Find in grids" placeholder="Find in grids" tabIndex={-1} readOnly />
              </div>
              <Sort by="Your order" kind />
            </div>
            <HuddleGroup places={HUDDLES} here="supply" />
            <Kind name="Grids" n={3}>
              <Row id="supply" name="Supply" caret current count={4} />
              <Row id="stock" name="Inventory" d={1} />
              <Where name="Apps" d={1} />
              <Where name="Asks & agents" d={1} />
              <Row id="design" name="Design" />
              <Row id="ops" name="Operations" />
            </Kind>
            <Kind name="Apps" n={1}>
              <Row id="crm" name="CRM" kind="app" />
            </Kind>
          </section>
        </div>
        <div className="floor-demo-caption">Huddles come first: who is in a call now, on any grid you can see, then this grid’s own cards. Press one to go to it.</div>
      </div>
      <div>
        <div className="side-pane f-paper" style={pane}>
          <section className="pane-group">
            <Sort by="Your order" kind />
            <HuddleGroup places={[]} onAdd={() => {}} />
            <Kind name="Grids" n={3}>
              <Row id="supply" name="Supply" caret count={4} />
              <Where name="Apps" d={1} held />
              <Where name="Asks & agents" d={1} at="after" />
              <Row id="design" name="Design" held />
              <Row id="ops" name="Operations" at="after" />
            </Kind>
            <Kind name="Apps" n={1}>
              <Row id="crm" name="CRM" kind="app" />
            </Kind>
          </section>
        </div>
        <div className="floor-demo-caption">Drag a row by its name. The line marks where it will land.</div>
      </div>
      <div>
        <div className="side-pane f-paper" style={pane}>
          <section className="pane-group">
            <GridFilters active="Tables" counts={{ All: 5, Grids: 1, Notes: 2, Tables: 2 }} />
            <div className="grid-find-count">2 results</div>
            <div className="grid-results" role="listbox" aria-label="Workshop matches">
              {["Sample register", "Order history"].map((name, i) => (
                <button type="button" className="pane-row grid-hit" role="option" key={name} tabIndex={-1} aria-selected={!i}>
                  <GridMatchLabel icon={<SheetGlyph />} name={name} where="Supply › Workshop" selected={!i} />
                </button>
              ))}
            </div>
          </section>
        </div>
        <div className="floor-demo-caption">Filter by type and check the path before opening a result.</div>
      </div>
    </div>
  );
}
