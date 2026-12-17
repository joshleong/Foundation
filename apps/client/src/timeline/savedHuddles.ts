/** Published notes and this editor's private device takes share one entry per call. */
import type { DeviceSession } from "./deviceHistory";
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
  local: DeviceSession[] = [],
  ended: Array<{ portal: string; section: string; name: string; at: number }> = [],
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
  const devices = new Map(local.filter(s => s.board_id === board).map(s => [s.sharedId || s.id, s]));
  const published = response.sessions.filter(s => !devices.has(s.id));
  const sessions = [...published, ...Array.from(devices, ([id, s]) => ({ ...s, id }))].filter(s => s.board_id === board && inScope(s.sectionId)
    && s.id && Number.isFinite(s.started_at) && Number.isFinite(s.ended_at) && s.ended_at >= s.started_at && Array.isArray(s.lines))
    .sort((a, b) => a.started_at - b.started_at);
  const now = Math.max(response.now ?? at, ...sessions.map(s => s.ended_at));
  const missing = ended.filter(e => inScope(e.section) && e.at <= now &&
    !sessions.some(s => s.huddle_id === e.portal && s.ended_at >= e.at - 60000));
  const start = Math.min(sessions[0]?.started_at ?? now, ...missing.map(e => e.at));
  const range = requested ?? openingRange(now, start);
  const { from, to } = rangeBounds(range, now, start);
  const events: TimelineEvent[] = [];
  const saved = new Map<string, ReplayTimeline & { deviceId?: string }>();
  for (const e of missing) if (e.at >= from) events.push({
    id: "ended:" + e.portal + ":" + e.at, board, object: e.portal, section: e.section,
    kind: "huddle", actor: { kind: "system", name: "Huddle" }, at: e.at,
    text: e.name + " · Ended without a recording on this device", data: { name: e.name },
  });
  const today = new Date(now);
  for (const s of sessions) {
    const device = devices.get(s.id);
    if (s.ended_at < from) continue;
    const lines = s.lines.filter(l => l && typeof l.text === "string" && typeof l.speaker === "string" && typeof l.id === "string"
      && l.at >= s.started_at && l.at <= s.ended_at).sort((a, b) => a.at - b.at);
    const agents = device?.agents ?? [...new Set(lines.filter(l => l.source === "agent").map(l => l.speaker))];
    const count = lines.filter(l => l.source !== "system").length;
    const cards = new Set(lines.filter(l => l.source === "agent" && l.cardId).map(l => l.cardId)).size;
    const day = new Date(s.started_at);
    const date = day.toDateString() === today.toDateString() ? "" : day.toLocaleDateString(undefined, {
      month: "short", day: "numeric", year: day.getFullYear() === today.getFullYear() ? undefined : "numeric",
    });
    const name = s.name || "Huddle";
    const session = { id: s.id, huddleId: s.huddle_id, home: "board" as const, board, name, startedAt: s.started_at, endedAt: s.ended_at };
    saved.set(s.id, {
      ...(device && { deviceId: device.id }),
      session, lines, people: s.people, agents, media: [], recordings: [], places: [], events: [], messages: [], takes: [], changes: [],
    });
    events.push({
      id: s.id, board, section: s.sectionId, object: s.huddle_id, kind: "huddle",
      actor: { kind: "system", name: "Huddle" }, at: s.started_at, end: s.ended_at,
      text: [date, device && (device.clips ? "Device recording" : "Device timeline"),
        device && (device.partial || (!device.finished && "Checkpoint")), device?.changes && `${device.changes} Grid change${device.changes === 1 ? "" : "s"}`,
        count === 1 ? "1 saved line" : count || !device ? `${count} saved lines` : "",
        cards === 1 ? "1 card" : cards && `${cards} cards`, agents.join(", ")].filter(Boolean).join(" · "),
      ref: { type: "huddle", id: s.id },
      data: { name, startedAt: s.started_at, endedAt: s.ended_at, transcriptLines: count },
    });
  }
  events.sort((a, b) => a.at - b.at);
  const slice: TimelineSlice = { board, section, from, to, now, start, events, density: [], sections: [] };
  return { slice, saved, range, from, to, huddlesOnly: true };
}

/** Only add calls that overlap the Grid's window. Its clock, retention and density describe Grid edits. */
export function withSavedHuddles(grid: TimelineSlice, calls: ReturnType<typeof savedHistory>) {
  const from = Math.max(grid.from, grid.start);
  const events = calls.slice.events.filter(e => e.board === grid.board && e.at <= grid.to && (e.end ?? e.at) >= from);
  const saved: typeof calls.saved = new Map();
  for (const event of events) {
    if (event.ref?.type !== "huddle") continue;
    const replay = calls.saved.get(event.ref.id);
    if (replay) saved.set(event.ref.id, replay);
  }
  return { slice: { ...grid, events: [...grid.events, ...events].sort((a, b) => a.at - b.at) }, saved };
}
