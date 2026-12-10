/**
 * The way back from anything that takes over the screen (2026-12-09, Josh: "it was very difficult to get back to the
 * grid, the preview took over the screen"). Every overlay over the grid (a picture full, a cell's picture, the neuron
 * view and the place picker inside it, a table as a sheet, a note full size) keeps one rule: it says how to leave, it
 * leaves on Esc, and it puts the person back exactly where they were, the keyboard included.
 *
 * - On open the keyboard goes to the overlay's Back (when it has one), so Enter or Space also leaves.
 * - Esc, heard first (capture) so nothing under the overlay also takes it, leaves the topmost overlay only: one
 *   opened inside another (the neuron view's place picker) goes first, and the next Esc leaves the one under it.
 * - A line being typed is let go of first, as everywhere: the first Esc ends the typing, the next one leaves.
 * - A region that reads Esc for itself first (a sheet's selection shrinks before the sheet closes) is marked
 *   `data-own-esc` and left to do so.
 * - On close the keyboard goes back to what held it before the overlay opened, if that is still on the page and the
 *   overlay's own close did not put it somewhere on purpose.
 */

import { useEffect, useRef, type RefObject } from "react";

const editable = (t: HTMLElement) => t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);

/** the overlays open now, the last opened on top; one key listener serves them all */
const open: Array<{ current: () => void }> = [];

function onKey(e: KeyboardEvent) {
  const top = open[open.length - 1];
  if (!top || e.key !== "Escape" || e.defaultPrevented) return;
  const t = e.target instanceof HTMLElement ? e.target : null;
  if (t?.closest("[data-own-esc]")) return;
  if (t && editable(t)) {
    t.blur();
    return;
  }
  e.preventDefault();
  e.stopImmediatePropagation();
  top.current();
}

export function useWayBack(close: () => void, back?: RefObject<HTMLElement | null>) {
  // the latest close, without re-arming (or forgetting what held the keyboard) on every render
  const latest = useRef(close);
  latest.current = close;

  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    const root = back?.current?.closest<HTMLElement>('[role="dialog"]') ?? null;
    back?.current?.focus({ preventScroll: true });
    if (!open.length) addEventListener("keydown", onKey, true);
    open.push(latest);
    return () => {
      open.splice(open.lastIndexOf(latest), 1);
      if (!open.length) removeEventListener("keydown", onKey, true);
      // only when nothing else took it on the way out (a table's preview hands it to its own sheet)
      const now = document.activeElement;
      const loose = !now || now === document.body || !now.isConnected || !!root?.contains(now);
      if (loose && before?.isConnected) before.focus({ preventScroll: true });
    };
    // armed once per opening: `back` is a ref, read when it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
