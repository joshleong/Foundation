/** The computers of a town's offices (computers.ts), found in what this computer already shows: its coding sessions, who is at work on this grid, and the grid's machine cards. */
import { useMemo, useSyncExternalStore } from "react";
import { CODE_TOOL_NAME, projectOf, type City, type CodeSession } from "@foundation/protocol";
import { openCodeSession, useCodeSessions } from "../../lib/codeSessions";
import { useCrew } from "../../lib/crewWatch";
import { getState, subscribe } from "../../state/store";
import { plain, seatComputers, type Computer } from "./computers";

const DAY = 24 * 3600_000;
const ofSession = (s: CodeSession): Computer & { project: string } => ({
  id: `${s.tool}/${s.id}`,
  is: "session",
  project: s.project,
  name: s.title,
  says: `${CODE_TOOL_NAME[s.tool]}, ${s.waiting ? "waiting for you" : s.working ? "running" : "at rest"}`,
  on: s.working || Boolean(s.waiting),
  open: () => openCodeSession(s),
});

/** while a town is open full screen */
export function useComputers(city: City): Map<string, Computer[]> {
  const { found } = useCodeSessions(Boolean(city.head.work));
  const crew = useCrew();
  const machines = useSyncExternalStore(subscribe, () => Object.values(getState().panels).filter((p) => p.panel === "machine").map((p) => `${p.id}\t${p.name}`).join("\n"));
  return useMemo(() => {
    const now = Date.now();
    const projects = [...new Set(city.buildings.flatMap((b) => projectOf(city, b.id) ?? []))];
    // a card says what it is for in its name, or it is no one's
    const named = (s: string) => projects.find((p) => plain(s).includes(plain(p)));
    return seatComputers(city, [
      ...(found?.sessions ?? []).filter((s) => s.working || s.waiting || (!city.head.of && now - s.at < DAY)).map(ofSession),
      ...crew.flatMap((p) => {
        const z = city.citizens.find((c) => p.crew.seatId && (c.seat === p.crew.seatId || c.id === p.crew.seatId));
        const project = z && projectOf(city, z.work);
        return project ? [{ id: `agent/${p.crew.id}`, is: "agent" as const, project, name: p.user.name, says: p.crew.status === "working" ? p.crew.doing || "at work on this grid" : "here, at rest", on: p.crew.status === "working" }] : [];
      }),
      ...machines.split("\n").filter(Boolean).flatMap((l) => {
        const [id, name] = l.split("\t");
        const project = named(name);
        return project ? [{ id: `machine/${id}`, is: "machine" as const, project, name, says: "a machine on this grid", on: false }] : [];
      }),
    ]);
  }, [city, found, crew, machines]);
}
