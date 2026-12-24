/**
 * A section while a build is watched (docs/timeline.md "Watching a build"): the cards that were not yet, or no longer,
 * as they are now, drawn from the history. A card that is already as it is now is the live card itself, shown by
 * `paintBuild` below; so a chart, a node or an app looks the way it does on the grid, not like its mark. Cards stand
 * where they stand now, so nothing jumps about as the section fills.
 *
 * It draws again only when a change touches this section, however long the build is.
 */

import { boardMaps, type ObjectDoc } from "@foundation/protocol";
import { drawing, notesThen, OldCards } from "../panels/ReplayView";
import { getState, sectionFlow, SECTION_HEADER } from "../state/store";
import { stateAt, type CardState } from "./build";
import { getWatch, useBuildKey, type Watch } from "./watch";

/** the live card is the one to show at k: it stands in the section it stands in now, as it is now (or it fills it) */
function settled(w: Watch, id: string, k: number, live: { section: string; host: boolean } | undefined): boolean {
  if (k >= w.read!.script.n) return true;
  const s = stateAt(w.read!.script.cards.get(id), k);
  return !!s && !!live && s.section === live.section && (s.same || live.host);
}

function liveOf(id: string): { section: string; host: boolean } | undefined {
  const st = getState();
  const o = st.tables[id] ?? st.maps[id] ?? st.notes[id] ?? st.media[id] ?? st.panels[id];
  if (!o) return undefined;
  const host = (st.allSections[o.sectionId] ?? st.sections[o.sectionId])?.host === id;
  return { section: o.sectionId, host };
}

/** what is drawn of the live grid now: looked up when the grid may have drawn something new, not at each change */
let drawn: Array<{ el: Element; kind: "section" | "card" | "wire" | "edge" | "note"; id: string; to?: string }> = [];
function findDrawn() {
  drawn = [];
  for (const el of document.querySelectorAll<HTMLElement>(".section-card")) drawn.push({ el, kind: "section", id: el.dataset.sectionId ?? el.dataset.miniSectionId ?? "" });
  for (const el of document.querySelectorAll<HTMLElement>(".obj-slot[data-obj-id], .hosted-app[data-obj-id]")) drawn.push({ el, kind: "card", id: el.dataset.objId! });
  // a note standing beside a card (shell/MarginNotes.tsx) comes when it was written, after its card
  for (const el of document.querySelectorAll<HTMLElement>(".obj-slot .mn[data-margin-stand]")) drawn.push({ el, kind: "note", id: el.dataset.marginStand! });
  for (const el of document.querySelectorAll<SVGElement>("[data-wire]")) drawn.push({ el, kind: "wire", id: el.dataset.wire! });
  // a formula's or a map's wire is not a thing of its own: it is there with both its ends
  for (const el of document.querySelectorAll<SVGElement>(".wire-group[data-from][data-to]")) drawn.push({ el, kind: "edge", id: el.dataset.from!, to: el.dataset.to! });
}

/**
 * What of the live grid is there yet: one attribute on each card, section and wire (watch.css hides whatever has
 * none). By hand rather than through React, so a change costs no render of the grid it is drawn over.
 */
export function paintBuild(look = false) {
  const w = getWatch();
  if (!w?.read || !w.head || w.head.t === null) return;
  if (look || !drawn.length) findDrawn();
  const { script, player } = w.read;
  const k = player.indexAt(w.head.t);
  const cardIn = (id: string) => settled(w, id, k, liveOf(id));
  for (const { el, kind, id, to } of drawn) {
    const on =
      k >= script.n ||
      (kind === "section" ? !!stateAt(script.sections.get(id), k)?.there : kind === "wire" ? !!stateAt(script.wires.get(id), k)?.there : kind === "note" ? !!stateAt(script.cards.get(id), k)?.section : cardIn(id) && (kind === "card" || cardIn(to!)));
    if ((el.getAttribute("data-build") === "in") === on) continue;
    // a card that was already up, drawn from the past, is swapped for the live one where it stands: it doesn't come in again
    if (kind === "card") el.toggleAttribute("data-build-swap", on && wasUp(script.cards.get(id), k));
    on ? el.setAttribute("data-build", "in") : el.removeAttribute("data-build");
  }
}
const wasUp = (list: CardState[] | undefined, k: number) => {
  const now = stateAt(list, k);
  return !!now && stateAt(list, now.k - 1)?.section === now.section;
};
/** a build is no longer watched: the grid is its own again */
export function clearBuild() {
  drawn = [];
  document.querySelectorAll("[data-build]").forEach((el) => (el.removeAttribute("data-build"), el.removeAttribute("data-build-swap")));
}

export function BuildSection({ sectionId }: { sectionId: string }) {
  // the newest change up to now that touched this section
  const k = useBuildKey((w, _p, at) => lastTouch(w.read!.touched.get(sectionId)?.ks, at), -1);
  const w = getWatch();
  if (!w?.read || !w.head || w.head.t === null || k <= 0) return <div data-tl-past={sectionId} hidden />;
  const { read } = w;
  if (read.player.indexAt(w.head.t) >= read.script.n) return <div data-tl-past={sectionId} hidden />;
  const doc = read.player.docAt(w.head.t);
  const objects = boardMaps(doc).objects;
  const flow = sectionFlow(sectionId);
  // the notes on a card are drawn with it, live or from the past
  const about = notesThen(doc, [...objects.values()]).byNote;
  const here: ObjectDoc[] = [];
  const gone: ObjectDoc[] = [];
  for (const id of read.touched.get(sectionId)?.cards ?? []) {
    if (stateAt(read.script.cards.get(id), k)?.section !== sectionId || about.has(id) || settled(w, id, k, liveOf(id))) continue;
    const o = objects.get(id);
    if (o) (flow.pos.has(id) ? here : gone).push(o);
  }
  const past = gone.length ? drawing(doc, sectionId, sectionSize(sectionId)) : null;
  return (
    <div className="rp-rewind bw-section" data-tl-past={sectionId} data-build-k={k}>
      {!!here.length && <OldCards doc={doc} sectionId={sectionId} availW={flow.availW} layout={{ objects: here, flow }} entering />}
      {past && <OldCards doc={doc} sectionId={sectionId} availW={flow.availW} layout={{ ...past, objects: gone }} entering />}
    </div>
  );
}

function sectionSize(id: string) {
  const el = document.querySelector<HTMLElement>(`[data-section-id="${CSS.escape(id)}"]`);
  return { w: el?.offsetWidth ?? 800, h: (el?.offsetHeight ?? 800) - SECTION_HEADER };
}

function lastTouch(ks: number[] | undefined, k: number): number {
  if (!ks) return 0;
  let lo = 0;
  let hi = ks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ks[mid] <= k) lo = mid + 1;
    else hi = mid;
  }
  return ks[lo - 1] ?? 0;
}
