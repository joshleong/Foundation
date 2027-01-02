/** A drawing as its card shows it (vector/VectorFace.tsx), its editor's panel (vector/Inspector.tsx) at the three widths a panel is held to, and the foot of a long table (components/TableFold.tsx): made-up content. */
import { useState } from "react";
import { VECTOR_INK, VECTOR_SWATCHES, type VectorNode } from "@foundation/protocol";
import { Inspector } from "../vector/Inspector";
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

/** the panel itself, on the made-up logo: its words picked, one shape, and nothing. Everything on it works, and changes only what is here */
const SHOWN: Array<{ width: number; picked: string[] }> = [
  { width: 260, picked: ["name"] },
  { width: 400, picked: ["ring"] },
  { width: 560, picked: ["mark", "name"] },
  { width: 284, picked: [] },
];
export function DrawingPanelDemo() {
  const [kept, setKept] = useState(LOGO);
  const [pulled, setPulled] = useState<VectorNode[]>([]);
  const [art, setArt] = useState({ w: 480, h: 200 });
  const over = (put: VectorNode[]) => kept.map((n) => put.find((k) => k.id === n.id) ?? n);
  const nodes = over(pulled);
  const none = () => {};
  return (
    <div className="drawing-panels" data-drawing-panels>
      <div className="vector-card">
        <VectorFace nodes={nodes} art={art} name="The same logo, as the panels change it" />
      </div>
      {SHOWN.map(({ width, picked }) => (
        <div key={width} className="drawing-panel" data-wide={width} data-vector-side="shape">
          <Inspector
            nodes={nodes} base={kept} picked={picked} art={art} viewer={false} typing={null}
            put={(list, live) => { setPulled(live ? list : []); if (!live) setKept(over(list)); }}
            onArt={setArt} onOpen={none} onGroup={none} onUngroup={none} onDuplicate={none} onRemove={none}
          />
        </div>
      ))}
    </div>
  );
}
