/**
 * What is really running, as the computers in a town's offices: an office works on a project (protocol `projectOf`), and
 * a coding session, an agent at work on this grid or a machine card that is on that project is one of its screens. Two
 * offices on one project share them out. It is this viewer's own to see: read from what this computer already shows them
 * (Sessions in the side menu, once a person has turned those on), and nothing of it is written to the grid.
 * Where they are found: useComputers.ts.
 */
import { isOffice, projectOf, type City, type CodeSession } from "@foundation/protocol";

export interface Computer {
  id: string;
  is: "session" | "agent" | "machine";
  name: string;
  /** what it is doing, in a word or two */
  says: string;
  /** its screen is lit */
  on: boolean;
  /** the coding session it shows, which opens beside the town */
  session?: CodeSession;
}
export const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** the offices' computers, by building; what is running first */
export function seatComputers(city: City, all: ReadonlyArray<Computer & { project: string }>): Map<string, Computer[]> {
  const offices = city.buildings.filter(isOffice).map((b) => ({ id: b.id, project: plain(projectOf(city, b.id) ?? "") }));
  const out = new Map<string, Computer[]>();
  const turn = new Map<string, number>();
  for (const { project, ...c } of [...all].sort((a, b) => Number(b.on) - Number(a.on))) {
    const mine = offices.filter((o) => o.project && o.project === plain(project));
    if (!mine.length) continue;
    const n = turn.get(mine[0].project) ?? 0;
    turn.set(mine[0].project, n + 1);
    const at = mine[n % mine.length].id;
    out.set(at, [...(out.get(at) ?? []), c]);
  }
  return out;
}
