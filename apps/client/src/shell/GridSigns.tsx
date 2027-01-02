/**
 * What a grid's row in the side menu says about it (2026-12-27, Josh: "more icons per grid to indicate alive status, who
 * was in there recently who owns it and on what server as well"), in the same place on every row:
 *
 *   ● on its mark   someone, or an agent, is on it now
 *   faces           in colour, who is here (HereStack); in plain ink, who was, and how long ago
 *   a ringed face   whose it is
 *   a server        where it lives
 *
 * Colour is for who is here now, so a glance down the list finds the busy grids. As the menu narrows the server goes
 * first, then the time, the owner, and last who was here: the dot and the people on it stay (spaces.css "a grid's signs").
 * What isn't known is left out: a grid with no owner on record shows none.
 */
import type { ReactNode } from "react";
import type { GridVisit, WhereBoard } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { ago as agoWords } from "../components/SlackMark";
import { SERVER } from "../lib/api";
import type { BoardRow } from "../lib/grids";
import { hereLine, useWhereabouts } from "../lib/whereabouts";
import { currentKind, currentName } from "../server/known";
import type { ServerKind } from "../server/model";
import { ServerGlyph } from "../server/ServerMap";
import { HereStack } from "./HereStack";
import { initials } from "./Presence";

/** `all`, here and below: who is where to draw instead of the live list (#/design, which has no server) */
export function AliveGlyph({ boardId, all: given, children }: { boardId: string; all?: Record<string, WhereBoard>; children: ReactNode }) {
  const live = useWhereabouts();
  const here = (given ?? live)[boardId];
  // agents alone keep a grid alive too, in their own colour
  const alive = here?.people.length ? "people" : here?.agents.length ? "agents" : undefined;
  return (
    <span className="pane-glyph" data-alive={alive} data-tip={alive && hereLine(here!.people, here!.agents)} aria-hidden>
      {children}
    </span>
  );
}

const SHOWN = 2;
/** "2h", "3d": the time beside the faces */
function short(at: number, now: number) {
  const m = Math.max(1, Math.round((now - at) / 60_000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}
/** "You 2 h ago · Kai 6 Nov" */
export function latelyLine(visits: GridVisit[], me: string | undefined, now = Date.now()): string {
  return `Was here: ${visits.map((v) => `${v.id === me ? "you" : v.name} ${agoWords(v.at, now)}`).join(" · ")}`;
}

function Lately({ visits, me }: { visits: GridVisit[]; me?: string }) {
  const line = latelyLine(visits, me);
  return (
    <span className="grid-lately" data-tip={line} aria-label={line} role="img" data-grid-lately={visits.length}>
      <span className="grid-lately-when" aria-hidden>{short(visits[0].at, Date.now())}</span>
      <span className="grid-lately-faces" aria-hidden>
        {visits.slice(0, SHOWN).map((v) => (
          <span key={v.id} className="here-face is-past">{initials(v.name)}</span>
        ))}
      </span>
    </span>
  );
}

export function GridSigns({ grid, me, visits, all, server }: { grid: Pick<BoardRow, "id" | "name" | "owner">; me?: string; visits?: GridVisit[]; all?: Record<string, WhereBoard>; server?: { name: string; kind: ServerKind } }) {
  const live = useWhereabouts();
  const now = (all ?? live)[grid.id];
  if (FLOWFORM) return <HereStack boardId={grid.id} me={me} all={all} />;
  // someone else on it, or an agent: they are what matters. Else who was, leaving out whoever still is (you)
  const others = !!now && (now.agents.length > 0 || now.people.some((p) => p.id !== me));
  const past = others ? [] : (visits ?? []).filter((v) => !now?.people.some((p) => p.id === v.id));
  // the server the pill at the menu's foot names (server/ServerSwitch.tsx)
  const url = SERVER || window.location.origin;
  const at = server ?? { name: currentName(url), kind: currentKind(url) };
  return (
    <span className="grid-signs">
      {others ? <HereStack boardId={grid.id} me={me} all={all} /> : past.length > 0 && <Lately visits={past} me={me} />}
      <span className="grid-owner">
        {grid.owner && (
          <span className="here-face is-owner" role="img" data-grid-owner={grid.owner.id} data-tip={grid.owner.id === me ? "Yours" : `${grid.owner.name}'s grid`} aria-label={grid.owner.id === me ? "Yours" : `${grid.owner.name}'s grid`}>
            {initials(grid.owner.name)}
          </span>
        )}
      </span>
      <span className="grid-server" role="img" data-grid-server={at.kind} data-tip={`On ${at.name}`} aria-label={`On ${at.name}`}>
        <ServerGlyph kind={at.kind} size={14} />
      </span>
    </span>
  );
}
