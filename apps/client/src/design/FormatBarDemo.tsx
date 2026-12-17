import { useState } from "react";
import { cellFormatAt, formatCellNumber, MARK_TONES, patchCellFormats, type CellFormats } from "@foundation/protocol";
import { FormatGlyph } from "../components/FormatToggle";
import { NUM_KINDS, TableFormatControls, TONE_NAMES } from "../components/TableFormatBar";
import { RichToolbar } from "../components/RichText";
import { BareGlyph } from "../components/NoteView";
import "../components/format-bar.css";

/**
 * Formatting, folded (2026-12-15, Josh: "please provide notes some level of top level formatting options for the
 * notes, as well as the tables, you can make that menu collapsible to maintain the minimal look of the interface").
 * The note's and the table's own classes, held still: the one button on the bar, folded and open; a note written in
 * with its row out; a table with cells picked and its row out (live: press its buttons), and its two menus.
 */

const NOTE_MARKS = { bold: true, italic: false, underline: false, strike: false, ul: false, ol: false, quote: false, style: "p" as const };

/** a card's bar, its view toggles at the right: formatting folded or open, beside the background's eye */
function Bar({ open }: { open: boolean }) {
  return (
    <div className="frame-anchor chrome-bar bar-rise oncall-static is-hover" style={{ width: 300, marginTop: "var(--space-7)" }}>
      <div className="frame-card note-card ctx-active">
        <div className="frame-header">
          <div className="grip mini">
            <span />
            <span />
          </div>
          <span className="frame-title">Launch plan</span>
          <div className="header-actions">
            <button type="button" className={"icon-btn format-toggle" + (open ? " is-on" : "")} aria-pressed={open} aria-label="Formatting" data-tip={open ? "Fold the formatting away" : "Formatting"}>
              <FormatGlyph open={open} />
            </button>
            <button type="button" className="icon-btn note-bare-btn" aria-label="No background">
              <BareGlyph off={false} />
            </button>
          </div>
        </div>
        <div className="frame-body note-body">
          <div className="note-inner card-fill" style={{ ["--h" as string]: "100px" }}>
            <div className="note-rendered rich-text">
              <p>
                Ship the <b>desktop app</b> this week.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const ROWS = [
  ["Part", "Cost", "Share", "Due"],
  ["Rim", "1234.5", "0.42", "46371"],
  ["Hub", "310", "0.11", "46380"],
  ["Bearing", "88.2", "0.03", "46402"],
];

/** a table with B2:C3 picked and its formatting out: the row works on the specimen's own cells */
function FormattedTable() {
  const [formats, setFormats] = useState<CellFormats | null>({
    "0,0": { bold: true },
    "1,0": { bold: true, align: "right" },
    "2,0": { bold: true, align: "right" },
    "3,0": { bold: true },
    "1,1": { num: "currency", fill: "good" },
    "1,2": { num: "currency" },
    "1,3": { num: "currency", ink: "bad", italic: true },
    "2,1": { num: "percent" },
    "2,2": { num: "percent" },
    "2,3": { num: "percent" },
    "3,1": { num: "date", border: true },
    "3,2": { num: "date" },
    "3,3": { num: "date" },
  });
  const block = { c0: 1, c1: 2, r0: 1, r1: 2 };
  return (
    <div className="table-anchor carrier-demo-table is-hover" style={{ width: 420, marginBottom: 56 }}>
      <div className="table-card ctx-active">
        <div className="table-header" style={{ height: 44 }}>
          <div className="grip">
            <span />
            <span />
            <span />
          </div>
          <span className="table-name">Parts</span>
          <div className="header-actions">
            <button type="button" className="icon-btn format-toggle is-on" aria-pressed aria-label="Formatting">
              <FormatGlyph open />
            </button>
            <button className="icon-btn is-remove" aria-label="Delete table">
              ✕
            </button>
          </div>
        </div>
        <div className="sheet-wrap">
          <div className="sheet" style={{ gridTemplateColumns: "44px repeat(4, 1fr)", gridTemplateRows: "28px repeat(4, 34px)", ["--sheet-w" as string]: "418px", ["--sheet-h" as string]: "164px" }}>
            <div className="corner" style={{ gridColumn: 1, gridRow: 1 }} />
            {["A", "B", "C", "D"].map((c, i) => (
              <div key={c} className="colhead" style={{ gridColumn: i + 2, gridRow: 1 }}>
                <span>{c}</span>
              </div>
            ))}
            {ROWS.map((_, r) => (
              <div key={r} className="rownum" style={{ gridColumn: 1, gridRow: r + 2 }}>
                {r + 1}
              </div>
            ))}
            {ROWS.flatMap((row, r) =>
              row.map((v, c) => {
                const f = cellFormatAt(formats, c, r);
                const n = r > 0 && c > 0 ? Number(v) : v;
                const inPick = c >= block.c0 && c <= block.c1 && r >= block.r0 && r <= block.r1;
                return (
                  <div
                    key={`${r}:${c}`}
                    className={"cell" + (typeof n === "number" ? " num" : "") + (inPick ? " in-pick" : "")}
                    style={{ gridColumn: c + 2, gridRow: r + 2 }}
                    data-bold={f.bold || undefined}
                    data-italic={f.italic || undefined}
                    data-align={f.align}
                    data-ink={f.ink}
                    data-fill={f.fill}
                    data-wrap={f.wrap || undefined}
                    data-border={f.border || undefined}
                  >
                    <span className="cell-text">{formatCellNumber(n, f.num, "en-GB") ?? v}</span>
                  </div>
                );
              }),
            )}
          </div>
        </div>
        <div className="rich-bar-slot table-fmt-slot">
          <div className="rich-bar table-fmt-bar" role="toolbar" aria-label="Cell formatting">
            <TableFormatControls formats={formats} block={block} onPatch={(p) => setFormats(patchCellFormats(formats, block, p))} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function FormatBarDemo() {
  return (
    <>
      <div style={{ display: "flex", gap: "var(--space-6)", flexWrap: "wrap", alignItems: "flex-start" }}>
        <div>
          <Bar open={false} />
          <div className="floor-demo-caption">Folded (the default): one button on the bar, nothing under the card</div>
        </div>
        <div>
          <Bar open />
          <div className="floor-demo-caption">Open: the button pressed, its rule drawn in</div>
        </div>
      </div>
      <div className="frame-card note-card oncall-static" style={{ position: "relative", width: 420, height: 90, margin: "var(--space-6) 0 calc(var(--space-7) + var(--space-3))" }}>
        <div className="note-inner" style={{ height: 90 }}>
          <div className="note-rendered rich-text is-writing">
            <h2>Launch plan</h2>
            <p>
              Ship the <b>desktop app</b> this week.
            </p>
          </div>
        </div>
        <div className="rich-bar-slot is-under">
          <RichToolbar marks={NOTE_MARKS} size="m" onEmoji={() => {}} onImage={() => {}} />
        </div>
      </div>
      <div className="floor-demo-caption">A note written in, its row open: style (body, H1–H3, quote, code), size, bold, italic, underline, strike, highlight, code, lists, checklist, link, picture, divider, clear</div>
      <div style={{ marginTop: "var(--space-6)" }}>
        <FormattedTable />
      </div>
      <div className="floor-demo-caption">A table, B2:C3 picked, its row open (press it: it formats these cells): bold, italic, colour, left · centre · right, how numbers show, wrap, a box, clear</div>
      <div style={{ display: "flex", gap: "var(--space-6)", flexWrap: "wrap", alignItems: "flex-start", marginTop: "var(--space-5)" }}>
        <div className="rich-kinds is-specimen fmt-colours" role="dialog" aria-label="Colour">
          {(["ink", "fill"] as const).map((key) => (
            <div key={key} className="fmt-swatches">
              <span className="fmt-swatches-label">{key === "ink" ? "Words" : "Fill"}</span>
              <span className={"fmt-swatch is-none" + (key === "ink" ? " is-on" : "")} />
              {MARK_TONES.map((t) => (
                <span key={t} className={`fmt-swatch is-${key}` + (key === "fill" && t === "good" ? " is-on" : "")} data-tone={t} title={TONE_NAMES[t]} />
              ))}
            </div>
          ))}
        </div>
        <div className="rich-kinds is-specimen" role="menu" aria-label="How numbers show">
          {NUM_KINDS.map((k) => (
            <div key={k.id} className={"rich-kind-row fmt-num-row" + (k.id === "currency" ? " is-on" : "")}>
              <span className="rich-kind-words">
                <span className="rich-kind-label">{k.label}</span>
                <span className="rich-kind-hint fmt-num-sample">{k.sample}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="floor-demo-caption">Its two menus: colour (the words and the fill, in the marks' five tones) and how numbers show</div>
    </>
  );
}
