import { ROLES, type CouncilRole } from "@foundation/protocol";
import { useSyncExternalStore } from "react";
import { AgentIcon } from "../characters/AgentIcon";
import { councilHome, councilPlaces } from "../characters/councilPlaces";
import { selectSharedMember } from "../lib/openSharedMember";
import { useCouncilNotice, usePosted } from "../lib/posted";
import { getState, subscribe } from "../state/store";
import { AgentServers } from "./SharedAgentForm";

type Member = { id: string; name: string; role: CouncilRole };
type Group = { id: string; name: string; seats: Member[] };

export function SharedCouncilView({ groups, notice, onPick }: { groups: Group[]; notice?: string; onPick?: (place: string, seat: string) => void }) {
  return (
    <div className="council-talk-log" data-shared-council>
      {groups.length === 0 && <p className="council-talk-empty" role="status">{notice ?? "No agents on this grid yet."}</p>}
      {groups.map(({ id, name, seats }) => (
        <section key={id} data-shared-place={id}>
          <h3 className="council-talk-title">{name}</h3>
          <div className="council-talk-seats">
            {seats.map((s) => (
              <button key={s.id} type="button" className="council-talk-seat" data-tip={`About ${s.name}`} onClick={() => onPick?.(id, s.id)}>
                <AgentIcon name={s.name} size={34} />
                <b>{s.name}</b>
                <span>{ROLES[s.role]?.label ?? ROLES.builder.label}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
      <div className="shared-council-note">
        <p className="add-note">Membership stays with the Grid. In a Huddle, invited members answer through the local model on your desktop.</p>
        <p className="add-note">For Claude Code, switch to This computer.</p>
        <AgentServers />
      </div>
    </div>
  );
}

const sectionsOf = () => getState().allSections;

export function SharedCouncil() {
  const posted = usePosted();
  const notice = useCouncilNotice();
  const sections = useSyncExternalStore(subscribe, sectionsOf);
  const groups = councilPlaces({ kind: "board" }, sections).flatMap((place) => {
    if (!posted[place]?.length) return [];
    return [{
      id: place,
      name: councilHome(place, sections),
      seats: posted[place].map((s) => ({ id: s.id ?? s.key, name: s.alias ?? s.name, role: s.role ?? "builder" })),
    }];
  });
  return <SharedCouncilView groups={groups} notice={notice} onPick={selectSharedMember} />;
}
