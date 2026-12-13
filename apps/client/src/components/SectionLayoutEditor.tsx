/**
 * The section's layout, set on the grid itself (2026-12-12, Josh: "perhaps we can learn from flex box … it would be
 * nice to have a WYSWIG version of that to lay things out and have them auto-layout in the section").
 *
 * A small button on the face beside Grid / Free opens a card of five rows of picks: which way the cards run, the
 * equal columns the room is cut into, the gap, how each line is spread, and how its cards are set across it. Each pick
 * is written at once (store.setSectionLayout) and the section's cards glide to their new places while the lattice
 * under them shows the places the layout makes, so what you set is what you see, for everyone on the grid. A viewer
 * sees the picks and can't change them. Model: protocol layout.ts, lib/flowLayout.ts.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LAYOUT_GAP_DEFAULT, type SectionLayout } from "@foundation/protocol";
import { setSectionLayout } from "../state/store";
import "./section-layout.css";

const COLUMNS = [0, 1, 2, 3, 4, 6] as const;
const GAPS = [
  { gap: 12, name: "Tight", tip: "Tight: 12 apart" },
  { gap: LAYOUT_GAP_DEFAULT, name: "Even", tip: "Even: 26 apart" },
  { gap: 48, name: "Airy", tip: "Airy: 48 apart" },
] as const;

export function SectionLayoutEditor({ sectionId, layout, disabled, startOpen }: { sectionId: string; layout: SectionLayout | undefined; disabled?: boolean; startOpen?: boolean }) {
  const [open, setOpen] = useState(!!startOpen);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open || startOpen) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", esc, true);
    };
  }, [open, startOpen]);
  const l = layout ?? {};
  const dir = l.dir ?? "row";
  const down = dir === "column";
  const wall = down && !!l.columns;
  const pick = (patch: Partial<SectionLayout>) => !disabled && setSectionLayout(sectionId, patch);
  return (
    <span ref={ref} className="sec-lay-edit" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={"sec-face-btn sec-lay-btn" + (open ? " is-on" : "")}
        aria-label="Layout"
        aria-expanded={open}
        data-tip={open ? "Put the layout away  Esc" : "Layout: the way the cards run, columns, gap and alignment"}
        data-sec-layout-btn
        data-sec-layout-set={layout ? "" : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <PlacesGlyph />
      </button>
      {open && (
        <div className="sec-lay-pop" role="dialog" aria-label="Layout" data-sec-layout>
          <Row name="Flow">
            <Pick on={!down} tip="Across: left to right, wrapping down" onPick={() => pick({ dir: "row" })} disabled={disabled} k="dir-row">
              <Arrow />
              <span>Across</span>
            </Pick>
            <Pick on={down} tip="Down: top to bottom, wrapping right" onPick={() => pick({ dir: "column" })} disabled={disabled} k="dir-column">
              <Arrow down />
              <span>Down</span>
            </Pick>
          </Row>
          <Row name="Columns">
            {COLUMNS.map((c) => (
              <Pick key={c} on={(l.columns ?? 0) === c} tip={c ? `${c} equal column${c === 1 ? "" : "s"}: every card starts on one` : "Auto: each card as wide as itself"} onPick={() => pick({ columns: c || undefined })} disabled={disabled} k={`columns-${c}`}>
                <span className="sec-lay-num">{c || "Auto"}</span>
              </Pick>
            ))}
          </Row>
          <Row name="Gap">
            {GAPS.map((g) => (
              <Pick key={g.gap} on={(l.gap ?? LAYOUT_GAP_DEFAULT) === g.gap} tip={g.tip} onPick={() => pick({ gap: g.gap })} disabled={disabled} k={`gap-${g.gap}`}>
                <GapGlyph gap={g.gap} />
                <span>{g.name}</span>
              </Pick>
            ))}
          </Row>
          <Row name="Spread">
            {(["start", "center", "end", "between"] as const).map((j) => (
              <Pick
                key={j}
                on={(l.justify ?? "start") === j}
                tip={wall ? "A wall of columns fills from the top" : `${{ start: "From the start", center: "Centred", end: "To the end", between: "Space between" }[j]} of each ${down ? "column" : "row"}`}
                onPick={() => pick({ justify: j })}
                disabled={disabled || wall}
                k={`justify-${j}`}
              >
                <JustifyGlyph at={j} down={down} />
              </Pick>
            ))}
          </Row>
          <Row name="Align">
            {(["start", "center", "end"] as const).map((a) => (
              <Pick key={a} on={(l.align ?? "start") === a} tip={`${{ start: down || wall ? "Left" : "Top", center: "Middle", end: down || wall ? "Right" : "Bottom" }[a]} of each ${wall ? "column" : down ? "column" : "row"}`} onPick={() => pick({ align: a })} disabled={disabled} k={`align-${a}`}>
                <AlignGlyph at={a} down={down} />
              </Pick>
            ))}
          </Row>
          {layout && !disabled && (
            <button type="button" className="sec-lay-reset" onClick={() => pick({ dir: undefined, gap: undefined, justify: undefined, align: undefined, columns: undefined })} data-sec-layout-reset>
              Back to the plain flow
            </button>
          )}
        </div>
      )}
    </span>
  );
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="sec-lay-row">
      <span className="sec-lay-name">{name}</span>
      <span className="sec-lay-seg" role="radiogroup" aria-label={name}>
        {children}
      </span>
    </div>
  );
}

function Pick({ on, tip, onPick, disabled, k, children }: { on: boolean; tip: string; onPick: () => void; disabled?: boolean; k: string; children: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} className={"sec-lay-opt" + (on ? " is-on" : "")} data-tip={tip} aria-label={tip} disabled={disabled} data-sec-layout-pick={k} onClick={onPick}>
      {children}
    </button>
  );
}

const svg = { width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinejoin: "round" as const, strokeLinecap: "round" as const, "aria-hidden": true };

/** the layout button: a card with its places, one taken */
export function PlacesGlyph() {
  return (
    <svg {...svg}>
      <rect x="1.8" y="2.5" width="12.4" height="11" rx="1.5" />
      <rect x="4" y="5" width="3.4" height="3" rx="0.6" fill="currentColor" stroke="none" />
      <rect x="8.6" y="5" width="3.4" height="3" rx="0.6" strokeDasharray="1.2 1.2" strokeWidth="1" />
      <rect x="4" y="9.2" width="3.4" height="2.3" rx="0.6" strokeDasharray="1.2 1.2" strokeWidth="1" />
    </svg>
  );
}

function Arrow({ down }: { down?: boolean }) {
  return (
    <svg {...svg} style={down ? { transform: "rotate(90deg)" } : undefined}>
      <path d="M2.5 8h10M9.5 4.5 13 8l-3.5 3.5" />
    </svg>
  );
}

function GapGlyph({ gap }: { gap: number }) {
  const s = gap <= 12 ? 1.2 : gap >= 48 ? 4.4 : 2.6;
  const w = (12 - s) / 2;
  return (
    <svg {...svg}>
      <rect x={2} y="4" width={w} height="8" rx="1" fill="currentColor" stroke="none" />
      <rect x={2 + w + s} y="4" width={w} height="8" rx="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** three boxes along a line: from its start, centred, to its end, or spread */
function JustifyGlyph({ at, down }: { at: "start" | "center" | "end" | "between"; down: boolean }) {
  const xs = { start: [1.5, 5, 8.5], center: [3.25, 6.75, 10.25], end: [5, 8.5, 12], between: [1.5, 6.75, 12] }[at];
  return (
    <svg {...svg} style={down ? { transform: "rotate(90deg)" } : undefined}>
      <path d="M1 13.8h14" strokeWidth="1" opacity="0.5" />
      {xs.map((x) => (
        <rect key={x} x={x} y="5" width="2.5" height="6" rx="0.6" fill="currentColor" stroke="none" />
      ))}
    </svg>
  );
}

/** boxes of two heights set across a line: to its start, its middle or its end */
function AlignGlyph({ at, down }: { at: "start" | "center" | "end"; down: boolean }) {
  const y = (h: number) => (at === "start" ? 2.5 : at === "end" ? 13.5 - h : 8 - h / 2);
  return (
    <svg {...svg} style={down ? { transform: "rotate(-90deg)" } : undefined}>
      <path d={at === "start" ? "M1 1.8h14" : at === "end" ? "M1 14.2h14" : "M1 8h14"} strokeWidth="1" opacity="0.5" />
      <rect x="3" y={y(10)} width="4" height="10" rx="0.8" fill="currentColor" stroke="none" />
      <rect x="9" y={y(5)} width="4" height="5" rx="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}
