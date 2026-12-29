/**
 * The line a resize moves, as the grid draws it (App.css `.gutter-trace`, components/GridGutters.tsx): one
 * hairline from the first track to the last, solid in the road between sections, lighter and dashed across a
 * section that spans it. Left: under the pointer. Right: picked to move with others.
 * Then the + it carries (components/LineBead.tsx), and a table folded to its bar (components/TableFold.tsx).
 */

import { useRef, useState, type CSSProperties } from "react";
import { CardBar } from "../components/CardChrome";
import { LineBead } from "../components/LineBead";
import { FoldButton, useTableFold } from "../components/TableFold";

const label: CSSProperties = { position: "absolute", left: "var(--space-4)", top: "var(--space-3)", fontSize: "var(--text-11)", color: "var(--color-dim)" };

function Grid({ picked, caption }: { picked?: boolean; caption: string }) {
  const cls = (through: boolean) => `gutter-trace gutter-trace-row${through ? " is-through" : ""}${picked ? " is-picked" : ""}`;
  // the same two numbers the grid sets, at a zoom of 1
  const w = { "--w": "1.5px", "--dash": "4px" } as CSSProperties;
  return (
    <figure className="section-lines-figure" data-section-lines-demo={picked ? "picked" : "hot"}>
      <div className="section-lines-demo" style={{ position: "relative", width: 400, height: 200, borderRadius: "var(--radius-pane)", overflow: "hidden" }}>
        <div className="grid-frame" style={{ inset: 0 }} />
        <div className="grid-line-v" style={{ left: 200, height: 200 }} />
        <div className="grid-line-h" style={{ top: 100, width: 200 }} />
        <div className="section-card" style={{ left: 8, top: 8, width: 184, height: 84 }}><span style={label}>Stock</span></div>
        <div className="section-card" style={{ left: 8, top: 108, width: 184, height: 84 }}><span style={label}>Runs</span></div>
        <div className="section-card" style={{ left: 208, top: 8, width: 184, height: 184 }}><span style={label}>Parts</span></div>
        <div className={cls(false)} style={{ ...w, left: 0, top: 100, width: 200, animation: "none" }} />
        <div className={cls(true)} style={{ ...w, left: 200, top: 100, width: 200, animation: "none" }} />
      </div>
      <figcaption style={{ marginTop: 8, fontSize: "var(--text-12)", color: "var(--color-mist)" }}>{caption}</figcaption>
    </figure>
  );
}

/** two sections over two, the line between them lit, its + under the pointer or not */
function Bead({ road, caption }: { road: number; caption: string }) {
  const half = road / 2;
  const h = 200 + road;
  const card = (left: number, top: number, name: string) => <div className="section-card" style={{ left, top, width: 200 - half * 2, height: (h - road * 2) / 2 }}><span style={label}>{name}</span></div>;
  return (
    <figure className="section-lines-figure" data-line-bead-demo={road}>
      <div className="section-lines-demo" style={{ position: "relative", width: 400, height: h, borderRadius: "var(--radius-pane)", overflow: "hidden" }}>
        <div className="grid-frame" style={{ inset: 0 }} />
        {card(half, half, "Stock")}
        {card(200 + half, half, "Parts")}
        {card(half, h / 2 + half, "Runs")}
        {card(200 + half, h / 2 + half, "Orders")}
        <div className="gutter-trace gutter-trace-row" style={{ "--w": "1.5px", left: 0, top: h / 2, width: 400, animation: "none" } as CSSProperties} />
        <div className="gutter gutter-row" style={{ left: half, top: h / 2 - 7, width: 200 - road }}>
          <LineBead axis="row" at={60} zoom={1} pushes here={{ box: { left: 0, top: 7 + half, width: 200 - road, height: 100 - road }, span: { c0: 0, c1: 0, r0: 1, r1: 1 }, starts: "empty" }} across={{ box: { left: 0, top: 7 + half, width: 400 - road, height: 60 }, span: { c0: 0, c1: 1, r0: 1, r1: 1 }, starts: "empty" }} kept={false} onAdd={() => {}} />
        </div>
      </div>
      <figcaption style={{ marginTop: 8, fontSize: "var(--text-12)", color: "var(--color-mist)" }}>{caption}</figcaption>
    </figure>
  );
}

const PARTS = [["Part", "Cost", "Lead"], ["Hub", "40", "12"], ["Blade", "95", "30"], ["Shaft", "22", "9"]];

/** a table's bar and its fold, on the grid's own parts; press the chevron */
export function TableFoldDemo() {
  const [folded, setFolded] = useState(true);
  const card = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const width = folded ? 380 : 520;
  const drawn = useTableFold(folded, width, wrap, card);
  return (
    <div style={{ position: "relative", height: 210 }} data-table-fold-demo>
      <div ref={card} className={`table-anchor${folded ? " is-folded" : ""}`} style={{ width }}>
        <div className="table-card">
          <CardBar
            kind="table"
            title={
              <>
                <FoldButton name="Rotor costs" folded={folded} onToggle={() => setFolded(!folded)} />
                <span className="table-name">Rotor costs</span>
                {folded && <span className="table-size">3 rows, 3 columns</span>}
              </>
            }
          />
          <div ref={wrap} className="sheet-wrap" hidden={!drawn}>
            <div className="sheet" hidden={!drawn} style={{ gridTemplateColumns: "repeat(3, 1fr)", gridAutoRows: 36 }}>
              {PARTS.flat().map((x, i) => (
                <div key={i} className="cell" style={{ display: "flex", alignItems: "center", padding: "0 10px" }}>{x}</div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SectionLinesDemo() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
      <Grid caption="Under the pointer, or dragged" />
      <Grid picked caption="Picked to move with others" />
      <Bead road={16} caption="Its +: a section between two, or across the whole line" />
      <Bead road={40} caption="The same on a grid given more room" />
    </div>
  );
}
