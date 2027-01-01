/** Beside a town of sessions, full screen: how much is under way in it, and its sessions by project, as the side menu lists them. A press goes to that one's agent. */
import { useMemo } from "react";
import { type City, type CodeSessions, type CodeTool } from "@foundation/protocol";
import { CodeSessionList } from "../shell/CodeSessions";
import { sessionsOf, townWords } from "./sessions";
import "../shell/side-sessions.css";

export function SessionSide({ city, name, onPick }: { city: City; name: string; onPick: (citizen: string) => void }) {
  const found = useMemo((): CodeSessions => {
    const names = new Map(city.buildings.map((b) => [b.id, b.name]));
    // two copies of one project are one building, and so one entry
    const sessions = city.citizens.flatMap((z) => (z.session ? [{ ...z.session, project: names.get(z.work!) ?? z.session.project, root: z.work! }] : []));
    return { at: 0, sessions, sources: [...new Set(sessions.map((s) => s.tool))].map((tool: CodeTool) => ({ tool, found: true })) };
  }, [city]);
  return (
    <aside className="city-side is-sessions" aria-label={`About ${name}`}>
      <header>
        <h2>{name}</h2>
        <p className="city-dim">{townWords(city)}</p>
        <p>Each building is a project on your computer, and each person in it one of its coding sessions. Only you see them.</p>
      </header>
      {sessionsOf(city).length ? <CodeSessionList found={found} onOpen={(s) => onPick(`${s.tool}/${s.id}`)} /> : <p className="city-dim">No project has settled here yet.</p>}
    </aside>
  );
}
