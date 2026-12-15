import { meetingHelpers, type HuddleLine, type MeetingSeat } from "@foundation/protocol";
import { HttpError } from "./http.ts";

export type SeatRequest = {
  helper?: unknown; topics?: unknown; voice?: unknown; confirmVoice?: unknown;
  gridWork?: unknown; council?: unknown;
};

export function workOptions(input: SeatRequest): Pick<MeetingSeat, "gridWork" | "council"> {
  if (input.gridWork === undefined && input.council === undefined) return {};
  if (input.gridWork !== true || input.topics !== undefined) throw new HttpError(400, "Invite a Grid agent by name.");
  if (input.helper === "Sage" && input.council === undefined) return { gridWork: true };
  const seat = input.council as Partial<MeetingSeat["council"]> | null;
  if (input.helper !== undefined || !seat || typeof seat.place !== "string" || !seat.place ||
      typeof seat.seatId !== "string" || !seat.seatId)
    throw new HttpError(400, "Choose Sage or a member of this Council.");
  return { gridWork: true, council: { place: seat.place, seatId: seat.seatId } };
}

export function seatOptions(name: string, input: { helper?: unknown; topics?: unknown }): Pick<MeetingSeat, "helper" | "topics"> {
  if (input.helper !== undefined) {
    if (input.helper !== name || !Object.hasOwn(meetingHelpers, name) || input.topics !== undefined)
      throw new HttpError(400, "Choose a local meeting agent.");
    const helper = name as keyof typeof meetingHelpers;
    return { helper, topics: [...meetingHelpers[helper].topics] };
  }
  if (input.topics === undefined) return {};
  if (!Array.isArray(input.topics) || input.topics.length < 1 || input.topics.length > 5 ||
      input.topics.some((t) => typeof t !== "string" || t.trim().length < 2 || t.length > 45 || /[\x00-\x1f]/.test(t)))
    throw new HttpError(400, "Use up to five topics of 2–45 characters each.");
  return { topics: [...new Set(input.topics.map((t: string) => t.trim()))] };
}

/**
 * Who a line is for: an agent named in it ("Wren, what's the clearance?"),
 * or — when exactly one agent sits with exactly one person — that agent,
 * whatever is said. Never an agent's own line, never a system line.
 */
export function addressedAgent(agentNames: string[], peopleNow: number, line: Pick<HuddleLine, "text" | "source">): string | null {
  if (line.source !== "speech" && line.source !== "typed") return null;
  for (const n of agentNames) {
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])@?${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^\\p{L}\\p{N}])`, "iu");
    if (re.test(line.text)) return n;
  }
  return agentNames.length === 1 && peopleNow === 1 ? agentNames[0] : null;
}

export function meetingTarget(seats: MeetingSeat[], people: number, line: Pick<HuddleLine, "source" | "text">) {
  if (line.source !== "typed" && line.source !== "speech") return null;
  const first = seats.find((s) => callsByName(s.name, line.text));
  if (first) return first.name;
  const direct = addressedAgent(seats.map((s) => s.name), seats.some((s) => s.topics || s.gridWork) ? 0 : people, line);
  if (direct) return direct;
  const normalized = { ...line, text: line.text.replaceAll("’", "'") };
  return seats.find((s) => s.topics && addressedAgent(s.topics, 0, normalized))?.name ?? null;
}

// Only a vocative at the start can dispatch a Grid task. A topic, quotation or
// mention in the middle of the conversation can never issue a tool call.
export function callsByName(name: string, text: string) {
  const start = text.trim().replace(/^(?:hello|hey|hi|ok(?:ay)?)[,!.]?\s+/i, "").replace(/^@/, "");
  return start.slice(0, name.length).toLowerCase() === name.toLowerCase() &&
    /^(?:$|[\s,.:!?…—-])/u.test(start.slice(name.length));
}

export function micCheck(line: HuddleLine) {
  return /^(?:(?:hello|hey|hi|ok(?:ay)?|@?sage)[,!.]?\s+)*(?:can you hear (?:me|us)|are you there)(?:[,\s]+@?sage)?[.!?\s]*$/i.test(line.text);
}

// These two local seats quote only participants' words from this session.
// Asking about an earlier decision must not itself become a decision.
export function helperReply(helper: keyof typeof meetingHelpers, lines: HuddleLine[], line: HuddleLine) {
  if (helper === "Sage" && micCheck(line)) return line.source === "speech" ? "Yes, I can hear you. I’m here." : "Yes, I can see your message.";
  if (helper === "Sage" && addressedAgent(["Sage"], 0, line) && !/\b(?:decid\w*|decision\w*|agre\w*|chose|choose|choice\w*|settled?)\b/i.test(line.text))
    return "I’m tracking decisions. To find files or make cards, invite Sage · Grid.";
  const { topics } = meetingHelpers[helper];
  const matches = lines.filter((l) => {
    if (l.text.trim().endsWith("?") || addressedAgent(Object.keys(meetingHelpers), 0, l)) return false;
    return addressedAgent([...topics], 0, { ...l, text: l.text.replaceAll("’", "'") });
  });
  if (matches.at(-1)?.id === line.id) {
    if (helper === "Sage") return "I’ve marked that as a decision. Does anyone see a reason to revisit it?";
    if (!/\bI['’]ll\b|\bI will\b/i.test(line.text)) return "Who will own that follow-up, and when is it due?";
    return /\b(by|today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(line.text)
      ? "I have " + line.speaker + " down for that follow-up." : line.speaker + ", when should we check back on that?";
  }
  if (!matches.length) return helper === "Piper"
    ? "I haven’t heard an action item yet. Say “I will” followed by the task."
    : "I haven’t heard a decision yet. Say “we decided” followed by the choice.";
  return matches.slice(-3).map((l) => l.speaker + " said “" + l.text.slice(0, 250) + "”").join(". ");
}
