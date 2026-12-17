import type { CSSProperties, ReactNode } from "react";
import { Grip } from "../shell/MenuGrip";
import { SpaceGlyph } from "../shell/SpaceGlyph";
import type { SpaceKind } from "../lib/grids";

/**
 * All Grids, arranged by hand and sorted (DESIGN §5 Side menu, 2026-12-15, Josh: "I also don't see the left panel all
 * grids section as movable or re-arrangle or re-sortable by different types"). The side menu's own classes
 * (shell/SidePane.tsx, shell/GridContents.tsx, shell/spaces.css), held still: at rest with the grip out under the
 * pointer, and mid-drag with what's held faded and the line where it lands.
 */
const depth = (d: number) => ({ ["--depth" as string]: d }) as CSSProperties;

function Row({ id, name, kind = "grid", d = 0, caret, current, held, at, grip, count }: { id: string; name: string; kind?: SpaceKind; d?: number; caret?: boolean; current?: boolean; held?: boolean; at?: "before" | "after"; grip?: boolean; count?: number }) {
  return (
    <div className={`space-row${current ? " is-current" : ""}${held ? " is-dragging" : ""}${at ? ` is-${at}` : ""}`} style={depth(d)} draggable>
      <Grip shown={grip} />
      {caret ? (
        <button type="button" className="grid-caret is-open" tabIndex={-1} aria-label={`Fold ${name}`}>›</button>
      ) : (
        <span className="grid-caret is-none" aria-hidden />
      )}
      <button type="button" className="pane-row space-open" tabIndex={-1}>
        <span className="pane-glyph" aria-hidden>
          <SpaceGlyph space={{ id, kind }} />
        </span>
        <span className="pane-label">{name}</span>
        {count !== undefined && <span className="pane-when">{count}</span>}
      </button>
    </div>
  );
}
function Kind({ name, n, at, grip, children }: { name: string; n: number; at?: "before" | "after"; grip?: boolean; children?: ReactNode }) {
  return (
    <div className="grid-kind">
      <button type="button" className={`grid-kind-head${at ? ` is-${at}` : ""}`} tabIndex={-1}>
        <Grip shown={grip} />
        <span className="grid-caret is-open" aria-hidden>
          ›
        </span>
        <span className="grid-kind-name">{name}</span>
        <span className="pane-when">{n}</span>
      </button>
      {children}
    </div>
  );
}
function Where({ name, d, at, grip, held }: { name: string; d: number; at?: "before" | "after"; grip?: boolean; held?: boolean }) {
  return (
    <div className={`grid-note-section${held ? " is-dragging" : ""}`}>
    <div className={`grid-note-where${at ? ` is-${at}` : ""}`} style={depth(d)}>
      <button type="button" className="grid-note-where-btn" tabIndex={-1}>
        <Grip shown={grip} />
        <span className="grid-caret" aria-hidden>
          ›
        </span>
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
            <Sort by="Your order" kind />
            <Kind name="Grids" n={3}>
              <Row id="supply" name="Supply" caret current count={4} grip />
              <Where name="Apps" d={1} />
              <Where name="Asks & agents" d={1} />
              <Row id="design" name="Design" />
              <Row id="ops" name="Operations" />
            </Kind>
            <Kind name="Apps" n={1} grip>
              <Row id="crm" name="CRM" kind="app" />
            </Kind>
          </section>
        </div>
        <div className="floor-demo-caption">The selected grid keeps its arrow, icon, grip and count as clear as its name.</div>
      </div>
      <div>
        <div className="side-pane f-paper" style={pane}>
          <section className="pane-group">
            <Sort by="Your order" kind />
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
        <div className="floor-demo-caption">Held: it fades where it was, a line where it lands, then springs there</div>
      </div>
      <div>
        <div className="side-pane f-paper" style={pane}>
          <section className="pane-group">
            <Sort by="Name" kind={false} />
            <Row id="crm" name="CRM" kind="app" />
            <Row id="design" name="Design" />
            <Row id="ops" name="Operations" />
            <Row id="supply" name="Supply" count={4} />
          </section>
        </div>
        <div className="floor-demo-caption">Sorted by name, one list (or by last change; your order kept)</div>
      </div>
    </div>
  );
}
