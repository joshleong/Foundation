/**
 * A logic node's card (2026-12-05; the op table is packages/protocol/src/nodes.ts, the server that runs it
 * apps/server/src/nodes.ts). It reads like a machine on a belt: its glyph and op, its params set in place, one line
 * that is always the server's `why`, how many times it fired, and a brief light when its out value changes. It
 * draws what the server says; nothing here computes. Pausing and the params are the card's own (⌘Z takes them back).
 */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { boardMaps, NODE_OPS, nodeParams, type NodeDoc, type NodeParamSpec, type NodeState } from "@foundation/protocol";
import { updatePanel, type PanelMeta } from "../state/store";
import { useActiveBoard } from "../shell/Presence";
import { useUi } from "../state/ui";
import { FLOWFORM } from "../backend/line";
import { Stepper } from "../components/Stepper";
import { stepFor } from "../components/stepperMath";
import "./node.css";

/** a duration's choices, in seconds: what a person picks from (an agent may set any value in bounds) */
const DURATIONS = [0, 2, 5, 10, 30, 60, 300, 900, 3600, 86_400];
const durationWords = (s: number) => (s === 0 ? "at once" : s < 60 ? `${s} s` : s < 3600 ? `${s / 60} min` : s < 86_400 ? `${s / 3600} h` : `${s / 86_400} d`);

/** the server's word on a node, kept up to date (the board's `flows` map) */
function useNodeState(id: string): NodeState | undefined {
  const board = useActiveBoard();
  const sub = useCallback(
    (fn: () => void) => {
      if (!board) return () => {};
      const m = boardMaps(board.doc).flows;
      const on = (e: { keysChanged: Set<string> }) => e.keysChanged.has(id) && fn();
      m.observe(on);
      return () => m.unobserve(on);
    },
    [board, id],
  );
  return useSyncExternalStore(sub, () => (board ? (boardMaps(board.doc).flows.get(id) as NodeState | undefined) : undefined));
}

/** a node on the grid: its card's logic and the server's state */
export function NodeBody({ panel }: { panel: PanelMeta }) {
  const state = useNodeState(panel.id);
  const viewer = useUi().role === "viewer";
  if (!panel.logic) return null;
  const face = <NodeFace logic={panel.logic} state={state} readOnly={viewer} onLogic={(logic) => updatePanel(panel.id, { logic })} />;
  // the room it stands in, so a low card says its one rule whole and nothing is cut
  return FLOWFORM ? face : <div className="node-room">{face}</div>;
}

/** what a node shows, from its logic and its state (the design page draws it with made-up states) */
export function NodeFace({ logic, state, readOnly, onLogic }: { logic: NodeDoc; state: NodeState | undefined; readOnly?: boolean; onLogic?: (next: NodeDoc) => void }) {
  const spec = NODE_OPS[logic.op];
  const lit = useFired(state?.fired);
  if (!spec) return <div className="node-card" data-node-status="error">“{String(logic.op)}” isn't a node</div>;
  const params = nodeParams(logic.op, logic.params);
  const set = (name: string, value: string | number) => onLogic?.({ ...logic, params: nodeParams(logic.op, { ...params, [name]: value }) });
  const status = logic.paused ? "paused" : (state?.status ?? "idle");
  const why = logic.paused ? "paused: nothing passes" : (state?.why ?? "not run yet");
  return (
    <div className={`node-card${lit ? " is-lit" : ""}`} data-node-op={logic.op} data-node-status={status} onPointerDown={(e) => e.stopPropagation()}>
      <div className="node-head">
        <span className="node-glyph" aria-hidden>
          {spec.glyph}
        </span>
        <span className="node-op">{spec.label}</span>
        <span className="node-fired" data-node-fired title={`its out value changed ${state?.fired ?? 0} times`}>
          {state?.fired ?? 0}
        </span>
        {!readOnly && onLogic && (
          <button type="button" className="node-btn" data-node-pause aria-label={logic.paused ? "Resume" : "Pause"} data-tip={logic.paused ? "Resume: it runs again" : "Pause: it passes nothing"} onClick={() => onLogic({ ...logic, paused: !logic.paused })}>
            {logic.paused ? "▶" : "❚❚"}
          </button>
        )}
      </div>
      {spec.params.length > 0 && (
        <div className="node-params">
          {spec.params.filter((p) => !p.shownWhen || String(params[p.shownWhen.name]) === p.shownWhen.is).map((p) => (
            <Param key={p.name} spec={p} value={params[p.name]} readOnly={readOnly || !onLogic} onSet={(v) => set(p.name, v)} />
          ))}
        </div>
      )}
      <div className="node-why" data-node-why title={why}>
        <span className="node-dot" aria-hidden />
        <span className="node-why-text">{why}</span>
        {spec.reset && !readOnly && onLogic && (
          <button type="button" className="node-reset" data-node-reset onClick={() => onLogic({ ...logic, reset: Date.now() })}>
            {spec.reset}
          </button>
        )}
      </div>
    </div>
  );
}

/** lit for a moment when the server's count of fires goes up while it's looked at; never at rest, never on arrival */
function useFired(fired: number | undefined): boolean {
  const was = useRef(fired);
  const [lit, setLit] = useState(false);
  useEffect(() => {
    const before = was.current;
    was.current = fired;
    if (before === undefined || fired === undefined || fired <= before) return;
    setLit(true);
    const t = setTimeout(() => setLit(false), 600);
    return () => clearTimeout(t);
  }, [fired]);
  return lit;
}

function Param({ spec, value, readOnly, onSet }: { spec: NodeParamSpec; value: string | number; readOnly?: boolean; onSet: (v: string | number) => void }) {
  const [draft, setDraft] = useState(String(value));
  const [seen, setSeen] = useState(value);
  // someone else (or an undo) changed it: show theirs
  if (seen !== value) {
    setSeen(value);
    setDraft(String(value));
  }
  const label = (
    <span className="node-param-label" title={spec.hint}>
      {spec.label}
    </span>
  );
  if (spec.kind === "choice" || spec.kind === "duration") {
    const options = spec.kind === "choice" ? (spec.choices ?? []).map((c) => ({ v: c, w: c })) : [...new Set([...DURATIONS.filter((d) => d >= (spec.min ?? 0) && d <= (spec.max ?? Infinity)), Number(value)])].sort((a, b) => a - b).map((d) => ({ v: d, w: durationWords(d) }));
    return (
      <label className="node-param">
        {label}
        <select data-node-param={spec.name} value={String(value)} disabled={readOnly} onChange={(e) => onSet(spec.kind === "duration" ? Number(e.target.value) : e.target.value)}>
          {options.map((o) => (
            <option key={String(o.v)} value={String(o.v)}>
              {o.w}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (spec.kind === "number")
    return (
      <label className="node-param">
        {label}
        <Stepper label={spec.label} value={Number(value)} min={spec.min} max={spec.max} step={stepFor(spec.default)} readOnly={readOnly} onChange={onSet} field={{ "data-node-param": spec.name }} />
      </label>
    );
  const commit = () => draft !== String(value) && onSet(draft);
  return (
    <label className="node-param">
      {label}
      <input
        data-node-param={spec.name}
        value={draft}
        placeholder={spec.hint}
        spellCheck={false}
        readOnly={readOnly}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") commit();
        }}
      />
    </label>
  );
}
