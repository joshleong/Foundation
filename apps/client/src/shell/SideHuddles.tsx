/**
 * Huddles, at the head of All Grids (2026-12-22, Josh: "Let's put the huddles in the grids on the first panel on the
 * top left, to indicate that's where we collaborate"): the calls going on now in any grid this person can see, then
 * the open grid's other Huddle cards, where people can meet. Pressing one goes to it; nobody joins a call from here.
 *
 * What is live elsewhere is the server's to say, for this person (GET /api/grids/active: a private meeting only to
 * those invited). The open grid's cards are read from the grid itself. A server that keeps no such list, and
 * Foundation Beta's, show no group.
 */

import { useMemo, useSyncExternalStore } from "react";
import { FLOWFORM } from "../backend/line";
import { useCapabilities } from "../lib/capabilities";
import { huddlePlaces, type HuddleCard, type HuddlePlace } from "../lib/huddlePlaces";
import { flipKind, useFoldedKinds } from "../lib/gridOrder";
import { goToPlace, plainPress } from "../lib/goPlace";
import { addPanel, getState, requestSnap, subscribe } from "../state/store";
import { useActiveGrids } from "../today/ActiveGrids";
import { placeHref } from "../today/noticesLogic";
import { ChevronGlyph } from "./SpaceGlyph";
import { CameraGlyph, PlusGlyph } from "./glyphs";

/** the open grid's Huddle cards; a new list only when one comes, goes, is renamed or someone joins or leaves */
function useHuddleCards(board: string | null): HuddleCard[] {
  const key = useSyncExternalStore(subscribe, () => {
    if (!board) return "[]";
    const cards: HuddleCard[] = [];
    for (const p of Object.values(getState().panels)) if (p.panel === "huddle" && !p.transcriptOf) cards.push({ id: p.id, name: p.name, people: p.huddle?.people ?? [] });
    return JSON.stringify(cards);
  });
  return useMemo(() => JSON.parse(key) as HuddleCard[], [key]);
}

/** put a Huddle card on the open grid, in the section in use, and look at it. It calls nobody */
function addHuddle() {
  const st = getState();
  const section = (st.activeSectionId && st.sections[st.activeSectionId] ? st.activeSectionId : null) ?? Object.keys(st.sections)[0];
  if (section) requestSnap({ kind: "object", id: addPanel(section, { panel: "huddle", name: "Huddle" }).id });
}

/** `board`: the grid on screen, or null when none is (Today, ChatForm); `canWrite`: a Huddle can be put on it */
export function SideHuddles({ board, canWrite }: { board: string | null; canWrite: boolean }) {
  const caps = useCapabilities();
  const offered = !FLOWFORM && caps.loaded && (caps.grids === "all" || !!caps.activeGrids);
  const live = useActiveGrids(offered);
  const cards = useHuddleCards(offered ? board : null);
  if (!offered || (live === "unavailable" && !cards.length)) return null;
  return <HuddleGroup places={huddlePlaces(Array.isArray(live) ? live : [], cards, board)} here={board} onAdd={board && canWrite ? addHuddle : undefined} />;
}

export function HuddleGroup({ places, here, onAdd }: { places: HuddlePlace[]; here?: string | null; onAdd?: () => void }) {
  const folded = useFoldedKinds().includes("huddles");
  const live = places.filter((p) => p.live).length;
  return (
    <div className="grid-kind side-huddles" role="group" aria-label="Huddles" data-side-huddles>
      <button type="button" className="grid-kind-head" aria-expanded={!folded} aria-label={folded ? "Unfold Huddles" : "Fold Huddles"} data-tip={`Huddles · press to ${folded ? "unfold" : "fold"}`} onClick={() => flipKind("huddles")}>
        <span className={`grid-caret${folded ? "" : " is-open"}`} aria-hidden>
          <ChevronGlyph />
        </span>
        <CameraGlyph size={14} />
        <span className="grid-kind-name">Huddles</span>
        {live > 0 && <span className="pane-when side-huddles-live">{live} live</span>}
      </button>
      {!folded && places.map((p) => (
        <a
          key={`${p.board}/${p.portal}`}
          className={`pane-row side-huddle${p.live ? " is-live" : ""}`}
          href={placeHref(p.board, p.portal)}
          onClick={(e) => {
            if (!plainPress(e)) return;
            e.preventDefault();
            goToPlace(p.board, p.portal);
          }}
          data-tip={p.live ? `${p.name} · ${p.who}` : `${p.name} · nobody in it now`}
          data-side-huddle={p.portal}
        >
          <span className="pane-glyph" aria-hidden>
            <span className={`f-dot${p.live ? " is-ok is-live" : ""}`} />
          </span>
          <span className="pane-label">{p.name}</span>
          <span className="pane-when">{p.live ? p.who : p.board === here ? "On this grid" : ""}</span>
        </a>
      ))}
      {!folded && !places.length && (onAdd ? (
        <button type="button" className="pane-row side-huddle is-add" onClick={onAdd} data-side-huddle-add>
          <span className="pane-glyph" aria-hidden>
            <PlusGlyph />
          </span>
          <span className="pane-label">Add a Huddle to this grid</span>
        </button>
      ) : (
        <p className="side-huddles-none">Nobody is in a Huddle right now.</p>
      ))}
    </div>
  );
}
