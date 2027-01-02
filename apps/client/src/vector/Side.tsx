/** The drawing editor's right side: what is picked, the plugins, and what the drawing goes out as. */
import { useEffect, useState, type ReactNode } from "react";
import { AskPanel, type AreaDesk } from "./ai/AskPanel";
import { hasStart, takeTab } from "./drawings";
import { Outputs } from "./Outputs";
import { PluginPanel, type Editor } from "./PluginPanel";
import type { StandHandle } from "./stand/StandView";
import "./plugins.css";

export type SideTab = "shape" | "ai" | "plugins" | "out";
const TABS: ReadonlyArray<[SideTab, string]> = [["shape", "Shape"], ["ai", "AI"], ["plugins", "Plugins"], ["out", "Files"]];

export function Side({ ed, stand, open, shape, ask, children }: { /** the first tab's name, by the tool in hand; each time one is taken up, the tab comes forward */ shape: { name: string; n: number }; ask: AreaDesk;  ed: Editor; stand: StandHandle | null; /** a dial a press on the sheet asked for */ open: { dial: string; n: number } | null; children: ReactNode }) {
  const [tab, setTab] = useState<SideTab>(() => (hasStart() ? "plugins" : takeTab() ?? "shape"));
  const one = ed.picked.length === 1 ? ed.nodes.find((n) => n.id === ed.picked[0]) : undefined;
  const made = one?.made ? one.id : null;
  // something a plugin made is turned by its dials: picking it brings them up
  useEffect(() => {
    if (made) setTab("plugins");
  }, [made]);
  useEffect(() => {
    if (open) setTab("plugins");
  }, [open]);
  useEffect(() => {
    if (shape.n) setTab("shape");
  }, [shape.n]);
  useEffect(() => {
    if (ask.on) setTab("ai");
  }, [ask.on]);
  const key = (e: React.KeyboardEvent) => {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    e.stopPropagation();
    const next = TABS[(TABS.findIndex(([t]) => t === tab) + by + TABS.length) % TABS.length]![0];
    setTab(next);
    (e.currentTarget.querySelector(`[data-side-tab="${next}"]`) as HTMLElement | null)?.focus();
  };
  return (
    <div className="vector-side-all" data-vector-side={tab}>
      <div className="vector-side-tabs" role="tablist" aria-label="The side panel" onKeyDown={key}>
        {TABS.map(([t, name]) => <button key={t} type="button" role="tab" aria-selected={tab === t} tabIndex={tab === t ? 0 : -1} data-side-tab={t} onClick={() => setTab(t)}>{t === "shape" ? shape.name : name}</button>)}
      </div>
      {tab === "shape" ? children : tab === "ai" ? <AskPanel ed={ed} desk={ask} /> : (
        <aside className="vector-side" aria-label={tab === "plugins" ? "Plugins" : "Files"}>
          {tab === "plugins" ? <PluginPanel ed={ed} open={open} /> : <Outputs ed={ed} stand={stand} />}
        </aside>
      )}
    </div>
  );
}
