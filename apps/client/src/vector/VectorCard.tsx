/** A drawing's card: the drawing, whole, at the card's size, or on what it stands on. A double press opens it (VectorEditor.tsx). */
import { useEffect, useMemo, useRef, useState } from "react";
import { vectorArtFrom, type VectorArt, type VectorNode } from "@foundation/protocol";
import type { PanelMeta } from "../state/store";
import { useDrawing } from "./useDrawing";
import { VectorFace } from "./VectorFace";
import "./vector.css";

export function VectorBody({ panel }: { panel: PanelMeta }) {
  const nodes = useDrawing(panel.id);
  const art = useMemo(() => vectorArtFrom(panel.art), [panel.art]);
  const flat = nodes.length ? <VectorFace nodes={nodes} art={art} name={panel.name} /> : <p className="vector-empty">An empty drawing. Double-click to draw.</p>;
  return <div className="vector-card">{art.on?.shown && nodes.length ? <OnThing nodes={nodes} art={art} name={panel.name} w={panel.w} h={panel.h}>{flat}</OnThing> : flat}</div>;
}

/** a picture of the drawing on its bag or bottle; the drawing itself until there is one, and where there can't be */
function OnThing({ nodes, art, name, w, h, children }: { nodes: readonly VectorNode[]; art: VectorArt; name: string; w: number; h: number; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [has, setHas] = useState(false);
  useEffect(() => {
    let gone = false;
    const el = box.current;
    if (!el) return;
    let shot = false;
    const take = () => {
      if (shot) return;
      shot = true;
      const k = Math.min(2, 1400 / Math.max(w, h));
      void import("./stand/shots").then((m) => m.standShot(nodes, art, Math.round(w * k), Math.round(h * k))).then((c) => {
        if (gone) return;
        if (c) {
          c.className = "vector-shot";
          el.replaceChildren(c);
        }
        setHas(!!c);
      }, () => !gone && setHas(false));
    };
    // only a card someone can see asks for its picture, and once its drawing has rested
    let t: ReturnType<typeof setTimeout> | undefined;
    const seen = new IntersectionObserver((all) => all.some((e) => e.isIntersecting) && (t ??= setTimeout(take, 300)));
    seen.observe(el);
    return () => {
      gone = true;
      clearTimeout(t);
      seen.disconnect();
    };
  }, [nodes, art, w, h]);
  return (
    <>
      <div ref={box} className="vector-shots" role={has ? "img" : undefined} aria-label={has ? name : undefined} />
      {!has && children}
    </>
  );
}
