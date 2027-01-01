/**
 * Where a session's agent is in the city (2026-12-31, Josh: "a subtab representing where that agent is in the city"): its
 * town live at that desk, the roof off, what it is doing there, and the others on its floor. Beside the grid in the
 * session column and in T3's pane. It looks and goes; nothing here is written.
 */
import { CODE_TOOL_NAME, deskWords, type CodeSession } from "@foundation/protocol";
import { hasGridAgents } from "../lib/capabilities";
import { toggleFullscreen } from "../lib/cardUse";
import { CodeRow } from "../shell/CodeSessions";
import { getState, requestSnap } from "../state/store";
import { useUi } from "../state/ui";
import { foundSessionTowns } from "./found";
import { goInto, useAgentPlace, type AgentPlace } from "./sessions";
import { TownWithin } from "./town/TownView";
import "./city.css";

/** how many of a list show at once */
const FEW = 12;

export function AgentPlaceView({ s, others, onPick }: { s: CodeSession; others?: { title: string; sessions: CodeSession[] }; onPick: (s: CodeSession) => void }) {
  const at = useAgentPlace(s);
  const may = useUi().role !== "viewer" && hasGridAgents();
  return <AgentPlacePage s={s} at={at} others={others} onPick={onPick} onFound={may ? () => void foundSessionTowns() : undefined} />;
}
/** the view itself, from where they are (also on #/design, with made-up sessions) */
export function AgentPlacePage({ s, at, others, onPick, onFound }: { s: CodeSession; at: AgentPlace | null; others?: { title: string; sessions: CodeSession[] }; onPick: (s: CodeSession) => void; onFound?: () => void }) {
  const card = at?.onGrid ? at.town.id : null;
  const town = (card && getState().panels[card]?.name) || "a city of your own";
  const list = others ?? { title: "On the same floor", sessions: at?.mates.flatMap((z) => z.session ?? []) ?? [] };
  return (
    <section className="agent-place" aria-label="In the city" data-agent-place={at ? (at.onGrid ? "grid" : "own") : "none"}>
      <header>
        <h3>{at ? at.building.name : s.project || "No folder"}</h3>
        <p className="city-dim">{at ? `${deskWords(at)}. In ${town}.` : "Looking for its building…"}</p>
      </header>
      {at && (
        <div className="agent-place-town">
          <TownWithin
            key={at.town.id}
            city={at.town}
            name={town}
            ways={[]}
            agent={at.citizen.id}
            onAgent={(id) => {
              const z = at.town.citizens.find((c) => c.id === id)?.session;
              if (z) onPick(z);
            }}
          />
        </div>
      )}
      {at && (
        <div className="csr-do">
          {card ? (
            <>
              <button type="button" className="f-pill" onClick={() => requestSnap({ kind: "object", id: card })}>
                Show on the grid
              </button>
              <button
                type="button"
                className="f-pill"
                onClick={() => {
                  goInto(card, at.building.id, at.citizen.id);
                  void toggleFullscreen(card);
                }}
              >
                Go in
              </button>
            </>
          ) : (
            onFound && (
              <button type="button" className="f-pill" data-tip="Adds a city and a suburb to this grid. Everyone who opens it sees their own sessions in them" onClick={onFound}>
                Put the city on this grid
              </button>
            )
          )}
        </div>
      )}
      {list.sessions.length > 0 && (
        <>
          <h4>{list.title}</h4>
          <ul className="ss-list is-flat">
            {list.sessions.slice(0, FEW).map((x) => (
              <CodeRow key={`${x.tool}/${x.id}`} s={x} onOpen={onPick} />
            ))}
          </ul>
        </>
      )}
      {at && !list.sessions.length && <p className="city-dim">{CODE_TOOL_NAME[s.tool]} has this floor to itself.</p>}
    </section>
  );
}
