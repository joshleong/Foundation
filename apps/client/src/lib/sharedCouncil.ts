import type { HuddleLine, MeetingSeat } from "@foundation/protocol";

async function request(body: object, signal: AbortSignal, say?: (sentence: string) => void) {
  const res = await fetch("http://127.0.0.1:31442/turn", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer", signal,
  });
  if (!res.ok) throw new Error(res.status === 429 ? "The Council is answering another question." : "The local Council is unavailable.");
  return say && res.headers.get("Content-Type") === "application/x-ndjson" ? spokenTurn(res, say) : res.json();
}

/** An answer sent as it is written: each finished sentence, then the whole of it (scripts/meeting-voice/council.mjs).
 * A companion that doesn't know how answers whole, as it always has. */
export async function spokenTurn(res: Response, say: (sentence: string) => void): Promise<{ text?: string }> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  let answer: { text?: string } = {};
  for (let part; !(part = await reader.read()).done;) {
    const lines = (rest + part.value).split("\n");
    rest = lines.pop()!;
    for (const line of lines) {
      if (!line.trim()) continue;
      const data = JSON.parse(line) as { say?: unknown; text?: unknown };
      if (typeof data.say === "string") say(data.say);
      if (typeof data.text === "string") answer = { text: data.text };
    }
  }
  return answer;
}

export async function localCouncilName() {
  if (!["http://localhost:31440", "http://localhost:26741"].includes(location.origin)) return;
  const info = await request({probe: true}, AbortSignal.timeout(2500));
  return typeof info.model === "string" ? info.model : undefined;
}

/** Read the model in ahead of the first question: from a person's invitation, never from showing the list */
export const warmCouncil = () => void request({ probe: true, warm: true }, AbortSignal.timeout(2500)).catch(() => {});

/** Someone has begun to speak to it: it reads the section's notes while they do, so the question is all that is left. */
export async function prepareCouncil(member: MeetingSeat, lines: HuddleLine[], boardId: string, portal: string) {
  const [{ activeBoard }, { liveCouncilSection, councilContext }] = await Promise.all([import("../sync/board"), import("./councilContext")]);
  const active = activeBoard();
  const section = active && liveCouncilSection(active, boardId, portal, member);
  if (!active || !section) return;
  const nothing = { id: "", at: 0, source: "speech", speaker: "", text: "" } as HuddleLine;
  await request({ prepare: true, name: member.name, role: member.role ?? "builder", ...councilContext(active.doc, section, nothing, lines) },
    AbortSignal.timeout(4000)).catch(() => {}); // an older companion doesn't know how
}

const HELLO = /^(?:(?:hey|hi|hello|okay|ok)[^\p{L}\p{N}@]+)+/u;

/** What a line asks of the agent it calls by name: first ("Hey Owen, …") or last ("…, Owen?"); undefined when it doesn't
 * call them. The shared server holds the same rule (apps/chatserver huddle_council.rs, addressed_task) and checks every
 * answer against it; apps/chatserver/tests/addressed.json keeps the two alike. */
export function addressedTask(text: string, name: string): string | undefined {
  const line = text.trim().toLowerCase();
  name = name.toLowerCase();
  const start = line.replace(HELLO, "").replace(/^@+/, "");
  if (start.startsWith(name) && !/^[\p{L}\p{N}]/u.test(start.slice(name.length)))
    return start.slice(name.length).replace(/^[^\p{L}\p{N}]+/u, "");
  const said = line.replace(/[\s.!?…]+$/u, "");
  if (!said.endsWith(name)) return;
  const before = said.slice(0, -name.length).replace(/@+$/, "").trimEnd();
  return before.endsWith(",") && before.length > 1 ? before.slice(0, -1).trim() : undefined;
}

const words = (text: string) => text.toLowerCase().replace(/['’]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];

/** A recogniser writes these down for a breath, a cough or a hum: with nobody named, they ask nothing */
const NOTHING = new Set(["", "thank you", "thanks", "thanks for watching", "you", "bye", "okay", "ok", "so", "um", "uh", "hmm", "mm", "mhm", "yeah"]);

/** An agent's own voice, heard back by the microphone: the pairs of words in it are the agent's, in its order */
function echoed(text: string, lines: HuddleLine[], speaking: boolean) {
  const said = words(text);
  if (said.length < 3) return speaking;
  const pairs = said.slice(1).map((w, i) => said[i] + " " + w);
  return lines.filter(l => l.source === "agent").slice(-2).some(({ text: own }) => {
    const theirs = " " + words(own).join(" ") + " ";
    return pairs.filter(p => theirs.includes(" " + p + " ")).length >= pairs.length * 0.7;
  });
}

export interface Asked { member: MeetingSeat; /** what is asked, without the name */ task: string; /** called by name: only then may it write */ named: boolean }

/** Whom a person's line is for, among the agents invited from this client: the one it calls by name or, with one person and
 * one agent in the call, that agent. Never another agent's line, a replay, or the agent's own voice coming back. */
export function askedMember(line: HuddleLine, call: { agents: MeetingSeat[]; you?: string; alone: boolean; lines: HuddleLine[]; speaking: boolean },
  invitations: Set<string>): Asked | undefined {
  if (!call.you || !["typed", "speech"].includes(line.source)) return;
  const mine = call.agents.filter(s => s.council && s.hostPeer === call.you && s.invitation && invitations.has(s.invitation));
  for (const member of mine) {
    const task = addressedTask(line.text, member.name);
    if (task !== undefined) return { member, task, named: true };
  }
  if (!call.alone || call.agents.length !== 1 || mine.length !== 1) return;
  if (line.source === "speech" && (NOTHING.has(words(line.text.replace(/\[[^\]]*\]|\([^)]*\)/g, "")).join(" ")) || echoed(line.text, call.lines, call.speaking))) return;
  return { member: mine[0], task: line.text.trim(), named: false };
}

/** What needs no model: a hello, "can you hear me", thanks. Said at once, the way a person would. */
export function smallTalk(task: string, name: string, line: Pick<HuddleLine, "source" | "speaker">): string | undefined {
  const said = words(task).join(" ");
  const is = (re: RegExp) => re.test(said);
  const you = line.speaker.trim().split(/\s+/)[0];
  if (!said) return "I’m here. What do you need?";
  if (is(/^(?:(?:hello|hi|hey|okay|ok|so|testing|test|mic check|one two(?: three)?) )*(?:(?:can|do) you hear (?:me|us)|are you (?:there|here|listening|with me))(?: (?:now|okay|ok|alright|properly|at all))?$/) || is(/^(?:testing|test|mic check|one two(?: three)?)(?: (?:testing|test|one two(?: three)?))*$/))
    return line.source === "speech" ? "Yes, I can hear you." : "Yes, I’m here.";
  if (is(/^(?:hello|hi|hey|good (?:morning|afternoon|evening)|morning)(?: (?:there|again|hello|hi))*$/)) return `Hi${you ? " " + you : ""}. What are we working on?`;
  if (is(/^(?:(?:hello|hi|hey) )?(?:how are you(?: doing)?|hows it going|whats up)(?: today)?$/)) return "Good, thanks. What are we working on?";
  if (is(/^(?:(?:okay|ok|great|perfect|cool|nice|no) )?(?:thanks|thank you|cheers)(?: (?:so much|very much|a lot|for that|that helps|thats all))?$/)) return "Any time.";
  if (is(/^(?:never ?mind|forget it|thats all|nothing|stop)(?: thanks| thank you)?$/)) return "Okay.";
  if (is(/^(?:who are you|whats your name|what is your name|what (?:can|do) you do|how can you help(?: me| us)?|what can you help (?:me|us )?with)$/))
    return `I’m ${name}. I can read this section’s notes and talk things through. Start with my name when you want a note, checklist or table on the grid.`;
}

const WRITES = /^(?:(?:please|can you|could you|would you|will you|lets|let us|id like you to|i need you to) )*(?:make|create|build|add|write|draft|put|capture|save|post) (?:\S+ ){0,6}(?:note|card|check ?list|table|spreadsheet)\b/;

const MISSED = "Sorry, I didn’t get that one. Can you say it another way?";

/** The agent always says something back: when its model can't, it says so. "Sorry, I" is how the shared server knows
 * such words are no draft (declined_draft), so they never become a card. */
export async function councilAnswer({ member, task, named }: Asked, line: HuddleLine, lines: HuddleLine[],
  boardId: string, portal: string, signal: AbortSignal, say?: (sentence: string) => void): Promise<string> {
  const [{ activeBoard }, { liveCouncilSection, councilContext, councilReadback }] = await Promise.all([
    import("../sync/board"), import("./councilContext"),
  ]);
  const active = activeBoard();
  const section = active && liveCouncilSection(active, boardId, portal, member);
  if (!active || !section) throw new Error("Check your Grid connection and the Council seat before asking again.");
  signal.throwIfAborted();
  const ready = smallTalk(task, member.name, line) ??
    (!named && WRITES.test(words(task).join(" ")) ? "Start with my name and I’ll put that on the grid." : councilReadback(active.doc, section, task.toLowerCase()));
  const data = ready ? { text: ready } : await request({
    name: member.name, role: member.role ?? "builder", ...councilContext(active.doc, section, line, lines),
    request: line.text.slice(0, 1000), ...(say ? { stream: true } : {}),
  }, AbortSignal.any([signal, AbortSignal.timeout(90_000)]), say).catch((err: unknown) => {
    signal.throwIfAborted();
    // fetch's own failure: nothing is listening
    return { text: err instanceof TypeError ? "Sorry, I can’t think right now. The model I use isn’t running on this computer." : MISSED };
  });
  if (activeBoard() !== active || liveCouncilSection(active, boardId, portal, member) !== section)
    throw new Error("The meeting’s Grid or Council seat changed. Ask again in the live Huddle.");
  return typeof data.text === "string" && data.text.trim() ? data.text.slice(0, 1600) : MISSED;
}
