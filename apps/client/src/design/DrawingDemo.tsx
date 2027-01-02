/** A drawing as its card shows it (vector/VectorFace.tsx), its editor's panel (vector/Inspector.tsx) at the three widths a panel is held to, and the foot of a long table (components/TableFold.tsx): made-up content. */
import { useState } from "react";
import { VECTOR_INK, VECTOR_SWATCHES, type VectorNode } from "@foundation/protocol";
import type { PanelMeta } from "../state/store";
import { AskPanel, type AreaDesk } from "../vector/ai/AskPanel";
import type { Area, Found } from "../vector/ai/area";
import { Inspector } from "../vector/Inspector";
import { BrushPanel } from "../vector/paint/BrushPanel";
import type { Editor } from "../vector/PluginPanel";
import { VectorFace } from "../vector/VectorFace";
import "../vector/vector.css";
import "../vector/paint/paint.css";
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

/** the brush's panel and the AI tab on the same logo: with a key, without one, and with things found in it. Nothing here asks anyone for anything */
const ring = (x: number, y: number, w: number, h: number): Found["pts"] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const FOUND: Found[] = [{ name: "round mark", pts: ring(32, 40, 120, 120) }, { name: "leaf", pts: ring(62, 70, 60, 60) }, { name: "company name", pts: ring(184, 62, 280, 76) }, { name: "white ground", pts: ring(0, 0, 480, 200) }];
const ASKS = [
  { width: 260, known: { ready: true, model: "" }, found: FOUND, area: [{ pts: FOUND[1]!.pts }] },
  { width: 284, known: { ready: false, why: "key" as const, model: "" }, found: [], area: [] },
  { width: 400, known: { ready: true, model: "" }, found: [], area: [] },
];
export function PaintDemo() {
  const none = () => {};
  const ed: Editor = { card: { id: "demo", name: "Logo" } as PanelMeta, nodes: LOGO, art: { w: 480, h: 200 }, picked: [], viewer: false, write: () => false, preview: none, pick: none, setArt: none };
  return (
    <div className="drawing-panels" data-paint-demo>
      {[260, 400].map((w) => <div key={w} className="drawing-panel" data-wide={w} data-vector-side="shape"><BrushPanel rub={false} art={ed.art} nodes={LOGO} target={undefined} onNew={none} /></div>)}
      {ASKS.map((a) => <Asking key={a.width} ed={ed} {...a} />)}
    </div>
  );
}
function Asking({ ed, width, known, ...from }: { ed: Editor; width: number; known: (typeof ASKS)[number]["known"]; found: Found[]; area: Area }) {
  const [area, setArea] = useState<Area>(from.area);
  const [found, setFound] = useState(from.found);
  const [by, take] = useState<AreaDesk["by"]>("hand");
  return <div className="drawing-panel" data-wide={width} data-vector-side="ai"><AskPanel ed={ed} known={known} desk={{ area, setArea, found, setFound, by, take, on: false, setOver: () => {} }} /></div>;
}
