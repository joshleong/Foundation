import type { MeetingSeat, PostedAgent, WherePerson } from "@foundation/protocol";
import type { PingRow } from "../chat/pingLogic";
import type { CrewPresence } from "../sync/board";
import { utcLabel } from "../lib/gridOffset";

type Resident = Pick<MeetingSeat, "name" | "state" | "council">;
type AgentPeer = { crew: Pick<CrewPresence, "seatId" | "act" | "status"> };
const speaking = { listening: "Listening", thinking: "Preparing a reply", talking: "Speaking" };

/** Only public seat state and a tool's read/write category. A provider never identifies a member. */
export function agentActivity(member: Pick<PostedAgent, "alias" | "name" | "id">, crew: readonly AgentPeer[], seats: readonly Resident[]) {
  if (!member.id) return;
  const seated = seats.find(s => s.council?.seatId === member.id && s.name === (member.alias?.trim() || member.name));
  if (seated) return { active: true, detail: "In a Huddle", action: speaking[seated.state] };
  const peer = crew.find(p => p.crew.seatId === member.id && p.crew.status === "working");
  if (!peer) return crew.some(p => p.crew.seatId === member.id && p.crew.status === "done")
    ? { active: false, detail: "Finished on this Grid", action: "Work complete" } : undefined;
  const action = peer.crew.act === "read" ? "Reading the Grid" : peer.crew.act === "write" ? "Updating the Grid" : "Working";
  return { active: true, detail: "Working on this Grid", action };
}

export type InviteRow = PingRow & { active?: boolean; zone?: string };

export function inviteActivity(row: PingRow, online: readonly string[], here: readonly Pick<WherePerson, "id">[],
  offsets: ReadonlyMap<string, number> | null): InviteRow {
  if (!online.includes(row.id)) return row;
  if (!offsets || !here.some(p => p.id === row.id)) return { ...row, active: true, detail: "Online" };
  const minutes = offsets.get(row.id);
  return { ...row, active: true, detail: "On this Grid", ...(minutes !== undefined ? { zone: utcLabel(minutes) } : {}) };
}
