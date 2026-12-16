/** The shared server keeps explicitly saved notes. It has neither Grid snapshots nor recorded media. */
import type { HuddleLine, ReplayTimeline, TimelineEvent, TimelineSlice } from "@foundation/protocol";
import { openingRange, rangeBounds, type Range } from "./logic";

export interface SavedHuddles {
  now?: number;
  sessions: Array<{
    id: string;
    huddle_id: string;
    board_id: string;
    sectionId: string | null;
    name: string;
    started_at: number;
    ended_at: number;
    people: string[];
    lines: HuddleLine[];
  }>;
}

export function savedHistory(
  response: SavedHuddles, board: string, section: string | null, requested: Range | undefined,
  sections: Record<string, { name: string; parent?: string }>, at = Date.now(),
) {
  const inScope = (id: string | null) => {
    if (!section) return true;
    const seen = new Set<string>();
    while (id && !seen.has(id)) {
      if (id === section) return true;
      seen.add(id);
      id = sections[id]?.parent ?? null;
    }
    return false;
  };
  const sessions = response.sessions.filter(s => s.board_id === board && inScope(s.sectionId)
    && s.id && Number.isFinite(s.started_at) && Number.isFinite(s.ended_at) && s.ended_at >= s.started_at && Array.isArray(s.lines))
    .sort((a, b) => a.started_at - b.started_at);
  const now = Math.max(response.now ?? at, ...sessions.map(s => s.ended_at));
  const start = sessions[0]?.started_at ?? now;
  const range = requested ?? openingRange(now, start);
  const { from, to } = rangeBounds(range, now, start);
  const events: TimelineEvent[] = [];
  const saved = new Map<string, ReplayTimeline>();
  const today = new Date(now);
  for (const s of sessions) {
    if (s.ended_at < from) continue;
    const lines = s.lines.filter(l => l && typeof l.text === "string" && typeof l.speaker === "string" && typeof l.id === "string"
      && l.at >= s.started_at && l.at <= s.ended_at).sort((a, b) => a.at - b.at);
    const agents = [...new Set(lines.filter(l => l.source === "agent").map(l => l.speaker))];
    const count = lines.filter(l => l.source !== "system").length;
    const cards = new Set(lines.filter(l => l.source === "agent" && l.cardId).map(l => l.cardId)).size;
    const day = new Date(s.started_at);
    const date = day.toDateString() === today.toDateString() ? "" : day.toLocaleDateString(undefined, {
      month: "short", day: "numeric", year: day.getFullYear() === today.getFullYear() ? undefined : "numeric",
    });
    const name = s.name || "Huddle";
    const session = { id: s.id, huddleId: s.huddle_id, home: "board" as const, board, name, startedAt: s.started_at, endedAt: s.ended_at };
    saved.set(s.id, {
      session, lines, people: s.people, agents, media: [], recordings: [], places: [], events: [], messages: [], takes: [], changes: [],
    });
    events.push({
      id: s.id, board, section: s.sectionId, object: s.huddle_id, kind: "huddle",
      actor: { kind: "system", name: "Huddle" }, at: s.started_at, end: s.ended_at,
      text: [date, count === 1 ? "1 saved line" : `${count} saved lines`,
        cards === 1 ? "1 card" : cards && `${cards} cards`, agents.join(", ")].filter(Boolean).join(" · "),
      ref: { type: "huddle", id: s.id },
      data: { name, startedAt: s.started_at, endedAt: s.ended_at, transcriptLines: count },
    });
  }
  const slice: TimelineSlice = { board, section, from, to, now, start, events, density: [], sections: [] };
  return { slice, saved, range, from, to };
}
