/** A drawing's shapes as a list, the front one first (VectorEditor.tsx): what holds what, which is hidden, which is locked. */
import { useMemo, useState, type ReactNode } from "react";
import { vectorTree, type VectorBranch, type VectorNode } from "@foundation/protocol";
import { Icon, KIND, nameOf } from "./icons";

/** the most rows shown at once under one parent */
const ROWS_STEP = 200;

export function Layers({ nodes, picked, viewer, onPick, onPut }: { nodes: VectorNode[]; picked: string[]; viewer: boolean; onPick(id: string, more: boolean): void; onPut(n: VectorNode): void }) {
  const tree = useMemo(() => vectorTree(nodes), [nodes]);
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => {
    // one frame that holds everything is open: the drawing is what is in it
    const top = nodes.filter((n) => !n.in);
    return new Set(top.length === 1 ? [top[0]!.id] : []);
  });
  const [shown, setShown] = useState<Record<string, number>>({});
  // what is picked on the sheet is shown in the list
  const holds = useMemo(() => {
    const by = new Map(nodes.map((n) => [n.id, n]));
    const out = new Set(opened);
    for (const id of picked) for (let up = by.get(id)?.in, k = 0; up && k < 60; up = by.get(up)?.in, k++) out.add(up);
    return out;
  }, [nodes, picked, opened]);
  const rows = (list: VectorBranch[], deep: number, under: string): ReactNode => {
    const most = shown[under] ?? ROWS_STEP;
    const front = [...list].reverse();
    return (
      <>
        {front.slice(0, most).map(({ node: n, kids }) => (
          <li key={n.id} role="none">
            <div className="vector-row" role="treeitem" aria-selected={picked.includes(n.id)} aria-expanded={kids.length ? holds.has(n.id) : undefined} data-hidden={n.hidden || undefined} aria-level={deep + 1} data-vector-layer={n.id}>
              {Array.from({ length: Math.min(8, deep) }, (_, i) => <i key={i} className="vector-in" />)}
              <button type="button" className="vector-fold" tabIndex={-1} aria-label={holds.has(n.id) ? "Fold" : "Open"} disabled={!kids.length} onClick={() => setOpened((was) => { const next = new Set(was); if (!next.delete(n.id)) next.add(n.id); return next; })}>
                {kids.length > 0 && <Icon of={holds.has(n.id) ? "down" : "right"} />}
              </button>
              <button type="button" className="vector-row-name" onClick={(e) => onPick(n.id, e.shiftKey || e.ctrlKey || e.metaKey)}>
                <Icon of={KIND[n.type].icon} />
                <span>{nameOf(n)}</span>
              </button>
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
      <h2>Layers</h2>
      <ul role="tree" aria-multiselectable>{rows(tree, 0, "")}</ul>
    </nav>
  );
}
