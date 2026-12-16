/**
 * A table's formatting (2026-12-15, Josh: "please provide notes some level of top level formatting options for the
 * notes, as well as the tables, you can make that menu collapsible to maintain the minimal look of the interface").
 *
 * One row under the table's foot, on its carrier (DESIGN §5 Card chrome 3 and 13: what you do with what a card holds
 * slides out below), while cells are picked and the person has the row open (lib/formatBar.ts; folded, it is one
 * button on the table's bar). It acts on every picked cell: bold, italic, the words' colour and the cell's fill (the
 * marks' five tones, from the data colours' tokens), alignment, how a number shows, wrap, a box round the cell, and
 * clear. ⌘B and ⌘I do the first two whether the row is out or not. What it writes is the table's `cellFormat`
 * (protocol cellformat.ts): a cell's words stay as they were.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { blockHas, cellFormatAt, MARK_TONES, type CellAlign, type CellFormatKey, type CellFormatPatch, type CellNum, type MarkTone } from "@foundation/protocol";
import { setCellFormat, type TableMeta } from "../state/store";
import { floorInsets } from "../state/ui";
import { keys } from "../lib/keys";
import "./format-bar.css";

export interface Block {
  c0: number;
  c1: number;
  r0: number;
  r1: number;
}

/** the marks' tones, as a person reads them (the same five a column's conditional marks take) */
export const TONE_NAMES: Record<MarkTone, string> = { good: "Green", warn: "Amber", bad: "Red", info: "Blue", violet: "Violet" };

/** how a number can show, each with what it looks like */
export const NUM_KINDS: Array<{ id: CellNum; label: string; sample: string }> = [
  { id: "plain", label: "As typed", sample: "1234.5" },
  { id: "number", label: "Number", sample: "1,234.50" },
  { id: "currency", label: "Currency", sample: "$1,234.50" },
  { id: "percent", label: "Percent", sample: "12.5%" },
  { id: "date", label: "Date", sample: "15 Dec 2026" },
];

/** bold or italic on every picked cell, or off when every one has it already (⌘B, ⌘I and the row's buttons) */
export function toggleCellFormat(table: Pick<TableMeta, "id" | "cellFormat">, block: Block, key: "bold" | "italic" | "wrap" | "border") {
  setCellFormat(table.id, block, { [key]: blockHas(table.cellFormat, block, key) ? null : true });
}

/**
 * The controls themselves, for the table and for #/design: `formats` is the table's `cellFormat`, `block` the picked
 * cells, and every press is a patch.
 */
export function TableFormatControls({ formats, block, onPatch }: { formats: unknown; block: Block; onPatch(patch: CellFormatPatch): void }) {
  const first = cellFormatAt(formats, block.c0, block.r0);
  const all = (key: CellFormatKey, v: unknown = true) => blockHas(formats, block, key, v);
  const btn = (key: "bold" | "italic" | "wrap" | "border", glyph: React.ReactNode, tip: string, kbd?: string) => {
    const on = all(key);
    return (
      <button type="button" className={"rich-btn" + (on ? " is-on" : "")} aria-pressed={on} aria-label={tip} data-tip={kbd ? `${tip}  ${keys(kbd)}` : tip} data-fmt={key} onClick={() => onPatch({ [key]: on ? null : true })}>
        {glyph}
      </button>
    );
  };
  const alignBtn = (a: CellAlign, tip: string) => {
    const on = all("align", a);
    return (
      <button type="button" className={"rich-btn" + (on ? " is-on" : "")} aria-pressed={on} aria-label={tip} data-tip={tip} data-fmt-align={a} onClick={() => onPatch({ align: on ? null : a })}>
        <AlignGlyph to={a} />
      </button>
    );
  };
  return (
    <>
      {btn("bold", <b>B</b>, "Bold", "mod+B")}
      {btn("italic", <i>I</i>, "Italic", "mod+I")}
      <ColourPicker ink={first.ink} fill={first.fill} onPatch={onPatch} />
      <span className="rich-sep" />
      {alignBtn("left", "Align left")}
      {alignBtn("center", "Centre")}
      {alignBtn("right", "Align right")}
      <span className="rich-sep" />
      <NumberPicker now={first.num ?? "plain"} onPick={(num) => onPatch({ num: num === "plain" ? null : num })} />
      {btn("wrap", <WrapGlyph />, "Wrap the words in the cell")}
      {btn("border", <BorderGlyph />, "A box round each cell")}
      <span className="rich-sep" />
      <button
        type="button"
        className="rich-btn"
        aria-label="Clear formatting"
        data-tip="Clear formatting: the cells' words stay"
        data-fmt="clear"
        onClick={() => onPatch({ bold: null, italic: null, align: null, ink: null, fill: null, num: null, wrap: null, border: null })}
      >
        <ClearGlyph />
      </button>
    </>
  );
}

/** the row under a table's foot: slides down out of it on the carrier, and back (as a note's formatting does) */
export function TableFormatBar({ table, block, shown }: { table: TableMeta; block: Block | null; shown: boolean }) {
  return (
    <AnimatePresence>
      {shown && block && (
        <motion.div
          key="fmt"
          className="rich-bar-slot table-fmt-slot"
          initial={{ y: "-100%", clipPath: "inset(100% 6px -6px 6px)" }}
          animate={{ y: 0, clipPath: "inset(0% 0px -6px 0px)", transitionEnd: { clipPath: "none" }, transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] } }}
          exit={{ y: "-100%", clipPath: "inset(100% 6px -6px 6px)", transition: { duration: 0.16, delay: 0.14, ease: [0.22, 1, 0.36, 1] } }}
          // the sheet keeps the keyboard: a press here is not a press on the cells, and doesn't take their focus
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => {
            if (!(e.target as HTMLElement).closest("input")) e.preventDefault();
          }}
        >
          <div className="rich-bar table-fmt-bar" role="toolbar" aria-label="Cell formatting" data-table-format>
            <TableFormatControls formats={table.cellFormat} block={block} onPatch={(p) => setCellFormat(table.id, block, p)} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** a menu hung on the page under (or over) its button, so the grid's zoom neither shrinks nor clips it */
function usePopover(height: number) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [place, setPlace] = useState<React.CSSProperties | null>(null);
  useLayoutEffect(() => {
    if (!open || !btnRef.current) return setPlace(null);
    const r = btnRef.current.getBoundingClientRect();
    const room = window.innerHeight - floorInsets().bottom - 8;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - 240));
    setPlace(r.bottom + 4 + height > room ? { left, bottom: window.innerHeight - r.top + 4 } : { left, top: r.bottom + 4 });
  }, [open, height]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest(".fmt-pop") && !btnRef.current?.contains(t)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [open]);
  return { open, setOpen, btnRef, place };
}

function ColourPicker({ ink, fill, onPatch }: { ink?: MarkTone; fill?: MarkTone; onPatch(p: CellFormatPatch): void }) {
  const { open, setOpen, btnRef, place } = usePopover(118);
  const row = (key: "ink" | "fill", label: string, now?: MarkTone) => (
    <div className="fmt-swatches" role="group" aria-label={label}>
      <span className="fmt-swatches-label">{label}</span>
      <button type="button" className={"fmt-swatch is-none" + (!now ? " is-on" : "")} aria-pressed={!now} aria-label={`${label}: none`} data-tip="None" onClick={() => onPatch({ [key]: null })} />
      {MARK_TONES.map((t) => (
        <button
          key={t}
          type="button"
          className={`fmt-swatch is-${key}` + (now === t ? " is-on" : "")}
          data-tone={t}
          aria-pressed={now === t}
          aria-label={`${label}: ${TONE_NAMES[t]}`}
          data-tip={TONE_NAMES[t]}
          onClick={() => onPatch({ [key]: t })}
        />
      ))}
    </div>
  );
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={"rich-btn fmt-colour-btn" + (open ? " is-on" : "")}
        aria-label="Colour"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-tip="Colour: the words and the cell"
        data-fmt="colour"
        data-ink={ink}
        data-fill={fill}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="fmt-colour-mark" aria-hidden>
          A
        </span>
      </button>
      {open &&
        place &&
        createPortal(
          <div className="rich-kinds fmt-pop fmt-colours" style={place} role="dialog" aria-label="Colour" onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.preventDefault()}>
            {row("ink", "Words", ink)}
            {row("fill", "Fill", fill)}
          </div>,
          document.body,
        )}
    </>
  );
}

function NumberPicker({ now, onPick }: { now: CellNum; onPick(n: CellNum): void }) {
  const { open, setOpen, btnRef, place } = usePopover(NUM_KINDS.length * 35 + 8);
  const cur = NUM_KINDS.find((k) => k.id === now) ?? NUM_KINDS[0];
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={"rich-btn fmt-num-btn" + (open ? " is-on" : "")}
        aria-label={`Numbers: ${cur.label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        data-tip="How numbers show"
        data-fmt="num"
        data-num={now}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="fmt-num-mark" aria-hidden>
          {now === "currency" ? "$" : now === "percent" ? "%" : now === "date" ? "31" : "123"}
        </span>
        <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden {...stroke}>
          <path d="M1.5 3l2.5 2.5L6.5 3" />
        </svg>
      </button>
      {open &&
        place &&
        createPortal(
          <div className="rich-kinds fmt-pop" style={place} role="menu" aria-label="How numbers show" onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.preventDefault()}>
            {NUM_KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                role="menuitemradio"
                aria-checked={k.id === now}
                className={"rich-kind-row fmt-num-row" + (k.id === now ? " is-on" : "")}
                data-num={k.id}
                onClick={() => {
                  setOpen(false);
                  onPick(k.id);
                }}
              >
                <span className="rich-kind-words">
                  <span className="rich-kind-label">{k.label}</span>
                  <span className="rich-kind-hint fmt-num-sample">{k.sample}</span>
                </span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round", strokeLinejoin: "round" } as const;
function AlignGlyph({ to }: { to: CellAlign }) {
  const short = to === "left" ? "M2 7h6.5M2 10.5h8" : to === "right" ? "M5.5 7H12M4 10.5h8" : "M3.75 7h6.5M3 10.5h8";
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <path d={`M2 3.5h10${short}`} />
    </svg>
  );
}
function WrapGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <path d="M2 3.5h10M2 7h8.2a1.9 1.9 0 0 1 0 3.8H7.5M8.8 9.6L7.5 10.8l1.3 1.2M2 10.8h3" />
    </svg>
  );
}
function BorderGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <rect x="2.2" y="2.2" width="9.6" height="9.6" rx="1" />
      <path d="M7 2.2v9.6M2.2 7h9.6" strokeDasharray="1.2 1.6" strokeWidth="1" />
    </svg>
  );
}
function ClearGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...stroke}>
      <path d="M3 3.5h7M6.5 3.5L5 11M2.5 11.5l9-9" />
    </svg>
  );
}
