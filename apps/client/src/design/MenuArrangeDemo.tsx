import type { CSSProperties, ReactNode } from "react";
import { GridFilters, GridMatchLabel } from "../shell/FindInGrids";
import { SheetGlyph } from "../sheets/GridTablesTree";
import { ChevronGlyph, ContentsGlyph, SectionGlyph, SpaceGlyph } from "../shell/SpaceGlyph";
import type { SpaceKind } from "../lib/grids";
import { HuddleGroup } from "../shell/SideHuddles";
import type { HuddlePlace } from "../lib/huddlePlaces";
import { useState } from "react";
import { PaneViews, type PaneView } from "../shell/PaneViews";
import { IconGrid } from "../shell/IconPicker";
import { PinGlyph } from "../shell/glyphs";
import { viewGlyph } from "../shell/SidePane";
import { LineIcon } from "../lib/gridIcons";
import type { IconName } from "../lib/gridIconPaths";
import type { GridMark, Tint } from "../lib/gridMarksLogic";
import type { WhereBoard } from "@foundation/protocol";
import { AliveGlyph, GridSigns } from "../shell/GridSigns";
import s from "./panel-demos.module.css";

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

type View = "all" | "recent" | "notes" | "tables" | "sessions" | "chats";
const STRIP: PaneView<View>[] = [
  { id: "all", name: "All Grids", hint: "Every grid, as a tree", glyph: viewGlyph("all") },
  { id: "recent", name: "Recent", hint: "The grid you opened last first", glyph: viewGlyph("recent") },
  { id: "notes", name: "Notes", hint: "Your notes", glyph: viewGlyph("notes") },
  { id: "tables", name: "Tables", hint: "Tables on your grids", glyph: viewGlyph("tables") },
  { id: "sessions", name: "Sessions", hint: "Coding sessions", glyph: viewGlyph("sessions"), live: { n: 2, word: "working" } },
  { id: "chats", name: "Chats", hint: "Channels and direct messages", glyph: viewGlyph("chats") },
];
/** who is on these grids and who was, given (this page has no server) */
const MINUTE = 60_000;
const person = (id: string, name: string, color: string) => ({ id, name, color });
const HERE: Record<string, WhereBoard> = {
  "Weekly plan": { people: [person("kai", "Kai Mori", "var(--color-crew-2)"), person("mira", "Mira Lund", "var(--color-crew-4)")], agents: [] },
  "Fan and air path": { people: [], agents: [{ id: "tern", name: "Tern", hue: 1, via: "claude", status: "working", doing: "filling Parts" }] },
};
const WAS: Record<string, [who: string, name: string, minutes: number][]> = {
  "Solar roof": [["you", "Ada Lin", 12], ["kai", "Kai Mori", 95]],
  "Heat pump review": [["mira", "Mira Lund", 240]],
  "Customer visits": [["kai", "Kai Mori", 4300]],
};
const OWNER: Record<string, [id: string, name: string]> = { "Solar roof": ["you", "Ada Lin"], "Weekly plan": ["kai", "Kai Mori"], "Heat pump review": ["you", "Ada Lin"], "Factory floor": ["mira", "Mira Lund"] };
const line = (name: string, icon: IconName, tint?: Tint, d = 0, folder = false) => (
  <div key={name} className="space-row" style={depth(d)}>
    {folder ? <button type="button" className="grid-caret is-open" tabIndex={-1} aria-label={`Fold ${name}`}><ChevronGlyph /></button> : <span className="grid-caret is-none" aria-hidden />}
    <button type="button" className="pane-row space-open" tabIndex={-1}>
      <AliveGlyph boardId={name} all={HERE}><LineIcon name={icon} tint={tint} /></AliveGlyph>
      <span className="pane-label">{name}</span>
      <GridSigns
        grid={{ id: name, name, ...(OWNER[name] ? { owner: { id: OWNER[name][0], name: OWNER[name][1] } } : {}) }}
        me="you"
        all={HERE}
        visits={(WAS[name] ?? []).map(([id, who, m]) => ({ id, name: who, at: Date.now() - m * MINUTE }))}
        server={{ name: "This computer", kind: "computer" }}
      />
    </button>
  </div>
);

/** a menu as wide as it is dragged: which lists say their names, and which signs a grid keeps (spaces.css) */
function MarkedMenu({ width, mark }: { width: number; mark: GridMark }) {
  const [view, setView] = useState<View>("all");
  const pane = { width, padding: "var(--space-3) 0", borderRadius: "var(--radius-pane)" } as CSSProperties;
  return (
    <div className="side-pane is-marked f-paper" style={pane} data-design-menu-width={width}>
      <div className="pane-pick has-views"><PaneViews views={STRIP} now={view} onPick={(v) => setView(v)} /></div>
      <div className="pane-scroll">
        <div className="grid-kind is-pinned">
          <button type="button" className="grid-kind-head" tabIndex={-1}><span className="grid-caret is-open" aria-hidden><ChevronGlyph /></span><PinGlyph size={14} /><span className="grid-kind-name">Pinned</span><span className="pane-when">2</span></button>
          {line("Solar roof", mark.icon ?? "sun", mark.tint)}
          {line("Weekly plan", "calendar-days", "teal")}
        </div>
        <Kind name="Grids" n={5}>
          {line("Heat pump review", "thermometer", "rose", 0, true)}
          <div className="grid-kids" style={depth(0)}>{line("Compressor", "gauge", undefined, 1)}{line("Fan and air path", "fan", undefined, 1)}</div>
          {line("Factory floor", "factory", "blue")}
          {line("Customer visits", "handshake")}
        </Kind>
      </div>
    </div>
  );
}

/** The side menu, refreshed (2026-12-24): its lists as marks, pinned grids, an icon and a colour for each, branches on a line.
 * And what each grid says about itself, at three widths (2026-12-27). */
export function MenuMarksDemo() {
  const [mark, setMark] = useState<GridMark>({ tint: "amber" });
  return (
    <div className={s.marks} data-design-menu-marks>
      {[460, 300, 232].map((w) => <MarkedMenu key={w} width={w} mark={mark} />)}
      <div className={`icon-picker ${s.still}`}><IconGrid name="Solar roof" mark={mark} onSet={setMark} /></div>
    </div>
  );
}
