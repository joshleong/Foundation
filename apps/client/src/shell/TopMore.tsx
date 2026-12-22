/**
 * The top bar's last button on a phone (2026-12-07, Josh: "appropriate size buttons … avoid any overlapping"):
 * what the bar cannot hold at a finger's size goes into one menu instead of wrapping or sliding under its
 * neighbour. The open grid's own presses (its people and activity, its timeline, close its tab), a new grid of
 * each kind, then the built-in tools. The same rows as the bar's other menus (spaces.css, `.tab-new-menu`).
 *
 * Shown only while the floor is sheets (state/ui.ts `isSheets`); at a desk the bar draws all of these itself.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { goChat } from "../lib/place";
import { KIND_NAME, type SpaceKind } from "../lib/grids";
import { setUi, toggleTool, useUi } from "../state/ui";
import { CloseGlyph, PenGlyph, PresentGlyph, SearchGlyph, TimeGlyph } from "./glyphs";
import { SpaceGlyph } from "./SpaceGlyph";
import { requestSnap } from "../state/store";
import { TOOLS } from "./Tools";

export interface TopMoreProps {
  /** the open grid, when the place is one */
  grid: { name: string; kind: SpaceKind } | null;
  canClose: boolean;
  viewer: boolean;
  infoOpen: boolean;
  timelineOpen: boolean;
  onInfo(): void;
  onTimeline(): void;
  onClose(): void;
  onNew(kind: SpaceKind): void;
  /** the open grid's name, changed in its tab (a desk double-clicks the tab) */
  onRename?(): void;
  infoGlyph: ReactNode;
}

const NEW_HINT: Record<SpaceKind, string> = { grid: "sections, cards, apps", deck: "sections are slides", page: "an app at its address", note: "a page of words", app: "" };

export function TopMore(p: TopMoreProps) {
  const ui = useUi();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    window.addEventListener("pointerdown", off, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", off, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [open]);
  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  const timed = p.grid && (p.grid.kind === "grid" || p.grid.kind === "deck");
  return (
    <div className="tab-more-wrap top-more-wrap" ref={box}>
      <button ref={trigger} type="button" className={`top-btn top-more${open || ui.tool ? " is-on" : ""}`} onClick={() => setOpen((o) => !o)} aria-label="More: this grid, a new grid, the tools" aria-haspopup="menu" aria-expanded={open} data-top-more>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
          <circle cx="3" cy="8" r="1.4" />
          <circle cx="8" cy="8" r="1.4" />
          <circle cx="13" cy="8" r="1.4" />
        </svg>
      </button>
      {open && (
        <div className="tab-new-menu tab-more-menu top-more-menu" role="menu" aria-label="More">
          {p.grid && (
            <>
              <span className="top-more-label">{p.grid.name}</span>
              <button type="button" className={`tab-new-item${p.infoOpen ? " is-current" : ""}`} role="menuitem" onClick={run(p.onInfo)} data-top-more-item="info">
                <span className="tab-glyph" aria-hidden>{p.infoGlyph}</span>
                <span className="tab-new-name">People and activity</span>
              </button>
              {timed && (
                <button type="button" className={`tab-new-item${p.timelineOpen ? " is-current" : ""}`} role="menuitem" onClick={run(p.onTimeline)} data-top-more-item="timeline">
                  <span className="tab-glyph" aria-hidden><TimeGlyph size={14} /></span>
                  <span className="tab-new-name">Timeline</span>
                </button>
              )}
              {/* a phone opens a grid on one section (GridViewport.tsx snapTo): this is the whole of it */}
              {timed && (
                <button type="button" className="tab-new-item" role="menuitem" onClick={run(() => requestSnap({ kind: "all", whole: true }))} data-top-more-item="fit">
                  <span className="tab-glyph" aria-hidden><SpaceGlyph space={{ kind: "grid" }} /></span>
                  <span className="tab-new-name">Fit the whole grid</span>
                </button>
              )}
              {p.onRename && (
                <button type="button" className="tab-new-item" role="menuitem" onClick={run(p.onRename)} data-top-more-item="rename">
                  <span className="tab-glyph" aria-hidden><PenGlyph /></span>
                  <span className="tab-new-name">Rename</span>
                </button>
              )}
              {p.canClose && (
                <button type="button" className="tab-new-item" role="menuitem" onClick={run(p.onClose)} data-top-more-item="close">
                  <span className="tab-glyph" aria-hidden><CloseGlyph /></span>
                  <span className="tab-new-name">Close this tab</span>
                </button>
              )}
            </>
          )}
          {!p.viewer && (
            <>
              <span className="top-more-label">New</span>
              {(["grid", "deck", "page", "note"] as SpaceKind[]).map((k) => (
                <button key={k} type="button" className="tab-new-item" role="menuitem" onClick={run(() => p.onNew(k))} data-top-more-item={`new-${k}`}>
                  <span className="tab-glyph" aria-hidden><SpaceGlyph space={{ kind: k }} /></span>
                  <span className="tab-new-name">{KIND_NAME[k]}</span>
                  <span className="tab-new-hint">{NEW_HINT[k]}</span>
                </button>
              ))}
            </>
          )}
          <span className="top-more-label">Tools</span>
          {TOOLS.map((t) => (
            <button key={t.id} type="button" className={`tab-new-item${ui.tool === t.id ? " is-current" : ""}`} role="menuitem" onClick={run(() => (t.id === "chat" ? goChat() : toggleTool(t.id)))} data-top-more-item={t.id}>
              <span className="tab-glyph" aria-hidden>{t.glyph}</span>
              <span className="tab-new-name">{t.name}</span>
            </button>
          ))}
          {/* the bottom bar drops these two where it is narrow, and a phone has no key for them */}
          <span className="top-more-label">Foundation</span>
          <button type="button" className="tab-new-item" role="menuitem" onClick={run(() => setUi({ command: true }))} data-top-more-item="commands">
            <span className="tab-glyph" aria-hidden><SearchGlyph /></span>
            <span className="tab-new-name">Commands</span>
          </button>
          {p.grid && (
            <button type="button" className="tab-new-item" role="menuitem" onClick={run(() => setUi({ presenting: true }))} data-top-more-item="present">
              <span className="tab-glyph" aria-hidden><PresentGlyph /></span>
              <span className="tab-new-name">Present</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
