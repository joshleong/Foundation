/** A drawing's card: the drawing, whole, at the card's size. A double press opens it (VectorEditor.tsx). */
import { useMemo } from "react";
import { vectorArtFrom } from "@foundation/protocol";
import type { PanelMeta } from "../state/store";
import { useDrawing } from "./useDrawing";
import { VectorFace } from "./VectorFace";
import "./vector.css";

export function VectorBody({ panel }: { panel: PanelMeta }) {
  const nodes = useDrawing(panel.id);
  const art = useMemo(() => vectorArtFrom(panel.art), [panel.art]);
  return <div className="vector-card">{nodes.length ? <VectorFace nodes={nodes} art={art} name={panel.name} /> : <p className="vector-empty">An empty drawing. Double-click to draw.</p>}</div>;
}
