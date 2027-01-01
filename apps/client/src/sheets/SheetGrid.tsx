/**
 * The cells of the full-size sheet (sheets/Sheet.tsx holds what is picked and written; this draws). Four panes share
 * one scroller: the letters and the frozen rows stay at its top, the numbers and the frozen columns at its left, and
 * the rest scrolls under them. Only the rows and columns in view are drawn, and a row is drawn again only when
 * something in it changed, so a table of five thousand rows scrolls as a short one.
 */
import { memo, useLayoutEffect, useMemo, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { cellFormatAt, columnTypeOf, isTicked, mergeAt, parsePlaceRaw, type CellMerge, type MarkLook } from "@foundation/protocol";
import { isLinkRaw, parseFileRaw, parseImageRaw, workbook } from "../engine/workbook";
import { colToName } from "../engine/formula";
import { CellPicture, CheckGlyph, dateLabel, FunnelGlyph, PlaceGlyph } from "../components/TableView";
import { cellAttrs, cellStyle, cellWords } from "../lib/cellLook";
import { serverUrl } from "../lib/api";
import { linkLabel, openExternal } from "../utils/media";
import type { TableMeta } from "../state/store";
import { a1, ERROR_WORDS, type Range } from "./sheetOps";
import { boxOf, HEAD_H, NUM_W, tracksIn, type Tracks } from "./sheetLayout";

/** what every row needs to draw itself: one object, made again only when one of these changes */
export interface SheetPaint {
  table: TableMeta;
  tracks: Tracks;
  merges: CellMerge[];
  mark: (c: number, r: number) => MarkLook | null;
  years: Set<number>;
  header: boolean;
  canWrite: boolean;
  /** goes up with every change to the table's cells */
  version: number;
  tick(c: number, r: number, on: boolean): void;
}

let pen: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();
/** how wide words are in a cell, without putting them on the page */
export function wordsWidth(text: string, size = 13, bold = false): number {
  const key = `${bold ? "b" : ""}${size}|${text}`;
  const had = widths.get(key);
  if (had !== undefined) return had;
  pen ??= document.createElement("canvas").getContext("2d");
  if (!pen) return text.length * size * 0.55;
  pen.font = `${bold ? 600 : 400} ${size}px ${getComputedStyle(document.documentElement).getPropertyValue("--font-sans") || "sans-serif"}`;
  const w = pen.measureText(text).width;
  if (widths.size > 20_000) widths.clear();
  widths.set(key, w);
  return w;
}
/** the air at a cell's two sides */
export const CELL_AIR = 16;

function face(p: SheetPaint, c: number, r: number): { content: ReactNode; text: string | null; num: boolean } {
  const cell = workbook.getCell(p.table.id, c, r);
  const body = !(p.header && r === 0);
  const type = body ? columnTypeOf(p.table.colTypes, c) : "text";
  if (type === "checkbox" && r < p.table.rows && !cell?.raw.startsWith("=")) {
    const on = isTicked(cell?.raw);
    return {
      num: false,
      text: null,
      content: (
        <button type="button" role="checkbox" aria-checked={on} aria-label={a1(c, r)} className={`cell-check${on ? " is-on" : ""}`} tabIndex={-1} disabled={!p.canWrite} onClick={() => p.tick(c, r, !on)} data-cell-check>
          {on && <CheckGlyph />}
        </button>
      ),
    };
  }
  if (!cell) return { content: null, text: null, num: false };
  const image = parseImageRaw(cell.raw);
  if (image) return { content: <CellPicture src={image.src} name={image.name} />, text: null, num: false };
  const file = parseFileRaw(cell.raw);
  if (file)
    return {
      num: false,
      text: null,
      content: (
        <button type="button" className="link-chip file-chip" tabIndex={-1} title={`${file.name} — ${file.src}`} onClick={() => void openExternal(file.src.startsWith("/files/") ? serverUrl(file.src) : file.src)}>
          <span className="file-chip-ext">{file.ext}</span>
          <span className="link-label">{file.name}</span>
        </button>
      ),
    };
  const place = parsePlaceRaw(cell.raw);
  if (place)
    return {
      num: false,
      text: null,
      content: (
        <span className="cell-place" title={place.address || place.name}>
          <PlaceGlyph />
          <span className="sheet-text">{place.name}</span>
        </span>
      ),
    };
  if (isLinkRaw(cell.raw))
    return {
      num: false,
      text: null,
      content: (
        <button type="button" className="link-chip" tabIndex={-1} title={cell.raw} onClick={() => void openExternal(cell.raw)}>
          <span className="link-label">{linkLabel(cell.raw).label}</span>
        </button>
      ),
    };
  const num = !cell.error && (typeof cell.value === "number" || type === "number");
  const text = type === "date" && !cell.error ? dateLabel(cell.raw.startsWith("=") ? String(cell.value ?? "") : cell.raw) : cellWords(cell, cellFormatAt(p.table.cellFormat, c, r), p.years.has(c));
  return { content: <span className="sheet-text">{text}</span>, text, num };
}

/** one row's cells in a pane, from column `c0` to `c1` */
const Row = memo(function Row({ paint, r, c0, c1, editing, top }: { paint: SheetPaint; r: number; c0: number; c1: number; editing: number | null; top: number }) {
  const { table, tracks: k, merges } = paint;
  const out: ReactNode[] = [];
  let covered = -1;
  for (let c = c0; c <= c1; c++) {
    if (c <= covered) continue;
    const m = merges.length ? mergeAt(merges, c, r) : undefined;
    // a merged block is drawn once, from its first row and column in this pane
    if (m && ((c !== m.c0 && c !== c0) || r !== m.r0)) continue;
    const at = m ? { c: m.c0, r: m.r0 } : { c, r };
    const fmt = cellFormatAt(table.cellFormat, at.c, at.r);
    const mark = paint.mark(at.c, at.r);
    const cell = workbook.getCell(table.id, at.c, at.r);
    const { content, text, num } = face(paint, at.c, at.r);
    const box = boxOf(k, m ?? { c0: c, c1: c, r0: r, r1: r });
    let width = box.width;
    const size = fmt.size ?? 13;
    // words longer than their cell run on over empty neighbours, as in a spreadsheet
    if (!m && text && !num && !cell?.error && !fmt.wrap && (!fmt.align || fmt.align === "left") && !text.includes("\n")) {
      const need = wordsWidth(text, size, !!fmt.bold || (paint.header && r === 0)) + CELL_AIR;
      for (let n = c + 1; need > width && n <= c1 && n < table.cols; n++) {
        if (workbook.getCell(table.id, n, r) || table.cellFormat?.[`${n},${r}`] || (merges.length && mergeAt(merges, n, r)) || paint.mark(n, r) || columnTypeOf(table.colTypes, n) === "checkbox" || editing === n) break;
        width += k.x[n + 1] - k.x[n];
        covered = n;
      }
    }
    const tight = !num || fmt.wrap ? false : !!text && wordsWidth(text, size, !!fmt.bold) + CELL_AIR - 2 > width;
    out.push(
      <div
        key={c}
        id={`sheet-${a1(c, r)}`}
        role="gridcell"
        className={`sheet-cell${paint.header && r === 0 && c < table.cols ? " is-header" : ""}${cell?.error ? " is-err" : ""}${num ? " is-num" : ""}${cell?.raw.startsWith("=") ? " is-formula" : ""}${c >= table.cols || r >= table.rows ? " is-past" : ""}${m ? " is-merged" : ""}`}
        data-cell={a1(c, r)}
        {...cellAttrs(fmt, mark)}
        style={{ left: k.x[m ? m.c0 : c], width, height: box.height, ...cellStyle(fmt, mark) } as CSSProperties}
        title={cell?.error ? ERROR_WORDS[cell.error] : undefined}
      >
        {/* a number that doesn't fit is never cut: a digit short is another number */}
        {editing === c ? null : tight ? <span className="sheet-text is-tight" title={text ?? ""}>{"#".repeat(Math.max(1, Math.floor((width - CELL_AIR) / 8)))}</span> : content}
      </div>,
    );
  }
  return (
    <div className="sheet-row" role="row" aria-rowindex={r + 1} style={{ top, height: k.y[r + 1] - k.y[r] }}>
      {out}
    </div>
  );
});

export interface SheetView {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** where the scroller is looking, told at most once a frame by the browser's own scroll events */
export function useSheetView(scroller: RefObject<HTMLDivElement | null>): SheetView {
  const [view, setView] = useState<SheetView>({ top: 0, left: 0, width: 1200, height: 800 });
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const read = () =>
      setView((v) => {
        const n = { top: el.scrollTop, left: el.scrollLeft, width: el.clientWidth, height: el.clientHeight };
        return v.top === n.top && v.left === n.left && v.width === n.width && v.height === n.height ? v : n;
      });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    el.addEventListener("scroll", read, { passive: true });
    return () => (ro.disconnect(), el.removeEventListener("scroll", read));
  }, [scroller]);
  return view;
}

/** what is drawn over the cells of a pane: given the pane's own origin, in the sheet's measures */
export type Over = (pane: { c0: number; c1: number; r0: number; r1: number }) => ReactNode;

export function SheetPanes({ paint, view, freeze, sel, kind, hiddenRow, editing, over, filtered, marked }: {
  paint: SheetPaint;
  view: SheetView;
  freeze: { rows: number; cols: number };
  sel: Range;
  kind: "cells" | "cols" | "rows";
  hiddenRow: (r: number) => boolean;
  editing: { c: number; r: number } | null;
  over: Over;
  filtered: (c: number) => boolean;
  marked: (c: number) => boolean;
}) {
  const { tracks: k, table } = paint;
  const fw = k.x[freeze.cols];
  const fh = k.y[freeze.rows];
  const width = k.x[k.cols];
  const height = k.y[k.rows];
  const [r0, r1] = tracksIn(k.y, view.top + fh, view.top + Math.max(0, view.height - HEAD_H), 4);
  const [c0, c1] = tracksIn(k.x, view.left + fw, view.left + Math.max(0, view.width - NUM_W), 1);
  const bodyR = Math.max(freeze.rows, r0);
  const bodyC = Math.max(freeze.cols, c0);
  // a merged block whose first row has scrolled off is still drawn from it
  const extra = useMemo(() => {
    const out = new Set<number>();
    for (const m of paint.merges) if (m.r0 < bodyR && m.r1 >= bodyR && m.r0 >= freeze.rows) out.add(m.r0);
    return [...out];
  }, [paint.merges, bodyR, freeze.rows]);
  const rows = (from: number, to: number, a: number, b: number, off: number) => {
    const out: ReactNode[] = [];
    const list = from === bodyR ? [...extra] : [];
    for (let r = from; r <= to; r++) list.push(r);
    for (const r of list) if (!hiddenRow(r) && a <= b) out.push(<Row key={r} paint={paint} r={r} c0={a} c1={b} editing={editing?.r === r ? editing.c : null} top={k.y[r] - off} />);
    return out;
  };
  const number = (r: number, off: number) =>
    hiddenRow(r) ? null : (
      <div key={r} className={`sheet-num${r >= sel.r0 && r <= sel.r1 ? (kind === "rows" ? " is-whole" : " is-on") : ""}${r >= table.rows ? " is-past" : ""}`} style={{ top: k.y[r] - off, height: k.y[r + 1] - k.y[r], width: NUM_W }} data-sheet-row={r} role="rowheader" aria-label={`Row ${r + 1}`}>
        {r + 1}
        {paint.canWrite && r < table.rows && <span className="sheet-grip is-row" data-sheet-grip-row={r} />}
      </div>
    );
  const span = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
  const letter = (c: number) => (
    <div key={c} className={`sheet-colhead${c >= sel.c0 && c <= sel.c1 ? (kind === "cols" ? " is-whole" : " is-on") : ""}${c >= table.cols ? " is-past" : ""}`} style={{ left: k.x[c], width: k.x[c + 1] - k.x[c] }} data-sheet-col={c} role="columnheader" aria-label={`Column ${colToName(c)}`}>
      {colToName(c)}
      {c < table.cols && (filtered(c) || marked(c)) && (
        <span className="sheet-colhead-has">
          {filtered(c) && <FunnelGlyph />}
          {marked(c) && <i data-sheet-marked />}
        </span>
      )}
      {c < table.cols && (
        <button type="button" className="sheet-colhead-more" tabIndex={-1} aria-label={`Column ${colToName(c)}: sort, filter and more`} data-sheet-col-menu={c}>
          <svg width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M1.5 3L4 5.5 6.5 3" />
          </svg>
        </button>
      )}
      {paint.canWrite && c < table.cols && <span className="sheet-grip is-col" data-sheet-grip-col={c} />}
    </div>
  );
  return (
    <div className="sheet-plane" style={{ width: NUM_W + width, height: HEAD_H + height }}>
      <div className="sheet-heads" style={{ height: HEAD_H, width: NUM_W + width }} role="row">
        <div className="sheet-letters" style={{ left: NUM_W }}>
          {span(bodyC, c1).map(letter)}
        </div>
        <div className="sheet-heads-left" style={{ width: NUM_W + fw }}>
          <div className="sheet-corner" style={{ width: NUM_W }} aria-label="Select every cell" data-sheet-corner />
          <div className="sheet-letters" style={{ left: NUM_W }}>
            {span(0, freeze.cols - 1).map(letter)}
          </div>
        </div>
      </div>
      <div className={`sheet-pane is-top${freeze.rows && view.top > 0 ? " is-over" : ""}`} style={{ top: HEAD_H, height: fh, width: NUM_W + width }}>
        <div className="sheet-cells" style={{ left: NUM_W }}>
          {rows(0, freeze.rows - 1, bodyC, c1, 0)}
          {fh > 0 && over({ c0: freeze.cols, c1: k.cols - 1, r0: 0, r1: freeze.rows - 1 })}
        </div>
        <div className={`sheet-pane is-corner${freeze.cols && view.left > 0 ? " is-over" : ""}`} style={{ width: NUM_W + fw, height: fh }}>
          {span(0, freeze.rows - 1).map((r) => number(r, 0))}
          <div className="sheet-cells" style={{ left: NUM_W }}>
            {rows(0, freeze.rows - 1, 0, freeze.cols - 1, 0)}
            {fh > 0 && fw > 0 && over({ c0: 0, c1: freeze.cols - 1, r0: 0, r1: freeze.rows - 1 })}
          </div>
        </div>
      </div>
      <div className={`sheet-pane is-left${freeze.cols && view.left > 0 ? " is-over" : ""}`} style={{ width: NUM_W + fw, height: height - fh }}>
        {span(bodyR, r1).map((r) => number(r, fh))}
        <div className="sheet-cells" style={{ left: NUM_W, top: -fh }}>
          {rows(bodyR, r1, 0, freeze.cols - 1, 0)}
          {fw > 0 && over({ c0: 0, c1: freeze.cols - 1, r0: freeze.rows, r1: k.rows - 1 })}
        </div>
      </div>
      <div className="sheet-cells is-body" style={{ left: NUM_W, top: HEAD_H }}>
        {rows(bodyR, r1, bodyC, c1, 0)}
        {over({ c0: freeze.cols, c1: k.cols - 1, r0: freeze.rows, r1: k.rows - 1 })}
      </div>
    </div>
  );
}
