/**
 * A model's title and, under it, what it is (2026-12-31, Josh: "with the title and subtitle"): on the card itself, top
 * left, as a figure's are. The title is the card's name without its file type; the subtitle is the card's own field
 * (protocol `PanelDoc.subtitle`). Whoever can write the grid changes either where it stands: press it, type, Enter.
 */
import { useRef, useState, type ReactNode } from "react";
import { CAD_SUBTITLE_CHARS } from "@foundation/protocol";
import { updatePanel, type PanelMeta } from "../state/store";
import { useCanDraw } from "./notes";

const EXT = /\.(step|stp|iges|igs|stl|obj|3mf|glb|gltf)$/i;
export const cadTitle = (name: string) => name.replace(EXT, "");

export function CadTitle({ panel, bare, children }: { panel: PanelMeta; /** Foundation Beta: what its file says, with the name left on the bar */ bare?: boolean; children?: ReactNode }) {
  const writes = useCanDraw(panel.id);
  const title = cadTitle(panel.name);
  if (bare) return children;
  return (
    <header className="cad-title" data-cad-title>
      <Line className="cad-title-name" value={title} label="Title" writes={writes} max={120} onKeep={(v) => v && updatePanel(panel.id, { name: v + (EXT.exec(panel.name)?.[0] ?? "") })} />
      <Line className="cad-title-sub" value={panel.subtitle ?? ""} label="Subtitle" empty="Add a subtitle" writes={writes} max={CAD_SUBTITLE_CHARS} onKeep={(v) => updatePanel(panel.id, { subtitle: v || undefined })} />
      {children}
    </header>
  );
}

function Line({ value, label, empty, writes, max, className, onKeep }: { value: string; label: string; empty?: string; writes: boolean; max: number; className: string; onKeep(v: string): void }) {
  const [typing, setTyping] = useState(false);
  // a field that goes away is blurred by the browser: what Esc left is not kept
  const left = useRef(false);
  if (!writes) return value ? <p className={className}>{value}</p> : null;
  if (!typing)
    return (
      <button type="button" className={`${className} cad-over${value ? "" : " is-empty"}`} aria-label={value ? `${label}: ${value}. Press to change it` : empty} data-tip={value.length > 40 ? value : undefined} onClick={() => ((left.current = false), setTyping(true))}>
        {value || empty}
      </button>
    );
  const keep = (v: string) => {
    setTyping(false);
    if (v.trim() !== value) onKeep(v.trim());
  };
  return (
    <input
      className={`${className} cad-over`}
      autoFocus
      defaultValue={value}
      maxLength={max}
      aria-label={label}
      placeholder={empty}
      onPointerDown={(e) => e.stopPropagation()}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => !left.current && keep(e.currentTarget.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") {
          left.current = true;
          setTyping(false);
        }
      }}
    />
  );
}
