/**
 * A section's council, at rest on its header: the council's mark and how many agents belong to the
 * section (and how many of them are at work). A press brings the council up on top of the section.
 *
 * On the section's ribbon it is the council itself, small (2026-12-27, Josh: "that expansion actually brings up the
 * agent council"): its agents' faces, who is at work, and the same press.
 */

import { useRef } from "react";
import { toggleCouncil, useCouncilOpen } from "../lib/councilOpen";
import { useSectionCrew } from "../lib/crewWatch";
import { usePosted } from "../lib/posted";
import { AgentIcon } from "./AgentIcon";
import { CouncilGlyph } from "./CouncilGlyph";

function useSectionCouncil(sectionId: string, sectionName: string) {
  const crew = useSectionCrew(sectionId);
  const posted = usePosted()[sectionId] ?? [];
  const open = useCouncilOpen();
  const on = open?.kind === "section" && open.id === sectionId;
  const working = crew.filter((p) => p.crew.status === "working").length;
  // assigned agents, and anyone at work here who isn't one of them
  const keys = new Set(posted.map((p) => p.key));
  const passing = crew.filter((p) => !keys.has(p.crew.via ?? "claude"));
  const n = posted.length + passing.length;
  const tip = working ? `${working} of ${sectionName}'s agents at work · press for its council` : n ? `${n} agent${n === 1 ? "" : "s"} on ${sectionName}'s council · press to talk to them` : `Council of ${sectionName}: add agents and talk to them`;
  return { names: [...posted.map((p) => p.alias ?? p.name), ...passing.map((p) => p.user.name)], on, working, n, tip };
}

export function SectionCouncilChip({ sectionId, sectionName }: { sectionId: string; sectionName: string }) {
  const { on, working, n, tip } = useSectionCouncil(sectionId, sectionName);
  return (
    <button type="button" className={`sec-agents-chip sec-council${working ? " is-working" : ""}${on ? " is-on" : ""}`} data-tip={tip} aria-label={tip} aria-pressed={on} data-sec-agents={working} data-sec-council={n} onClick={() => toggleCouncil({ kind: "section", id: sectionId })}>
      {working ? <span className="f-dot is-agent is-live" /> : <CouncilGlyph size={13} />}
      {working ? `${working} at work` : n ? `${n} ${n === 1 ? "agent" : "agents"}` : "Council"}
    </button>
  );
}

const FACES = 3;
/** the tile as drawn (also on #/design, which has no council) */
export function SectionCouncilView({ names, working, on, tip, onPress }: { names: string[]; working: number; on: boolean; tip: string; onPress?: () => void }) {
  const n = names.length;
  return (
    <button type="button" className={`sec-agents-chip sec-council sec-tile${working ? " is-working" : ""}${on ? " is-on" : ""}`} data-tip={tip} aria-label={tip} aria-pressed={on} data-sec-agents={working} data-sec-council={n} onClick={onPress}>
      <span className="sec-tile-art">
        {n ? (
          <span className="sec-tile-faces">
            {names.slice(0, FACES).map((name, i) => <AgentIcon key={i} name={name} size={32} width={96} />)}
            {n > FACES && <i>+{n - FACES}</i>}
          </span>
        ) : (
          <CouncilGlyph size={34} />
        )}
      </span>
      <span className="sec-tile-mark"><CouncilGlyph size={18} /></span>
      <span className="sec-tile-words">
        <b>Council</b>
        <small>
          {!!working && <span className="f-dot is-agent is-live" />}
          {working ? `${working} at work` : n ? `${n} ${n === 1 ? "agent" : "agents"}` : "Add agents"}
        </small>
      </span>
    </button>
  );
}

/** `live`: the ribbon is out. The faces are asked for once it has been, and stay */
export function SectionCouncilTile({ sectionId, sectionName, live }: { sectionId: string; sectionName: string; live: boolean }) {
  const { names, on, working, tip } = useSectionCouncil(sectionId, sectionName);
  const seen = useRef(live);
  if (live) seen.current = true;
  return <SectionCouncilView names={seen.current ? names : []} working={working} on={on} tip={tip} onPress={() => toggleCouncil({ kind: "section", id: sectionId })} />;
}
