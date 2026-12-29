/**
 * What a + on the grid shows before it is pressed (components/NewSectionGhost.tsx): the section it would make, at its
 * size, with its place and what it starts with. Left to right: beside a section, a row under one, a low band.
 */
import type { CSSProperties } from "react";
import { NewSectionGhost } from "../components/NewSectionGhost";

const stage: CSSProperties = { position: "relative", height: 200, borderRadius: "var(--radius-pane)", overflow: "hidden" };
const row: CSSProperties = { display: "flex", gap: "var(--space-6)", flexWrap: "wrap", margin: "var(--space-6) 0" };
const words: CSSProperties = { marginTop: "var(--space-3)", fontSize: "var(--text-12)", color: "var(--color-mist)" };
const flat: CSSProperties = { margin: 0, width: 460 };
const beside: CSSProperties = { left: 8, top: 8, width: 150, height: 184 };
const over: CSSProperties = { left: 8, top: 8, width: 444, height: 70 };
const above: CSSProperties = { left: 8, top: 8, width: 444, height: 100 };

export function NewSectionDemo() {
  return (
    <div style={row} data-new-section-demo>
      <figure style={flat}>
        <div className="section-lines-demo" style={stage}>
          <div className="section-card" style={beside} />
          <NewSectionGhost side="right" zoom={1} box={{ left: 174, top: 8, width: 270, height: 184 }} span={{ c0: 1, c1: 1, r0: 0, r1: 0 }} starts="empty" pushes />
        </div>
        <figcaption style={words}>Beside a section: its place, its size, what it starts with, and that the rest moves along.</figcaption>
      </figure>
      <figure style={flat}>
        <div className="section-lines-demo" style={stage}>
          <div className="section-card" style={over} />
          <NewSectionGhost side="below" zoom={1} box={{ left: 8, top: 94, width: 444, height: 98 }} span={{ c0: 0, c1: 0, r0: 1, r1: 1 }} starts="with a table" pushes={false} />
        </div>
        <figcaption style={words}>Under one, at the end of the grid: nothing moves, so it doesn't say so.</figcaption>
      </figure>
      <figure style={flat}>
        <div className="section-lines-demo" style={stage}>
          <div className="section-card" style={above} />
          <NewSectionGhost side="below" zoom={1} name="New row" box={{ left: 8, top: 124, width: 444, height: 60 }} span={{ c0: 0, c1: 2, r0: 1, r1: 1 }} starts="empty" pushes />
        </div>
        <figcaption style={words}>A low band across the grid: one line, its name and place.</figcaption>
      </figure>
    </div>
  );
}
