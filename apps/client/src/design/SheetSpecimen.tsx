/**
 * `#/design` → Sheet and channels (2026-12-03; the sheet again 2026-12-31): the full-size sheet itself, held still over
 * a made-up table, and the channels under the sections drawn by the real router. Nothing here reads a board.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { BackToGrid } from "../components/BackToGrid";
import { MenuGlyph } from "../components/menuGlyphs";
import { workbook } from "../engine/workbook";
import { Sheet } from "../sheets/Sheet";
import type { PanelTab } from "../sheets/SheetPanel";
import { useAppState, type TableMeta } from "../state/store";
import { PipeRest } from "../shell/PipeParts";
import { polyline, route } from "../shell/wireGeometry";
import "../sheets/sheet.css";

const ROWS = [
  ["Region", "Plan", "Sold", "Of plan", "Status"],
  ["North", "1200", "1380", "=C2/B2", "Ahead"],
  ["South", "900", "610", "=C3/B3", "Behind"],
  ["East", "1500", "1490", "=C4/B4", "On plan"],
  ["West", "700", "910", "=C5/B5", "Ahead"],
  ["Total", "=SUM(B2:B5)", "=SUM(C2:C5)", "=C6/B6", ""],
];
const ID = "design-sheet";

/** the sheet at rest on a formula, a page of its panel open, its numbers formatted and its rules drawn */
export function SheetSpecimen() {
  const st = useAppState();
  const [ready, setReady] = useState(false);
  const [panel, setPanel] = useState<PanelTab | null>("functions");
  const scroller = useRef<HTMLDivElement>(null);
  const take = useRef<((text: string) => void) | null>(null);
  const table = useMemo<TableMeta>(() => {
    const cellFormat: Record<string, Record<string, unknown>> = {};
    for (let r = 1; r < 6; r++) {
      cellFormat[`1,${r}`] = { num: "currency", dp: 0 };
      cellFormat[`2,${r}`] = { num: "currency", dp: 0 };
      cellFormat[`3,${r}`] = { num: "percent" };
    }
    for (let c = 0; c < 5; c++) cellFormat[`${c},5`] = { ...cellFormat[`${c},5`], bold: true, edges: "t" };
    return {
      id: ID,
      sectionId: ID,
      name: "Sales by region",
      x: 0,
      y: 0,
      cols: 5,
      rows: 6,
      float: false,
      bornAt: 0,
      cellFormat,
      marks: [
        { col: 2, r0: 1, r1: 4, test: { op: "bar" }, tone: "info" },
        { col: 3, r0: 1, r1: 4, test: { op: "scale" }, tone: "good" },
        { col: 4, test: { op: "is", value: "Ahead" }, tone: "good" },
        { col: 4, test: { op: "is", value: "Behind" }, tone: "bad" },
      ],
    };
  }, []);
  useEffect(() => {
    workbook.addTable(ID, table.name, table.cols, table.rows);
    workbook.setCells(ID, ROWS.flatMap((row, r) => row.map((raw, c) => ({ c, r, raw }))));
    setReady(true);
    return () => workbook.removeTable(ID);
  }, [table]);
  return (
    <div className="design-stack">
      <div className="chat-seg" role="group" aria-label="The panel's page">
        {(["functions", "names", "flow", "rules", null] as const).map((p) => (
          <button key={p ?? "none"} type="button" className="f-pill" aria-pressed={panel === p} onClick={() => setPanel(p)}>
            {p ?? "closed"}
          </button>
        ))}
      </div>
      <div className="sheet-page design-sheet" style={{ height: 520 }} data-design-sheet inert>
        <header className="sheet-head">
          <BackToGrid onClick={() => {}} />
          <nav className="note-page-path">
            <span className="note-page-crumb">Operations</span>
            <span className="note-page-crumb">Report</span>
          </nav>
          <span className="sheet-title-box" data-words={table.name}>
            <input className="sheet-title" defaultValue={table.name} readOnly aria-label="The table's name" />
          </span>
          <span className="sheet-size">5 × 6</span>
          <span className="sheet-head-acts">
            <span className="rich-btn is-on">
              <MenuGlyph mark="functions" />
            </span>
            <span className="rich-btn">
              <MenuGlyph mark="onGrid" />
            </span>
          </span>
        </header>
        {ready && <Sheet board="" table={table} st={st} close={() => {}} scroller={scroller} panel={panel} setPanel={setPanel} finding={false} setFinding={() => {}} take={take} start={{ c: 3, r: 3 }} />}
      </div>
    </div>
  );
}

/** two sections and the channel between their tables: at rest under the paper, and lit from the reading table's nub */
export function ChannelSpecimen() {
  const scene = (lit: boolean) => {
    const a = { x: 34, y: 44, w: 110, h: 70 };
    const b = { x: 290, y: 74, w: 110, h: 70 };
    const pts = route({ x: a.x + a.w, y: a.y + 14 }, { x: b.x, y: b.y + 14 }, { src: a, dst: b });
    const d = polyline(pts);
    const wires = (
      <svg className={`design-channel-wires${lit ? " is-lifted" : ""}`} width="440" height="180" viewBox="0 0 440 180">
        <g className={`pipe is-live${lit ? " is-hover" : ""}`} style={{ ["--wire-tone" as string]: "var(--color-wire-formula)" }}>
          <g className="pipe-body">
            <PipeRest id={`channel-${lit}`} own={{ pts, starts: true, ends: true }} d={d} />
            <path className="pipe-lane" d={d} />
            <path className="pipe-wire" d={d} />
            <path className="pipe-pulse" pathLength={100} d={d} />
          </g>
        </g>
      </svg>
    );
    return (
      <div className="design-channel" data-design-channel={lit ? "lit" : "rest"}>
        {wires}
        {[
          { x: 14, name: "Inventory", card: a },
          { x: 232, name: "Report", card: b },
        ].map((s) => (
          <div key={s.name} className="design-channel-section" style={{ left: s.x, top: 12, width: 194, height: 156 }}>
            <span>{s.name}</span>
          </div>
        ))}
        {[
          { r: a, name: "Parts", nub: "out" },
          { r: b, name: "Summary", nub: "in" },
        ].map((c) => (
          <div key={c.name} className="design-channel-card" style={{ left: c.r.x, top: c.r.y, width: c.r.w, height: c.r.h }}>
            <b>{c.name}</b>
            <span className={`nub nub-${c.nub}${lit && c.nub === "in" ? " is-lit" : ""}`} data-side={c.nub === "out" ? "right" : "left"} style={{ ["--at" as string]: "14px", ["--wire-tone" as string]: "var(--color-wire-formula)" }} />
          </div>
        ))}
        <em>{lit ? "The pointer on Summary's input: over the cards, flowing" : "At rest: under the sections, a thin line that fades between its ends"}</em>
      </div>
    );
  };
  return (
    <div className="design-channels">
      {scene(false)}
      {scene(true)}
    </div>
  );
}
