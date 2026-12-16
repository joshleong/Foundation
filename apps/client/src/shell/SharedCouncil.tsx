import { ROLES, GRID_PLACE, type CouncilRole } from "@foundation/protocol";
import { useSyncExternalStore } from "react";
import { AgentIcon } from "../characters/AgentIcon";
import { openCouncil, selectSeat } from "../lib/councilOpen";
import { usePosted } from "../lib/posted";
import { getState, requestSnap, subscribe } from "../state/store";
import { setUi } from "../state/ui";
import { AgentServers, LOCAL_CLAUDE } from "./SharedAgentForm";

type Member = { id: string; name: string; role: CouncilRole };
type Group = { id: string; name: string; seats: Member[] };

export function SharedCouncilView({ groups, onPick }: { groups: Group[]; onPick?: (place: string, seat: string) => void }) {
  return (
    <div className="council-talk-log" data-shared-council>
      {groups.length === 0 && <p className="council-talk-empty">No agents on this grid yet.</p>}
      {groups.map(({ id, name, seats }) => (
        <section key={id} data-shared-place={id}>
          <h3 className="council-talk-title">{name}</h3>
          <div className="council-talk-seats">
            {seats.map((s) => (
              <button key={s.id} type="button" className="council-talk-seat" data-tip={`About ${s.name}`} onClick={() => onPick?.(id, s.id)}>
                <AgentIcon name={s.name} />
                <span>{s.name} · {ROLES[s.role]?.label ?? ROLES.builder.label}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
      <p className="add-note">Invite a member from a Grid Huddle to use the local Council model. This server shares the roster. {LOCAL_CLAUDE}</p>
      <div><AgentServers /></div>
    </div>
  );
}

const sectionsOf = () => getState().allSections;

export function SharedCouncil() {
  const posted = usePosted();
  const sections = useSyncExternalStore(subscribe, sectionsOf);
  const groups = [GRID_PLACE, ...Object.keys(sections)].flatMap((place) => {
    if (!posted[place]?.length) return [];
    return [{
      id: place,
      name: place === GRID_PLACE ? "Whole grid" : sections[place].name,
      seats: posted[place].map((s) => ({ id: s.id ?? s.key, name: s.alias ?? s.name, role: s.role ?? "builder" })),
    }];
  });
  return (
    <SharedCouncilView groups={groups} onPick={(place, id) => {
      if (place !== GRID_PLACE) requestSnap({ kind: "section", id: place });
      openCouncil(place === GRID_PLACE ? { kind: "board" } : { kind: "section", id: place });
      selectSeat(`${place}:${id}`, true);
      setUi({ agentInfo: true });
    }} />
  );
}
