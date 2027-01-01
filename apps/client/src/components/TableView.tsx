import { inkSurface } from "../ink/surface";
import {
  memo,
  useCallback,
  useLayoutEffect,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePaperColor } from "../lib/cardPaper";
import { TableFeed } from "./TableFeed";
import { CardBar, CardButton, CardMore, CardPill, isCardControl } from "./CardChrome";
import { ResizeOutline } from "./ResizeOutline";
import { FLOWFORM } from "../backend/line";
import { TableFoldToggle, TableFoot, tableSizeWords, useTableFold } from "./TableFold";
import { openCardMore } from "./cardMenu";
import { ChannelNubs } from "./ChannelNubs";
import { CardTrail } from "../shell/TrailMarks";
import { SheetGlyph } from "../sheets/GridTablesTree";
import { useWayBack } from "../lib/wayBack";
import { BackToGrid } from "./BackToGrid";
import { getUi, setUi, toast } from "../state/ui";
import { COLUMN_TYPES, columnTypeOf, growToMerges, isTicked, mergeAt, parsePlaceRaw, passesTest, placeRaw, readMarks, readMerges, tableRowsShown, type CellMark, type ColumnType } from "@foundation/protocol";
import { pressCellPicture } from "./cellPictureDrag";
import { heldPictureRaw, holdPicture, MARKER_TYPE } from "../lib/cardClipboard";
import { TableRules, type RuleKind } from "./TableRules";
import { fillCells, fromTsv, inRange, isOne, openingSelection, pasteCells, rangeOf, toTsv, type Pos, type Range } from "../sheets/sheetOps";
import { lookUpAddress } from "./geocode";
import { activeBoard } from "../sync/board";
import { AgentPill } from "../characters/AgentPill";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { workbook, parseImageRaw, parseFileRaw, isLinkRaw, IMG_PREFIX } from "../engine/workbook";
import { useFileSrc } from "../lib/fileSrc";
import { serverUrl, uploadFile } from "../lib/api";
import { imageFileToDataURL, linkLabel, openExternal } from "../utils/media";
import { colToName } from "../engine/formula";
import "./table-sizes.css";
import {
  CELL_H,
  colLeft,
  colWidthOf,
  rowHeightOf,
  setColWidth,
  setRowHeight,
  COLHEAD_H,
  ROWNUM_W,
  TableMeta,
  liveObjPos,
  moveTable,
  removeTable,
  renameTable,
  requestSnap,
  resizeTable,
  scaleTable,
  standardTableSize,
  tableTracks,
  mergeTableCells,
  unmergeTableCells,
  setActiveObject,
  setObjectFloat,
  objectPixelSize,
  setColumnType,
  cellShown,
  hasHeaderRow,
  moveTableCols,
  moveTableRows,
  setColumnFilter,
  setTableHeaderRow,
  sortTableRows,
  visibleRows,
  canShort,
  tablePixelSize,
} from "../state/store";
import {
  insertTableCols,
  insertTableRows,
  deleteTableCols,
  deleteTableRows,
} from "../state/store";
import {
  endEditingSession,
  startEditingSession,
  tryInsertRef,
} from "../state/editing";
import { Spring2D, presets } from "../physics/spring";
import { startCarry, type Carry } from "../lib/carry";
import { carriesInFlow, flowCarryEnd, flowHover, flowLand, leaveSide, liftToFront, pointerIn } from "../lib/flowCarry";
import { setResizing } from "../state/store";
import { useCardLook } from "../lib/cardLook";
import { Settle } from "./Settle";
import { openContextMenu } from "./ContextMenu";
import type { MenuItem } from "./menuLayout";
import { formatValue, yearColumns } from "../lib/cellText";
import { setTablePick } from "../state/tablePick";
import { cellFormatAt, formatCellNumber } from "@foundation/protocol";
import { FormatToggle } from "./FormatToggle";
import { TableFormatBar, toggleCellFormat } from "./TableFormatBar";
import { useFormatBarOpen } from "../lib/formatBar";
import { formatKey } from "../lib/keys";
import { enterCol, tabbed, type TabRun } from "../lib/tabRun";

interface Props {
  table: TableMeta;
  /** effective position (flow-layout slot when docked, free when floating) */
  framePos: { x: number; y: number };
  /** this card is the current keyboard/interaction context */
  isActive: boolean;
  /** current camera scale, for converting screen drag deltas to world space */
  getScale(): number;
}

interface Sel {
  col: number;
  row: number;
}

/**
 * What is picked (2026-12-09, Josh: "select multiple rows, select multiple columns"): a block from the cell where it
 * began (`a`, the one the keyboard writes in) to the one it reached (`b`). Picked by its row numbers or its column
 * letters, it is whole rows or whole columns, and the ring takes in their numbers or letters too.
 */
interface Picked {
  a: Pos;
  b: Pos;
  kind: "cells" | "rows" | "cols";
}

/** what was last copied from a table, so pasting the same text back moves its formulas by the distance */
let copied: { text: string; from: Pos } | null = null;

export const TableView = memo(function TableView({ table, framePos, isActive, getScale }: Props) {
  const paper = usePaperColor(!table.pinned);
  const rootRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  // small, it is drawn from its marks (ink/surface.ts)
  useEffect(() => inkSurface(sheetRef.current!), []);
  const [, force] = useState(0);
  const [picked, setPicked] = useState<Picked | null>(null);
  /** the cell the keyboard writes in */
  const sel: Sel | null = picked ? { col: picked.a.c, row: picked.a.r } : null;
  /** blocks of cells drawn as one (tablecells.ts CellMerge): a pick never cuts one in half, and its top-left cell is the one picked */
  const merges = readMerges(table.merges);
  const anchorOf = (c: number, r: number): Pos => {
    const m = mergeAt(merges, c, r);
    return m ? { c: m.c0, r: m.r0 } : { c, r };
  };
  const range: Range | null = picked ? (picked.kind === "cells" ? growToMerges(rangeOf(picked.a, picked.b), merges) : rangeOf(picked.a, picked.b)) : null;
  // the row picked here, for a card fed by this table to follow (a checklist lights that part in its model)
  const pickedRow = picked && picked.kind !== "cols" && picked.a.r === picked.b.r ? picked.a.r : null;
  useEffect(() => {
    setTablePick(table.id, range, pickedRow);
  }, [table.id, pickedRow, range?.c0, range?.r0, range?.c1, range?.r1]);
  useEffect(() => () => setTablePick(table.id, null), [table.id]);
  const pick = (col: number, row: number) => {
    const a = anchorOf(col, row);
    setPicked({ a, b: a, kind: "cells" });
  };
  /** a drag across cells, row numbers or column letters, while the button is held */
  const sweeping = useRef<Picked["kind"] | null>(null);
  useEffect(() => {
    const up = () => (sweeping.current = null);
    addEventListener("pointerup", up);
    return () => removeEventListener("pointerup", up);
  }, []);
  const [rules, setRules] = useState<{ kind: RuleKind; col: number; at: { x: number; y: number } } | null>(null);
  const [editing, setEditing] = useState<Sel | null>(null);
  const [editText, setEditText] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [dropTarget, setDropTarget] = useState<Sel | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; name: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pulses = useRef(new Map<string, number>()); // coord -> expiry ts
  /** a picture picked for a cell of a picture column: which cell it goes to */
  const pickRef = useRef<HTMLInputElement>(null);
  const pickFor = useRef<Sel | null>(null);
  /** cells of a place column whose words found nothing (coord -> why), said on the cell */
  const placeMiss = useRef(new Map<string, string>());
  const canWrite = getUi().role !== "viewer";
  /** the formatting row is out for this person (lib/formatBar.ts): it shows under the table while cells are picked */
  const fmtOpen = useFormatBarOpen();
  const typeOf = (c: number): ColumnType => columnTypeOf(table.colTypes, c);
  /** the rows it shows (a column's filter hides the rest) and the grid line each is drawn on */
  // a filter's rows, and of those the ones a long table shows while it is short (the foot shows the rest)
  const passing = visibleRows(table);
  const vis = tableRowsShown(table) < table.rows ? passing.slice(0, tableRowsShown(table)) : passing;
  const lineOf = new Map(vis.map((r, i) => [r, i + 2]));
  const header = hasHeaderRow(table);
  const marks = readMarks(table.marks);

  // ----- workbook subscription: re-render + pulse changed cells -----
  useEffect(() => {
    return workbook.subscribe(table.id, (changed) => {
      const now = performance.now();
      for (const coord of changed) pulses.current.set(coord, now + 700);
      force((n) => n + 1);
    });
  }, [table.id]);

  // minimized or laid out anew, its look before fades over the new one (Settle.tsx)
  const cardRef = useRef<HTMLDivElement>(null);
  const look = useCardLook(table.id);

  // ----- drag by header: spring-follow position for physical weight -----
  const pos = useMemo(
    () => new Spring2D(look.from?.x ?? framePos.x, look.from?.y ?? framePos.y, presets.drag),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [table.id],
  );
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const apply = (x: number, y: number) => {
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      liveObjPos.set(table.id, { x, y });
    };
    apply(pos.x.value, pos.y.value);
    const unsub = pos.onChange(apply);
    return () => {
      unsub();
      liveObjPos.delete(table.id);
    };
  }, [pos, table.id]);

  // external position updates (flow reflow, dock/undock, other edits)
  useEffect(() => {
    if (!dragRef.current.active) pos.to(framePos.x, framePos.y);
  }, [framePos.x, framePos.y, pos]);

  const dragRef = useRef({ active: false, moved: false, fromFlow: false, startX: 0, startY: 0, origX: 0, origY: 0, carry: null as Carry | null });

  // ----- its corner, pulled: the whole table scales, its columns and rows by the same share (2026-12-14) -----
  const sizing = useRef<{ startX: number; startY: number; origW: number; origH: number; from: ReturnType<typeof tableTracks> } | null>(null);
  const onSizeDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      rootRef.current?.classList.add("is-resizing");
      setResizing(table.id);
      const now = tablePixelSize(table);
      sizing.current = { startX: e.clientX, startY: e.clientY, origW: now.w, origH: now.h, from: tableTracks(table) };
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch { /* synthetic */ }
    },
    [table],
  );
  const onSizeMove = useCallback(
    (e: React.PointerEvent) => {
      const d = sizing.current;
      if (!d) return;
      const k = getScale();
      scaleTable(table.id, d.from, d.origW + (e.clientX - d.startX) / k, d.origH + (e.clientY - d.startY) / k);
    },
    [table.id, getScale],
  );
  const onSizeUp = useCallback(() => {
    if (!sizing.current) return;
    sizing.current = null;
    rootRef.current?.classList.remove("is-resizing");
    setResizing(null);
  }, []);
  const box = objectPixelSize(table);
  const wrapRef = useRef<HTMLDivElement>(null);
  const sheetDrawn = useTableFold(!!table.folded, box.w, wrapRef, rootRef);

  const onHeaderPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      if (isCardControl(e.target)) return;
      e.stopPropagation();
      if (!canWrite || table.pinned) return;
      const d = dragRef.current;
      d.active = true;
      d.moved = false;
      d.startX = e.clientX;
      d.startY = e.clientY;
      d.origX = pos.x.goal;
      d.origY = pos.y.goal;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch { /* synthetic events have no real pointer */ }
    },
    [pos, table.pinned, canWrite],
  );

  const onHeaderPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const d = dragRef.current;
      if (!d.active) return;
      if (!d.moved) {
        // A tap selects the card and reveals its tools without moving or undocking it.
        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return;
        d.moved = true;
        rootRef.current?.classList.add("dragging");
        d.fromFlow = carriesInFlow(table.id);
        if (!table.float && !d.fromFlow) setObjectFloat(table.id, true);
        if (!d.fromFlow) liftToFront(table.id);
        // off a side of a Flow section it is a card of the flow again, carried from where it stood
        const off = leaveSide(table.id);
        if (off) {
          d.origX = off.x;
          d.origY = off.y;
          pos.set(off.x, off.y);
        }
        // out of its section, it lifts out and can land in another (lib/carry.ts)
        const anchor = rootRef.current;
        const card = anchor?.querySelector<HTMLElement>(".table-card");
        if (anchor && card) d.carry = startCarry(table.id, anchor, card, e.clientX, e.clientY);
      }
      if (d.carry?.move(e.clientX, e.clientY)) return;
      const s = getScale();
      const nx = d.origX + (e.clientX - d.startX) / s;
      const ny = d.origY + (e.clientY - d.startY) / s;
      if (d.fromFlow && d.moved) flowHover(table.id, nx, ny, pointerIn(rootRef.current, e.clientX, e.clientY));
      pos.to(nx, ny);
    },
    [pos, getScale, table.id, table.float],
  );

  const onHeaderPointerUp = useCallback((e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d.active) return;
    d.active = false;
    if (!d.moved) return;
    rootRef.current?.classList.remove("dragging");
    const carry = d.carry;
    d.carry = null;
    const flowTo = d.fromFlow ? flowCarryEnd(table.id) : null;
    if (carry && (e.type === "pointercancel" ? (carry.cancel(), false) : carry.end(e.clientX, e.clientY))) {
      pos.set(d.origX, d.origY);
      return;
    }
    if (d.fromFlow) {
      // into the flow, at the place it was carried to (or back to its own); it glides into its slot
      const rest = flowLand(table.id, d.moved && flowTo && e.type !== "pointercancel" ? true : false) ?? { x: d.origX, y: d.origY };
      pos.to(rest.x, rest.y);
      return;
    }
    moveTable(table.id, pos.x.goal, pos.y.goal);
  }, [pos, table.id]);

  // ----- editing -----
  /** Esc pressed in the editor: the blur that follows as the keys go back to the sheet keeps nothing */
  const cancelling = useRef(false);
  /** a row being typed with Tab: Enter goes back under where it began */
  const tabRun = useRef<TabRun | null>(null);
  const commitEdit = useCallback(
    (move: "down" | "up" | "right" | "left" | "none") => {
      if (!editing || cancelling.current) return;
      const { col, row } = editing;
      const words = editText.trim();
      const before = workbook.getCell(table.id, col, row)?.raw ?? "";
      const asBefore = parsePlaceRaw(before);
      // a place column: the words are looked up and the cell keeps the place (tablecells.ts); unchanged words keep it
      if (typeOf(col) === "place" && words && !words.startsWith("=") && !words.startsWith("place::") && !(asBefore && (words === asBefore.address || words === asBefore.name))) {
        workbook.setCell(table.id, col, row, words);
        placeMiss.current.delete(`${col},${row}`);
        void lookUpAddress(words).then(
          ({ hits }) => {
            if ((workbook.getCell(table.id, col, row)?.raw ?? "") !== words) return; // written over meanwhile
            if (hits[0]) workbook.setCell(table.id, col, row, placeRaw(hits[0]));
            else {
              placeMiss.current.set(`${col},${row}`, `Nothing found for “${words}”`);
              force((n) => n + 1);
            }
          },
          (e: Error) => {
            placeMiss.current.set(`${col},${row}`, e.message);
            force((n) => n + 1);
          },
        );
      } else if (!(asBefore && (words === asBefore.address || words === asBefore.name))) {
        workbook.setCell(table.id, col, row, editText);
      }
      setEditing(null);
      if (move !== "none") {
        const shown = visibleRows(table).slice(0, tableRowsShown(table));
        const m = mergeAt(merges, col, row);
        if (move === "right" || move === "left") {
          const to = Math.max(0, Math.min(table.cols - 1, move === "right" ? (m?.c1 ?? col) + 1 : col - 1));
          tabRun.current = tabbed(tabRun.current, col, row, to);
          pick(to, row);
        } else {
          const next = move === "down" ? shown.find((r) => r > (m?.r1 ?? row)) : shown.filter((r) => r < row).pop();
          // on the last row there is nowhere further down: it stays on the cell just written
          pick(next === undefined ? col : enterCol(tabRun.current, col, row), next ?? row);
        }
      }
      sheetRef.current?.focus();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editing, editText, table],
  );

  /** true when the edit began by typing a character (caret goes after it; nothing selected) */
  const seededEdit = useRef(false);

  const beginEdit = useCallback(
    (col: number, row: number, seed?: string) => {
      const cell = workbook.getCell(table.id, col, row);
      const type = columnTypeOf(table.colTypes, col);
      if (type === "date") seed = undefined; // a date is picked, not typed over
      seededEdit.current = seed !== undefined;
      pick(col, row);
      setEditing({ col, row });
      // a place is edited as its words (the address it was found at), not its encoding
      const place = cell ? parsePlaceRaw(cell.raw) : null;
      setEditText(seed !== undefined ? seed : place ? place.address || place.name : (cell?.raw ?? ""));
    },
    [table.id, table.colTypes],
  );

  // editing session for click-to-insert-reference
  useEffect(() => {
    if (!editing) return;
    const session = {
      tableId: table.id,
      getText: () => inputRef.current?.value ?? editText,
      insertRef: (ref: string) => {
        const input = inputRef.current;
        if (!input) return;
        const next = input.value + ref;
        setEditText(next);
        requestAnimationFrame(() => {
          input.focus();
          input.setSelectionRange(next.length, next.length);
        });
      },
    };
    startEditingSession(session);
    return () => endEditingSession(session);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, table.id]);

  // focus the editor before the next keystroke can arrive (layout effect, not a
  // frame later); typing into a cell continues after the first character
  // instead of selecting it, so "42" stays "42"
  useLayoutEffect(() => {
    if (!editing) return;
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    try {
      if (seededEdit.current) input.setSelectionRange(input.value.length, input.value.length);
      else input.select();
    } catch {
      /* a date field has no text selection */
    }
  }, [editing]);

  // ----- what a range does to its cells -----
  const rawAt = (c: number, r: number) => workbook.getCell(table.id, c, r)?.raw ?? "";
  const write = (cells: Array<{ c: number; r: number; raw: string }>) => {
    if (!canWrite) return;
    for (const x of cells) if (rawAt(x.c, x.r) !== x.raw) workbook.setCell(table.id, x.c, x.r, x.raw);
  };
  const clearRange = (g: Range) => {
    const out: Array<{ c: number; r: number; raw: string }> = [];
    for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) if (lineOf.has(r)) out.push({ c, r, raw: "" });
    write(out);
  };
  /** the picked block as tab-separated text (rows a filter hides are left out, as they are out of sight) */
  const rangeText = (g: Range) => {
    const all = new Set(passing);
    const rows: string[][] = [];
    for (let r = g.r0; r <= g.r1; r++) {
      if (!all.has(r)) continue;
      const row: string[] = [];
      for (let c = g.c0; c <= g.c1; c++) row.push(rawAt(c, r));
      rows.push(row);
    }
    return toTsv(rows);
  };
  const copyRange = (g: Range) => {
    const text = rangeText(g);
    copied = { text, from: { c: g.c0, r: g.r0 } };
    return text;
  };
  const pasteText = (text: string, g: Range) => {
    const rows = fromTsv(text);
    const from = copied?.text === text ? copied.from : null;
    write(pasteCells(rows, g, from, { cols: table.cols, rows: table.rows }));
  };
  const allRange = (): Picked => ({ a: { c: 0, r: 0 }, b: { c: table.cols - 1, r: table.rows - 1 }, kind: "cells" });
  /** the next shown row from `r`, `dr` rows on (a filter's hidden rows are stepped over) */
  const stepRow = (r: number, dr: number) => {
    const i = vis.indexOf(r);
    if (i < 0) return vis[0] ?? 0;
    return vis[Math.max(0, Math.min(vis.length - 1, i + dr))];
  };

  // ----- keyboard on the table root -----
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (editing || renaming) return;
    if (!picked || !sel || !range) return;
    const mod = e.ctrlKey || e.metaKey;
    // ⌘B / ⌘I: the picked cells' look, whether the formatting row is out or not (TableFormatBar.tsx)
    const fk = canWrite ? formatKey(e) : null;
    if (fk === "bold" || fk === "italic") {
      e.preventDefault();
      toggleCellFormat(table, range, fk);
      return;
    }
    const move = (dc: number, dr: number) => {
      e.preventDefault();
      if (e.shiftKey && e.key !== "Tab") {
        // the far corner moves; where it began stays
        const b = { c: Math.max(0, Math.min(table.cols - 1, picked.b.c + dc)), r: dr ? stepRow(picked.b.r, dr) : picked.b.r };
        setPicked({ ...picked, b, kind: "cells" });
        return;
      }
      // out of a merged block from its far side in the direction of travel
      const m = mergeAt(merges, sel.col, sel.row);
      const fromC = m && dc > 0 ? m.c1 : sel.col;
      const fromR = m && dr > 0 ? m.r1 : sel.row;
      const to = Math.max(0, Math.min(table.cols - 1, fromC + dc));
      if (e.key === "Tab") tabRun.current = tabbed(tabRun.current, sel.col, sel.row, to);
      pick(to, dr ? stepRow(fromR, dr) : sel.row);
    };
    if (mod && e.key.toLowerCase() === "a") {
      e.preventDefault();
      setPicked(allRange());
      return;
    }
    if (mod && e.key.toLowerCase() === "d" && canWrite) {
      e.preventDefault();
      write(fillCells(range, "down", rawAt));
      return;
    }
    if (mod && e.key.toLowerCase() === "r" && canWrite) {
      e.preventDefault();
      write(fillCells(range, "right", rawAt));
      return;
    }
    switch (e.key) {
      case "ArrowUp":
        return move(0, -1);
      case "ArrowDown":
        return move(0, 1);
      case "ArrowLeft":
        return move(-1, 0);
      case "ArrowRight":
        return move(1, 0);
      case "Tab":
        return move(e.shiftKey ? -1 : 1, 0);
      case "Enter":
      case "F2":
        e.preventDefault();
        return beginEdit(sel.col, sel.row);
      case "Delete":
      case "Backspace":
        e.preventDefault();
        clearRange(range);
        return;
      default:
        // a checkbox column: Space ticks it
        if (e.key === " " && columnTypeOf(table.colTypes, sel.col) === "checkbox") {
          e.preventDefault();
          const raw = workbook.getCell(table.id, sel.col, sel.row)?.raw;
          workbook.setCell(table.id, sel.col, sel.row, isTicked(raw) ? "FALSE" : "TRUE");
          return;
        }
        // start typing to replace content
        if (e.key.length === 1 && !mod && !e.altKey) {
          e.preventDefault();
          beginEdit(sel.col, sel.row, e.key);
        }
    }
  };

  const onCellMouseDown = (e: React.MouseEvent, col: number, row: number) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    // if a formula editor elsewhere is open, clicking inserts a reference
    const refA1 = `${colToName(col)}${row + 1}`;
    const isSelfEditingCell = editing && editing.col === col && editing.row === row;
    if (!isSelfEditingCell && tryInsertRef(table.id, table.name, refA1)) {
      e.preventDefault();
      return;
    }
    if (editing) commitEdit("none");
    if (e.shiftKey && picked) setPicked({ ...picked, b: { c: col, r: row }, kind: "cells" });
    else pick(col, row);
    // a press on a cell's picture may carry it (cellPictureDrag.ts), not sweep across cells
    sweeping.current = (e.target as HTMLElement).closest(".cell-img-hit") ? null : "cells";
    sheetRef.current?.focus();
  };
  /** a drag across the cells, the row numbers or the letters takes in what it passes */
  const onSweep = (col: number, row: number, kind: Picked["kind"]) => {
    if (sweeping.current !== kind || !picked) return;
    const b = kind === "rows" ? { c: table.cols - 1, r: row } : kind === "cols" ? { c: col, r: table.rows - 1 } : { c: col, r: row };
    if (b.c !== picked.b.c || b.r !== picked.b.r) setPicked({ ...picked, b, kind });
  };
  /** whole rows, from a press on a row number (Shift: from the rows already picked) */
  const pickRows = (e: React.MouseEvent, row: number) => {
    if (editing) commitEdit("none");
    const from = e.shiftKey && picked?.kind === "rows" ? picked.a.r : row;
    setPicked({ a: { c: 0, r: from }, b: { c: table.cols - 1, r: row }, kind: "rows" });
    sheetRef.current?.focus();
  };
  const pickCols = (e: React.MouseEvent, col: number) => {
    if (editing) commitEdit("none");
    const from = e.shiftKey && picked?.kind === "cols" ? picked.a.c : col;
    setPicked({ a: { c: from, r: 0 }, b: { c: col, r: table.rows - 1 }, kind: "cols" });
    sheetRef.current?.focus();
  };

  // ----- what a cell can take (2026-12-09, Josh: "the context menu to show the different types of things you can insert") -----
  /** the numbers just above a cell in its column, as a range, for a total to add up */
  const runAbove = (col: number, row: number): string | null => {
    let top = row;
    while (top > 0 && typeof workbook.getCell(table.id, col, top - 1)?.value === "number") top--;
    return top < row ? `${colToName(col)}${top + 1}:${colToName(col)}${row}` : null;
  };
  const totalOf = (fn: string, col: number, row: number) => () => {
    const above = runAbove(col, row);
    if (above) workbook.setCell(table.id, col, row, `=${fn}(${above})`);
    else beginEdit(col, row, `=${fn}(`);
  };
  const insertItems = (col: number, row: number): MenuItem[] => [
    { heading: "Put in this cell" },
    { tiles: "insert", icon: "Σ", label: "Sum", hint: "Adds the numbers above it, or the ones you point at", disabled: !canWrite, action: totalOf("SUM", col, row) },
    { tiles: "insert", icon: "x̄", label: "Average", hint: "The mean of the numbers above it", disabled: !canWrite, action: totalOf("AVERAGE", col, row) },
    { tiles: "insert", icon: "#", label: "Count", hint: "How many cells above it aren't empty", disabled: !canWrite, action: totalOf("COUNTA", col, row) },
    { tiles: "insert", icon: "ƒ", label: "Function…", hint: "Type = and a function's name: SUMIFS, XLOOKUP, NETWORKDAYS and 130 more", disabled: !canWrite, action: () => beginEdit(col, row, "=") },
    {
      tiles: "insert",
      icon: "↗",
      label: "Reference…",
      hint: "Then press a cell here or in any table; or drag a card from the grid onto a cell",
      disabled: !canWrite,
      action: () => {
        beginEdit(col, row, "=");
        toast("Press a cell, here or in another table, to point at it. A card dragged onto a cell brings in what it says.");
      },
    },
    { tiles: "insert", mark: "clock" as const, icon: "▦", label: "Today", hint: "Today's date, as it is now", disabled: !canWrite, action: () => workbook.setCell(table.id, col, row, new Date().toISOString().slice(0, 10)) },
    { tiles: "insert", icon: "⌁", label: "Link", hint: "An address that opens", disabled: !canWrite, action: () => beginEdit(col, row, "https://") },
    {
      tiles: "insert",
      mark: "picture" as const, icon: "▣",
      label: "Picture",
      hint: "A picture from this computer, kept as an upload to this grid",
      disabled: !canWrite,
      action: () => {
        pickFor.current = { col, row };
        pickRef.current?.click();
      },
    },
  ];

  /** a picked range, or the one cell when the press was outside it */
  const rangeFor = (col: number, row: number, kind: Picked["kind"] = "cells"): Range => {
    // a press inside what is picked keeps it, when it is the same kind (a cell pressed in a picked column is that cell)
    if (range && inRange(range, col, row) && picked?.kind === kind) return range;
    const one = kind === "rows" ? { a: { c: 0, r: row }, b: { c: table.cols - 1, r: row } } : kind === "cols" ? { a: { c: col, r: 0 }, b: { c: col, r: table.rows - 1 } } : { a: anchorOf(col, row), b: anchorOf(col, row) };
    setPicked({ ...one, kind });
    return kind === "cells" ? growToMerges(rangeOf(one.a, one.b), merges) : rangeOf(one.a, one.b);
  };
  const editLine = (g: Range): MenuItem[] => [
    { row: "edit", icon: "✂", label: "Cut", disabled: !canWrite, action: () => void navigator.clipboard?.writeText(copyRange(g)).then(() => clearRange(g)) },
    { row: "edit", icon: "⧉", label: "Copy", action: () => void navigator.clipboard?.writeText(copyRange(g)) },
    {
      row: "edit",
      icon: "⎘",
      label: "Paste",
      disabled: !canWrite,
      action: () =>
        void navigator.clipboard
          ?.readText()
          .then((text) => text && pasteText(text, g))
          .catch(() => toast("The clipboard can't be read here: press Ctrl+V on the table", "warn")),
    },
    { row: "edit", icon: "⌫", label: isOne(g) ? "Clear the cell" : "Clear these cells", disabled: !canWrite, action: () => clearRange(g) },
  ];
  const count = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

  // ----- merged cells (2026-12-14, Josh: "I'd like the ability to merge rows") -----
  /** one cell as a person sees it: a single cell, or exactly one merged block */
  const isCell = (g: Range) => isOne(g) || merges.some((m) => m.c0 === g.c0 && m.r0 === g.r0 && m.c1 === g.c1 && m.r1 === g.r1);
  const touchesMerge = (g: Range) => merges.some((m) => m.c0 <= g.c1 && g.c0 <= m.c1 && m.r0 <= g.r1 && g.r0 <= m.r1);
  const doMerge = (g: Range, each: "all" | "rows" | "cols") => () => {
    const emptied = mergeTableCells(table.id, g, each);
    toast(emptied ? `Merged. The top-left cell keeps its words; ${emptied === 1 ? "1 other cell was" : `${emptied} other cells were`} emptied` : "Merged");
    if (each === "all") pick(g.c0, g.r0);
  };
  const mergeItems = (g: Range): MenuItem[] => {
    const rows = g.r1 - g.r0 + 1;
    const cols = g.c1 - g.c0 + 1;
    const out: MenuItem[] = [];
    if (!isCell(g)) {
      if (rows > 1 && cols > 1) out.push({ mark: "merge" as const, icon: "⊞", label: "Merge all", hint: "One cell across the block; the top-left keeps its words", disabled: !canWrite, action: doMerge(g, "all") });
      if (rows > 1) out.push({ icon: "⇕", label: cols > 1 ? "Merge rows in each column" : "Merge rows", hint: "Each column's cells down the block become one", disabled: !canWrite, action: doMerge(g, cols > 1 ? "rows" : "all") });
      if (cols > 1) out.push({ icon: "⇔", label: rows > 1 ? "Merge across each row" : "Merge across", hint: "Each row's cells across the block become one", disabled: !canWrite, action: doMerge(g, rows > 1 ? "cols" : "all") });
    }
    if (touchesMerge(g)) out.push({ mark: "splitColumns" as const, icon: "⊟", label: "Unmerge", hint: "Back to single cells; the words stay in the top-left one", disabled: !canWrite, action: () => unmergeTableCells(table.id, g) });
    return out.length ? [{ divider: true }, ...out] : [];
  };
  const refused = (done: boolean) => {
    if (!done) toast("Merged cells run across the rows or columns that would move. Unmerge them first", "warn");
  };

  // ----- a cell's menu -----
  const onCellContextMenu = (e: React.MouseEvent, col: number, row: number) => {
    e.preventDefault();
    e.stopPropagation();
    if (editing) commitEdit("none");
    const g = rangeFor(col, row);
    sheetRef.current?.focus();
    const colLabel = colToName(col);
    const picture = parseImageRaw(workbook.getCell(table.id, col, row)?.raw ?? "");
    const rows = g.r1 - g.r0 + 1;
    const cols = g.c1 - g.c0 + 1;
    openContextMenu(
      e.clientX,
      e.clientY,
      [
        ...(picture ? [{ icon: "⤢", label: "See the picture", action: () => setLightbox(picture) }, { divider: true as const }] : []),
        ...editLine(g),
        ...mergeItems(g),
        ...(isCell(g) ? [{ divider: true as const }, ...insertItems(g.c0, g.r0)] : []),
        { divider: true },
        { row: "rows", mark: "addAbove" as const, icon: "↑", label: `Insert ${count(rows, "a row", "rows")} above`, disabled: !canWrite, action: () => insertTableRows(table.id, g.r0, rows) },
        { row: "rows", mark: "addBelow" as const, icon: "↓", label: `Insert ${count(rows, "a row", "rows")} below`, disabled: !canWrite, action: () => insertTableRows(table.id, g.r1 + 1, rows) },
        { row: "rows", mark: "addLeft" as const, icon: "←", label: `Insert ${count(cols, "a column", "columns")} left`, gap: true, disabled: !canWrite, action: () => insertTableCols(table.id, g.c0, cols) },
        { row: "rows", mark: "addRight" as const, icon: "→", label: `Insert ${count(cols, "a column", "columns")} right`, disabled: !canWrite, action: () => insertTableCols(table.id, g.c1 + 1, cols) },
        { divider: true },
        { icon: "✕", label: rows === 1 ? `Delete row ${g.r0 + 1}` : `Delete rows ${g.r0 + 1}–${g.r1 + 1}`, disabled: !canWrite || table.rows <= rows, action: () => deleteTableRows(table.id, g.r0, rows) },
        { icon: "✕", label: cols === 1 ? `Delete column ${colToName(g.c0)}` : `Delete columns ${colToName(g.c0)}–${colToName(g.c1)}`, disabled: !canWrite || table.cols <= cols, action: () => deleteTableCols(table.id, g.c0, cols) },
        { divider: true },
        { icon: "🗑", label: "Delete table", danger: true, disabled: !canWrite, action: () => removeTable(table.id) },
      ],
      { kind: isOne(g) ? "Cell" : isCell(g) ? "Merged cell" : "Cells", name: `${isOne(g) ? `${colLabel}${row + 1}` : isCell(g) ? `${colToName(g.c0)}${g.r0 + 1}` : `${colToName(g.c0)}${g.r0 + 1}:${colToName(g.c1)}${g.r1 + 1}`} in ${table.name || "the table"}`, el: (e.target as HTMLElement).closest(".cell") ?? (e.currentTarget as HTMLElement) },
    );
  };

  /** the filter or marks card closes back to the sheet */
  const closeRules = useCallback(() => {
    setRules(null);
    sheetRef.current?.focus({ preventScroll: true });
  }, []);

  /** the picture closes back to the grid as it was: the cell still picked, the keyboard on the sheet */
  const closeLightbox = useCallback(() => {
    setLightbox(null);
    sheetRef.current?.focus({ preventScroll: true });
  }, []);

  // ----- a column's menu: what it holds (tablecells.ts), its order, its filter and marks, and the column itself -----
  const openColumnMenu = (e: React.MouseEvent, col: number) => {
    e.preventDefault();
    e.stopPropagation();
    if (editing) commitEdit("none");
    const g = rangeFor(col, 0, "cols");
    const n = g.c1 - g.c0 + 1;
    const current = columnTypeOf(table.colTypes, col);
    const name = colToName(col);
    const headWords = header ? workbook.getCell(table.id, col, 0)?.raw : undefined;
    const head = (e.currentTarget as HTMLElement).closest<HTMLElement>(".colhead") ?? (e.currentTarget as HTMLElement);
    const below = () => {
      const r = head.getBoundingClientRect();
      return { x: r.left, y: r.bottom + 6 };
    };
    const filtered = !!table.filters?.[col];
    const marked = marks.some((m) => m.col === col);
    const these = n === 1 ? `column ${name}` : `columns ${colToName(g.c0)}–${colToName(g.c1)}`;
    openContextMenu(
      e.clientX,
      e.clientY,
      [
        { heading: "Holds" },
        ...COLUMN_TYPES.map((t) => ({
          tiles: "types",
          icon: TYPE_LABEL[t].glyph,
          label: TYPE_LABEL[t].label,
          hint: TYPE_LABEL[t].tip,
          on: t === current,
          disabled: !canWrite,
          action: () => {
            for (let c = g.c0; c <= g.c1; c++) setColumnType(table.id, c, t);
          },
        })),
        { divider: true },
        { row: "order", icon: "↓", short: "A → Z", label: `Sort the rows by ${name}, A to Z and smallest first`, disabled: !canWrite, action: () => refused(sortTableRows(table.id, col, "asc")) },
        { row: "order", icon: "↑", short: "Z → A", label: `Sort the rows by ${name}, Z to A and largest first`, disabled: !canWrite, action: () => refused(sortTableRows(table.id, col, "desc")) },
        { icon: "⏷", label: filtered ? "Filter… (on)" : "Filter…", hint: "Show only the rows whose cell passes a test", on: filtered, disabled: !canWrite, action: () => setRules({ kind: "filter", col, at: below() }) },
        ...(filtered ? [{ icon: "◌", label: "Show all rows", disabled: !canWrite, action: () => setColumnFilter(table.id, col, null) }] : []),
        { icon: "◐", label: marked ? "Marks… (on)" : "Marks…", hint: "Colour the cells that pass a test", on: marked, disabled: !canWrite, action: () => setRules({ kind: "marks", col, at: below() }) },
        { divider: true },
        { row: "cols", icon: "⇤", label: `Insert ${count(n, "a column", "columns")} left`, disabled: !canWrite, action: () => insertTableCols(table.id, g.c0, n) },
        { row: "cols", icon: "⇥", label: `Insert ${count(n, "a column", "columns")} right`, disabled: !canWrite, action: () => insertTableCols(table.id, g.c1 + 1, n) },
        { row: "cols", icon: "←", label: `Move ${these} left`, gap: true, disabled: !canWrite || g.c0 === 0, action: () => moveTableCols(table.id, g.c0, n, g.c0 - 1) ? setPicked({ a: { c: g.c0 - 1, r: 0 }, b: { c: g.c1 - 1, r: table.rows - 1 }, kind: "cols" }) : refused(false) },
        { row: "cols", icon: "→", label: `Move ${these} right`, disabled: !canWrite || g.c1 >= table.cols - 1, action: () => moveTableCols(table.id, g.c0, n, g.c0 + 1) ? setPicked({ a: { c: g.c0 + 1, r: 0 }, b: { c: g.c1 + 1, r: table.rows - 1 }, kind: "cols" }) : refused(false) },
        ...(n > 1 ? mergeItems({ c0: g.c0, c1: g.c1, r0: header ? 1 : 0, r1: table.rows - 1 }).filter((m) => m.divider || m.label?.startsWith("Merge across") || m.label === "Unmerge") : []),
        { divider: true },
        ...editLine(g),
        { icon: "✕", label: `Delete ${these}`, disabled: !canWrite || table.cols <= n, action: () => deleteTableCols(table.id, g.c0, n) },
      ],
      { kind: n === 1 ? "Column" : "Columns", name: n === 1 && headWords && !headWords.includes("::") ? `${name} · ${headWords}` : n === 1 ? name : `${colToName(g.c0)}–${colToName(g.c1)}`, el: head },
    );
  };

  // ----- a row's menu: insert, move, the header, clear, delete -----
  const openRowMenu = (e: React.MouseEvent, row: number) => {
    e.preventDefault();
    e.stopPropagation();
    if (editing) commitEdit("none");
    const g = rangeFor(0, row, "rows");
    const n = g.r1 - g.r0 + 1;
    const these = n === 1 ? `row ${g.r0 + 1}` : `rows ${g.r0 + 1}–${g.r1 + 1}`;
    const moveTo = (to: number) => () => {
      if (!moveTableRows(table.id, g.r0, n, to)) return refused(false);
      setPicked({ a: { c: 0, r: to }, b: { c: table.cols - 1, r: to + n - 1 }, kind: "rows" });
    };
    openContextMenu(
      e.clientX,
      e.clientY,
      [
        { row: "ins", mark: "addAbove" as const, icon: "↑", label: `Insert ${count(n, "a row", "rows")} above`, disabled: !canWrite, action: () => insertTableRows(table.id, g.r0, n) },
        { row: "ins", mark: "addBelow" as const, icon: "↓", label: `Insert ${count(n, "a row", "rows")} below`, disabled: !canWrite, action: () => insertTableRows(table.id, g.r1 + 1, n) },
        { row: "ins", icon: "⤒", label: `Move ${these} up`, gap: true, disabled: !canWrite || g.r0 === 0, action: moveTo(g.r0 - 1) },
        { row: "ins", icon: "⤓", label: `Move ${these} down`, disabled: !canWrite || g.r1 >= table.rows - 1, action: moveTo(g.r0 + 1) },
        { row: "ins", icon: "⇈", label: `Move ${these} to the top`, disabled: !canWrite || g.r0 === (header ? 1 : 0), action: moveTo(header ? 1 : 0) },
        { row: "ins", icon: "⇊", label: `Move ${these} to the bottom`, disabled: !canWrite || g.r1 >= table.rows - 1, action: moveTo(table.rows - n) },
        ...(g.r0 === 0
          ? [
              { divider: true as const },
              { icon: header ? "✓" : "", label: "Row 1 is the header", hint: "A header stays at the top when the rows are sorted or filtered", on: header, disabled: !canWrite, action: () => setTableHeaderRow(table.id, !header) },
            ]
          : []),
        ...mergeItems(g),
        { divider: true },
        ...editLine(g),
        { icon: "✕", label: `Delete ${these}`, disabled: !canWrite || table.rows <= n, action: () => deleteTableRows(table.id, g.r0, n) },
      ],
      { kind: n === 1 ? "Row" : "Rows", name: `${n === 1 ? g.r0 + 1 : `${g.r0 + 1}–${g.r1 + 1}`} in ${table.name || "the table"}`, el: (e.currentTarget as HTMLElement).closest(".rownum") ?? (e.currentTarget as HTMLElement) },
    );
  };

  const editorKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        commitEdit(e.shiftKey ? "up" : "down");
      } else if (e.key === "Tab") {
        e.preventDefault();
        commitEdit(e.shiftKey ? "left" : "right");
      } else if (e.key === "Escape") {
        e.preventDefault();
        cancelling.current = true;
        setEditing(null);
        sheetRef.current?.focus();
        cancelling.current = false;
      }
    },
    [commitEdit],
  );

  // ----- rich content: images and links dropped/pasted into cells -----
  const acceptDrop = useCallback(
    async (dt: DataTransfer, col: number, row: number) => {
      const file = [...dt.files].find((f) => f.type.startsWith("image/"));
      if (file) {
        await pictureIntoCell(table.id, col, row, file);
        return true;
      }
      const uri = (dt.getData("text/uri-list") || dt.getData("text/plain")).trim();
      const first = uri.split(/\r?\n/).find((l) => l && !l.startsWith("#"));
      if (first && /^https?:\/\//i.test(first)) {
        workbook.setCell(table.id, col, row, first);
        return true;
      }
      return false;
    },
    [table.id],
  );

  const onCellDrop = useCallback(
    (e: React.DragEvent, col: number, row: number) => {
      e.preventDefault();
      e.stopPropagation();
      setDropTarget(null);
      pick(col, row);
      void acceptDrop(e.dataTransfer, col, row);
    },
    [acceptDrop],
  );

  const onSheetPaste = useCallback(
    (e: React.ClipboardEvent) => {
      if (editing || !sel) return;
      // a picture card copied off the grid, or a picture copied from a cell: the picture itself (cardClipboard.ts)
      const held = heldPictureRaw(e.clipboardData.getData(MARKER_TYPE) || e.clipboardData.getData("text/plain"));
      if (held) {
        e.preventDefault();
        if (canWrite) workbook.setCell(table.id, sel.col, sel.row, held);
        return;
      }
      const item = [...e.clipboardData.items].find((i) => i.type.startsWith("image/"));
      if (item) {
        e.preventDefault();
        const file = item.getAsFile();
        if (file) void pictureIntoCell(table.id, sel.col, sel.row, file, "pasted image");
        return;
      }
      const text = e.clipboardData.getData("text/plain");
      if (text.trim() && range) {
        e.preventDefault();
        // rows and columns of text land as a block; one value over a picked block fills it
        pasteText(/[\t\n]/.test(text.trim()) ? text : text.trim(), range);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editing, sel, range, table],
  );
  const onSheetCopy = (e: React.ClipboardEvent, cut: boolean) => {
    if (editing || !range) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", copyRange(range));
    // one picture: held as a picture card too, so ⌘V on a section puts it there as one
    const picture = isCell(range) ? parseImageRaw(rawAt(range.c0, range.r0)) : null;
    if (picture) {
      const img = sheetRef.current?.querySelector<HTMLImageElement>(`[data-cell-drop$=":${range.c0}:${range.r0}"] img`);
      const marker = holdPicture(picture.name, picture.src, img?.naturalWidth ? { w: img.naturalWidth, h: img.naturalHeight } : { w: 320, h: 240 });
      try {
        e.clipboardData.setData(MARKER_TYPE, marker);
      } catch {
        /* an engine without a page's own types: the cell's text alone, for another cell */
      }
    }
    if (cut) clearRange(range);
  };

  // ----- render -----
  const now = performance.now();
  const cells = [];
  const years = yearColumns(workbook.getTable(table.id)?.cells ?? []);
  const markOf = (c: number, r: number): CellMark | undefined => (header && r === 0 ? undefined : marks.find((m) => m.col === c && passesTest(m.test, cellShown(table.id, c, r))));
  // where each cell is drawn: a merged block once, from its top-left cell, across its columns and the rows of it a
  // filter leaves in sight; the rest of the block isn't drawn
  const slots: Array<{ c: number; r: number; line: number; cs: number; ls: number }> = [];
  for (const r of vis) {
    for (let c = 0; c < table.cols; c++) {
      const m = mergeAt(merges, c, r);
      if (!m) {
        slots.push({ c, r, line: lineOf.get(r)!, cs: 1, ls: 1 });
        continue;
      }
      const shown = vis.filter((x) => x >= m.r0 && x <= m.r1);
      if (c !== m.c0 || r !== shown[0]) continue;
      slots.push({ c: m.c0, r: m.r0, line: lineOf.get(r)!, cs: Math.min(m.c1, table.cols - 1) - m.c0 + 1, ls: shown.length });
    }
  }
  {
    for (const { c, r, line, cs, ls } of slots) {
      const coord = `${c},${r}`;
      const cell = workbook.getCell(table.id, c, r);
      // whole rows or columns are one even tint: no cell in them is set apart
      const selected = picked?.kind === "cells" && sel?.col === c && sel?.row === r;
      const inPick = !!range && !isCell(range) && inRange(range, c, r);
      const mark = markOf(c, r);
      /** how a person formatted it (protocol cellformat.ts) */
      const fmt = cellFormatAt(table.cellFormat, c, r);
      const isEditing = editing?.col === c && editing?.row === r;
      const pulseUntil = pulses.current.get(coord) ?? 0;
      const pulsing = pulseUntil > now;
      const isDrop = dropTarget?.col === c && dropTarget?.row === r;

      const image = cell ? parseImageRaw(cell.raw) : null;
      const file = cell && !image ? parseFileRaw(cell.raw) : null;
      const isLink = cell ? !image && !file && isLinkRaw(cell.raw) : false;
      const display = cell ? (cell.error ? cell.error : formatValue(cell.value, years.has(c))) : "";
      const type = typeOf(c);
      const place = cell && !image ? parsePlaceRaw(cell.raw) : null;
      const isNum = (cell && typeof cell.value === "number" && !cell.error) || (type === "number" && !!cell && !cell.error);
      const miss = type === "place" && cell && !place ? placeMiss.current.get(coord) : undefined;

      let content;
      if (isEditing) {
        content = (
          <input
            ref={inputRef}
            className="cell-editor"
            type={type === "date" ? "date" : "text"}
            value={editText}
            placeholder={type === "place" ? "An address or a place" : undefined}
            onChange={(e) => setEditText(e.target.value)}
            onKeyDown={editorKeyDown}
            onBlur={() => commitEdit("none")}
            spellCheck={false}
          />
        );
      } else if (image) {
        content = (
          <>
            {/* pulled, it carries the picture to another cell or out onto a section (cellPictureDrag.ts) */}
            <span
              className="cell-img-hit"
              data-cell-picture
              onPointerDown={(e) => pressCellPicture(e, { table: table.id, c, r, name: image.name, src: image.src })}
              onDoubleClick={(e) => (e.stopPropagation(), setLightbox(image))}
            >
              <CellPicture src={image.src} name={image.name} />
            </span>
            {/* the picture, full: a deliberate press (a click on the cell only selects it) */}
            <button
              type="button"
              className="cell-img-open"
              aria-label={`See ${image.name}`}
              data-tip="See the picture"
              data-cell-preview-open
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                pick(c, r);
                setLightbox(image);
              }}
            >
              <ExpandGlyph />
            </button>
          </>
        );
      } else if (type === "checkbox" && (!cell || !cell.raw.startsWith("="))) {
        const on = isTicked(cell?.raw);
        content = (
          <button
            type="button"
            role="checkbox"
            aria-checked={on}
            aria-label={`${colToName(c)}${r + 1}`}
            className={"cell-check" + (on ? " is-on" : "")}
            disabled={!canWrite}
            data-cell-check
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              pick(c, r);
              workbook.setCell(table.id, c, r, on ? "FALSE" : "TRUE");
              sheetRef.current?.focus();
            }}
          >
            {on && <CheckGlyph />}
          </button>
        );
      } else if (place) {
        content = (
          <span className="cell-place" title={place.address || place.name} data-cell-place>
            <PlaceGlyph />
            <span className="cell-text">{place.name}</span>
          </span>
        );
      } else if (type === "image" && !cell) {
        content = canWrite ? (
          <button
            type="button"
            className="cell-add-img"
            data-cell-add-picture
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              pick(c, r);
              pickFor.current = { col: c, row: r };
              pickRef.current?.click();
            }}
          >
            + Picture
          </button>
        ) : null;
      } else if (type === "date" && cell && !cell.error) {
        content = <span className="cell-text">{dateLabel(cell.raw)}</span>;
      } else if (file) {
        content = (
          <motion.button
            className="link-chip file-chip"
            whileHover={{ scale: 1.05, y: -1 }}
            whileTap={{ scale: 0.92 }}
            transition={{ type: "spring", stiffness: 500, damping: 24 }}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              pick(c, r);
              void openExternal(file.src.startsWith("/files/") ? serverUrl(file.src) : file.src);
            }}
            title={`${file.name} — ${file.src}`}
            data-cell-file={file.ext}
          >
            <span className="file-chip-ext">{file.ext}</span>
            <span className="link-label">{file.name}</span>
          </motion.button>
        );
      } else if (isLink) {
        const { label, kind } = linkLabel(cell!.raw);
        content = (
          <motion.button
            className={"link-chip " + kind}
            whileHover={{ scale: 1.05, y: -1 }}
            whileTap={{ scale: 0.92 }}
            transition={{ type: "spring", stiffness: 500, damping: 24 }}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              pick(c, r);
              void openExternal(cell!.raw);
            }}
            title={cell!.raw}
          >
            <span className="link-ico">{kind === "drive" ? "▲" : "⌁"}</span>
            <span className="link-label">{label}</span>
          </motion.button>
        );
      } else {
        content = <span className="cell-text">{(fmt.num && cell && !cell.error && formatCellNumber(cell.value, fmt.num)) || display}</span>;
      }

      cells.push(
        <div
          key={coord}
          className={
            "cell" +
            (selected ? " sel" : "") +
            (pulsing ? " pulse" : "") +
            (cell?.error ? " err" : "") +
            (isNum ? " num" : "") +
            (image ? " has-img" : "") +
            (miss ? " is-unfound" : "") +
            (isDrop ? " droppable" : "") +
            (inPick ? " in-pick" : "") +
            (header && r === 0 ? " is-head" : "") +
            (ls > 1 || rowHeightOf(table, r) > CELL_H ? " is-tall" : "") +
            (cs > 1 || ls > 1 ? " is-merged" : "")
          }
          style={{ gridColumn: cs > 1 ? `${c + 2} / span ${cs}` : c + 2, gridRow: ls > 1 ? `${line} / span ${ls}` : line }}
          data-col-type={type === "text" ? undefined : type}
          data-mark={mark?.tone}
          data-bold={fmt.bold || undefined}
          data-italic={fmt.italic || undefined}
          data-align={fmt.align}
          data-ink={fmt.ink}
          data-fill={fmt.fill}
          data-num={fmt.num}
          data-wrap={fmt.wrap || undefined}
          data-border={fmt.border || undefined}
          data-cell-drop={canWrite ? `${table.id}:${c}:${r}` : undefined}
          title={miss}
          onMouseDown={(e) => onCellMouseDown(e, c, r)}
          onMouseEnter={() => onSweep(c, r, "cells")}
          onContextMenu={(e) => onCellContextMenu(e, c, r)}
          onDoubleClick={() => {
            // a picture opens full only from the picture itself or its button; the rest of the cell edits
            if (image || (type === "checkbox" && !cell?.raw.startsWith("="))) return;
            beginEdit(c, r);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!isDrop) setDropTarget({ col: c, row: r });
          }}
          onDragLeave={() => {
            if (isDrop) setDropTarget(null);
          }}
          onDrop={(e) => onCellDrop(e, c, r)}
        >
          {content}
        </div>,
      );
    }
  }

  // a column's edge (in its letters) or a row's (in its numbers), pulled: its width or height; a double press: back
  // to standard. In grid px, whatever the zoom
  const edgeDrag = (kind: "col" | "row", at: number) => (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget;
    const start = kind === "col" ? e.clientX : e.clientY;
    const was = kind === "col" ? colWidthOf(table, at) : rowHeightOf(table, at);
    const k = getScale() || 1;
    el.setPointerCapture(e.pointerId);
    el.classList.add("is-pulling");
    const move = (ev: PointerEvent) => {
      const d = ((kind === "col" ? ev.clientX : ev.clientY) - start) / k;
      (kind === "col" ? setColWidth : setRowHeight)(table.id, at, was + d);
    };
    const up = () => {
      el.classList.remove("is-pulling");
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  const edge = (kind: "col" | "row", at: number) =>
    canWrite ? (
      <span
        className={`table-edge is-${kind}`}
        role="separator"
        aria-orientation={kind === "col" ? "vertical" : "horizontal"}
        aria-label={kind === "col" ? `Width of column ${colToName(at)}` : `Height of row ${at + 1}`}
        data-tip={kind === "col" ? "Pull to widen · double-click: standard" : "Pull to make taller · double-click: standard"}
        data-table-edge={`${kind}:${at}`}
        onPointerDown={edgeDrag(kind, at)}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          (kind === "col" ? setColWidth : setRowHeight)(table.id, at, null);
        }}
      />
    ) : null;
  // the line between two letters or two numbers, near its outer end: a pip comes up and a line runs where a new
  // column or row would go, and a press puts it there (2026-12-14, Josh: "hovering over the edges between rows and
  // columns should have a small insert telegraph animation")
  const insertHint = (kind: "col" | "row", at: number) => {
    if (!canWrite) return null;
    const label = kind === "col" ? (at === 0 ? "Insert a column before A" : `Insert a column between ${colToName(at - 1)} and ${colToName(at)}`) : at === 0 ? "Insert a row above row 1" : `Insert a row between ${at} and ${at + 1}`;
    return (
      <button
        type="button"
        className={`table-insert is-${kind}`}
        aria-label={label}
        data-tip={label}
        data-table-insert={`${kind}:${at}`}
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          if (kind === "col") {
            insertTableCols(table.id, at, 1);
            setPicked({ a: { c: at, r: 0 }, b: { c: at, r: table.rows - 1 }, kind: "cols" });
          } else {
            insertTableRows(table.id, at, 1);
            setPicked({ a: { c: 0, r: at }, b: { c: table.cols - 1, r: at }, kind: "rows" });
          }
          sheetRef.current?.focus({ preventScroll: true });
        }}
      >
        <span className="table-insert-pip" aria-hidden>
          <PlusGlyph />
        </span>
      </button>
    );
  };
  const colHeads = [];
  for (let c = 0; c < table.cols; c++) {
    const type = typeOf(c);
    // a column's letter lights for its own column or a block of cells in it; picked rows leave the letters alone
    const lit = !!range && picked?.kind !== "rows" && c >= range.c0 && c <= range.c1;
    const filtered = !!table.filters?.[c];
    colHeads.push(
      <div
        key={c}
        className={"colhead" + (lit ? " hl" : "") + (lit && picked?.kind === "cols" ? " is-whole" : "") + (filtered ? " is-filtered" : "")}
        style={{ gridColumn: c + 2, gridRow: 1 }}
        data-col={colToName(c)}
        data-col-type={type}
        onMouseDown={(e) => {
          if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
          e.stopPropagation();
          pickCols(e, c);
          sweeping.current = "cols";
        }}
        onMouseEnter={() => onSweep(c, 0, "cols")}
        onContextMenu={(e) => openColumnMenu(e, c)}
      >
        {type !== "text" && (
          <span className="colhead-type" aria-label={TYPE_LABEL[type].label} data-tip={TYPE_LABEL[type].label}>
            {TYPE_LABEL[type].glyph}
          </span>
        )}
        <span>{colToName(c)}</span>
        {(filtered || marks.some((m) => m.col === c)) && (
          <span className="colhead-rules" aria-label={[filtered && "filtered", marks.some((m) => m.col === c) && "marked"].filter(Boolean).join(" and ")} data-tip={[filtered && "Filtered", marks.some((m) => m.col === c) && "Marked"].filter(Boolean).join(" · ")}>
            {filtered && <FunnelGlyph />}
            {marks.some((m) => m.col === c) && <span className="colhead-mark" data-tone={marks.find((m) => m.col === c)!.tone} />}
          </span>
        )}
        {canWrite && (
          <button
            type="button"
            className="colhead-menu"
            aria-label={`Column ${colToName(c)}: what it holds, its order, filter and marks`}
            data-tip="What it holds, sort, filter and marks"
            data-col-menu
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => openColumnMenu(e, c)}
          >
            ▾
          </button>
        )}
        {edge("col", c)}
        {insertHint("col", c)}
      </div>,
    );
  }
  const rowNums = [];
  for (const r of vis) {
    const lit = !!range && picked?.kind !== "cols" && r >= range.r0 && r <= range.r1;
    rowNums.push(
      <div
        key={r}
        className={"rownum" + (lit ? " hl" : "") + (lit && picked?.kind === "rows" ? " is-whole" : "")}
        style={{ gridColumn: 1, gridRow: lineOf.get(r) }}
        data-row={r + 1}
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          pickRows(e, r);
          sweeping.current = "rows";
        }}
        onMouseEnter={() => onSweep(0, r, "rows")}
        onContextMenu={(e) => openRowMenu(e, r)}
      >
        {r + 1}
        {edge("row", r)}
        {insertHint("row", r)}
      </div>,
    );
  }
  // the ring round what is picked, on the grid lines themselves (a cell's own edges are a pixel off them)
  const shownIn = range ? vis.filter((r) => r >= range.r0 && r <= range.r1) : [];
  const ring =
    range && shownIn.length ? (
      <div
        // a new pick draws its lines in again; a sweep that grows it from the same corner doesn't
        key={`${picked?.kind}:${range.c0}:${range.r0}`}
        className={"sel-ring" + (picked?.kind === "cells" ? "" : " is-whole") + (isOne(range) ? " is-one" : "")}
        aria-hidden
        data-sel-ring={picked?.kind}
        style={{
          gridColumn: picked?.kind === "rows" ? `1 / ${table.cols + 2}` : `${range.c0 + 2} / ${range.c1 + 3}`,
          gridRow: picked?.kind === "cols" ? `1 / ${vis.length + 2}` : `${lineOf.get(shownIn[0])} / ${lineOf.get(shownIn[shownIn.length - 1])! + 1}`,
        }}
      />
    ) : null;
  const hidden = table.rows - passing.length;
  const canFormat = canWrite && !table.folded && vis.length > 0;
  const hasTarget = shownIn.length > 0;

  return (
    <div
      ref={rootRef}
      data-card-paper={paper}
      className={"table-anchor" + (table.pinned ? " is-pinned" : "") + (table.folded ? " is-folded" : "")}
      style={{ width: table.pinned ? ROWNUM_W + colLeft(table, table.cols) : box.w }}
    >
      <motion.div
        ref={cardRef}
        className={"table-card" + (isActive ? " ctx-active" : "")}
        // pinned, it is part of the section's paper: it doesn't arrive like a card
        initial={table.pinned || look.again ? false : { scale: 0.55, opacity: 0, y: 60, rotate: -1.5 }}
        animate={{ scale: 1, opacity: 1, y: 0, rotate: 0 }}
        transition={{ type: "spring", stiffness: 230, damping: 19, mass: 1.05 }}
        onPointerDownCapture={() => setActiveObject(table.id)}
        onFocus={() => setActiveObject(table.id)}
      >
        <ChannelNubs id={table.id} />
        <CardTrail id={table.id} />
        <CardBar
          data-far-name={FLOWFORM ? table.name : undefined}
          kind="table"
          grip={!table.pinned}
          title={
            <>
              <TableFoldToggle table={table} canWrite={canWrite} />
              {renaming ? (
                <input
                  className="table-name-input"
                  defaultValue={table.name}
                  autoFocus
                  spellCheck={false}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") {
                      renameTable(table.id, (e.target as HTMLInputElement).value);
                      setRenaming(false);
                    } else if (e.key === "Escape") setRenaming(false);
                  }}
                  onBlur={(e) => {
                    renameTable(table.id, e.target.value);
                    setRenaming(false);
                  }}
                />
              ) : canWrite ? (
                <button className="table-name" onClick={() => setRenaming(true)} data-tip="Rename table">
                  {table.name}
                </button>
              ) : <span className="table-name">{table.name}</span>}
              {table.createdBy && (
                <AgentPill name={table.createdBy} tip={`Made by ${table.createdBy}, an agent`} className="is-inline" />
              )}
              {table.pinned && <span className="table-pinned-tag">{table.cols} × {table.rows} · pinned to the section</span>}
              {table.folded && <span className="table-size">{tableSizeWords(table)}</span>}
              {hidden > 0 && (
                <button
                  type="button"
                  className="f-pill is-quiet table-filtered"
                  disabled={!canWrite}
                  data-tip={canWrite ? "A filter hides them; press to show every row" : "A filter hides these rows"}
                  onClick={() => (table.filters ?? []).forEach((f, c) => f && setColumnFilter(table.id, c, null))}
                  data-table-unfilter
                >
                  <FunnelGlyph /> {hidden} hidden
                </button>
              )}
            </>
          }
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
          onPointerCancel={onHeaderPointerUp}
          onDoubleClick={(e) => {
            if (isCardControl(e.target)) return;
            requestSnap({ kind: "object", id: table.id });
          }}
        />
        {isActive && (
          <CardPill
            label="Table tools"
            getScale={getScale}
            full={(
              <CardButton className="sheet-open-btn" tip="Open as a sheet" label={`Open ${table.name} as a sheet`} onClick={() => openSheetHere(table, picked, range)} data-table-sheet>
                <SheetGlyph />
              </CardButton>
            )}
          >
            {canFormat && (
              <FormatToggle
                hasTarget={hasTarget}
                onOpen={() => {
                  if (!hasTarget) pick(0, vis[0]);
                  sheetRef.current?.focus({ preventScroll: true });
                }}
              />
            )}
            <CardMore onClick={(e) => openCardMore(table.id, e.currentTarget)} />
          </CardPill>
        )}

        {/* what's wired into it and its lens (shown only while it's fed) */}
        {!table.folded && <TableFeed table={table} />}

        {/* spreadsheet grid (kept, not drawn, while minimized), and the bumps that add a column or a row */}
        <div className="sheet-wrap" ref={wrapRef} hidden={!sheetDrawn}>
        <div
          className="sheet"
          hidden={!sheetDrawn}
          tabIndex={0}
          ref={sheetRef}
          onKeyDown={onKeyDown}
          onPaste={onSheetPaste}
          style={{
            gridTemplateColumns: `${ROWNUM_W}px ${Array.from({ length: table.cols }, (_, c) => `${colWidthOf(table, c)}px`).join(" ")}`,
            gridTemplateRows: `${COLHEAD_H}px ${vis.map((r) => `${rowHeightOf(table, r)}px`).join(" ")}`,
            // how far an insert's line runs (table-sizes.css .table-insert)
            ["--sheet-w" as string]: `${ROWNUM_W + colLeft(table, table.cols)}px`,
            ["--sheet-h" as string]: `${COLHEAD_H + vis.reduce((h, r) => h + rowHeightOf(table, r), 0)}px`,
          }}
          onCopy={(e) => onSheetCopy(e, false)}
          onCut={(e) => onSheetCopy(e, true)}
        >
          <div
            className="corner"
            style={{ gridColumn: 1, gridRow: 1 }}
            role="button"
            aria-label="Pick the whole table"
            data-tip="Pick the whole table"
            onMouseDown={(e) => {
              e.stopPropagation();
              setPicked(allRange());
              sheetRef.current?.focus();
            }}
          />
          {colHeads}
          {rowNums}
          {cells}
          {ring}
        </div>
        {/* a column or a row more: a bump out of the letters' strip at its end, and out of the numbers' at their foot
            (2026-12-14, Josh: "The add row or add column should extend from the grey interface as a bump"). A pinned
            table's width is its section's: its menus add to it */}
        {canWrite && !table.pinned && (
          <>
            <button type="button" className="table-bump is-col" style={{ height: COLHEAD_H }} aria-label="Add a column" data-tip="Add a column" data-table-add="col" onClick={() => resizeTable(table.id, table.cols + 1, table.rows)} disabled={table.cols >= 26}>
              <PlusGlyph />
            </button>
            <button type="button" className="table-bump is-row" style={{ width: ROWNUM_W }} aria-label="Add a row" data-tip="Add a row" data-table-add="row" onClick={() => resizeTable(table.id, table.cols, table.rows + 1)} disabled={table.rows >= 200 || vis.length < passing.length}>
              <PlusGlyph />
            </button>
          </>
        )}
        </div>
        {canShort(table) && !table.folded && <TableFoot table={table} canWrite={canWrite} />}
        {rules && !table.folded && (
          <TableRules table={table} kind={rules.kind} col={rules.col} at={rules.at} checkbox={typeOf(rules.col) === "checkbox"} onClose={closeRules} />
        )}
        {/* a picture column's "+ Picture": the file it picks is archived and goes to that cell */}
        <input
          ref={pickRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            const at = pickFor.current;
            e.target.value = "";
            if (f && at) void pictureIntoCell(table.id, at.col, at.row, f);
            sheetRef.current?.focus();
          }}
        />

        <TableFormatBar table={table} block={range} shown={fmtOpen && canFormat && isActive && hasTarget} />
        {/* its corner: pull to scale the whole table, every column and row by the same share */}
        {canWrite && !table.pinned && !table.folded && (
          <div
            className="map-resize table-resize"
            role="separator"
            aria-label={`Resize ${table.name}`}
            data-tip="Pull to scale the table. Double-click: standard sizes"
            onPointerDown={onSizeDown}
            onPointerMove={onSizeMove}
            onPointerUp={onSizeUp}
            onPointerCancel={onSizeUp}
            onLostPointerCapture={onSizeUp}
            onDoubleClick={() => standardTableSize(table.id)}
          />
        )}
        {canWrite && !table.pinned && !table.folded && !FLOWFORM && (
          <>
            {isActive && <div className="pill-resize" aria-hidden onPointerDown={onSizeDown} onPointerMove={onSizeMove} onPointerUp={onSizeUp} onPointerCancel={onSizeUp} onLostPointerCapture={onSizeUp} />}
            <ResizeOutline />
          </>
        )}
      </motion.div>
      <Settle of={cardRef} at={look.at} live={look.live} id={table.id} />

      {/* a cell's picture, full: springs out of the cell; Back to the grid, Esc or a press on the scrim closes it */}
      {createPortal(
        <AnimatePresence>
          {lightbox && (
            <CellPreview key="preview" name={lightbox.name} onClose={closeLightbox}>
              <ServerPicture
                src={lightbox.src}
                alt={lightbox.name}
                initial={{ scale: 0.35, y: 60 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.5, y: 40, opacity: 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 24 }}
                draggable={false}
              />
              <motion.div
                className="lightbox-name"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ delay: 0.08 }}
              >
                {lightbox.name}
              </motion.div>
            </CellPreview>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
});

/**
 * A picture into a cell, dropped, pasted or picked: archived as an upload to this grid (`POST /api/files`, never
 * deleted) and written as `img::<name>::/files/<id>`. Only when the upload can't be made (offline, no grid open) is it
 * kept in the cell itself, as before.
 */
async function pictureIntoCell(tableId: string, col: number, row: number, file: File, name = file.name) {
  const board = activeBoard()?.boardId;
  let src: string;
  try {
    if (!board) throw new Error("no grid");
    src = (await uploadFile(file, board)).url;
  } catch {
    src = await imageFileToDataURL(file);
  }
  workbook.setCell(tableId, col, row, `${IMG_PREFIX}${name.replace(/::/g, ":") || "picture"}::${src}`);
}

const TYPE_LABEL: Record<ColumnType, { label: string; glyph: string; tip: string }> = {
  text: { label: "Text", glyph: "Aa", tip: "Words, numbers or formulas, as typed" },
  number: { label: "Number", glyph: "#", tip: "Right-aligned, in even figures" },
  checkbox: { label: "Checkbox", glyph: "☑", tip: "Ticked or not; Space ticks it" },
  date: { label: "Date", glyph: "▦", tip: "A day, picked from a calendar" },
  link: { label: "Link", glyph: "⌁", tip: "An address that opens" },
  image: { label: "Picture", glyph: "▣", tip: "A picture, kept as an upload to this grid" },
  place: { label: "Place", glyph: "⌖", tip: "An address, looked up with OpenStreetMap; a map can pin these" },
};

/** a date cell as a person reads it (the cell keeps the ISO day) */
function dateLabel(raw: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!m) return raw;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return isNaN(d.getTime()) ? raw : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** open this grid's table full size, over the grid it is on */
function openSheetHere(table: TableMeta, picked: Picked | null, range: Range | null) {
  const board = activeBoard()?.boardId;
  if (!board) return;
  const selection = picked && range ? openingSelection(picked.a, picked.b, range, table) : undefined;
  setUi({ tableOpen: { board, table: table.id, selection }, noteOpen: null });
}

/**
 * A cell's picture, full (2026-12-09, Josh: "it was very difficult to get back to the grid, the preview took over the
 * screen"). It says what it is and leaves the way every overlay does (lib/wayBack.ts): on Esc, on its Back pill
 * (ImageView's look and words) or on a press on the scrim, the keyboard back on the sheet. The camera never moves.
 */
function CellPreview({ name, onClose, children }: { name: string; onClose(): void; children: React.ReactNode }) {
  const back = useRef<HTMLButtonElement>(null);
  useWayBack(onClose, back);
  return (
    <motion.div
      className="lightbox"
      role="dialog"
      aria-modal
      aria-label={`${name || "Picture"}, full`}
      data-cell-preview
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lightbox-bar">
        <BackToGrid ref={back} onClick={onClose} data-image-back data-cell-preview-back />
      </div>
      {children}
    </motion.div>
  );
}

function ExpandGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9 7M2.5 13.5L7 9" />
    </svg>
  );
}

/** a funnel: a column's filter */
function FunnelGlyph() {
  return (
    <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2.5 3h11l-4.2 5v4.5l-2.6 1.2V8z" />
    </svg>
  );
}

/** a plus, drawn: an insert's pip and the add bumps */
function PlusGlyph() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
      <path d="M5 1.5v7M1.5 5h7" />
    </svg>
  );
}

function CheckGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3.5 8.5l3 3 6-7" />
    </svg>
  );
}

/** a place: a pin, at the text's size */
export function PlaceGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 14.5s4.5-4.2 4.5-8a4.5 4.5 0 10-9 0c0 3.8 4.5 8 4.5 8z" />
      <circle cx="8" cy="6.5" r="1.6" />
    </svg>
  );
}

/** a picture in a cell: an archived one (`/files/…`) through the server's file door, any other as it is */
function useCellSrc(src: string): string | undefined {
  const server = src.startsWith("/files/");
  const got = useFileSrc(server ? src : null, server);
  return server ? got : src;
}

export function CellPicture({ src, name }: { src: string; name: string }) {
  const url = useCellSrc(src);
  if (!url) return <span className="cell-img is-loading" aria-label={name} />;
  return (
    <motion.img
      className="cell-img"
      src={url}
      alt={name}
      draggable={false}
      initial={{ scale: 0.4, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 320, damping: 22 }}
    />
  );
}

function ServerPicture({ src, ...rest }: { src: string } & Omit<React.ComponentProps<typeof motion.img>, "src">) {
  const url = useCellSrc(src);
  return <motion.img src={url} {...rest} />;
}
