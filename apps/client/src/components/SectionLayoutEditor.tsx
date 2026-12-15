/**
 * A Grid section's cells, set on the grid itself (2026-12-12, Josh: "a WYSWIG version of that to lay things out and
 * have them auto-layout in the section"; 2026-12-13: the cells are "an aware grid").
 *
 * Grid, pressed again while it is on, opens a card of picks under it (2026-12-13, Josh: "I think should be associated with
 * the grid button as an extension of it"): how many cells across (Auto: cells of 80, as
 * many as the section holds), the gap between them, and Tidy, which packs every card up in reading order. Each pick is
 * written at once (store.setSectionLayout, store.tidySection) and the cards glide to their cells while the cells show
 * under them, so what you set is what you see, for everyone on the grid. A viewer sees the picks and can't change
 * them. Model: protocol layout.ts, lib/cellGrid.ts.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { LAYOUT_GAP_DEFAULT, type SectionLayout } from "@foundation/protocol";
import { setSectionLayout, tidySection } from "../state/store";
import "./section-layout.css";

const COLUMNS = [0, 4, 6, 8, 12] as const;
const GAPS = [
  { gap: 8, name: "Tight", tip: "Tight: cells 8 apart" },
  { gap: LAYOUT_GAP_DEFAULT, name: "Even", tip: "Even: cells 16 apart" },
  { gap: 28, name: "Airy", tip: "Airy: cells 28 apart" },
] as const;

export function SectionLayoutEditor({ sectionId, layout, disabled, open, onClose }: { sectionId: string; layout: SectionLayout | undefined; disabled?: boolean; open: boolean; onClose?: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open || !onClose) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Element;
      if (ref.current?.contains(t)) return;
      // the Grid pick that opened it closes it itself (its press toggles)
      const tools = ref.current?.closest(".sec-face-tools");
      if (tools?.contains(t) && t.closest?.('[data-sec-lay="grid"]')) return;
      onClose();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", esc, true);
    };
  }, [open, onClose]);
  const l = layout ?? {};
  const pick = (patch: Partial<SectionLayout>) => !disabled && setSectionLayout(sectionId, patch);
  return (
    <span ref={ref} className="sec-lay-edit" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      {open && (
        <div className="sec-lay-pop" role="dialog" aria-label="Cells" data-sec-layout>
          <Row name="Across">
            {COLUMNS.map((c) => (
              <Pick key={c} on={(l.columns ?? 0) === c} tip={c ? `${c} cells across the section` : "Auto: cells of 80, as many as the section holds"} onPick={() => pick({ columns: c || undefined })} disabled={disabled} k={`columns-${c}`}>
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
          <div className="sec-lay-acts">
            <button type="button" className="sec-lay-tidy" disabled={disabled} onClick={() => !disabled && tidySection(sectionId)} data-tip="Pack every card up, in reading order, nothing left between them" data-sec-layout-tidy>
              <TidyGlyph />
              <span>Tidy</span>
            </button>
            {layout && !disabled && (
              <button type="button" className="sec-lay-reset" onClick={() => pick({ gap: undefined, columns: undefined })} data-sec-layout-reset>
                Back to Auto
              </button>
            )}
          </div>
        </div>
      )}
    </span>
  );
}

/** cards packed up into the top left */
function TidyGlyph() {
  return (
    <svg {...svg}>
      <rect x="2" y="2" width="5" height="5" rx="1" fill="currentColor" stroke="none" />
      <rect x="9" y="2" width="5" height="5" rx="1" fill="currentColor" stroke="none" />
      <rect x="2" y="9" width="5" height="5" rx="1" fill="currentColor" stroke="none" />
      <path d="M12 14V9.5M12 9.5 10 11.5M12 9.5l2 2" strokeWidth="1.2" />
    </svg>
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

function GapGlyph({ gap }: { gap: number }) {
  const s = gap <= 8 ? 1.2 : gap >= 28 ? 4.4 : 2.6;
  const w = (12 - s) / 2;
  return (
    <svg {...svg}>
      <rect x={2} y="4" width={w} height="8" rx="1" fill="currentColor" stroke="none" />
      <rect x={2 + w + s} y="4" width={w} height="8" rx="1" fill="currentColor" stroke="none" />
    </svg>
  );
}
