import type { HuddleLine, MeetingSeat } from "@foundation/protocol";

async function request(body: object, signal: AbortSignal) {
  const res = await fetch("http://127.0.0.1:31442/turn", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer", signal,
  });
  if (!res.ok) throw new Error(res.status === 429 ? "The Council is answering another question." : "The local Council is unavailable.");
  return res.json();
}

export async function localCouncilName() {
  if (!["http://localhost:31440", "http://localhost:26741"].includes(location.origin)) return;
  const info = await request({probe: true}, AbortSignal.timeout(2500));
  return typeof info.model === "string" ? info.model : undefined;
}

/** Only a deliberate invitation on this client may run inference. Never react to another agent or replay. */
export function addressedMember(line: HuddleLine, seats: MeetingSeat[], peer: string | undefined,
  invitations: Set<string>) {
  if (!peer || !["typed", "speech"].includes(line.source)) return;
  const text = line.text.trim().replace(/^@|^hey /i, "").toLowerCase();
  return seats.find(s => {
    if (!s.council || s.hostPeer !== peer || !s.invitation || !invitations.has(s.invitation)) return false;
    const name = s.name.toLowerCase();
    return text.startsWith(name) && /^[^\p{L}\p{N}]/u.test(text.slice(name.length));
  });
}

export async function councilAnswer(member: MeetingSeat, line: HuddleLine, lines: HuddleLine[],
  boardId: string, portal: string, signal: AbortSignal): Promise<string> {
  const [{ activeBoard }, { boardMaps, postedAgentsOf, noteTextOf }] = await Promise.all([
    import("../sync/board"), import("@foundation/protocol"),
  ]);
  const active = activeBoard();
  if (!active || active.boardId !== boardId || active.isReadOnly) throw new Error("Return to the meeting’s Grid to talk to the Council.");
  const { objects } = boardMaps(active.doc);
  const call = objects.get(portal);
  const seat = member.council!;
  const current = postedAgentsOf(active.doc, seat.place).find(a => a.id === seat.seatId);
  if (!call || (seat.place !== "*" && seat.place !== call.sectionId) || !current || (current.alias || current.name) !== member.name ||
      member.role !== current.role) throw new Error("This Council seat changed. Invite it again.");
  const notes: string[] = [];
  for (const obj of objects.values()) {
    if (obj.sectionId !== call.sectionId || obj.id === portal) continue;
    notes.push(obj.kind === "note" ? obj.name + ": " + noteTextOf(active.doc, obj).slice(0,360) : obj.name);
    if (notes.length >= 12) break;
  }
  const history = lines.filter(l => l.id !== line.id && (l.source !== "agent" || l.replyTo)).slice(-6).map(l => l.speaker + ": " + l.text.slice(0,260)).join("\n");
  const data = await request({name: member.name, role: member.role ?? "builder", history, section: notes.join("\n").slice(0,1100),
    request: line.text.slice(0,1000)}, AbortSignal.any([signal, AbortSignal.timeout(90_000)]));
  if (typeof data.text !== "string" || !data.text.trim()) throw new Error("No answer from the local Council.");
  return data.text.slice(0,1600);
}
