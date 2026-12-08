/**
 * A sheet leaves the way it arrived (2026-12-07, Josh: "avoid any overlapping or visual issues in the transition").
 *
 * The side menu has its own way out (SidePane.tsx, a spring). The panes on the right and the session column are
 * taken off the page the moment they close, which at a desk is how they have always gone. On a phone, where a pane
 * is a sheet over the place (state/ui.ts isSheets), that reads as a jump. So the moment before a sheet closes, what
 * it was showing is kept as a still (a copy of its own element, in its own place) and that still slides and fades
 * out, on transform and opacity only, by the same curve and time it came in with (phone.css, sheet-out-*).
 *
 * The still is a picture, not the pane: it takes no pointer, holds no live page (a frame in it is left empty, a
 * canvas is painted once from the one it copies) and is gone when its animation ends. When another sheet takes the
 * closing one's place there is no still: one leaves before the other arrives. Nothing here runs on a wide floor.
 */

import { isSheets, onUiChange, sheetOpen, type UiState } from "../state/ui";

const STAY = 400;

const right = (u: UiState) => u.search || u.agents || u.agentInfo || u.detail || !!u.tool;
const session = (u: UiState) => !!u.session && !u.inChat && !u.presenting;

function still(el: HTMLElement) {
  const ghost = el.cloneNode(true) as HTMLElement;
  // a live page is not loaded a second time for a picture of it
  for (const f of ghost.querySelectorAll("iframe, video, audio, object, embed")) f.replaceWith(Object.assign(document.createElement("div"), { className: (f as HTMLElement).className }));
  const from = el.querySelectorAll("canvas");
  ghost.querySelectorAll("canvas").forEach((c, i) => {
    try {
      c.getContext("2d")?.drawImage(from[i], 0, 0);
    } catch { /* a canvas that can't be read stays blank for the moment it is leaving */ }
  });
  // where each list had been scrolled to
  const lists = el.querySelectorAll<HTMLElement>("*");
  const tops: Array<[number, number]> = [];
  lists.forEach((n, i) => {
    if (n.scrollTop) tops.push([i, n.scrollTop]);
  });
  ghost.classList.add("sheet-ghost");
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");
  for (const n of ghost.querySelectorAll("[id]")) n.removeAttribute("id");
  el.parentElement?.appendChild(ghost);
  if (tops.length) {
    const copy = ghost.querySelectorAll<HTMLElement>("*");
    for (const [i, top] of tops) if (copy[i]) copy[i].scrollTop = top;
  }
  const gone = () => ghost.remove();
  ghost.addEventListener("animationend", (e) => e.target === ghost && gone());
  window.setTimeout(gone, STAY);
}

/** once, for the shell: before a sheet on the right or the session column closes, leave its still behind */
export function installSheetExit(): () => void {
  return onUiChange((before, now) => {
    if (!isSheets(before) || !isSheets(now) || sheetOpen(now)) return;
    if (typeof document === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const sel = right(before) && !right(now) ? ".floor-pane:is(.search-pane, .agents-pane, .tool-pane)" : session(before) && !session(now) ? ".floor-pane.session" : null;
    if (!sel) return;
    for (const el of document.querySelectorAll<HTMLElement>(`${sel}:not(.sheet-ghost)`)) still(el);
  });
}
