/**
 * The side menu's lists as a strip of marks (2026-12-24, Josh: "offer more icons for the left panel to help organize
 * better … the panel is getting a bit unwieldy"). All six are one press away, Sessions among them: the one that shows
 * says its name, the others are their mark and a tip. It took the place of the pill whose last segment hid four of
 * them under More (2026-12-05: "too crowded"); marks need no words, so nothing has to hide. The Beta line keeps the pill.
 *
 * As many say their name as the menu has room for (2026-12-27, lib/paneNames.ts): the one that shows, then the others
 * from the left. The names are measured, so another font or a longer word folds them sooner and never cuts one.
 *
 * One tab stop: left and right (Home, End) walk the strip and show each list as they reach it.
 */

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { namedViews } from "../lib/paneNames";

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

/** what a mark takes beside its name, and what stands between the two (spaces.css ".pane-view"). On its own it is as
 *  wide as the page says: a finger's is larger, and a name takes the room that is left in it first */
const MARK = 26;
const NAME_GAP = 8;

function useNamed(views: PaneView<string>[], now: string, strip: React.RefObject<HTMLDivElement | null>) {
  const [named, setNamed] = useState<ReadonlySet<string>>(() => new Set([now]));
  const ids = views.map((v) => v.id).join(" ");
  useLayoutEffect(() => {
    const el = strip.current;
    if (!el) return;
    const fit = () => {
      const css = getComputedStyle(el);
      const room = el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
      const marks = [...el.querySelectorAll<HTMLElement>("[data-pane-seg]")];
      const mark = Math.max(MARK, parseFloat(getComputedStyle(marks[0]!).minWidth) || 0);
      const names = Object.fromEntries(marks.map((b) => [b.dataset.paneSeg!, Math.max(0, MARK + NAME_GAP + b.querySelector<HTMLElement>(".pane-view-name")!.offsetWidth - mark)]));
      const next = namedViews(ids.split(" "), now, { room, mark, names });
      setNamed((was) => (was.size === next.size && [...next].every((id) => was.has(id)) ? was : next));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    // a name is another width once its type has loaded
    for (const name of el.querySelectorAll(".pane-view-name")) ro.observe(name);
    return () => ro.disconnect();
  }, [ids, now, strip]);
  // a strip too narrow for its marks scrolls (a finger's marks in a tablet's side menu): the one that shows is in view
  useLayoutEffect(() => {
    const el = strip.current;
    const on = el?.querySelector<HTMLElement>(`[data-pane-seg="${now}"]`);
    if (!el || !on || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [now, named, strip]);
  return named;
}

export function PaneViews<V extends string>({ views, now, onPick }: { views: PaneView<V>[]; now: V; onPick(v: V, by: "press" | "keys"): void }) {
  const strip = useRef<HTMLDivElement>(null);
  const named = useNamed(views, now, strip);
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
            className={`pane-view${on ? " is-on" : ""}${named.has(v.id) ? " is-named" : ""}${v.over ? " is-over" : ""}`}
            onClick={() => onPick(v.id, "press")}
            data-pane-seg={v.id}
            data-tip={`${v.name} · ${v.live ? `${v.live.n} ${v.live.word}` : v.hint}`}
            {...v.drop}
          >
            {v.glyph}
            {/* always here to be measured; out of the line, and unseen, while it is folded */}
            <span className="pane-view-name" aria-hidden>{v.name}</span>
            {!!v.live && !on && <span className="pane-view-dot" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}
