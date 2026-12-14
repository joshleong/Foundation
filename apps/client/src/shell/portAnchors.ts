/**
 * Where a card's face asks its bays to sit (2026-12-13, Josh, of a hosted machine's card: "has a random input on the
 * left side"; design/flow.md: "a bay sits beside what it feeds or comes from … the bay and the row share one centre
 * line"). A row on a card's face marks itself with `data-port-anchor="<port id>"`; usePortAnchors measures each such
 * row's centre from the card's top, in the card's own pixels (so zoom and a section's fit change nothing), and
 * portLayout puts that port's bay there. A port with no row stacks down its edge from the top as before.
 *
 * One small store, read by portLayout (the pills and the wires' ends), so the bay and its wire never disagree.
 */

import { useLayoutEffect, type RefObject } from "react";

type Anchors = Record<string, number>;
const byCard = new Map<string, Anchors>();
const subs = new Set<() => void>();
let version = 0;

/** the rows' centres a card's face asked for, by port id (undefined when it asked for none) */
export function anchorsOf(panelId: string): Anchors | undefined {
  return byCard.get(panelId);
}

export function subscribeAnchors(fn: () => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}

/** a number that changes whenever any card's anchors do (for a memo's key) */
export const anchorsVersion = () => version;

export function setAnchors(panelId: string, next: Anchors | undefined) {
  const was = byCard.get(panelId);
  const same = was === next || (was && next && Object.keys(was).length === Object.keys(next).length && Object.entries(next).every(([k, v]) => Math.abs((was[k] ?? -1e9) - v) < 1));
  if (same) return;
  if (next && Object.keys(next).length) byCard.set(panelId, next);
  else byCard.delete(panelId);
  version++;
  for (const fn of subs) fn();
}

/** measure every `[data-port-anchor]` row inside `host`, relative to its card (`.frame-card`) */
export function measureAnchors(host: HTMLElement): Anchors | undefined {
  const card = host.closest<HTMLElement>(".frame-card");
  if (!card || !card.offsetHeight) return undefined;
  const c = card.getBoundingClientRect();
  const k = c.height / card.offsetHeight || 1;
  const out: Anchors = {};
  for (const row of host.querySelectorAll<HTMLElement>("[data-port-anchor]")) {
    const id = row.dataset.portAnchor;
    if (!id || !row.offsetParent) continue;
    const r = row.getBoundingClientRect();
    out[id] = (r.top + r.height / 2 - c.top) / k;
  }
  return out;
}

/**
 * Keep a card's anchors while `host` is mounted: measured after each render that changes `key`, and whenever the card
 * or the rows change size. Gone with the face that asked for them.
 */
export function usePortAnchors(panelId: string, host: RefObject<HTMLElement | null>, key: string) {
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const measure = () => setAnchors(panelId, measureAnchors(el));
    measure();
    const card = el.closest<HTMLElement>(".frame-card");
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (card) ro.observe(card);
    // the card grows in on its first frames (ObjectFrame's spring): measure once more when it has settled
    const t = setTimeout(measure, 400);
    return () => {
      ro.disconnect();
      clearTimeout(t);
    };
  }, [panelId, host, key]);
  useLayoutEffect(() => () => setAnchors(panelId, undefined), [panelId]);
}
