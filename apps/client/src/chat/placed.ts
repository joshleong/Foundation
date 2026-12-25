/**
 * A popover that lives on the page, held to the button it came from: under it, or over it when there is no room below,
 * inside the conversation's own column (the thread, or the channel with its composer), following as things scroll. In
 * the message itself the timeline's scroll would clip it and the composer would cover it.
 *
 * Its place is written on the element itself, with `data-placed` once it has one: the stylesheet hides it until then.
 */

import { useEffect, useLayoutEffect, useState, type RefObject } from "react";

const GAP = 6; // between it and the button that opened it
const EDGE = 8; // kept from the column's edges

export function usePlaced(box: RefObject<HTMLElement | null>, anchor?: HTMLElement | null): boolean {
  const [placed, setPlaced] = useState(false);
  useLayoutEffect(() => {
    if (!anchor) return;
    const place = () => {
      const el = box.current;
      if (!el || !anchor.isConnected) return;
      const a = anchor.getBoundingClientRect();
      // the conversation's own column (a thread, or the channel with its composer), not the channel list beside it
      const f = (anchor.closest(".chat-thread, .chat-main, .chatform") ?? document.documentElement).getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const lo = f.top + EDGE;
      const hi = f.bottom - EDGE;
      let top = a.bottom + GAP;
      if (top + h > hi) top = a.top - GAP - h >= lo ? a.top - GAP - h : hi - h;
      top = Math.max(lo, top);
      // its right edge on the button's, or its left edge when the button sits near the column's left
      const want = a.right - w >= f.left + EDGE ? a.right - w : a.left;
      const left = Math.max(f.left + EDGE, Math.min(want, f.right - EDGE - w));
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
      el.dataset.placed = "";
      setPlaced(true);
    };
    place();
    let raf = 0;
    const soon = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(place);
    };
    window.addEventListener("scroll", soon, true);
    window.addEventListener("resize", soon);
    const ro = new ResizeObserver(soon);
    if (box.current) ro.observe(box.current);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", soon, true);
      window.removeEventListener("resize", soon);
      ro.disconnect();
    };
  }, [anchor, box]);
  return placed;
}

/** put away by Esc ("key") or a press outside it ("away"); the button that opened it toggles it itself */
export function useAway(box: RefObject<HTMLElement | null>, onClose: (how: "key" | "away") => void, anchor?: HTMLElement | null, onEscape?: () => boolean) {
  useEffect(() => {
    const off = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !anchor?.contains(t)) onClose("away");
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      // something open inside it goes first
      if (!onEscape?.()) onClose("key");
    };
    window.addEventListener("pointerdown", off, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", off, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [box, onClose, anchor, onEscape]);
}
