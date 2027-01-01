/**
 * A town of the coding sessions on this computer (2026-12-31, Josh: "a new city and suburb in the grid, but model it
 * after all of the vibe coding projects that we have on this computer … model the sessions that we have in the city as
 * agents that are working in the city, and the city and suburbs in some sense should represent the projects").
 *
 * The grid keeps the ground alone: a city and its suburbs are founded like any town, their heads saying `of: "sessions"`.
 * What stands on their plots and who is in it is worked out here, on the screen of the person whose sessions they are,
 * and nothing of it is written to the grid: everyone who opens the grid sees their own.
 *
 *  - A project is a building. The projects that hold nine in ten of the sessions are the city's, the rest the suburbs';
 *    one that has settled somewhere stays there. The more sessions, the more storeys.
 *  - A session is an agent at a desk in its project. One that is running is at work there, one that waits for a person
 *    stands at the door, one put down in the last two days goes about the town, and the rest sit where they left off.
 *
 * Pure: the same sessions make the same town.
 */
import type { City, CityBuilding, CityCitizen } from "./cities.ts";
import { CODE_TOOL_NAME, type CodeSession } from "./codesessions.ts";
import { firstFloor, isStack, levelName, levelsOf, stackOf, STOREY } from "./townstoreys.ts";
import { isOffice, townForm, TOWN_FORMS, type TownForm } from "./towns.ts";

/** desks on a floor, unless a project has more sessions than its tower has room for */
export const DESKS = 6;
/** a session put down no longer ago than this is out and about */
export const ABOUT_MS = 2 * 86_400_000;
/** how much of the work is the city's */
const CITYS = 0.9;

export interface TownProject {
  /** its name as it is compared; two copies of one repository are one project */
  key: string;
  name: string;
  /** those at work first, then those waiting, then the latest */
  sessions: CodeSession[];
}
export const projectKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "") || "-";
const eager = (s: CodeSession) => (s.working ? 0 : s.waiting ? 1 : 2);
/** by project, whichever folder of this computer it is in; the most worked on first */
export function townProjects(sessions: readonly CodeSession[]): TownProject[] {
  const out = new Map<string, TownProject>();
  for (const s of [...sessions].sort((a, b) => b.at - a.at)) {
    const key = projectKey(s.project);
    const p = out.get(key) ?? { key, name: s.project || "No folder", sessions: [] };
    p.sessions.push(s);
    out.set(key, p);
  }
  for (const p of out.values()) p.sessions.sort((a, b) => eager(a) - eager(b) || b.at - a.at);
  return [...out.values()].sort((a, b) => b.sessions.length - a.sessions.length || (a.key < b.key ? -1 : 1));
}

/** where each project settled: its building's place, as `<card>/<building>`. The screen's own to keep */
export type Settled = Readonly<Record<string, string>>;
export const isSessionTown = (c: Pick<City, "head">) => c.head.of === "sessions" && Boolean(c.head.work);
/** the places a town has for projects, the one that can rise highest first */
const plotsOf = (c: City) => c.buildings.filter((b) => b.form && isOffice(b)).sort((a, b) => rise(b.form!) - rise(a.form!) || (a.id < b.id ? -1 : 1));
const rise = (f: TownForm) => (isStack(f.kind) ? 1000 + TOWN_FORMS[f.kind].most[2] : 0) + (f.w * f.d) / 1000;

/** each project to a place: where it was, or the best one left in the town it belongs to, or in any other */
export function settle(towns: readonly City[], projects: readonly TownProject[], kept: Settled = {}): Record<string, string> {
  const free = new Map<string, { town: City; plot: CityBuilding }>();
  for (const town of towns) for (const plot of plotsOf(town)) free.set(`${town.id}/${plot.id}`, { town, plot });
  const out: Record<string, string> = {};
  for (const p of projects)
    if (kept[p.key] && free.delete(kept[p.key])) out[p.key] = kept[p.key];
  const [cities, suburbs] = [towns.filter((t) => t.head.work === "capital"), towns.filter((t) => t.head.work !== "capital")];
  const all = projects.reduce((n, p) => n + p.sessions.length, 0);
  let before = 0;
  let turn = 0;
  for (const p of projects) {
    const downtown = !suburbs.length || before < all * CITYS;
    before += p.sessions.length;
    if (out[p.key]) continue;
    const near = downtown ? [...cities, ...suburbs] : [...suburbs.slice(turn % suburbs.length), ...suburbs.slice(0, turn % suburbs.length), ...cities];
    if (!downtown) turn++;
    for (const t of near) {
      const at = [...free].find(([, x]) => x.town.id === t.id)?.[0];
      if (!at) continue;
      free.delete(at);
      out[p.key] = at;
      break;
    }
  }
  return out;
}

/** a plot's building for so many sessions: as many storeys as they need, and what has none put up as a tower once they fill it */
export function houseFor(f: TownForm, sessions: number): TownForm {
  const [w, d] = TOWN_FORMS.tower.least;
  const kind = isStack(f.kind) || sessions <= 2 * DESKS || f.w < w || f.d < d ? f.kind : "tower";
  const base = kind === f.kind ? f : townForm(kind, f.seed, { w: f.w, d: f.d });
  const s = stackOf(base);
  if (!s) return base;
  const floors = Math.ceil(sessions / DESKS) + 1;
  return { ...townForm(kind, f.seed, { w: base.w, d: base.d, h: s.ground + (floors - 1) * STOREY + s.crown }), ...(base.make ? { make: base.make } : {}) };
}

export const citizenOf = (s: Pick<CodeSession, "tool" | "id">) => `${s.tool}/${s.id}`;
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** a town as its sessions make it: a project on each plot that one has settled on, nothing on the others, and everyone in it */
export function dressTown(town: City, projects: readonly TownProject[], settled: Settled, now: number): City {
  const here = new Map(projects.filter((p) => settled[p.key]?.startsWith(`${town.id}/`)).map((p) => [settled[p.key].slice(town.id.length + 1), p]));
  const homes = town.buildings.filter((b) => b.kind === "home" && b.form);
  const citizens: CityCitizen[] = [];
  const buildings = town.buildings.flatMap((b): CityBuilding[] => {
    if (!b.form || !isOffice(b)) return [b];
    const p = here.get(b.id);
    if (!p) return [];
    const form = houseFor(b.form, p.sessions.length);
    const kind = isStack(form.kind) ? "tower" : form.kind === "sawtooth" ? "workshop" : "school";
    const house: CityBuilding = { ...b, kind, name: p.name, project: p.name, form, parts: b.parts.map((q) => ({ ...q, w: form.w, d: form.d, h: form.h })) };
    const low = firstFloor(house);
    const floors = levelsOf(form) - low;
    const desks = Math.max(DESKS, Math.ceil(p.sessions.length / floors));
    p.sessions.forEach((s, n) => {
      const about = eager(s) === 2 && now - s.at < ABOUT_MS;
      citizens.push({
        is: "citizen",
        id: citizenOf(s),
        name: short(s.title, 44),
        since: town.head.at,
        provider: s.tool,
        calling: [CODE_TOOL_NAME[s.tool], s.worktree ?? s.branch].filter(Boolean).join(", "),
        work: b.id,
        ...(about && homes.length ? { home: homes[(n + projectKey(p.name).length) % homes.length].id } : { stays: s.waiting ? "door" : "in" }),
        desk: { floor: low + Math.floor(n / desks), n: n % desks },
        session: s,
      });
    });
    return [house];
  });
  return { ...town, buildings, citizens: [...town.citizens, ...citizens] };
}

/** where one session's agent is: its town, its project's building, and who shares its floor */
export interface SessionPlace {
  town: City;
  building: CityBuilding;
  citizen: CityCitizen;
  mates: CityCitizen[];
}
/** among towns as their sessions make them; null when its project has settled in none of them */
export function placeOfSession(towns: readonly City[], s: Pick<CodeSession, "tool" | "id">): SessionPlace | null {
  const id = citizenOf(s);
  for (const town of towns) {
    const citizen = town.citizens.find((z) => z.id === id);
    const building = citizen && town.buildings.find((b) => b.id === citizen.work);
    if (citizen && building) return { town, building, citizen, mates: town.citizens.filter((z) => z.id !== id && z.session && z.work === building.id && z.desk?.floor === citizen.desk?.floor) };
  }
  return null;
}
/** "At work at desk 2, floor 3" */
export function deskWords({ citizen: z }: Pick<SessionPlace, "citizen">): string {
  const desk = `desk ${(z.desk?.n ?? 0) + 1}, ${levelName(z.desk?.floor ?? 0).toLowerCase()}`;
  return z.session?.waiting ? `At the door, waiting for you; works at ${desk}` : z.session?.working ? `At work at ${desk}` : z.stays === "in" ? `At ${desk}, where it left off` : `Out in the town; works at ${desk}`;
}
