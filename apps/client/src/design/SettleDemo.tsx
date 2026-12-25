/** A change of detail and a change of layout, each as it settles (lib/farDetail.ts, components/Settle.tsx). */
import { useRef, useState, type ReactNode } from "react";
import { Settle } from "../components/Settle";
import { turnLook } from "../lib/farDetail";

export function SettleDemo({ table, note }: { table: ReactNode; note: ReactNode }) {
  const section = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [far, setFar] = useState(false);
  const [wide, setWide] = useState(false);
  return (
    <>
      <div className="oncall-cell" data-turn-demo>
        <div style={{ width: 300, height: 190, overflow: "hidden" }}>
          <div ref={section} style={{ width: 700, transform: "scale(0.43)", transformOrigin: "0 0", display: "flex", gap: 24, alignItems: "flex-start" }}>
            {table}
            <div className="frame-card note-card" style={{ width: 320, position: "relative" }}>
              {note}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="f-pill"
          onClick={() => {
            if (section.current) turnLook(section.current, !far, 6);
            setFar(!far);
          }}
        >
          {far ? "Zoom in" : "Zoom out"}
        </button>
        <div className="effect-label">Across half size the words fade out, the look changes while nothing shows, and the bars fade in: 80 ms and 160 ms. The papers stay. Turned back on the way, it fades back from where it is.</div>
      </div>
      <div className="oncall-cell" data-settle-demo>
        <div style={{ position: "relative", height: 210 }}>
          <div ref={card} className="frame-card note-card" style={{ width: wide ? 320 : 200, position: "relative" }}>
            {note}
          </div>
          <Settle of={card} at={wide ? "wide" : "narrow"} />
        </div>
        <button type="button" className="f-pill" onClick={() => setWide(!wide)}>
          {wide ? "Narrow" : "Wide"}
        </button>
        <div className="effect-label">A card that snaps to its cells, folds or lays out anew keeps its look a moment, fading over the new one. While a hand pulls it, it follows at once.</div>
      </div>
    </>
  );
}
