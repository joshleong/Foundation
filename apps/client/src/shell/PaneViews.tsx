/**
 * The side menu's lists as a strip of marks (2026-12-24, Josh: "offer more icons for the left panel to help organize
 * better … the panel is getting a bit unwieldy"). All six are one press away, Sessions among them: the one that shows
 * says its name, the others are their mark and a tip. It took the place of the pill whose last segment hid four of
 * them under More (2026-12-05: "too crowded"); marks need no words, so nothing has to hide. The Beta line keeps the pill.
 *
 * One tab stop: left and right (Home, End) walk the strip and show each list as they reach it.
 */

import { useRef, type ReactNode } from "react";

export interface PaneView<V extends string> {
  id: V;
  name: string;
  hint: string;
  glyph: ReactNode;
  /** something is going on there: how many, said in the tip */
  live?: { n: number; word: string };
  /** a grid or a conversation in the hand can be let go here */
  over?: boolean;
  drop?: Partial<Pick<React.HTMLAttributes<HTMLElement>, "onDragOver" | "onDragLeave" | "onDrop">>;
}

export function PaneViews<V extends string>({ views, now, onPick }: { views: PaneView<V>[]; now: V; onPick(v: V, by: "press" | "keys"): void }) {
  const strip = useRef<HTMLDivElement>(null);
  const walk = (e: React.KeyboardEvent) => {
    const at = views.findIndex((v) => v.id === now);
    const to = e.key === "ArrowRight" ? (at + 1) % views.length : e.key === "ArrowLeft" ? (at + views.length - 1) % views.length : e.key === "Home" ? 0 : e.key === "End" ? views.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    e.stopPropagation();
    onPick(views[to].id, "keys");
    strip.current?.querySelector<HTMLElement>(`[data-pane-seg="${views[to].id}"]`)?.focus();
  };
  return (
    <div className="pane-views" role="tablist" aria-label="Lists" ref={strip} onKeyDown={walk}>
      {views.map((v) => {
        const on = v.id === now;
        return (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={on}
            aria-label={v.live ? `${v.name}, ${v.live.n} ${v.live.word}` : v.name}
            tabIndex={on ? 0 : -1}
            className={`pane-view${on ? " is-on" : ""}${v.over ? " is-over" : ""}`}
            onClick={() => onPick(v.id, "press")}
            data-pane-seg={v.id}
            data-tip={`${v.name} · ${v.live ? `${v.live.n} ${v.live.word}` : v.hint}`}
            {...v.drop}
          >
            {v.glyph}
            {on && <span className="pane-view-name">{v.name}</span>}
            {!!v.live && !on && <span className="pane-view-dot" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}
