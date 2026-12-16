import { GRID_PLACE, type MeetingSeat, type PanelDoc, type PostedAgent } from "@foundation/protocol";

type Availability = { loaded: boolean; agents: { key: string; ready: boolean }[] };

export function councilKey(row: { place: string; seatId: string }) {
  return "council:" + JSON.stringify([row.place, row.seatId]);
}

/** A call can outlive the open Grid. Never offer agents from the Grid the user switched to. */
export function workSection(board: string, active: { boardId: string; isReadOnly: boolean } | null,
  panel?: Pick<PanelDoc, "home" | "panel" | "meeting" | "sectionId" | "transcriptOf">) {
  if (!active || active.boardId !== board || active.isReadOnly || board === "chat" || panel?.panel !== "huddle" ||
      panel.home === "chat" || panel.transcriptOf || panel.meeting?.private || panel.meeting?.teamSection) return;
  return panel.sectionId;
}

export function meetingCouncil(section: string, posted: Record<string, PostedAgent[]>, available: Availability, seats: MeetingSeat[]) {
  return [section, GRID_PLACE].flatMap((place) => (posted[place] ?? []).map((agent) => {
    const name = agent.alias?.trim() || agent.name;
    const seatId = agent.id ?? agent.key;
    const inRoom = seats.some((seat) => seat.name.toLowerCase() === name.toLowerCase() ||
      (seat.council?.place === place && seat.council.seatId === seatId));
    const councilOnly = !agent.tools || agent.kind === "t3" || agent.key.startsWith("t3:");
    const status = inRoom ? "In call" : councilOnly ? "Council only" : !available.loaded ? "Checking…" :
      available.agents.some((a) => a.key === agent.key && a.ready) ? "Ready" : "Unavailable";
    return { name, agent, place, seatId, status };
  }));
}
