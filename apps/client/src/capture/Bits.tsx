/**
 * The clipboard's small moving parts: a check that draws itself, a drawer that unfolds under the bar, and a row of
 * tabs that keeps every tab in reach at any width. Each moves only when a person does something, and holds still
 * for one who asked for less motion (tokens.css turns every duration to nothing).
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

/** a yes or no: the box fills from its middle and the tick is drawn after it */
export function Check({ on, onChange, children }: { on: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="cb-check">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span className="cb-box" aria-hidden>
        <Tick />
      </span>
      <span>{children}</span>
    </label>
  );
}

/** the tick itself, drawn where something was done: in a check, on a clip that landed, on a file that arrived */
export const Tick = ({ size = 16 }: { size?: number }) => (
  <svg className="cb-tick" width={size} height={size} viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d="m4 8.400 2.700 2.700L12 5.500" pathLength={1} />
  </svg>
);

/**
 * What unfolds under the clipboard's bar. Its contents are there only while it is open (and until it has folded), so
 * a closed drawer looks for nothing and listens to nothing.
 */
export function Drawer({ id, open, children }: { id: string; open: boolean; children: ReactNode }) {
  const [rest, setRest] = useState(open);
  // its own two ends only: what moves inside it says nothing about it
  const settled = (e: React.TransitionEvent) => e.target === e.currentTarget && setRest(open);
  // it opens in one step where nothing moves, and no transition ends there to say so
  useEffect(() => {
    if (rest === open) return;
    const t = window.setTimeout(() => setRest(open), 600);
    return () => window.clearTimeout(t);
  }, [open, rest]);
  return (
    <div id={id} className={`cb-drawer${open ? " is-open" : ""}${open && rest ? " is-rest" : ""}`} inert={!open} onTransitionEnd={settled}>
      <div>{(open || rest) && children}</div>
    </div>
  );
}

const MOVE = { duration: 280, easing: "cubic-bezier(0.16, 1, 0.3, 1)" };
const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** something that was at `from` and is now `el`: it travels from the one to the other */
export function fly(el: Element, from: DOMRect | undefined, pseudoElement?: string) {
  const to = el.getBoundingClientRect();
  if (!from?.width || !to.width || still()) return;
  const transform = `translate(${from.x - to.x}px, ${pseudoElement ? 0 : from.y - to.y}px) scale(${from.width / to.width}, ${pseudoElement ? 1 : from.height / to.height})`;
  el.animate([{ transform, transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }], { ...MOVE, pseudoElement });
}

/**
 * A row of tabs at any width. Each tab's name is a box that can fold to nothing (`.cb-tab-name`): where every name
 * fits they are all there; where they don't, the picked tab keeps its name and the rest are their marks and counts.
 * What it would take is read from the words themselves, folded or not, so asking never moves anything.
 */
function useTabs(row: RefObject<HTMLElement | null>, picked: string, /** changes when a name or a count does */ words: string) {
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const fit = () => {
      const tabs = [...el.children] as HTMLElement[];
      const need = tabs.reduce((sum, t) => {
        const name = t.querySelector<HTMLElement>(".cb-tab-name")!;
        return sum + t.offsetWidth - name.offsetWidth + (name.firstElementChild as HTMLElement).scrollWidth;
        // each of these widths is told to the nearest pixel: a pixel a tab for what that hides
      }, (tabs.length - 1) * (parseFloat(getComputedStyle(el).columnGap) || 0) + tabs.length);
      el.toggleAttribute("data-folded", need > el.clientWidth);
    };
    fit();
    const seen = new ResizeObserver(fit);
    seen.observe(el);
    // and when a name is drawn in another face than it was measured in: the app's own arrives a moment after the page
    for (const word of el.querySelectorAll(".cb-tab-name > span > span")) seen.observe(word);
    return () => seen.disconnect();
  }, [row, words]);

  // the line under the picked tab goes over to it from the last one
  const last = useRef<DOMRect | undefined>(undefined);
  useLayoutEffect(() => {
    const tab = row.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!tab) return;
    fly(tab, last.current, "::after");
    return () => void (last.current = tab.getBoundingClientRect());
  }, [row, picked]);
}

export type TabOf<T extends string> = { id: T; name: string; glyph: ReactNode; count: number };

export function Tabs<T extends string>({ tabs, picked, onPick }: { tabs: TabOf<T>[]; picked: T; onPick: (id: T) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useTabs(row, picked, tabs.map((t) => `${t.id}${t.count}`).join());
  return (
    <div ref={row} className="cb-tabs" role="tablist" aria-label="Clipboard">
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" id={`cb-tab-${t.id}`} aria-controls="cb-tabpanel" aria-selected={picked === t.id} aria-label={t.count ? `${t.name} ${t.count}` : t.name} data-tip={picked === t.id ? undefined : t.name} className="cb-tab" onClick={() => onPick(t.id)}>
          {t.glyph}
          <span className="cb-tab-name">
            <span>
              <span>{t.name}</span>
            </span>
          </span>
          {t.count > 0 && <i>{t.count}</i>}
        </button>
      ))}
    </div>
  );
}

/** something held over the board from another app: the whole of it is where to let go */
export const Well = ({ glyph }: { glyph: ReactNode }) => (
  <div className="cb-well" aria-hidden>
    <span>
      {glyph}
      <b>Drop it here to keep it</b>
    </span>
  </div>
);
