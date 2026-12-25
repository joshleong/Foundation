/**
 * Agents' pictures on their cursors (shell/CrewFace.tsx; 2026-12-23), every state in day and night, live and in a
 * replay. The faces are the starter characters the app ships, handed to the real cursor; there is no server here.
 */

import { useEffect, useState } from "react";
import { starterCharacters, type RosterCharacter } from "../characters/roster";
import { PastName } from "../panels/ReplayView";
import { CrewMark } from "../shell/Crew";
import "../panels/replay.css";
import "./crew-faces.css";

/** a starter character for each agent on the page; Vega wears none */
const WEARS: Record<string, string> = { Wren: "aoi", Kestrel: "mochi", Basalt: "quad", Tern: "sage", Merlin: "dot", "Bartholomew Longfellow": "hana" };

export function useDemoFaces(): Record<string, RosterCharacter | undefined> {
  const [all, setAll] = useState<RosterCharacter[]>([]);
  useEffect(() => {
    let live = true;
    void starterCharacters().then((s) => live && setAll(s));
    return () => {
      live = false;
    };
  }, []);
  return Object.fromEntries(Object.entries(WEARS).map(([agent, who]) => [agent, all.find((c) => c.name.toLowerCase() === who)]));
}

interface Shown {
  name: string;
  hue: number;
  doing: string;
  label: string;
  state?: string;
  lead?: string;
  said?: boolean;
  /** a second agent on the same card, where the grid stands it (Crew.tsx aimPoint) */
  beside?: Shown;
}

const STATES: Shown[] = [
  { label: "Working", name: "Wren", hue: 0, doing: "making table “Parts”" },
  { label: "A helper", name: "Kestrel", hue: 2, doing: "writing “Suppliers to call”", lead: "Wren" },
  { label: "Said aloud", name: "Tern", hue: 3, doing: "The hub bearing is the long lead: three weeks from either supplier.", said: true },
  { label: "Done", name: "Basalt", hue: 1, doing: "✓ done", state: "done" },
  { label: "Stopped", name: "Merlin", hue: 5, doing: "stopped", state: "stopped" },
  { label: "A problem", name: "Tern", hue: 3, doing: "hit a problem", state: "error" },
  { label: "A long name", name: "Bartholomew Longfellow", hue: 4, doing: "checking every supplier against the parts list and its totals", lead: "Kestrel" },
  { label: "No picture", name: "Vega", hue: 4, doing: "reading the grid" },
  { label: "Two on one card", name: "Wren", hue: 0, doing: "filling “Parts”", beside: { label: "", name: "Kestrel", hue: 2, doing: "checking the totals" } },
];

const PAST: Array<{ name: string; agent: boolean }> = [
  { name: "Wren", agent: true },
  { name: "Vega", agent: true },
  { name: "Ada Lovelace", agent: false },
];

function Cursor({ s, faces, slot = 0 }: { s: Shown; faces: ReturnType<typeof useDemoFaces>; slot?: number }) {
  return (
    <div className={`crew-cursor is-placed${s.state ? ` is-${s.state}` : ""}${slot % 2 ? " is-above" : ""}`} style={{ transform: `translate(${slot * 34}px, ${slot * -10}px)`, ["--crew" as string]: `var(--color-crew-${s.hue})` }}>
      <CrewMark name={s.name} character={faces[s.name]} leadName={s.lead} doing={s.doing} said={s.said} />
    </div>
  );
}

export function CrewFacesDemo() {
  const faces = useDemoFaces();
  return (
    <div className="crewfaces" data-crew-faces>
      {(["f-day", "f-night"] as const).map((theme) => (
        <div key={theme} className={`crewfaces-room ${theme}`}>
          {STATES.map((s) => (
            <figure key={s.label} data-state={s.label}>
              <figcaption>{s.label}</figcaption>
              <div className={`crewfaces-at${s.beside ? " is-two" : ""}`}>
                <Cursor s={s} faces={faces} />
                {s.beside && <Cursor s={s.beside} faces={faces} slot={1} />}
              </div>
            </figure>
          ))}
          <figure data-state="In a replay">
            <figcaption>In a replay: an agent, one with no picture, a person</figcaption>
            <div className="crewfaces-at">
              {PAST.map((p, i) => (
                <span key={p.name} className={`rp-cursor${p.agent ? " is-agent" : ""}`} style={{ transform: `translate(${i * 88}px, 0)` }}>
                  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                    <path d="M2 1.5 13 8l-5 1.2L5.6 14Z" fill="currentColor" />
                  </svg>
                  <PastName name={p.name} agent={p.agent} character={faces[p.name]} />
                </span>
              ))}
            </div>
          </figure>
        </div>
      ))}
    </div>
  );
}
