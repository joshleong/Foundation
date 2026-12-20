import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { floorInsets } from "../state/ui";
import "./format-bar.css";

export type FormatItem = { key: string; sep?: true; node: ReactNode };

/** A single line in a card or a full editor. Both use the same ordered controls and overflow. */
export function FormatRow({ items, table, pinned, children }: {
  items: FormatItem[];
  table?: boolean;
  pinned?: ReactNode;
  /** A temporary input (for example the URL field) replaces the tools. */
  children?: ReactNode;
}) {
  const id = useId();
  const { barRef, fit, more, setMore, moreUp } = useToolbarFit(items.map((i) => i.key), !!children);
  const shown = items.slice(0, fit);
  while (shown.at(-1)?.sep) shown.pop();
  const rest = items.slice(fit).filter((i) => !i.sep);
  return (
    <div
      ref={barRef}
      className={table ? "rich-bar table-fmt-bar" : "rich-bar"}
      role="toolbar"
      aria-label={table ? "Cell formatting" : "Text formatting"}
      data-table-format={table || undefined}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => {
        // Keep the range or caret in its editor, including a press between controls.
        if (!(e.target as Element).closest("input, textarea, select")) e.preventDefault();
      }}
    >
      {children || (
        <>
          {shown.map((i) => <Fragment key={i.key}>{i.node}</Fragment>)}
          {pinned}
          {rest.length > 0 && (
            <button
              type="button"
              className={"rich-btn rich-more" + (more ? " is-on" : "")}
              data-rich-more
              aria-label="More formatting"
              aria-controls={more ? id : undefined}
              aria-expanded={more}
              data-tip="More formatting"
              onClick={() => setMore((m) => !m)}
            >
              <MoreGlyph />
            </button>
          )}
          {more && rest.length > 0 && (
            <div id={id} className={"rich-more-menu" + (moreUp ? " is-up" : "")} role="group" aria-label="More formatting">
              {rest.map((i) => <Fragment key={i.key}>{i.node}</Fragment>)}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function MoreGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.6 5.6h.01M7 5.6h.01M11.4 5.6h.01" strokeWidth="2.2" />
      <path d="M5 9.6l2 1.6 2-1.6" />
    </svg>
  );
}

/**
 * Keeps the toolbar to one line (2026-11-26, Josh: "the format bar itself should collapse into a drop down of
 * more options, it should try to keep within one line"). Each item's width is measured as it's drawn (offsetWidth:
 * the grid's zoom doesn't change it), and the line holds as many as fit its holder; the rest wait under "More".
 */
function useToolbarFit(keys: string[], paused: boolean) {
  const barRef = useRef<HTMLDivElement>(null);
  const widths = useRef(new Map<string, number>());
  const [fit, setFit] = useState(keys.length);
  const [more, setMore] = useState(false);
  const [moreUp, setMoreUp] = useState(false);
  const sig = keys.join(",");
  const fitRef = useRef(fit);
  fitRef.current = fit;

  const measure = useCallback(() => {
    const bar = barRef.current;
    const holder = bar?.parentElement;
    if (!bar || !holder || paused) return;
    const ks = sig.split(",");
    // what's on the line now, in order (the More button, its menu, last)
    const kids = Array.from(bar.children) as HTMLElement[];
    // the line is always the first items, in order
    // an item's room on the line is its box and its margins (a separator's 3 + 3, the size picker's 3): without
    // them a narrow note's line ran a few px past the card's edge (2026-11-27, e2e/card-chrome.spec)
    const span = (el: HTMLElement) => {
      const cs = getComputedStyle(el);
      return el.offsetWidth + (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0);
    };
    kids.forEach((el, i) => {
      if (i < ks.length && !el.matches("[data-rich-more], .rich-more-menu, [data-rich-pin]")) widths.current.set(ks[i], span(el));
    });
    const bs = getComputedStyle(bar);
    const hs = getComputedStyle(holder);
    const gap = parseFloat(bs.columnGap) || 0;
    const chrome = parseFloat(bs.paddingLeft) + parseFloat(bs.paddingRight) + parseFloat(bs.borderLeftWidth) + parseFloat(bs.borderRightWidth);
    // a button pinned at the line's end (Emoji) is always there: the items share what's left
    const pinned = Array.from(bar.querySelectorAll<HTMLElement>(":scope > [data-rich-pin]")).reduce((s, el) => s + span(el) + gap, 0);
    const room = holder.clientWidth - parseFloat(hs.paddingLeft) - parseFloat(hs.paddingRight) - chrome - pinned;
    const w = (key: string) => widths.current.get(key) ?? (key.startsWith("sep") ? 7 : 32);
    const all = ks.reduce((s, key) => s + w(key), 0) + gap * (ks.length - 1);
    let n = ks.length;
    if (all > room) {
      const moreEl = bar.querySelector<HTMLElement>("[data-rich-more]");
      const moreW = (moreEl ? span(moreEl) : 32) + gap;
      let used = 0;
      n = 0;
      while (n < ks.length) {
        const next = used + (n ? gap : 0) + w(ks[n]);
        if (next > room - moreW) break;
        used = next;
        n++;
      }
    }
    if (n !== fitRef.current) setFit(n);
  }, [sig, paused]);

  useLayoutEffect(measure);
  useEffect(() => {
    const holder = barRef.current?.parentElement;
    if (!holder || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(holder);
    return () => ro.disconnect();
  }, [measure]);

  // everything fits again: nothing to show under More
  useEffect(() => {
    if (paused || fit >= keys.length) setMore(false);
  }, [fit, keys.length, paused]);

  // the menu opens down, unless the bar is near the window's foot (a note full screen); a press elsewhere, or Esc, closes it
  useLayoutEffect(() => {
    if (!more) return;
    const r = barRef.current?.getBoundingClientRect();
    const menu = barRef.current?.querySelector(".rich-more-menu");
    // A section may clip its neighbours, including at very small grid zooms.
    const section = barRef.current?.closest(".section-body")?.getBoundingClientRect();
    const room = Math.min(window.innerHeight - floorInsets().bottom, section?.bottom ?? Infinity);
    setMoreUp(!!r && !!menu && room - r.bottom < menu.getBoundingClientRect().height + 8 && r.top > room - r.bottom);
    const away = (e: PointerEvent) => {
      // The number, colour and style pickers are portals outside the toolbar.
      if ((e.target as Element).closest(".fmt-pop, .rich-kinds, .rich-emoji")) return;
      if (!barRef.current?.contains(e.target as Node)) setMore(false);
    };
    const key = (e: KeyboardEvent) => {
      const bar = barRef.current;
      if (e.key !== "Escape" || !bar || bar.querySelector('[aria-expanded="true"]:not([data-rich-more])')) return;
      e.stopPropagation();
      if (bar.contains(document.activeElement)) bar.querySelector<HTMLButtonElement>("[data-rich-more]")?.focus();
      setMore(false);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [more, fit]);

  return { barRef, fit, more, setMore, moreUp };
}
