/**
 * The full-size sheet at work (2026-12-31, Josh: "let's get it up to excel level of functionality and capabilties"):
 * what is picked, what is being written, and what the keyboard, the pointer and the clipboard do. SheetGrid.tsx draws
 * the cells, SheetRibbon.tsx the tools over them, SheetPanel.tsx the panel that opens beside them.
 *
 * It edits the table its card shows, in the same workbook: an edit here is an edit there, for everyone on the grid, and
 * one step for undo. Past the table's last column and row the sheet goes on blank; writing there makes the table larger.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { cellFormatAt, COLUMN_TYPES, columnTypeOf, compileMarks, growToMerges, isTicked, mergeAt, parsePlaceRaw, percentLook, placeRaw, readFreeze, readMarks, readMerges, readMoney, TABLE_MAX_COLS, TABLE_MAX_ROWS } from "@foundation/protocol";
import { lookUpAddress } from "../components/geocode";
import { openContextMenu, type MenuItem } from "../components/ContextMenu";
import { TableFeed } from "../components/TableFeed";
import { TableRules } from "../components/TableRules";
import { CLEAR_LOOK, toggleCellFormat } from "../components/TableFormatBar";
import { pictureIntoCell, TYPE_LABEL } from "../components/TableView";
import { colToName, type CellValue } from "../engine/formula";
import { workbook, type Precedent } from "../engine/workbook";
import { cellWords } from "../lib/cellLook";
import { formatValue, yearColumns } from "../lib/cellText";
import { formatKey, keys } from "../lib/keys";
import { enterCol, tabbed, type TabRun } from "../lib/tabRun";
import {
  cellShown, clearTableFilters, deleteTableCols, deleteTableRows, getState, growTable, hasHeaderRow, insertTableCols, insertTableRows, mergeTableCells, moveTableCols, moveTableRows,
  placeTableFormats, requestSnap, resizeTable, setCellFormat, setColumnFilter, setColumnType, setColWidth, setRowHeight, setTableHeaderRow, sortTableRows, unmergeTableCells, visibleRows, type AppState, type TableMeta,
} from "../state/store";
import { getUi, setUi, toast, useUi } from "../state/ui";
import { activeBoard } from "../sync/board";
import { FormulaField, type Typed } from "./FormulaField";
import { fillOut } from "./sheetFill";
import { CELL_AIR, SheetPanes, useSheetView, wordsWidth, type Over, type SheetPaint } from "./SheetGrid";
import { boxOf, cardRowH, COL_W, dataEdge, HEAD_H, NUM_W, regionAt, ROW_H, stepFrom, stepOver, trackAt, tracksOf } from "./sheetLayout";
import { a1, closeFormula, ERROR_WORDS, fillCells, fromTsv, inRange, isOne, rangeA1, rangeOf, shiftRaw, statsOf, tileBlock, toTsv, typingAt, type Pos, type Range } from "./sheetOps";
import { SheetFind } from "./SheetFind";
import { SheetPanel, type PanelTab } from "./SheetPanel";
import { cycleRef, pointText, readPlace, refsIn } from "./sheetRefs";
import { SheetRibbon } from "./SheetRibbon";
import { FUNCTIONS } from "../engine/formula";

const MOD = (e: { metaKey: boolean; ctrlKey: boolean }) => e.metaKey || e.ctrlKey;
const ARROWS: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

interface Held {
  c: number;
  r: number;
  raw: string;
  value: string;
  format: unknown;
}
/** what was last copied from a sheet here, so a paste of the same text brings its formulas and looks as well */
let held: { text: string; table: string; cut: boolean; rows: Held[][]; range: Range } | null = null;

type Editing = { c: number; r: number; from: "cell" | "bar"; /** begun by typing over the cell: an arrow key writes it and moves on */ over: boolean };
type Write = { c: number; r: number; raw: string };

export function Sheet({ board, table, st, close, scroller, panel, setPanel, finding, setFinding, take, start }: {
  board: string;
  table: TableMeta;
  st: AppState;
  close(): void;
  scroller: RefObject<HTMLDivElement | null>;
  panel: PanelTab | null;
  setPanel(p: PanelTab | null): void;
  finding: boolean;
  setFinding(on: boolean): void;
  /** set here: cells from a file, written at the picked cell as a paste is */
  take: RefObject<((text: string) => void) | null>;
  /** the cell picked as it opens, when its card says none (#/design) */
  start?: Pos;
}) {
  const id = table.id;
  const canWrite = useUi().role !== "viewer" && !activeBoard()?.isReadOnly;
  const [version, setVersion] = useState(0);
  // until the first gesture here, keep the card's whole pick, its merged cells included
  const [opening] = useState(() => getUi().tableOpen?.selection);
  const [anchor, setAnchor] = useState<Pos>(opening?.anchor ?? start ?? { c: 0, r: 0 });
  const [far, setFar] = useState<Pos>(opening?.far ?? opening?.anchor ?? start ?? { c: 0, r: 0 });
  const [kind, setKind] = useState<"cells" | "cols" | "rows">("cells");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [typed, setTyped] = useState<Typed>({ text: "", caret: 0 });
  /** where the caret goes when the change wasn't typed */
  const [caretTo, setCaretTo] = useState<number | null>(null);
  const [goTo, setGoTo] = useState<string | null>(null);
  const [hint, setHint] = useState(0);
  const [barOpen, setBarOpen] = useState(false);
  const [filling, setFilling] = useState<Range | null>(null);
  const [painter, setPainter] = useState<Held[][] | null>(null);
  const [ants, setAnts] = useState<Range | null>(null);
  const [rules, setRules] = useState<{ col: number; at: { x: number; y: number } } | null>(null);
  const cellField = useRef<HTMLTextAreaElement>(null);
  const barField = useRef<HTMLTextAreaElement>(null);
  const pictureFor = useRef<Pos | null>(null);
  const pictureInput = useRef<HTMLInputElement>(null);
  /** a reference being written by pointing: where it stands in the text, and the cells it runs between */
  const pointing = useRef<{ from: number; to: number; a: Pos; b: Pos } | null>(null);
  /** a pull begun on the sheet and not yet let go: the editor's blur on the way is not the end of the writing */
  const pulling = useRef(false);
  const leaving = useRef(false);
  const tabRun = useRef<TabRun | null>(null);
  const valuesOnly = useRef(false);

  useEffect(() => workbook.subscribe(id, () => setVersion((n) => n + 1)), [id]);

  // ----- what the sheet is made of -----
  const merges = useMemo(() => readMerges(table.merges), [table.merges]);
  const header = hasHeaderRow(table);
  const view = useSheetView(scroller);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shownRows = useMemo(() => (table.filters?.some(Boolean) ? new Set(visibleRows(table)) : null), [table, version]);
  const hiddenRow = useCallback((r: number) => !!shownRows && r < table.rows && !shownRows.has(r), [shownRows, table.rows]);
  const sel = useMemo(() => growToMerges(rangeOf(anchor, far), merges), [anchor, far, merges]);
  /** the sheet goes on past the table for someone who can write in it */
  const reach = useMemo(() => {
    if (!canWrite) return { cols: table.cols, rows: table.rows };
    return {
      cols: Math.max(table.cols, Math.min(TABLE_MAX_COLS, Math.max(table.cols + 4, sel.c1 + 3, table.cols + Math.ceil(view.width / COL_W)))),
      rows: Math.max(table.rows, Math.min(TABLE_MAX_ROWS, Math.max(table.rows + 12, sel.r1 + 6, table.rows + Math.ceil(view.height / ROW_H)))),
    };
  }, [canWrite, table.cols, table.rows, sel.c1, sel.r1, view.width, view.height]);
  const tracks = useMemo(() => tracksOf(table, reach.cols, reach.rows, hiddenRow), [table, reach, hiddenRow]);
  const freeze = useMemo(() => {
    const f = readFreeze(table.freeze) ?? { rows: header ? 1 : 0, cols: 0 };
    const rows = Math.min(f.rows, table.rows);
    const cols = Math.min(f.cols, table.cols);
    // never so much that nothing is left to scroll
    return { rows: tracks.y[rows] > view.height * 0.7 ? 0 : rows, cols: tracks.x[cols] > view.width * 0.7 ? 0 : cols };
  }, [table.freeze, header, table.rows, table.cols, tracks, view.height, view.width]);

  const rawAt = useCallback((c: number, r: number) => workbook.getCell(id, c, r)?.raw ?? "", [id]);
  const filled = useCallback((c: number, r: number) => rawAt(c, r) !== "", [rawAt]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const years = useMemo(() => yearColumns(workbook.getTable(id)?.cells ?? []), [id, version]);
  const wordsAt = useCallback((c: number, r: number) => cellWords(workbook.getCell(id, c, r), cellFormatAt(getState().tables[id]?.cellFormat, c, r), years.has(c)), [id, years]);

  const backToSheet = useCallback(() => {
    leaving.current = true;
    scroller.current?.focus({ preventScroll: true });
    leaving.current = false;
  }, [scroller]);

  // ----- writing cells -----
  /** room for these cells, or a word about why there is none */
  const room = useCallback(
    (c: number, r: number) => {
      if (growTable(id, c, r)) return true;
      toast(`A table holds at most ${TABLE_MAX_COLS} columns and ${TABLE_MAX_ROWS.toLocaleString()} rows`, "warn");
      return false;
    },
    [id],
  );
  const write = useCallback(
    (cells: Write[], formats: Array<{ c: number; r: number; format: unknown }> = []) => {
      if (!canWrite) return false;
      const changed = cells.filter((x) => rawAt(x.c, x.r) !== x.raw);
      const hold = [...changed.filter((x) => x.raw !== ""), ...formats.filter((x) => x.format)];
      if (hold.length && !room(Math.max(...hold.map((x) => x.c)), Math.max(...hold.map((x) => x.r)))) return false;
      if (changed.length) workbook.setCells(id, changed);
      if (formats.length) placeTableFormats(id, formats);
      return true;
    },
    [canWrite, id, rawAt, room],
  );
  const seenRows = useCallback((g: Range) => Array.from({ length: g.r1 - g.r0 + 1 }, (_, i) => g.r0 + i).filter((r) => !hiddenRow(r)), [hiddenRow]);
  const clear = useCallback(
    (g: Range) => {
      const cells: Write[] = [];
      for (const r of seenRows(g)) for (let c = g.c0; c <= g.c1; c++) if (rawAt(c, r)) cells.push({ c, r, raw: "" });
      write(cells);
    },
    [rawAt, seenRows, write],
  );

  // ----- where the sheet looks -----
  const reveal = useCallback(
    (p: Pos) => {
      const el = scroller.current;
      if (!el) return;
      const k = tracks;
      const c = Math.min(p.c, k.cols - 1);
      const r = Math.min(p.r, k.rows - 1);
      const fw = k.x[freeze.cols];
      const fh = k.y[freeze.rows];
      if (c >= freeze.cols) {
        if (k.x[c] - fw < el.scrollLeft) el.scrollLeft = k.x[c] - fw;
        else if (k.x[c + 1] + NUM_W > el.scrollLeft + el.clientWidth) el.scrollLeft = Math.min(k.x[c] - fw, k.x[c + 1] + NUM_W - el.clientWidth);
      }
      if (r >= freeze.rows) {
        if (k.y[r] - fh < el.scrollTop) el.scrollTop = k.y[r] - fh;
        else if (k.y[r + 1] + HEAD_H > el.scrollTop + el.clientHeight) el.scrollTop = Math.min(k.y[r] - fh, k.y[r + 1] + HEAD_H - el.clientHeight);
      }
    },
    [scroller, tracks, freeze],
  );
  useLayoutEffect(() => {
    if (opening) reveal(opening.anchor);
    // once, as it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickRange = useCallback(
    (g: Range, as: "cells" | "cols" | "rows" = "cells", show = true) => {
      const a = { c: g.c0, r: g.r0 };
      setAnchor(a);
      setFar({ c: g.c1, r: g.r1 });
      setKind(as);
      if (show) reveal(a);
    },
    [reveal],
  );
  const pick = useCallback(
    (p: Pos, extend = false) => {
      const q = { c: Math.max(0, Math.min(TABLE_MAX_COLS - 1, p.c)), r: Math.max(0, Math.min(TABLE_MAX_ROWS - 1, p.r)) };
      if (!canWrite) (q.c = Math.min(q.c, table.cols - 1)), (q.r = Math.min(q.r, table.rows - 1));
      const m = mergeAt(merges, q.c, q.r);
      const at = m && !extend ? { c: m.c0, r: m.r0 } : q;
      if (!extend) setAnchor(at);
      setFar(at);
      setKind("cells");
      reveal(at);
    },
    [canWrite, merges, reveal, table.cols, table.rows],
  );

  // someone else may take out rows or columns while they are picked
  useEffect(() => {
    if (canWrite) return;
    setAnchor((p) => (p.c < table.cols && p.r < table.rows ? p : { c: Math.min(p.c, table.cols - 1), r: Math.min(p.r, table.rows - 1) }));
  }, [canWrite, table.cols, table.rows]);

  // ----- writing in a cell -----
  const put = useCallback((text: string, caret = text.length) => {
    setTyped({ text, caret });
    setCaretTo(caret);
  }, []);
  const begin = useCallback(
    (p: Pos, seed?: string, from: "cell" | "bar" = "cell") => {
      if (!canWrite) return;
      const m = mergeAt(merges, p.c, p.r);
      const at = m ? { c: m.c0, r: m.r0 } : p;
      setAnchor(at);
      setFar(at);
      setKind("cells");
      setAnts(null);
      setEditing({ ...at, from, over: seed !== undefined && from === "cell" });
      put(seed ?? parsePlaceRaw(rawAt(at.c, at.r))?.address ?? rawAt(at.c, at.r));
      pointing.current = null;
      setHint(0);
    },
    [canWrite, merges, put, rawAt],
  );

  /** what was typed, into cells: a percentage shows as one, a place is looked up, an open bracket is closed */
  const keep = useCallback(
    (cells: Pos[], words: string) => {
      const text = closeFormula(words);
      const t = getState().tables[id];
      if (!t) return true;
      const look = percentLook(text);
      const formats = look ? cells.filter((p) => !cellFormatAt(t.cellFormat, p.c, p.r).num).map((p) => ({ ...p, format: { ...(t.cellFormat?.[`${p.c},${p.r}`] ?? {}), ...look } })) : [];
      const places = cells.filter((p) => columnTypeOf(t.colTypes, p.c) === "place" && text.trim() && !text.startsWith("=") && !(hasHeaderRow(t) && p.r === 0));
      const same = places.filter((p) => {
        const was = parsePlaceRaw(rawAt(p.c, p.r));
        return was && (was.address === text.trim() || was.name === text.trim());
      });
      if (!write(cells.filter((p) => !same.includes(p)).map((p) => ({ ...p, raw: text })), formats)) return false;
      const look4 = places.filter((p) => !same.includes(p));
      if (look4.length)
        void lookUpAddress(text.trim()).then(
          ({ hits }) => {
            if (!hits[0]) return toast(`Nothing found for “${text.trim()}”`, "warn");
            workbook.setCells(id, look4.filter((p) => rawAt(p.c, p.r) === text).map((p) => ({ ...p, raw: placeRaw(hits[0]) })));
          },
          (e: Error) => toast(e.message, "warn"),
        );
      return true;
    },
    [id, rawAt, write],
  );

  const moveFrom = useCallback(
    (p: Pos, move: "down" | "up" | "right" | "left" | "stay") => {
      if (move === "stay") return pick(p);
      const m = mergeAt(merges, p.c, p.r);
      const box = { cols: TABLE_MAX_COLS, rows: TABLE_MAX_ROWS };
      if (move === "right" || move === "left") {
        const q = stepFrom(p, move === "right" ? 1 : -1, 0, box, m, hiddenRow);
        tabRun.current = tabbed(tabRun.current, p.c, p.r, q.c);
        return pick(q);
      }
      const q = stepFrom(p, 0, move === "down" ? 1 : -1, box, m, hiddenRow);
      pick({ c: enterCol(tabRun.current, p.c, p.r), r: q.r });
    },
    [hiddenRow, merges, pick],
  );

  const commit = useCallback(
    (move: "down" | "right" | "left" | "up" | "stay", everywhere = false) => {
      if (!editing) return;
      const p = { c: editing.c, r: editing.r };
      const cells = everywhere ? seenRows(sel).flatMap((r) => Array.from({ length: sel.c1 - sel.c0 + 1 }, (_, i) => ({ c: sel.c0 + i, r }))) : [p];
      if (!keep(cells, typed.text)) return;
      setEditing(null);
      pointing.current = null;
      // Enter on the last row makes the next one: a list grows as it is typed
      const now = getState().tables[id];
      if (move === "down" && now && p.r === now.rows - 1 && typed.text.trim()) resizeTable(id, now.cols, now.rows + 1);
      if (!everywhere) moveFrom(p, move);
      backToSheet();
    },
    [backToSheet, editing, id, keep, moveFrom, seenRows, sel, typed.text],
  );
  const cancel = useCallback(() => {
    setEditing(null);
    pointing.current = null;
    backToSheet();
  }, [backToSheet]);

  useLayoutEffect(() => {
    if (!editing) return;
    const el = editing.from === "bar" ? barField.current : cellField.current;
    if (el && document.activeElement !== el) {
      el.focus({ preventScroll: true });
      el.setSelectionRange(typed.caret, typed.caret);
    }
    // as it opens, or moves between the bar and the cell
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const before = typed.text.slice(0, typed.caret);
  const typing = useMemo(() => (editing ? typingAt(before) : null), [editing, before]);
  const suggested = typing?.suggest ?? [];
  const accept = (name: string) => {
    const at = typed.caret - (typing?.partial.length ?? 0);
    put(`${typed.text.slice(0, at)}${name}(${typed.text.slice(typed.caret)}`, at + name.length + 1);
    setHint(0);
  };
  const onType = (t: Typed) => {
    setTyped(t);
    setCaretTo(null);
    pointing.current = null;
    setHint(0);
  };
  /** write a name, a function or a reference into the formula, beginning one if nothing is being written */
  const insert = (ref: string) => {
    if (!canWrite) return;
    pointing.current = null;
    if (editing) {
      const text = typed.text === "" ? "=" : typed.text;
      const at = typed.text === "" ? 1 : typed.caret;
      put(text.slice(0, at) + ref + text.slice(at), at + ref.length);
      (editing.from === "bar" ? barField : cellField).current?.focus({ preventScroll: true });
      return;
    }
    const was = rawAt(anchor.c, anchor.r);
    begin(anchor, (was.startsWith("=") ? was : "=") + ref, "bar");
  };
  /** the reference being pointed at now runs between these cells */
  const point = (a: Pos, b: Pos) => {
    const was = pointing.current;
    const from = was?.from ?? typed.caret;
    const to = was?.to ?? typed.caret;
    const ref = pointText(a, b);
    pointing.current = { from, to: from + ref.length, a, b };
    setTyped((t) => ({ text: t.text.slice(0, from) + ref + t.text.slice(to), caret: from + ref.length }));
    setCaretTo(from + ref.length);
  };
  const canPoint = !!editing && typed.text.startsWith("=") && (!!typing?.wantsRef || !!pointing.current);

  const editorKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    const go = ARROWS[e.key];
    if (e.nativeEvent.isComposing) return;
    if (suggested.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setHint((n) => (n + (e.key === "ArrowDown" ? 1 : suggested.length - 1)) % suggested.length);
    } else if (suggested.length && ((e.key === "Tab" && !e.shiftKey) || (e.key === "Enter" && hint > 0))) {
      e.preventDefault();
      accept(suggested[hint]);
    } else if (e.key === "Enter" && e.altKey) {
      e.preventDefault();
      put(`${typed.text.slice(0, typed.caret)}\n${typed.text.slice(typed.caret)}`, typed.caret + 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      commit(e.shiftKey ? "up" : MOD(e) ? "stay" : "down", MOD(e));
    } else if (e.key === "Tab") {
      e.preventDefault();
      commit(e.shiftKey ? "left" : "right");
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancel();
    } else if (e.key === "F4") {
      const next = cycleRef(typed.text, typed.caret);
      if (!next) return;
      e.preventDefault();
      pointing.current = null;
      put(next.text, next.caret);
    } else if (go && canPoint && !MOD(e)) {
      // an arrow while a formula wants a cell walks to it, as the pointer would press it
      e.preventDefault();
      const was = pointing.current;
      const from = was ? was.b : { c: editing!.c, r: editing!.r };
      const to = stepFrom(from, go[0], go[1], reach, undefined, hiddenRow);
      point(e.shiftKey && was ? was.a : to, to);
      reveal(to);
    } else if (go && editing?.over && !typed.text.startsWith("=") && !e.shiftKey && !MOD(e)) {
      e.preventDefault();
      commit(go[0] > 0 ? "right" : go[0] < 0 ? "left" : go[1] > 0 ? "down" : "up");
    }
  };

  // ----- the pointer -----
  const posAt = (x: number, y: number): Pos | null => {
    const el = scroller.current;
    if (!el) return null;
    const box = el.getBoundingClientRect();
    const k = tracks;
    const px = x - box.left - NUM_W;
    const py = y - box.top - HEAD_H;
    const cx = px < k.x[freeze.cols] ? px : px + el.scrollLeft;
    const cy = py < k.y[freeze.rows] ? py : py + el.scrollTop;
    return { c: trackAt(k.x, Math.max(0, cx)), r: trackAt(k.y, Math.max(0, cy)) };
  };
  // the latest of everything a pull reads, so a pull begun before a scroll goes on by the sheet as it is now
  const live = useRef({ posAt, point });
  live.current = { posAt, point };
  /** follow the pointer until it is let go; near an edge, or past it, the sheet scrolls on under it */
  const pull = (e: { clientX: number; clientY: number }, over: (p: Pos, at: { x: number; y: number }) => void, done?: () => void) => {
    let at = { x: e.clientX, y: e.clientY };
    let raf = 0;
    pulling.current = true;
    const turn = () => {
      const p = live.current.posAt(at.x, at.y);
      if (p) over(p, at);
    };
    const edge = () => {
      const el = scroller.current;
      if (!el) return;
      const b = el.getBoundingClientRect();
      const by = (v: number, lo: number, hi: number) => (v < lo ? Math.max(-28, (v - lo) / 3) : v > hi ? Math.min(28, (v - hi) / 3) : 0);
      const dx = by(at.x, b.left + NUM_W, b.right - 12);
      const dy = by(at.y, b.top + HEAD_H, b.bottom - 12);
      if (dx || dy) {
        el.scrollBy(dx, dy);
        turn();
      }
      raf = requestAnimationFrame(edge);
    };
    raf = requestAnimationFrame(edge);
    const move = (ev: PointerEvent) => {
      at = { x: ev.clientX, y: ev.clientY };
      turn();
    };
    const up = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      pulling.current = false;
      done?.();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  /** the widest words of a column, as they are drawn: a double press on its edge */
  const fitCol = (c: number) => {
    let w = 40;
    for (let r = 0; r < table.rows; r++) {
      const f = cellFormatAt(table.cellFormat, c, r);
      const words = wordsAt(c, r);
      if (words && !words.includes("::")) w = Math.max(w, ...words.split("\n").map((s) => wordsWidth(s, f.size ?? 13, !!f.bold || (header && r === 0)) + CELL_AIR + 8));
    }
    setColWidth(id, c, Math.ceil(w));
  };

  const applyPainter = (g: Range) => {
    if (!painter) return;
    const put = tileBlock(painter, isOne(g) ? { ...g, c1: g.c0 + painter[0].length - 1, r1: g.r0 + painter.length - 1 } : g, hiddenRow);
    write([], put.map((x) => ({ c: x.c, r: x.r, format: x.from.format })));
    setPainter(null);
  };

  const onDown = (e: React.PointerEvent) => {
    const t = e.target as HTMLElement;
    if (e.button !== 0 || t.closest("input, textarea, a, button:not(.sheet-colhead-more), .sheet-pop")) return;
    const touch = e.pointerType === "touch";
    const more = t.closest<HTMLElement>("[data-sheet-col-menu]");
    if (more) return;
    const gripC = t.closest<HTMLElement>("[data-sheet-grip-col]");
    const gripR = t.closest<HTMLElement>("[data-sheet-grip-row]");
    if (gripC || gripR) {
      e.preventDefault();
      const col = !!gripC;
      const i = Number(gripC?.dataset.sheetGripCol ?? gripR?.dataset.sheetGripRow);
      const edges = col ? tracks.x : tracks.y;
      const was = edges[i + 1] - edges[i];
      const x0 = col ? e.clientX : e.clientY;
      // the edge pulled sizes every whole column or row picked with it
      const g = kind === (col ? "cols" : "rows") && i >= (col ? sel.c0 : sel.r0) && i <= (col ? sel.c1 : sel.r1) ? (col ? [sel.c0, sel.c1] : [sel.r0, sel.r1]) : [i, i];
      const many = Array.from({ length: Math.min(g[1], (col ? table.cols : table.rows) - 1) - g[0] + 1 }, (_, n) => g[0] + n);
      const move = (ev: PointerEvent) => {
        const px = was + (col ? ev.clientX : ev.clientY) - x0;
        for (const n of many) if (col) setColWidth(id, n, px);
        else setRowHeight(id, n, cardRowH(px));
      };
      const up = () => (window.removeEventListener("pointermove", move), window.removeEventListener("pointerup", up));
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    const p = posAt(e.clientX, e.clientY);
    if (!p) return;
    // a formula that wants a cell takes the one pressed (and the ones pulled over)
    if (canPoint && !t.closest(".sheet-num, .sheet-colhead, .sheet-corner") && !(editing!.c === p.c && editing!.r === p.r)) {
      e.preventDefault();
      point(p, p);
      pull(e, (q) => live.current.point(p, q), () => {
        (editing!.from === "bar" ? barField : cellField).current?.focus({ preventScroll: true });
        // the next press begins another reference, not a change of this one
        pointing.current = null;
      });
      return;
    }
    if (editing) commit("stay");
    if (!touch) e.preventDefault();
    scroller.current?.focus({ preventScroll: true });
    tabRun.current = null;
    if (t.closest("[data-sheet-corner]")) return pickRange({ c0: 0, r0: 0, c1: table.cols - 1, r1: table.rows - 1 }, "cells", false);
    const head = t.closest<HTMLElement>("[data-sheet-col]");
    const num = t.closest<HTMLElement>("[data-sheet-row]");
    if (head || num) {
      const i = Number(head?.dataset.sheetCol ?? num?.dataset.sheetRow);
      const as = head ? "cols" : "rows";
      const from = e.shiftKey && kind === as ? (head ? anchor.c : anchor.r) : i;
      const run = (to: number) => pickRange(head ? { c0: Math.min(from, to), c1: Math.max(from, to), r0: 0, r1: table.rows - 1 } : { c0: 0, c1: table.cols - 1, r0: Math.min(from, to), r1: Math.max(from, to) }, as, false);
      run(i);
      if (!touch) pull(e, (q) => run(head ? q.c : q.r));
      return;
    }
    if (t.closest("[data-sheet-fill]")) {
      const g = sel;
      const reachOf = (q: Pos): Range => {
        const down = q.r > g.r1 ? q.r - g.r1 : q.r < g.r0 ? q.r - g.r0 : 0;
        const right = q.c > g.c1 ? q.c - g.c1 : q.c < g.c0 ? q.c - g.c0 : 0;
        if (!down && !right) return g;
        return Math.abs(down) >= Math.abs(right) ? { ...g, r0: Math.min(g.r0, g.r0 + down), r1: Math.max(g.r1, g.r1 + down) } : { ...g, c0: Math.min(g.c0, g.c0 + right), c1: Math.max(g.c1, g.c1 + right) };
      };
      let to = g;
      pull(e, (q) => setFilling((to = reachOf(q))), () => {
        setFilling(null);
        fillTo(g, to);
      });
      return;
    }
    if (e.shiftKey) pick(p, true);
    else pick(p);
    if (touch) return;
    let last = p;
    pull(
      e,
      (q) => {
        if (q.c === last.c && q.r === last.r) return;
        last = q;
        setFar(q);
      },
      () => painter && applyPainter(growToMerges(rangeOf(p, last), merges)),
    );
  };
  const fillTo = (from: Range, to: Range) => {
    if (from.c0 === to.c0 && from.c1 === to.c1 && from.r0 === to.r0 && from.r1 === to.r1) return;
    const out = fillOut(from, to, rawAt).filter((x) => !hiddenRow(x.r));
    const fm = getState().tables[id]?.cellFormat;
    if (write(out, out.map((x) => ({ c: x.c, r: x.r, format: fm?.[`${x.like.c},${x.like.r}`] })))) pickRange(to, "cells", false);
  };

  // ----- the menus -----
  const refused = (done: boolean) => void (done || toast("Merged cells run across the rows or columns that would move. Unmerge them first", "warn"));
  const count = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);
  const clip = (g: Range): MenuItem[] => [
    { row: "edit", icon: "✂", label: `Cut  ${keys("mod+X")}`, disabled: !canWrite, action: () => void navigator.clipboard?.writeText(hold(g, true)).then(() => clear(g)) },
    { row: "edit", icon: "⧉", label: `Copy  ${keys("mod+C")}`, action: () => void navigator.clipboard?.writeText(hold(g, false)) },
    { row: "edit", icon: "⎘", label: `Paste  ${keys("mod+V")}`, disabled: !canWrite, action: () => pasteFromMenu(false) },
    { row: "edit", short: "123", label: `Paste the values only  ${keys("mod+shift+V")}`, disabled: !canWrite, action: () => pasteFromMenu(true) },
    { row: "edit", icon: "⌫", label: isOne(g) ? "Clear the cell" : "Clear these cells", disabled: !canWrite, action: () => clear(g) },
  ];
  const pasteFromMenu = (plain: boolean) =>
    void navigator.clipboard
      ?.readText()
      .then((text) => text && pasteText(text, plain))
      .catch(() => toast(`The clipboard can't be read here: press ${keys("mod+V")} on the sheet`, "warn"));
  const isCell = (g: Range) => isOne(g) || merges.some((m) => m.c0 === g.c0 && m.r0 === g.r0 && m.c1 === g.c1 && m.r1 === g.r1);
  const merge = (each: "all" | "rows" | "cols") => {
    if (!room(sel.c1, sel.r1)) return;
    const emptied = mergeTableCells(id, sel, each);
    if (emptied) toast(`Merged. The top-left cell keeps its words; ${emptied === 1 ? "1 other cell was" : `${emptied} other cells were`} emptied`);
  };
  const mergeItems = (g: Range): MenuItem[] => {
    const rows = g.r1 - g.r0 + 1;
    const cols = g.c1 - g.c0 + 1;
    const touches = merges.some((m) => m.c0 <= g.c1 && g.c0 <= m.c1 && m.r0 <= g.r1 && g.r0 <= m.r1);
    return [
      ...(!isCell(g) ? [{ mark: "merge" as const, icon: "⊞", label: "Merge these cells", hint: "One cell; the top-left keeps its words", disabled: !canWrite, action: () => merge("all") }] : []),
      ...(!isCell(g) && rows > 1 && cols > 1 ? [{ icon: "⇔", label: "Merge across each row", disabled: !canWrite, action: () => merge("cols") }] : []),
      ...(touches ? [{ mark: "splitColumns" as const, icon: "⊟", label: "Unmerge", disabled: !canWrite, action: () => unmergeTableCells(id, g) }] : []),
    ];
  };
  const openFilter = (col: number, el: Element | null) => {
    const r = el?.getBoundingClientRect() ?? scroller.current!.getBoundingClientRect();
    setRules({ col, at: { x: r.left, y: r.bottom + 4 } });
  };
  const openRulesPanel = () => setPanel("rules");

  const columnMenu = (x: number, y: number, col: number, el: Element | null) => {
    const g = kind === "cols" && col >= sel.c0 && col <= sel.c1 ? sel : { c0: col, c1: col, r0: 0, r1: table.rows - 1 };
    if (g !== sel) pickRange(g, "cols", false);
    const n = g.c1 - g.c0 + 1;
    const these = n === 1 ? `column ${colToName(g.c0)}` : `columns ${colToName(g.c0)}–${colToName(g.c1)}`;
    const now = columnTypeOf(table.colTypes, col);
    const words = header ? wordsAt(col, 0) : "";
    openContextMenu(
      x,
      y,
      [
        { row: "order", icon: "↓", short: "A → Z", label: "Sort the rows by this column, smallest first", disabled: !canWrite, action: () => refused(sortTableRows(id, col, "asc")) },
        { row: "order", icon: "↑", short: "Z → A", label: "Sort the rows by this column, largest first", disabled: !canWrite, action: () => refused(sortTableRows(id, col, "desc")) },
        { icon: "⏷", label: table.filters?.[col] ? "Filter… (on)" : "Filter…", on: !!table.filters?.[col], disabled: !canWrite, action: () => openFilter(col, el) },
        ...(table.filters?.[col] ? [{ icon: "◌", label: "Show all rows", disabled: !canWrite, action: () => setColumnFilter(id, col, null) }] : []),
        { mark: "rules" as const, icon: "◐", label: "Conditional formatting…", disabled: !canWrite, action: openRulesPanel },
        { divider: true },
        { heading: "Holds" },
        ...COLUMN_TYPES.map((k) => ({
          tiles: "types",
          icon: TYPE_LABEL[k].glyph,
          label: TYPE_LABEL[k].label,
          hint: TYPE_LABEL[k].tip,
          on: k === now,
          disabled: !canWrite,
          action: () => {
            for (let c = g.c0; c <= Math.min(g.c1, table.cols - 1); c++) setColumnType(id, c, k);
          },
        })),
        { divider: true },
        { row: "cols", icon: "⇤", label: `Insert ${count(n, "a column", "columns")} left`, disabled: !canWrite, action: () => insertTableCols(id, g.c0, n) },
        { row: "cols", icon: "⇥", label: `Insert ${count(n, "a column", "columns")} right`, disabled: !canWrite, action: () => insertTableCols(id, g.c1 + 1, n) },
        { row: "cols", icon: "←", label: `Move ${these} left`, gap: true, disabled: !canWrite || g.c0 === 0, action: () => (moveTableCols(id, g.c0, n, g.c0 - 1) ? pickRange({ ...g, c0: g.c0 - 1, c1: g.c1 - 1 }, "cols") : refused(false)) },
        { row: "cols", icon: "→", label: `Move ${these} right`, disabled: !canWrite || g.c1 >= table.cols - 1, action: () => (moveTableCols(id, g.c0, n, g.c0 + 1) ? pickRange({ ...g, c0: g.c0 + 1, c1: g.c1 + 1 }, "cols") : refused(false)) },
        { icon: "↔", label: n === 1 ? "Fit its width to its words" : "Fit their widths to their words", disabled: !canWrite, action: () => Array.from({ length: n }, (_, i) => fitCol(g.c0 + i)) },
        { divider: true },
        ...clip(g),
        { icon: "✕", label: `Delete ${these}`, disabled: !canWrite || table.cols <= n, action: () => deleteTableCols(id, g.c0, n) },
      ],
      { kind: n === 1 ? "Column" : "Columns", name: n === 1 ? (words ? `${colToName(col)} · ${words}` : colToName(col)) : `${colToName(g.c0)}–${colToName(g.c1)}`, el },
    );
  };
  const rowMenu = (x: number, y: number, row: number, el: Element | null) => {
    const g = kind === "rows" && row >= sel.r0 && row <= sel.r1 ? sel : { c0: 0, c1: table.cols - 1, r0: row, r1: row };
    if (g !== sel) pickRange(g, "rows", false);
    const n = g.r1 - g.r0 + 1;
    const these = n === 1 ? `row ${g.r0 + 1}` : `rows ${g.r0 + 1}–${g.r1 + 1}`;
    const moveTo = (to: number) => () => (moveTableRows(id, g.r0, n, to) ? pickRange({ ...g, r0: to, r1: to + n - 1 }, "rows") : refused(false));
    openContextMenu(
      x,
      y,
      [
        { row: "ins", mark: "addAbove" as const, icon: "↑", label: `Insert ${count(n, "a row", "rows")} above`, disabled: !canWrite, action: () => insertTableRows(id, g.r0, n) },
        { row: "ins", mark: "addBelow" as const, icon: "↓", label: `Insert ${count(n, "a row", "rows")} below`, disabled: !canWrite, action: () => insertTableRows(id, g.r1 + 1, n) },
        { row: "ins", icon: "⤒", label: `Move ${these} up`, gap: true, disabled: !canWrite || g.r0 === 0, action: moveTo(g.r0 - 1) },
        { row: "ins", icon: "⤓", label: `Move ${these} down`, disabled: !canWrite || g.r1 >= table.rows - 1, action: moveTo(g.r0 + 1) },
        ...(g.r0 === 0 ? [{ divider: true as const }, { icon: header ? "✓" : "", label: "Row 1 is the header", hint: "A header stays at the top when the rows are sorted or filtered", on: header, disabled: !canWrite, action: () => setTableHeaderRow(id, !header) }] : []),
        { divider: true },
        ...clip(g),
        { icon: "✕", label: `Delete ${these}`, disabled: !canWrite || table.rows <= n, action: () => deleteTableRows(id, g.r0, n) },
      ],
      { kind: n === 1 ? "Row" : "Rows", name: n === 1 ? String(g.r0 + 1) : `${g.r0 + 1}–${g.r1 + 1}`, el },
    );
  };
  const onMenu = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest("textarea, input")) return;
    e.preventDefault();
    if (editing) commit("stay");
    const head = t.closest<HTMLElement>("[data-sheet-col]");
    const num = t.closest<HTMLElement>("[data-sheet-row]");
    if (head && Number(head.dataset.sheetCol) < table.cols) return columnMenu(e.clientX, e.clientY, Number(head.dataset.sheetCol), head);
    if (num && Number(num.dataset.sheetRow) < table.rows) return rowMenu(e.clientX, e.clientY, Number(num.dataset.sheetRow), num);
    const p = posAt(e.clientX, e.clientY);
    if (!p) return;
    const inside = inRange(sel, p.c, p.r);
    if (!inside) pick(p);
    const g = inside ? sel : growToMerges(rangeOf(p, p), merges);
    const rows = g.r1 - g.r0 + 1;
    const cols = g.c1 - g.c0 + 1;
    const merging = mergeItems(g);
    openContextMenu(
      e.clientX,
      e.clientY,
      [
        ...clip(g),
        ...(merging.length ? [{ divider: true as const }, ...merging] : []),
        { divider: true },
        { row: "rows", mark: "addAbove" as const, icon: "↑", label: `Insert ${count(rows, "a row", "rows")} above`, disabled: !canWrite, action: () => insertTableRows(id, g.r0, rows) },
        { row: "rows", mark: "addBelow" as const, icon: "↓", label: `Insert ${count(rows, "a row", "rows")} below`, disabled: !canWrite, action: () => insertTableRows(id, g.r1 + 1, rows) },
        { row: "rows", mark: "addLeft" as const, icon: "←", label: `Insert ${count(cols, "a column", "columns")} left`, gap: true, disabled: !canWrite, action: () => insertTableCols(id, g.c0, cols) },
        { row: "rows", mark: "addRight" as const, icon: "→", label: `Insert ${count(cols, "a column", "columns")} right`, disabled: !canWrite, action: () => insertTableCols(id, g.c1 + 1, cols) },
        { mark: "picture" as const, icon: "▣", label: "Put a picture here", disabled: !canWrite, action: () => ((pictureFor.current = { c: g.c0, r: g.r0 }), pictureInput.current?.click()) },
        { mark: "rules" as const, icon: "◐", label: "Conditional formatting…", disabled: !canWrite, action: openRulesPanel },
        { mark: "erase" as const, icon: "⌫", label: "Clear the formatting", disabled: !canWrite, action: () => setCellFormat(id, g, CLEAR_LOOK) },
        { divider: true },
        { icon: "✕", label: rows === 1 ? `Delete row ${g.r0 + 1}` : `Delete rows ${g.r0 + 1}–${g.r1 + 1}`, disabled: !canWrite || g.r0 >= table.rows || table.rows <= rows, action: () => deleteTableRows(id, g.r0, Math.min(rows, table.rows - g.r0)) },
        { icon: "✕", label: cols === 1 ? `Delete column ${colToName(g.c0)}` : `Delete columns ${colToName(g.c0)}–${colToName(g.c1)}`, disabled: !canWrite || g.c0 >= table.cols || table.cols <= cols, action: () => deleteTableCols(id, g.c0, Math.min(cols, table.cols - g.c0)) },
      ],
      { kind: isOne(g) ? "Cell" : "Cells", name: rangeA1(g), el: t.closest(".sheet-cell") },
    );
  };

  // ----- the clipboard -----
  /** hold cells for a paste here, and answer their text for a paste anywhere (formulas as typed: the card reads them) */
  const hold = (g: Range, cut: boolean): string => {
    const t = getState().tables[id];
    const c1 = Math.max(g.c0, Math.min(g.c1, table.cols - 1));
    const rows = seenRows({ ...g, r1: Math.max(g.r0, Math.min(g.r1, table.rows - 1)) }).map((r) =>
      Array.from({ length: c1 - g.c0 + 1 }, (_, i): Held => {
        const c = g.c0 + i;
        const cell = workbook.getCell(id, c, r);
        return { c, r, raw: cell?.raw ?? "", value: cell?.error ?? (cell?.raw.startsWith("=") ? String(cell.value ?? "") : (cell?.raw ?? "")), format: t?.cellFormat?.[`${c},${r}`] };
      }),
    );
    const text = toTsv(rows.map((row) => row.map((x) => x.raw)));
    held = { text, table: id, cut, rows, range: g };
    setAnts(cut ? null : g);
    return text;
  };
  const onCopy = (e: React.ClipboardEvent, cut: boolean) => {
    if (editing || (e.target as HTMLElement).closest("input, textarea")) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", hold(sel, cut && canWrite));
    // for a spreadsheet, a document or a message: what the cells show, as a table
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
    e.clipboardData.setData("text/html", `<table>${held!.rows.map((row) => `<tr>${row.map((x) => (cellFormatAt(table.cellFormat, x.c, x.r).bold ? `<td><b>${esc(wordsAt(x.c, x.r))}</b></td>` : `<td>${esc(wordsAt(x.c, x.r))}</td>`)).join("")}</tr>`).join("")}</table>`);
    if (cut && canWrite) clear(sel);
  };
  const pasteText = (text: string, plain: boolean) => {
    const own = held && held.text === text.replace(/\r\n/g, "\n") ? held : null;
    let cells: Write[];
    let formats: Array<{ c: number; r: number; format: unknown }> = [];
    if (own) {
      const put = tileBlock(own.rows, sel, hiddenRow);
      // a cut moves cells as they are; a copy moves what its formulas read by the distance
      const moved = (x: (typeof put)[number]) => (own.cut || own.table !== id ? x.from.raw : shiftRaw(x.from.raw, x.c - x.from.c, x.r - x.from.r));
      cells = put.map((x) => ({ c: x.c, r: x.r, raw: plain ? x.from.value : moved(x) }));
      if (!plain) formats = put.map((x) => ({ c: x.c, r: x.r, format: x.from.format }));
    } else {
      const rows = fromTsv(text);
      const put = tileBlock(rows, sel, hiddenRow);
      cells = put.map((x) => ({ c: x.c, r: x.r, raw: x.from }));
      const t = getState().tables[id];
      for (const x of put) {
        const look = percentLook(x.from);
        if (look && !cellFormatAt(t?.cellFormat, x.c, x.r).num) formats.push({ c: x.c, r: x.r, format: { ...(t?.cellFormat?.[`${x.c},${x.r}`] ?? {}), ...look } });
      }
    }
    if (!cells.length || !write(cells, formats)) return;
    pickRange({ c0: sel.c0, r0: sel.r0, c1: Math.max(...cells.map((x) => x.c)), r1: Math.max(...cells.map((x) => x.r)) }, "cells", false);
    if (own?.cut) held = null;
  };
  take.current = (text) => pasteText(text, false);
  const onPaste = (e: React.ClipboardEvent) => {
    if (editing || !canWrite || (e.target as HTMLElement).closest("input, textarea")) return;
    const plain = valuesOnly.current;
    valuesOnly.current = false;
    const text = e.clipboardData.getData("text/plain");
    const image = [...e.clipboardData.items].find((i) => i.type.startsWith("image/"))?.getAsFile();
    if (!text && !image) return;
    e.preventDefault();
    if (text) pasteText(text, plain);
    else if (image && room(anchor.c, anchor.r)) void pictureIntoCell(id, anchor.c, anchor.r, image, "pasted image");
  };

  // ----- a step back, and the cells it changed picked -----
  const step = (way: "undo" | "redo") => {
    const b = activeBoard();
    if (!b || !canWrite) return;
    const was = new Map([...(workbook.getTable(id)?.cells ?? [])].map(([k, c]) => [k, c.raw]));
    const meta = getState().tables[id];
    if (!(way === "undo" ? b.undo() : b.redo())) return;
    const now = workbook.getTable(id)?.cells;
    if (!now) return;
    let g: Range | null = null;
    for (const k of new Set([...was.keys(), ...now.keys()])) {
      if (was.get(k) === now.get(k)?.raw) continue;
      const [c, r] = k.split(",").map(Number);
      g = g ? { c0: Math.min(g.c0, c), r0: Math.min(g.r0, r), c1: Math.max(g.c1, c), r1: Math.max(g.r1, r) } : { c0: c, r0: r, c1: c, r1: r };
    }
    if (g) pickRange(g);
    else if (getState().tables[id] === meta) toast(way === "undo" ? "Undid your last change, elsewhere on the grid" : "Redid a change elsewhere on the grid");
  };

  /** a total under what is picked, or of the numbers above (or left of) one cell */
  const total = (fn: string) => {
    if (!isOne(sel)) {
      const last = Math.min(sel.r1, table.rows - 1);
      const cols = Array.from({ length: Math.min(sel.c1, table.cols - 1) - sel.c0 + 1 }, (_, i) => sel.c0 + i);
      const blank = last > sel.r0 && cols.every((c) => !filled(c, last));
      const end = blank ? last - 1 : last;
      const to = blank ? last : end + 1;
      const from = sel.r0 === 0 && header ? 1 : sel.r0;
      if (write(cols.filter((c) => typeof workbook.getCell(id, c, end)?.value === "number" || !filled(c, to)).map((c) => ({ c, r: to, raw: `=${fn}(${rangeA1({ c0: c, c1: c, r0: from, r1: end })})` })))) pickRange({ c0: sel.c0, c1: sel.c1, r0: to, r1: to });
      return;
    }
    const num = (c: number, r: number) => typeof workbook.getCell(id, c, r)?.value === "number";
    let r = anchor.r;
    while (r > 0 && num(anchor.c, r - 1)) r--;
    let c = anchor.c;
    while (c > 0 && num(c - 1, anchor.r)) c--;
    const g = r < anchor.r ? { c0: anchor.c, c1: anchor.c, r0: r, r1: anchor.r - 1 } : c < anchor.c ? { c0: c, c1: anchor.c - 1, r0: anchor.r, r1: anchor.r } : null;
    begin(anchor, `=${fn}(${g ? `${rangeA1(g)})` : ""}`);
  };

  // ----- the keyboard -----
  const onKey = (e: React.KeyboardEvent) => {
    if (editing || (e.target as HTMLElement).closest("input, textarea, select")) return;
    const own = () => (e.preventDefault(), e.stopPropagation());
    const look = canWrite ? formatKey(e) : null;
    const mod = MOD(e);
    const k = e.key.toLowerCase();
    if (look) {
      own();
      if (room(sel.c1, sel.r1)) toggleCellFormat(getState().tables[id] ?? table, sel, look);
      return;
    }
    const go = ARROWS[e.key];
    if (go) {
      own();
      tabRun.current = null;
      const from = e.shiftKey ? far : anchor;
      const m = mergeAt(merges, from.c, from.r);
      const box = { cols: canWrite ? TABLE_MAX_COLS : table.cols, rows: canWrite ? TABLE_MAX_ROWS : table.rows };
      const to = mod ? dataEdge(from, go[0], go[1], table, filled) : stepFrom(from, go[0], go[1], box, m, hiddenRow);
      return pick(hiddenRow(to.r) ? { ...to, r: stepOver(to.r, go[1] > 0 ? -1 : 1, table.rows, hiddenRow) } : to, e.shiftKey);
    }
    const page = Math.max(1, Math.floor((view.height - HEAD_H - tracks.y[freeze.rows]) / ROW_H) - 1);
    if (mod) {
      if (k === "a") {
        own();
        const g = regionAt(anchor, table, filled);
        const whole = { c0: 0, r0: 0, c1: table.cols - 1, r1: table.rows - 1 };
        // the block it is in first; again, or from an empty cell, the whole table
        const same = g.c0 === sel.c0 && g.r0 === sel.r0 && g.c1 === sel.c1 && g.r1 === sel.r1;
        pickRange(isOne(g) || same ? whole : g, "cells", false);
      } else if (k === "z" || k === "y") {
        own();
        step(k === "y" || e.shiftKey ? "redo" : "undo");
      } else if (k === "f" || k === "h") {
        own();
        setFinding(true);
      } else if (k === "g") {
        own();
        setGoTo("");
      } else if (e.key === "Home" || e.key === "End") {
        own();
        pick(e.key === "Home" ? { c: 0, r: 0 } : { c: table.cols - 1, r: table.rows - 1 }, e.shiftKey);
      } else if (e.key === " ") {
        own();
        pickRange({ c0: sel.c0, c1: sel.c1, r0: 0, r1: table.rows - 1 }, "cols", false);
      } else if (!canWrite) return;
      else if (k === "d" || (k === "r" && !e.shiftKey)) {
        own();
        const down = k === "d";
        // one cell takes the one above it (or to its left)
        const g = down && sel.r0 === sel.r1 && sel.r0 > 0 ? { ...sel, r0: sel.r0 - 1 } : !down && sel.c0 === sel.c1 && sel.c0 > 0 ? { ...sel, c0: sel.c0 - 1 } : sel;
        const cells = fillCells(g, down ? "down" : "right", rawAt).filter((x) => !hiddenRow(x.r));
        write(cells, cells.map((x) => ({ c: x.c, r: x.r, format: table.cellFormat?.[down ? `${x.c},${g.r0}` : `${g.c0},${x.r}`] })));
      } else if (k === "v" && e.shiftKey) valuesOnly.current = true;
      else if (e.key === ";") {
        own();
        const d = new Date();
        write([{ ...anchor, raw: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` }]);
      } else if (k === "k") own();
      return; // ⌘C, ⌘X and ⌘V come as clipboard events
    }
    if (e.altKey && e.key === "=") {
      own();
      if (canWrite) total("SUM");
      return;
    }
    switch (e.key) {
      case "Home":
      case "End":
        own();
        return pick({ c: e.key === "Home" ? 0 : dataEdge({ c: table.cols, r: (e.shiftKey ? far : anchor).r }, -1, 0, table, filled).c, r: (e.shiftKey ? far : anchor).r }, e.shiftKey);
      case "PageDown":
      case "PageUp": {
        own();
        const from = e.shiftKey ? far : anchor;
        return pick({ c: from.c, r: stepOver(from.r, e.key === "PageDown" ? page : -page, reach.rows, hiddenRow) }, e.shiftKey);
      }
      case "Tab":
        own();
        return moveFrom(anchor, e.shiftKey ? "left" : "right");
      case "Enter":
        own();
        return e.shiftKey ? moveFrom(anchor, "up") : canWrite ? begin(anchor) : moveFrom(anchor, "down");
      case "F2":
        own();
        return begin(anchor);
      case "Delete":
      case "Backspace":
        own();
        return clear(sel);
      case " ":
        if (e.shiftKey) {
          own();
          return pickRange({ c0: 0, c1: table.cols - 1, r0: sel.r0, r1: sel.r1 }, "rows", false);
        }
        if (canWrite && columnTypeOf(table.colTypes, anchor.c) === "checkbox" && !(header && anchor.r === 0)) {
          own();
          const on = !isTicked(rawAt(anchor.c, anchor.r));
          const cells: Write[] = [];
          for (const r of seenRows(sel)) for (let c = sel.c0; c <= sel.c1; c++) if (columnTypeOf(table.colTypes, c) === "checkbox" && !(header && r === 0)) cells.push({ c, r, raw: on ? "TRUE" : "FALSE" });
          write(cells);
          return;
        }
        break;
      case "Escape":
        own();
        if (painter) return setPainter(null);
        if (ants) return setAnts(null);
        if (!isCell(sel)) return pick(anchor);
        return close();
    }
    if (e.key.length === 1 && !e.altKey && canWrite) {
      own();
      begin(anchor, e.key);
    }
  };

  // ----- what the active cell is, reads and says -----
  const active = workbook.getCell(id, anchor.c, anchor.r);
  const precedents: Precedent[] = workbook.precedents(id, anchor.c, anchor.r);
  const writing = editing && typed.text.startsWith("=") ? refsIn(typed.text).filter((r) => r.table === null || r.table.toLowerCase() === table.name.toLowerCase()).map((r) => ({ range: r.range, tint: r.tint })) : null;
  const reads = writing ?? precedents.flatMap((p, i) => (p.kind === "cells" && p.tableId === id ? [{ range: p as Range, tint: i % 6 }] : []));
  const go = (p: Precedent) => {
    if (p.kind === "cells") return p.tableId === id ? pickRange(p) : setUi({ tableOpen: { board, table: p.tableId } });
    close();
    requestSnap(st.sections[p.id] ? { kind: "section", id: p.id } : { kind: "object", id: p.id });
  };
  const stats = useMemo(() => {
    if (isCell(sel)) return null;
    const vals: CellValue[] = [];
    let money = "";
    for (const r of seenRows({ ...sel, r1: Math.min(sel.r1, table.rows - 1) }))
      for (let c = sel.c0; c <= Math.min(sel.c1, table.cols - 1); c++) {
        const v = workbook.getCell(id, c, r)?.value ?? null;
        const m = typeof v === "string" ? readMoney(v) : null;
        // amounts in two currencies don't add up to one: they are counted, not summed
        if (m && (!money || money === m.unit)) (money = m.unit), vals.push(m.value);
        else vals.push(v);
      }
    return { ...statsOf(vals), money };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, id, version, table.rows, table.cols, seenRows]);
  const say = (n: number | null) => `${stats?.money ?? ""}${formatValue(n)}`;

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const mark = useMemo(() => compileMarks(readMarks(table.marks), { cols: table.cols, rows: table.rows, header }, (c, r) => cellShown(id, c, r)), [table.marks, table.cols, table.rows, header, id, version]);
  const tick = useCallback((c: number, r: number, on: boolean) => (pick({ c, r }), write([{ c, r, raw: on ? "TRUE" : "FALSE" }]), backToSheet()), [pick, write, backToSheet]);
  const tickRef = useRef(tick);
  tickRef.current = tick;
  const paint = useMemo<SheetPaint>(() => ({ table, tracks, merges, mark, years, header, canWrite, version, tick: (c, r, on) => tickRef.current(c, r, on) }), [table, tracks, merges, mark, years, header, canWrite, version]);
  const markedCols = useMemo(() => readMarks(table.marks), [table.marks]);

  const suggest = editing && typing && (suggested.length > 0 || typing.inside) && (
    <div className="sheet-pop sheet-hint" role="status" onPointerDown={(e) => e.preventDefault()}>
      {suggested.length > 0
        ? suggested.map((n, i) => (
            <button key={n} type="button" className={`sheet-suggest${i === hint ? " is-first" : ""}`} onClick={() => accept(n)}>
              <b>{n}</b>
              <span>{FUNCTIONS[n].about}</span>
              {i === hint && <kbd className="f-kbd">Tab</kbd>}
            </button>
          ))
        : typing.inside && (
            <p className="sheet-signature">
              <span>
                <b>{typing.inside.name}</b>({typing.inside.args})
              </span>
              <i>{typing.inside.about}</i>
            </p>
          )}
      {typing.wantsRef && <span className="sheet-point">Press a cell, or drag over several, to write it here</span>}
    </div>
  );

  const over: Over = (pane) => {
    const hit = (g: Range) => g.c0 <= pane.c1 && g.c1 >= pane.c0 && g.r0 <= pane.r1 && g.r1 >= pane.r0;
    const at = (g: Range) => boxOf(tracks, { ...g, c1: Math.min(g.c1, tracks.cols - 1), r1: Math.min(g.r1, tracks.rows - 1) });
    const cell = growToMerges(rangeOf(anchor, anchor), merges);
    const corner = { c0: sel.c1, c1: sel.c1, r0: sel.r1, r1: sel.r1 };
    return (
      <>
        {reads.map((x, i) => hit(x.range) && x.range.c0 < tracks.cols && x.range.r0 < tracks.rows && <div key={i} className="sheet-reads" data-tint={x.tint} style={at(x.range)} data-sheet-reads={rangeA1(x.range)} />)}
        {!isCell(sel) && hit(sel) && <div className="sheet-range" style={at(sel)} />}
        {ants && hit(ants) && <div className="sheet-ants" style={at(ants)} />}
        {filling && hit(filling) && <div className="sheet-filling" style={at(filling)} />}
        {hit(cell) && !hiddenRow(anchor.r) && <div className="sheet-active" style={at(cell)} />}
        {canWrite && !editing && hit(corner) && kind === "cells" && (
          <div
            className="sheet-fill"
            style={{ left: tracks.x[Math.min(sel.c1, tracks.cols - 1) + 1], top: tracks.y[Math.min(sel.r1, tracks.rows - 1) + 1] }}
            data-sheet-fill
            data-tip="Pull to fill; press twice to fill down"
            onDoubleClick={(e) => {
              e.stopPropagation();
              // down as far as the column beside it goes
              const side = sel.c0 > 0 && filled(sel.c0 - 1, sel.r1 + 1) ? sel.c0 - 1 : sel.c1 + 1;
              let end = sel.r1;
              while (end + 1 < table.rows && filled(side, end + 1)) end++;
              fillTo(sel, { ...sel, r1: end });
            }}
          />
        )}
        {editing && hit({ c0: editing.c, c1: editing.c, r0: editing.r, r1: editing.r }) && (
          <div className="sheet-editor" style={{ left: at(cell).left, top: at(cell).top, minWidth: at(cell).width, minHeight: at(cell).height }} data-from={editing.from}>
            <FormulaField
              field={cellField}
              value={typed.text}
              caret={editing.from === "cell" ? caretTo : null}
              label={`What ${a1(editing.c, editing.r)} holds`}
              onType={onType}
              onCaret={(caret) => editing.from === "cell" && setTyped((t) => (t.caret === caret ? t : { ...t, caret }))}
              onKeyDown={editorKey}
              onFocus={() => editing.from !== "cell" && setEditing({ ...editing, from: "cell" })}
              onBlur={() => blurred("cell")}
              data-sheet-editor
            />
            {editing.from === "cell" && suggest}
          </div>
        )}
      </>
    );
  };
  /** the keyboard went elsewhere while a cell was being written: it is written, unless it went to the sheet's own tools */
  const blurred = (from: "cell" | "bar") => {
    if (leaving.current || pulling.current || !editing || editing.from !== from) return;
    setTimeout(() => {
      const el = document.activeElement;
      if (el === cellField.current || el === barField.current || el?.closest(".sheet-side")) return;
      latest.current("stay");
    });
  };
  const latest = useRef(commit);
  latest.current = commit;

  const hiddenCount = shownRows ? table.rows - shownRows.size : 0;
  const bar = editing ? typed.text : parsePlaceRaw(active?.raw ?? "") ? parsePlaceRaw(active!.raw)!.name : (active?.raw ?? "");
  return (
    <div className="sheet-body">
      {/* the sheet reads Esc itself: a cell being written is let go of, then a range shrinks, then the sheet closes */}
      <div className="sheet-main" data-own-esc>
        {canWrite && (
          <SheetRibbon
            table={table}
            sel={sel}
            painting={!!painter}
            onPaint={() => setPainter(painter ? null : (hold(sel, false), setAnts(null), held!.rows))}
            onStep={step}
            onFormat={(patch) => room(sel.c1, sel.r1) && setCellFormat(id, sel, patch)}
            ready={() => room(sel.c1, sel.r1)}
            onMerge={(x, y) => openContextMenu(x, y, mergeItems(sel).length ? mergeItems(sel) : [{ label: "Pick two or more cells to merge them", disabled: true }])}
            onRules={() => setPanel(panel === "rules" ? null : "rules")}
            rulesOpen={panel === "rules"}
            onFilter={(el) => openFilter(Math.min(anchor.c, table.cols - 1), el)}
            onSort={(dir) => refused(sortTableRows(id, Math.min(anchor.c, table.cols - 1), dir))}
            onTotal={total}
            anchor={anchor}
          />
        )}
        <TableFeed table={table} />

        {/* the formula bar: where it is, and what it holds as typed */}
        <div className={`sheet-bar${barOpen ? " is-tall" : ""}`}>
          {goTo === null ? (
            <button type="button" className="sheet-name-box" aria-label={`The selected cells: ${rangeA1(sel)}. Press to go to another`} data-tip="Go to a cell" data-kbd={keys("mod+G")} onClick={() => setGoTo(rangeA1(sel))}>
              {kind === "cols" ? `${colToName(sel.c0)}:${colToName(sel.c1)}` : kind === "rows" ? `${sel.r0 + 1}:${sel.r1 + 1}` : isCell(sel) ? a1(sel.c0, sel.r0) : rangeA1(sel)}
            </button>
          ) : (
            <input
              className="sheet-name-box"
              autoFocus
              value={goTo}
              placeholder="B12"
              spellCheck={false}
              aria-label="Go to a cell or a range"
              onFocus={(e) => e.target.select()}
              onChange={(e) => setGoTo(e.target.value)}
              onBlur={() => setGoTo(null)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key !== "Enter" && e.key !== "Escape") return;
                e.preventDefault();
                const g = e.key === "Enter" ? readPlace(goTo, table) : null;
                if (e.key === "Enter" && (!g || g.c1 >= reach.cols || g.r1 >= (canWrite ? TABLE_MAX_ROWS : table.rows))) return toast(`There is no ${goTo.trim() || "such cell"} here: write B12, B2:D9 or C:E`, "warn");
                setGoTo(null);
                if (g) pickRange(g);
                backToSheet();
              }}
              data-sheet-goto
            />
          )}
          <button type="button" className={`sheet-fx${panel === "functions" ? " is-on" : ""}`} aria-label="Functions" aria-pressed={panel === "functions"} data-tip="Functions and names" onPointerDown={(e) => e.preventDefault()} onClick={() => setPanel(panel === "functions" ? null : "functions")} data-sheet-fx>
            fx
          </button>
          <div className="sheet-bar-field">
            <FormulaField
              field={barField}
              value={bar}
              caret={editing?.from === "bar" ? caretTo : null}
              readOnly={!canWrite}
              label={`What ${a1(anchor.c, anchor.r)} holds, as typed`}
              placeholder={canWrite ? "A value, or = for a formula" : ""}
              onFocus={() => {
                if (!canWrite) return;
                if (!editing) begin(anchor, undefined, "bar");
                else if (editing.from !== "bar") setEditing({ ...editing, from: "bar" });
              }}
              onType={(t) => {
                if (!editing) begin(anchor, t.text, "bar");
                else onType(t);
              }}
              onCaret={(caret) => editing?.from === "bar" && setTyped((t) => (t.caret === caret ? t : { ...t, caret }))}
              onKeyDown={editorKey}
              onBlur={() => blurred("bar")}
              data-sheet-bar
            />
          </div>
          {editing ? (
            <span className="sheet-bar-acts">
              <button type="button" className="rich-btn" aria-label="Leave it as it was" data-tip="Leave it as it was" data-kbd="Esc" onPointerDown={(e) => e.preventDefault()} onClick={cancel}>
                ✕
              </button>
              <button type="button" className="rich-btn" aria-label="Write it" data-tip="Write it" data-kbd="Enter" onPointerDown={(e) => e.preventDefault()} onClick={() => commit("stay")}>
                ✓
              </button>
            </span>
          ) : null}
          <button type="button" className={`rich-btn sheet-bar-grow${barOpen ? " is-on" : ""}`} aria-label={barOpen ? "A shorter formula bar" : "A taller formula bar"} aria-pressed={barOpen} data-tip={barOpen ? "Shorter" : "Taller"} onPointerDown={(e) => e.preventDefault()} onClick={() => setBarOpen((o) => !o)}>
            <svg width="10" height="10" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={barOpen ? "M1.5 5L4 2.5 6.5 5" : "M1.5 3L4 5.5 6.5 3"} />
            </svg>
          </button>
          {editing?.from === "bar" && suggest}
        </div>

        <div className="sheet-stage">
          <div
            ref={scroller}
            className={`sheet-scroll${editing ? " is-editing" : ""}${canPoint ? " wants-ref" : ""}${painter ? " is-painting" : ""}`}
            tabIndex={0}
            role="grid"
            aria-label={table.name}
            aria-rowcount={table.rows}
            aria-colcount={table.cols}
            aria-activedescendant={`sheet-${a1(anchor.c, anchor.r)}`}
            onKeyDown={onKey}
            onPointerDown={onDown}
            onClick={(e) => {
              const more = (e.target as HTMLElement).closest<HTMLElement>("[data-sheet-col-menu]");
              if (!more) return;
              const head = more.closest(".sheet-colhead")!;
              const r = head.getBoundingClientRect();
              if (editing) commit("stay");
              columnMenu(r.left, r.bottom + 4, Number(more.dataset.sheetColMenu), head);
            }}
            onDoubleClick={(e) => {
              const t = e.target as HTMLElement;
              const grip = t.closest<HTMLElement>("[data-sheet-grip-col]");
              const gripR = t.closest<HTMLElement>("[data-sheet-grip-row]");
              if (grip) return fitCol(Number(grip.dataset.sheetGripCol));
              if (gripR) return setRowHeight(id, Number(gripR.dataset.sheetGripRow), null);
              if (t.closest("button, a, textarea, .sheet-num, .sheet-colhead, .sheet-corner, [data-sheet-fill]")) return;
              const p = posAt(e.clientX, e.clientY);
              if (p) begin(p);
            }}
            onContextMenu={onMenu}
            onCopy={(e) => onCopy(e, false)}
            onCut={(e) => onCopy(e, true)}
            onPaste={onPaste}
            data-sheet-grid
          >
            <SheetPanes paint={paint} view={view} freeze={freeze} sel={sel} kind={kind} hiddenRow={hiddenRow} editing={editing} over={over} filtered={(c) => !!table.filters?.[c]} marked={(c) => markedCols.some((m) => c >= m.col && c <= (m.to ?? m.col))} />
          </div>
          {finding && <SheetFind table={table} version={version} canWrite={canWrite} at={anchor} wordsAt={wordsAt} rawAt={rawAt} hiddenRow={hiddenRow} onGo={(p) => pick(p)} onWrite={write} onClose={() => (setFinding(false), backToSheet())} />}
        </div>

        <div className="sheet-status" role="status">
          {active?.error && !stats ? (
            <span className="is-err">
              {active.error}: {ERROR_WORDS[active.error] ?? "The formula can't be worked out"}
            </span>
          ) : painter ? (
            <span>Press a cell, or drag over several, to give them this look</span>
          ) : ants ? (
            <span>Copied {rangeA1(ants)}</span>
          ) : !canWrite ? (
            <span>You can read this table; an editor can change it</span>
          ) : null}
          {hiddenCount > 0 && (
            <button type="button" className="sheet-status-btn" onClick={() => clearTableFilters(id)} disabled={!canWrite} data-sheet-unfilter>
              {(shownRows!.size - (header ? 1 : 0)).toLocaleString()} of {(table.rows - (header ? 1 : 0)).toLocaleString()} rows · Show all
            </button>
          )}
          <span className="sheet-status-gap" />
          {stats && (
            <>
              <span>{stats.count.toLocaleString()} filled</span>
              {stats.numbers > 0 && (
                <>
                  <span>Average {say(stats.average)}</span>
                  <span>Min {say(stats.min)}</span>
                  <span>Max {say(stats.max)}</span>
                  <b>Sum {say(stats.sum)}</b>
                </>
              )}
            </>
          )}
        </div>
      </div>
      {panel && <SheetPanel tab={panel} setTab={setPanel} board={board} table={table} st={st} version={version} canWrite={canWrite} at={anchor} sel={sel} whole={kind === "cols"} precedents={precedents} go={go} insert={insert} close={close} />}
      <input
        ref={pictureInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          const p = pictureFor.current;
          e.target.value = "";
          if (f && p && room(p.c, p.r)) void pictureIntoCell(id, p.c, p.r, f);
          backToSheet();
        }}
      />
      {rules && <TableRules table={table} kind="filter" col={rules.col} at={rules.at} checkbox={columnTypeOf(table.colTypes, rules.col) === "checkbox"} values onClose={() => (setRules(null), backToSheet())} />}
    </div>
  );
}
