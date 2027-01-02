/** The editor's tools in the bar, the pen's family under one button, and the small bar over the sheet with what can be done to what is picked. */
import { memo, useEffect, useRef, useState } from "react";
import { openContextMenu } from "../components/ContextMenu";
import { keys } from "../lib/keys";
import { TOOLS, type Tool, type ToolItem } from "./tools";
import "./pen.css";

export function Glyph({ d }: { d: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** the bar's groups: what picks, what draws a line, what makes a shape */
const GROUPS: Tool[][] = [["pick", "direct", "area"], ["pen"], ["brush", "rubber"], ["rect", "ellipse", "line", "text", "frame", "image"]];
const PENS = TOOLS.filter((t) => t.family === "pen");
const tool = (id: Tool) => TOOLS.find((t) => t.id === id)!;

export function ToolBar({ now, onChoose }: { now: Tool; onChoose(t: Tool): void }) {
  // the button shows the pen used last, as Illustrator's does
  const [pen, setPen] = useState<ToolItem>(tool("pen"));
  useEffect(() => {
    if (tool(now).family === "pen") setPen(tool(now));
  }, [now]);
  const family = (el: HTMLElement) => {
    const b = el.closest(".vector-family")!.getBoundingClientRect();
    openContextMenu(b.left, b.bottom + 6, PENS.map((t) => ({ label: `${t.name}  ${keys(t.key)}`, face: <Glyph d={t.glyph} />, on: t.id === now, action: () => onChoose(t.id) })), { kind: "Pens", el });
  };
  const button = (t: ToolItem) => (
    <button key={t.id} type="button" className="top-btn" aria-pressed={now === t.id} aria-label={t.name} data-tip={`${t.name}  ${keys(t.key)}`} data-vector-tool={t.id} onClick={() => onChoose(t.id)}>
      <Glyph d={t.glyph} />
    </button>
  );
  return (
    <div className="vector-tools" role="toolbar" aria-label="Tools">
      {GROUPS.map((ids, i) => (
        <div key={i} className="vector-tool-group">
          {ids.map((id) => id !== "pen" ? button(tool(id)) : (
            <div key={id} className="vector-family" onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); family(e.currentTarget); }}>
              {button(pen)}
              <button type="button" className="vector-family-more" aria-haspopup="menu" aria-label="More pens" data-tip="Curvature, pencil, scissors" onClick={(e) => family(e.currentTarget)}>
                <svg width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M1.5 3 4 5.5 6.5 3" /></svg>
              </button>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export interface Act {
  id: string;
  name: string;
  glyph: string;
  key?: string;
  off?: boolean;
  /** it asks for a number before it runs */
  amount?: { name: string; value: number; min: number; max: number };
}
/** what can be done to what is picked, over the sheet's top edge. One that needs a number asks for it here */
export const ActBar = memo(function ActBar({ label, groups, onRun }: { label: string; groups: Act[][]; onRun(id: string, by?: number): void }) {
  const [asked, setAsked] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const act = groups.flat().find((a) => a.id === asked && !a.off);
  useEffect(() => {
    if (!asked) return;
    field.current?.focus();
    field.current?.select();
  }, [asked]);
  return (
    <div className="vector-acts-bar" role="toolbar" aria-label={label} data-vector-acts onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      {groups.map((g, i) => (
        <div key={i} className="vector-tool-group">
          {g.map((a) => (
            <button key={a.id} type="button" className="top-btn" disabled={a.off} aria-label={a.name} aria-expanded={a.amount ? a.id === asked : undefined} data-tip={a.key ? `${a.name}  ${keys(a.key)}` : a.name} data-vector-act={a.id}
              onPointerDown={(e) => a.id === asked && e.preventDefault()} onClick={() => (a.amount ? setAsked(a.id === asked ? null : a.id) : (setAsked(null), onRun(a.id)))}>
              <Glyph d={a.glyph} />
            </button>
          ))}
        </div>
      ))}
      {act?.amount && (
        <form key={act.id} className="vector-ask" aria-label={act.name}
          onSubmit={(e) => {
            e.preventDefault();
            const by = Number(field.current!.value);
            if (!field.current!.value.trim() || !Number.isFinite(by)) return field.current!.select();
            onRun(act.id, Math.min(act.amount!.max, Math.max(act.amount!.min, by)));
            setAsked(null);
          }}
          onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setAsked(null)}>
          <label>
            {act.amount.name} <input ref={field} defaultValue={act.amount.value} inputMode="decimal" data-vector-amount />
          </label>
          <button type="submit" className="f-pill">{act.name.split(" ")[0]}</button>
        </form>
      )}
    </div>
  );
}, (a, b) => a.label === b.label && JSON.stringify(a.groups) === JSON.stringify(b.groups) && a.onRun === b.onRun);
