import {
  GRID_PLACE, boardMaps, postedAgentsOf, type MeetingSeat, type PanelDoc, type PostedAgent, type SectionDoc,
} from "@foundation/protocol";
import type { Doc } from "yjs";
import { councilHome, councilPlaces } from "../characters/councilPlaces";

type Availability = { loaded: boolean; agents: { key: string; ready: boolean }[] };

/** A call can outlive the open Grid. Never offer agents from the Grid the user switched to. */
export function workSection(board: string, active: { boardId: string; isReadOnly: boolean } | null,
  panel?: Pick<PanelDoc, "home" | "panel" | "meeting" | "sectionId" | "transcriptOf">) {
  if (!active || active.boardId !== board || active.isReadOnly || board === "chat" || panel?.panel !== "huddle" ||
      panel.home === "chat" || panel.transcriptOf || panel.meeting?.private || panel.meeting?.teamSection) return;
  return panel.sectionId;
}

type Place = Pick<SectionDoc, "id" | "name" | "archived" | "archivedAt">;
type Shared = { sections?: Readonly<Record<string, Place>> };

const active = (place: string, section?: Place) =>
  section?.id === place && !section.archived && section.archivedAt == null;

/** Resolve the identity at its own seat. Only the meeting card determines the work destination. */
export function meetingMember(doc: Doc, section: string, { place, seatId }: NonNullable<MeetingSeat["council"]>,
  name: string, shared: boolean) {
  const sections = boardMaps(doc).sections;
  if (!active(section, sections.get(section))) return;
  if (place !== GRID_PLACE && place !== section && (!shared || !active(place, sections.get(place)))) return;
  return postedAgentsOf(doc, place).find(a => (shared ? a.id : a.id ?? a.key) === seatId && (a.alias?.trim() || a.name) === name);
}

export function meetingCouncil(section: string, posted: Record<string, PostedAgent[]>, available: Availability,
  seats: MeetingSeat[], shared?: Shared) {
  const sections = shared?.sections;
  const places = councilPlaces({ kind: "board" }, sections).filter(place =>
    place === GRID_PLACE || (place !== section && active(place, sections?.[place])));
  return [section, ...places].flatMap((place) => (posted[place] ?? []).map((agent) => {
    const name = agent.alias?.trim() || agent.name;
    const seatId = agent.id ?? agent.key;
    const inRoom = seats.some((seat) => seat.name.toLowerCase() === name.toLowerCase() ||
      (seat.council?.place === place && seat.council.seatId === seatId));
    const councilOnly = shared ? !agent.id || ["Piper", "Sage"].includes(name)
      : !agent.tools || agent.kind === "t3" || agent.key.startsWith("t3:");
    const status = inRoom ? "In call" : councilOnly ? "Council only" : shared ? "Ready" : !available.loaded ? "Checking…" :
      available.agents.some((a) => a.key === agent.key && a.ready) ? "Ready" : "Unavailable";
    const placeName = place === section ? "Section" : place === GRID_PLACE ? "Grid" : councilHome(place, sections!);
    return { name, agent, place, placeName, seatId, status };
  }));
}
