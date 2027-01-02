/**
 * A drawing's shapes as a list, the front one first (VectorEditor.tsx): what holds what, which is hidden, which is
 * locked. A row is pulled to another place or into a group, named by a double press, and has the sheet's own menu. A
 * picture and a layer of paint show what is on them.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as Press, type ReactNode } from "react";
import { strokesOf, vectorTree, type VectorBranch, type VectorNode } from "@foundation/protocol";
import { useFileSrc } from "../lib/fileSrc";
import { IconBtn } from "./controls";
import type { Drop } from "./edit";
import { Icon, KIND, nameOf } from "./icons";
import { usePaintPicture } from "./paint/layer";

/** the most rows shown at once under one parent */
const ROWS_STEP = 200;

export function Layers({ nodes, picked, viewer, onPick, onPut, onDrop, onMenu, onPaint }: { nodes: VectorNode[]; picked: string[]; viewer: boolean; onPick(id: string, more: boolean): void; onPut(n: VectorNode): void; /** rows let go of at a place in the list */ onDrop(ids: string[], to: Drop): void; onMenu(e: React.MouseEvent, id: string): void; /** a new layer to paint on */ onPaint(): void }) {
  const tree = useMemo(() => vectorTree(nodes), [nodes]);
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => {
    // one frame that holds everything is open: the drawing is what is in it
    const top = nodes.filter((n) => !n.in);
    return new Set(top.length === 1 ? [top[0]!.id] : []);
  });
  const [shown, setShown] = useState<Record<string, number>>({});
  const [naming, setNaming] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const list = useRef<HTMLUListElement>(null);
  // what is picked on the sheet is shown in the list
  const holds = useMemo(() => {
    const by = new Map(nodes.map((n) => [n.id, n]));
    const out = new Set(opened);
    for (const id of picked) for (let up = by.get(id)?.in, k = 0; up && k < 60; up = by.get(up)?.in, k++) out.add(up);
    return out;
  }, [nodes, picked, opened]);

  const pull = (e: Press, n: VectorNode) => {
    if (viewer || e.button !== 0 || (e.target as Element).closest("input, .vector-fold, .vector-eye")) return;
    const [id, y0] = [e.pointerId, e.clientY];
    const ids = picked.includes(n.id) ? picked : [n.id];
    let to: Drop | null = null;
    let pulled = false;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id || (!pulled && Math.abs(ev.clientY - y0) < 5)) return;
      pulled = true;
      const row = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-vector-layer]");
      const over = row && list.current?.contains(row) ? nodes.find((k) => k.id === row.dataset.vectorLayer) : undefined;
      if (!row || !over || ids.includes(over.id)) return setDrop((to = null));
      const r = row.getBoundingClientRect();
      const f = (ev.clientY - r.top) / r.height;
      const holder = (over.type === "group" && !over.made) || over.type === "frame";
      setDrop((to = { by: over.id, way: holder && f > 0.3 && f < 0.7 ? "in" : f < 0.5 ? "front" : "behind" }));
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      setDrop(null);
      if (!pulled) return;
      // the press that ends a pull is not a press on a row
      const stop = (c: MouseEvent) => c.stopPropagation();
      addEventListener("click", stop, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", stop, true));
      if (ev.type === "pointerup" && to) onDrop(ids, to);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  };

  const rows = (branches: VectorBranch[], deep: number, under: string): ReactNode => {
    const most = shown[under] ?? ROWS_STEP;
    const front = [...branches].reverse();
    return (
      <>
        {front.slice(0, most).map(({ node: n, kids }) => (
          <li key={n.id} role="none">
            <div className="vector-row" role="treeitem" aria-selected={picked.includes(n.id)} aria-expanded={kids.length ? holds.has(n.id) : undefined} data-hidden={n.hidden || undefined} data-drop={drop?.by === n.id ? drop.way : undefined} aria-level={deep + 1} data-vector-layer={n.id} onPointerDown={(e) => pull(e, n)} onContextMenu={(e) => onMenu(e, n.id)}>
              {Array.from({ length: Math.min(8, deep) }, (_, i) => <i key={i} className="vector-in" />)}
              <button type="button" className="vector-fold" tabIndex={-1} aria-label={holds.has(n.id) ? "Fold" : "Open"} disabled={!kids.length} onClick={() => setOpened((was) => { const next = new Set(was); if (!next.delete(n.id)) next.add(n.id); return next; })}>
                {kids.length > 0 && <Icon of={holds.has(n.id) ? "down" : "right"} />}
              </button>
              {naming === n.id ? (
                <Name n={n} onSet={(name) => { setNaming(null); if (name !== undefined && name !== nameOf(n)) onPut({ ...n, name: name || undefined }); }} />
              ) : (
                <button type="button" className="vector-row-name" onClick={(e) => onPick(n.id, e.shiftKey || e.ctrlKey || e.metaKey)} onDoubleClick={() => !viewer && setNaming(n.id)} onKeyDown={(e) => { if (e.key === "F2" && !viewer) (e.preventDefault(), setNaming(n.id)); }}>
                  {n.type === "paint" ? <PaintSmall n={n} nodes={nodes} /> : n.type === "image" ? <PictureSmall n={n} /> : <Icon of={KIND[n.type].icon} />}
                  <span>{nameOf(n)}</span>
                </button>
              )}
              {!viewer && (
                <>
                  <button type="button" className="vector-eye" aria-pressed={!!n.locked} aria-label={n.locked ? "Unlock" : "Lock"} data-tip={n.locked ? "Unlock" : "Lock"} onClick={() => onPut({ ...n, locked: !n.locked })}>
                    <Icon of={n.locked ? "lock" : "unlock"} />
                  </button>
                  <button type="button" className="vector-eye" aria-pressed={!!n.hidden} aria-label={n.hidden ? "Show" : "Hide"} data-tip={n.hidden ? "Show" : "Hide"} onClick={() => onPut({ ...n, hidden: !n.hidden })}>
                    <Icon of={n.hidden ? "eyeOff" : "eye"} />
                  </button>
                </>
              )}
            </div>
            {kids.length > 0 && holds.has(n.id) && <ul role="group">{rows(kids, deep + 1, n.id)}</ul>}
          </li>
        ))}
        {front.length > most && (
          <li role="none">
            <button type="button" className="vector-more" onClick={() => setShown((s) => ({ ...s, [under]: most + ROWS_STEP }))}>{front.length - most} more</button>
          </li>
        )}
      </>
    );
  };
  return (
    <nav className="vector-layers" aria-label="Layers">
      <h2>Layers{!viewer && <IconBtn icon="newPaint" name="A new paint layer" onClick={onPaint} />}</h2>
      <ul ref={list} role="tree" aria-multiselectable>{rows(tree, 0, "")}</ul>
    </nav>
  );
}

function Name({ n, onSet }: { n: VectorNode; onSet(name: string | undefined): void }) {
  const el = useRef<HTMLInputElement>(null);
  const dropped = useRef(false);
  useEffect(() => el.current?.select(), []);
  return <input ref={el} className="vector-row-input" aria-label="Its name" defaultValue={nameOf(n)} autoFocus data-own-esc spellCheck={false} onBlur={(e) => onSet(dropped.current ? undefined : e.target.value.trim())} onKeyDown={(e) => {
    e.stopPropagation();
    dropped.current = e.key === "Escape";
    if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
  }} />;
}

/** what is on a layer, small: the whole of it over a chequer */
const Small = ({ src }: { src: string | undefined }) => <span className="vector-small">{src && <img src={src} alt="" draggable={false} />}</span>;
function PaintSmall({ n, nodes }: { n: VectorNode; nodes: readonly VectorNode[] }) {
  const strokes = useMemo(() => strokesOf(nodes, n.id), [nodes, n.id]);
  return <Small src={usePaintPicture(n, strokes, true, 500)} />;
}
function PictureSmall({ n }: { n: VectorNode }) {
  const fill = n.fills?.find((f) => f.kind === "image");
  return <Small src={useFileSrc(fill?.kind === "image" ? fill.src : null, true, { width: 64, priority: 2 })} />;
}
