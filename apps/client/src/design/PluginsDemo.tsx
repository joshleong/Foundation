/** The drawing editor's plugins as its side panel shows them (vector/PluginPanel.tsx), and a drawing on a bag and a bottle (vector/stand): made-up content. */
import { useEffect, useMemo, useState } from "react";
import { dialValues, type MadeValues, type VectorArt, type VectorNode } from "@foundation/protocol";
import { Dials } from "../vector/Dials";
import { drawPlugin, useShelf, type Plugin } from "../vector/plugins";
import { PluginMark } from "../vector/PluginPanel";
import { StandView } from "../vector/stand/StandView";
import { VectorFace } from "../vector/VectorFace";
import { useNear } from "./near";
import "../vector/vector.css";
import "../vector/plugins.css";

const none = { card: "", copied: async () => null, file: async () => null };

function Turned({ p }: { p: Plugin }) {
  const [ref, near] = useNear<HTMLDivElement>();
  const [values, setValues] = useState<MadeValues>(() => dialValues(p.about));
  const [got, setGot] = useState<{ nodes: VectorNode[]; art: VectorArt } | null>(null);
  const [bad, setBad] = useState("");
  useEffect(() => {
    if (!near) return;
    let gone = false;
    const size = p.about.size ?? { w: 300, h: 200 };
    drawPlugin(p, "g", values, size).then((r) => !gone && (setBad(""), setGot({ nodes: r.nodes.map((n) => (n.in === "g" ? { ...n, in: undefined } : n)), art: { w: r.w ?? size.w, h: r.h ?? size.h } })), (e: Error) => !gone && setBad(e.message));
    return () => void (gone = true);
  }, [p, values, near]);
  return (
    <div ref={ref} className="plugins-demo-one">
      <div className="plugins-demo-face">{got ? <VectorFace nodes={got.nodes} art={got.art} name={p.about.name} /> : bad || "Drawing…"}</div>
      <aside className="vector-side plugins-demo-side" aria-label={`${p.about.name}, its dials`}>
        <h2><span className="vector-made-name"><PluginMark d={p.about.mark} /> {p.about.name}</span></h2>
        <Dials dials={p.about.dials} values={values} off={false} art={none} onSet={(id, v) => setValues((was) => { const next = { ...was }; if (v === null) delete next[id]; else next[id] = v; return next; })} />
      </aside>
    </div>
  );
}

function OnIt({ p, label, look }: { p: Plugin; label: Plugin; look?: string }) {
  const [ref, near] = useNear<HTMLDivElement>();
  const [nodes, setNodes] = useState<VectorNode[]>([]);
  const size = label.about.size ?? { w: 80, h: 100, mm: true };
  const art = useMemo((): VectorArt => ({ w: size.w, h: size.h, mm: true, on: { by: p.id, v: 1, with: dialValues(p.about, p.about.looks.find((l) => l.name === look)?.set) } }), [p, look, size.w, size.h]);
  useEffect(() => {
    if (near) void drawPlugin(label, "g", dialValues(label.about), { ...size, mm: true }).then((r) => setNodes(r.nodes.map((n) => (n.in === "g" ? { ...n, in: undefined } : n))));
  }, [label, near]);
  return (
    <div ref={ref} className="plugins-demo-stand">
      {near && <StandView plugin={p} art={art} nodes={nodes} viewer onPress={() => null} onMove={() => {}} onFile={() => {}} hold={() => {}} onTrouble={() => {}} />}
    </div>
  );
}

/** asking for the shelf starts the engine, so nothing asks until the section is reached */
export function PluginsDemo() {
  const [ref, near] = useNear<HTMLDivElement>();
  return <div ref={ref}>{near ? <Shelf /> : <p>Reading the plugins…</p>}</div>;
}

function Shelf() {
  const { all, loading, trouble } = useShelf();
  if (loading) return <p>Reading the plugins…</p>;
  const by = (id: string) => all.find((p) => p.id === `foundation.${id}`);
  const label = by("label");
  const [bag, bottle, tin] = [by("coffee-bag"), by("wine-bottle"), by("jar-cup-tin")];
  return (
    <div className="plugins-demo">
      {trouble && <p role="alert">{trouble}</p>}
      {all.filter((p) => p.about.kind === "make").map((p) => <Turned key={p.id} p={p} />)}
      {label && bag && bottle && tin && (
        <div className="plugins-demo-row">
          <OnIt p={bag} label={label} />
          <OnIt p={bottle} label={label} />
          <OnIt p={tin} label={label} />
        </div>
      )}
    </div>
  );
}
