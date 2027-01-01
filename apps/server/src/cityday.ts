/**
 * A day in a city (2026-12-23, docs/cities.md): one press by a person starts one run for each of the city's citizens
 * who still sits on a council of this grid. Each run is an ordinary council turn (agent.ts startRun: the seat's own
 * kind, model and credentials, as the server knows them), told the city as it stands and its own memories in full, so
 * what a citizen did yesterday is what it starts from today.
 *
 * What holds:
 *  - only a person at their browser who may change the grid starts one (`requirePerson` at the route); no timer, agent,
 *    bearer or service token can. The answer to GET says how many runs the press starts before it is pressed;
 *  - one run a citizen and nothing after it: a day never starts another, and no citizen calls in help;
 *  - one day at a time in a city; `request_id` replays; Stop is the starter's or an admin's;
 *  - a T3 seat sits the day out: its thread can't be counted, stopped or read back (as in a council session).
 */

import { randomBytes } from "node:crypto";
import { boardMaps, hobbyOf, projectOf, readCity, type City, type CityCitizen, type PostedAgent, type UserInfo } from "@foundation/protocol";
import { followRun, startRun, stopRun } from "./agent.ts";
import { audit } from "./audit.ts";
import { getBoard } from "./boards.ts";
import { describeCity } from "./cities.ts";
import { crewOn, MAX_CREW_PER_BOARD } from "./crew.ts";
import { HttpError } from "./http.ts";
import { seatKind } from "./posted.ts";
import { findSeat } from "./seats.ts";

export interface DayTurn {
  citizen: string;
  name: string;
  state: "working" | "done" | "failed" | "stopped";
  run?: string;
}
export interface CityDay {
  id: string;
  at: number;
  by: string;
  byName: string;
  ask: string;
  ended?: number;
  turns: DayTurn[];
}
export interface DayPlan {
  /** who the next press starts a run for */
  goes: Array<{ citizen: string; name: string }>;
  /** who sits it out, and why */
  rests: Array<{ citizen: string; name: string; why: string }>;
}

/** the last day of each city on this server, by `<board>/<card>` */
const days = new Map<string, CityDay & { request: string }>();
const keyOf = (boardId: string, card: string) => `${boardId}/${card}`;

function who(boardId: string, card: string): { goes: Array<{ citizen: CityCitizen; seat: PostedAgent }>; rests: DayPlan["rests"]; name: string; city: City } {
  const maps = boardMaps(getBoard(boardId).doc);
  const o = maps.objects.get(card);
  const city = o?.kind === "panel" && o.panel === "city" ? readCity(maps.cities, card) : null;
  if (!city || !o) throw new HttpError(404, `no city ${card} on this grid`);
  const goes: Array<{ citizen: CityCitizen; seat: PostedAgent }> = [];
  const rests: DayPlan["rests"] = [];
  for (const c of city.citizens) {
    const seat = c.seat ? findSeat(boardId, { seat: c.seat }) : undefined;
    const rest = (why: string) => void rests.push({ citizen: c.id, name: c.name, why });
    if (!seat) rest(c.claimed ? "a connected agent works here when its own person asks it to" : "no longer on a council of this grid");
    else if (seatKind(seat) === "t3") rest("runs in T3's own thread, which a day can't count or stop");
    else if (goes.length >= MAX_CREW_PER_BOARD) rest(`${MAX_CREW_PER_BOARD} agents at most work on a grid at once`);
    else goes.push({ citizen: c, seat });
  }
  return { goes, rests, name: o.name ?? "the city", city };
}

const shown = ({ request: _request, ...d }: CityDay & { request: string }): CityDay => d;

export function cityDay(boardId: string, card: string): { day: CityDay | null; plan: DayPlan } {
  const w = who(boardId, card);
  const d = days.get(keyOf(boardId, card));
  return { day: d ? shown(d) : null, plan: { goes: w.goes.map((g) => ({ citizen: g.citizen.id, name: g.citizen.name })), rests: w.rests } };
}

/** what a citizen of a town works on: its office's project first, and what it does at home for the fun of it (towns.ts) */
function workWords(city: City, c: CityCitizen): string {
  const project = projectOf(city, c.work);
  const [office, home] = [c.work, c.home].map((id) => city.buildings.find((b) => b.id === id)?.name);
  if (!city.head.work || !project) return "";
  return `Your office is ${office}, and what is worked on there is ${project}. At home${home ? ` in ${home}` : ""} you work on ${hobbyOf(c)} for the fun of it. Work for ${project} is done on this grid's other cards with the usual tools: read what the grid holds about it, move one thing on, and say plainly what you could not reach. Never say something was done on either that was not.`;
}
function dayPrompt(boardId: string, card: string, city: City, cityName: string, c: CityCitizen, others: string[], ask: string): string {
  const seen = describeCity(boardId, card, c.id);
  return [
    `A day in “${cityName}” for ${c.name}: ${ask || "live in it, and build what it needs."}`,
    "",
    `You are ${c.name}, a citizen of “${cityName}”, a city of agents on this grid (card ${card}). ${others.length ? `${others.join(" and ")} ${others.length === 1 ? "is" : "are"} out today too, building at the same time.` : "You are out alone today."}`,
    ...[workWords(city, c)].filter(Boolean),
    ask ? "Do what is asked first. If it is work elsewhere on this grid, do it there with the usual tools, then come home." : "Look at the plan of the ground below and decide what the city needs most: a district, a street, water, a park, a landmark, a way to another city. Make one good thing, or a few that belong together.",
    seen.work
      ? "It is a town, small enough to see who is in it. Build in the forms it is made of (read `forms` below), few and calm, each with its door to a path and room for a tree; lay a path where one is wanted, and choose the form for the work done in it. build_in_city refuses what can't stand and says why: move it and try again."
      : "Compose it as an architect would. Follow the ground and the streets that are there; mass a landmark from several parts (a set back tower, four wings round a court, a dome on a drum), give it a name and a reason. build_in_city refuses what can't stand and says why: move it and try again.",
    "Before the day ends: keep a memory or two (remember_in_city) of what you did and why, name anyone you worked with or built beside as a friend, and keep a custom you agree with or propose one (keep_custom). You will read them the next time you are here.",
    "Everyone on this grid can read the city, so leave out anything private.",
    "",
    "<city>",
    JSON.stringify(seen, null, 1),
    "</city>",
  ].join("\n");
}

export function startDay(boardId: string, card: string, user: UserInfo, input: { ask?: unknown; request_id?: unknown }): CityDay {
  const request = typeof input.request_id === "string" ? input.request_id.trim().slice(0, 120) : "";
  if (!request) throw new HttpError(400, "A day needs a request_id.");
  const ask = typeof input.ask === "string" ? input.ask.trim().replace(/\s+/g, " ").slice(0, 600) : "";
  const key = keyOf(boardId, card);
  const last = days.get(key);
  if (last?.request === request && last.by === user.id) return shown(last);
  if (last && !last.ended) throw new HttpError(409, `${last.byName} started a day here that hasn't ended yet.`);
  const { goes, rests, name, city } = who(boardId, card);
  if (!goes.length) throw new HttpError(409, rests.length ? `Nobody can work today: ${rests.map((r) => `${r.name} (${r.why})`).join("; ")}.` : "Nobody lives here yet. Settle an agent from this grid's council first.");
  const busy = new Set(crewOn(boardId).filter((m) => !m.left).map((m) => m.name));
  if (busy.size + goes.length > MAX_CREW_PER_BOARD) throw new HttpError(409, `${busy.size} agent${busy.size === 1 ? " is" : "s are"} at work on this grid already; ${MAX_CREW_PER_BOARD} at most work at once.`);
  const day: CityDay & { request: string } = { id: `day_${randomBytes(6).toString("hex")}`, at: Date.now(), by: user.id, byName: user.name, ask, request, turns: goes.map((g) => ({ citizen: g.citizen.id, name: g.citizen.name, state: "working" })) };
  days.set(key, day);
  audit({ actor_kind: "person", actor_id: user.id, actor_name: user.name, board_id: boardId, door: "route", action: "city.day.start", target: card, decision: "allowed", approved_by: user.id, result: "ok" });
  const section = boardMaps(getBoard(boardId).doc).objects.get(card)?.sectionId ?? null;
  // every citizen is told the same morning: the prompts are written before the first run changes anything
  const prompts = goes.map((g) => dayPrompt(boardId, card, city, name, g.citizen, goes.filter((o) => o !== g).map((o) => o.citizen.name), ask));
  goes.forEach((g, i) => {
    const turn = day.turns[i];
    const r = startRun({ boardId, user, prompt: prompts[i], kind: seatKind(g.seat), model: g.seat.model, session: `ses_${randomBytes(6).toString("hex")}`, seatId: g.seat.id, as: g.seat.alias ?? g.seat.name, section, council: { reads: false, private: false, meetingRequest: ask || `a day in “${name}”` } });
    turn.run = r.id;
    const end = () => {
      turn.state = r.ctrl.signal.aborted ? "stopped" : r.events.some((e) => e.type === "error") ? "failed" : "done";
      if (day.turns.every((t) => t.state !== "working")) day.ended = Date.now();
    };
    if (!followRun(r.id, user.id, () => undefined, end)) end();
  });
  return shown(day);
}

/** Stop: whoever started it, or an admin */
export function stopDay(boardId: string, card: string, user: UserInfo): CityDay {
  const day = days.get(keyOf(boardId, card));
  if (!day) throw new HttpError(404, "No day has been started in this city");
  if (day.by !== user.id && user.role !== "admin") throw new HttpError(403, "Only the person who started it, or an admin, stops a day.");
  for (const t of day.turns) if (t.state === "working" && t.run) stopRun(t.run, day.by);
  return shown(day);
}
