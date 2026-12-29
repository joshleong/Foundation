/** A drawing as its card shows it (vector/VectorFace.tsx), and the foot of a long table (components/TableFold.tsx): made-up content. */
import { useState } from "react";
import { VECTOR_INK, VECTOR_SWATCHES, type VectorNode } from "@foundation/protocol";
import { VectorFace } from "../vector/VectorFace";
import "../vector/vector.css";
import "../components/table-sizes.css";
import "./drawing-demo.css";

const ink = [{ kind: "solid" as const, color: VECTOR_INK }];
const LOGO: VectorNode[] = [
  { id: "sheet", type: "rect", at: 0, x: 0, y: 0, w: 480, h: 200, fills: [{ kind: "solid", color: VECTOR_SWATCHES[1] }] },
  { id: "mark", type: "group", at: 1, x: 32, y: 40, w: 120, h: 120 },
  { id: "ring", in: "mark", type: "ellipse", at: 0, x: 0, y: 0, w: 120, h: 120, stroke: { paints: ink, w: 10, align: "inside" } },
  { id: "blade", in: "mark", type: "path", at: 1, x: 30, y: 30, w: 60, h: 60, d: "M0 60C0 20 20 0 60 0C60 40 40 60 0 60Z", fills: ink },
  { id: "name", type: "text", at: 2, x: 184, y: 62, w: 280, h: 76, fills: ink, text: { chars: "Northvane", size: 56, weight: 600 } },
];

export function DrawingDemo() {
  const [open, setOpen] = useState(false);
  return (
    <div className="drawing-demo" data-drawing-demo>
      <div className="vector-card">
        <VectorFace nodes={LOGO} art={{ w: 480, h: 200 }} name="A made-up logo" />
      </div>
      <div className="table-card">
        <button type="button" className="table-foot" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show fewer rows" : "Show all 48 rows"}
        </button>
      </div>
    </div>
  );
}
