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

const address = (line: HuddleLine) => line.text.trim().replace(/^@|^hey /i, "").toLowerCase();

/** Only a deliberate invitation on this client may run inference. Never react to another agent or replay. */
export function addressedMember(line: HuddleLine, seats: MeetingSeat[], peer: string | undefined,
  invitations: Set<string>) {
  if (!peer || !["typed", "speech"].includes(line.source)) return;
  const text = address(line);
  return seats.find(s => {
    if (!s.council || s.hostPeer !== peer || !s.invitation || !invitations.has(s.invitation)) return false;
    const name = s.name.toLowerCase();
    return text.startsWith(name) && /^[^\p{L}\p{N}]/u.test(text.slice(name.length));
  });
}

export async function councilAnswer(member: MeetingSeat, line: HuddleLine, lines: HuddleLine[],
  boardId: string, portal: string, signal: AbortSignal): Promise<string> {
  const [{ activeBoard }, { liveCouncilSection, councilContext, councilReadback }] = await Promise.all([
    import("../sync/board"), import("./councilContext"),
  ]);
  const active = activeBoard();
  const section = active && liveCouncilSection(active, boardId, portal, member);
  if (!active || !section) throw new Error("Check your Grid connection and the Council seat before asking again.");
  signal.throwIfAborted();
  const task = address(line).slice(member.name.toLowerCase().length).replace(/^[\s,:.?!-]+/, "");
  const readback = councilReadback(active.doc, section, task);
  const data = readback ? { text: readback } : await request({
    name: member.name, role: member.role ?? "builder", ...councilContext(active.doc, section, line, lines),
    request: line.text.slice(0, 1000),
  }, AbortSignal.any([signal, AbortSignal.timeout(90_000)]));
  if (activeBoard() !== active || liveCouncilSection(active, boardId, portal, member) !== section)
    throw new Error("The meeting’s Grid or Council seat changed. Ask again in the live Huddle.");
  if (typeof data.text !== "string" || !data.text.trim()) throw new Error("No answer from the local Council.");
  return data.text.slice(0,1600);
}
