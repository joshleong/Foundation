/**
 * The line a resize moves, as the grid draws it (App.css `.gutter-trace`, components/GridGutters.tsx): one
 * hairline from the first track to the last, solid in the road between sections, lighter and dashed across a
 * section that spans it. Left: under the pointer. Right: picked to move with others.
 */

import type { CSSProperties } from "react";

const box: CSSProperties = { position: "absolute", background: "var(--paper-raised)", border: "1px solid var(--line-strong)", borderRadius: "var(--radius-pane)" };
const label: CSSProperties = { position: "absolute", left: 12, top: 8, fontSize: "var(--text-11)", color: "var(--ink-faint)" };

function Grid({ picked, caption }: { picked?: boolean; caption: string }) {
  const cls = (through: boolean) => `gutter-trace gutter-trace-row${through ? " is-through" : ""}${picked ? " is-picked" : ""}`;
  // the same two numbers the grid sets, at a zoom of 1
  const w = { "--w": "1.5px", "--dash": "4px" } as CSSProperties;
  return (
    <figure style={{ margin: 0 }} data-section-lines-demo={picked ? "picked" : "hot"}>
      <div style={{ position: "relative", width: 400, height: 200, background: "var(--paper)", borderRadius: "var(--radius-pane)", overflow: "hidden" }}>
        <div style={{ ...box, left: 8, top: 8, width: 184, height: 84 }}><span style={label}>Stock</span></div>
        <div style={{ ...box, left: 8, top: 108, width: 184, height: 84 }}><span style={label}>Runs</span></div>
        <div style={{ ...box, left: 208, top: 8, width: 184, height: 184 }}><span style={label}>Parts</span></div>
        <div className={cls(false)} style={{ ...w, left: 0, top: 100, width: 200, animation: "none" }} />
        <div className={cls(true)} style={{ ...w, left: 200, top: 100, width: 200, animation: "none" }} />
      </div>
      <figcaption style={{ marginTop: 8, fontSize: "var(--text-12)", color: "var(--ink-soft)" }}>{caption}</figcaption>
    </figure>
  );
}

export function SectionLinesDemo() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
      <Grid caption="Under the pointer, or dragged" />
      <Grid picked caption="Picked to move with others" />
    </div>
  );
}
