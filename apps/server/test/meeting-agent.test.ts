/** Only a local stand-in receives these synthetic turns. No account or live agent is used. */
import { after, mock, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendSection, boardMaps } from "@foundation/protocol";
import type { HuddleAgentAsk } from "../src/huddles.ts";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-meeting-agent-"));
delete process.env.FOUNDATION_AGENT_SCRIPT;
process.env.FOUNDATION_AGENT_TOOLS = "all";

const requests: Array<{ model: string; messages: Array<{ role: string; content: string }>; tools?: unknown }> = [];
let tool: "spoken" | "schedule" | null = null;
const base = "http://127.0.0.1:9999";
process.env.FOUNDATION_VENDOR_BASE_OPENAI = base;
mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
  if (url === base + "/models") return Response.json({ data: [{ id: "gpt-meeting-test" }] });
  assert.equal(url, base + "/chat/completions");
  requests.push(JSON.parse(String(init.body)));
  const message = tool === "spoken"
    ? { tool_calls: [{ id: "1", function: { name: "add_section", arguments: '{"name":"Unexpected"}' } }] }
    : tool === "schedule"
      ? { tool_calls: [{ id: "2", function: { name: "schedule_meeting", arguments: JSON.stringify({
          section: "Design", name: "Review", starts_at: "2090-03-12T15:00:00Z", duration_minutes: 30,
          attendees: ["ada@example.test"], request_id: "standin-meeting-1",
        }) } }] }
      : { content: "**Ada** owns the prototype." };
  tool = null;
  return Response.json({ choices: [{ message }] });
});

const { upsertUser } = await import("../src/auth.ts");
const { setMember } = await import("../src/members.ts");
const { createBoardRow, editBoard, getBoard, closeBoards } = await import("../src/boards.ts");
const { huddleReply } = await import("../src/chatagents.ts");
const { setVendorKey } = await import("../src/vendors.ts");
const { t3Brief } = await import("../src/t3threads.ts");
const { runAgent } = await import("../src/agent.ts");
after(() => {
  closeBoards();
  mock.restoreAll();
});

test("Codex answers through OpenAI only, with the transcript and no tools or prior turn", async () => {
  const user = upsertUser("ada@example.test", "Ada");
  const line = { id: "line", at: 1, speaker: "Ada", text: "Codex, who owns the prototype?", source: "typed" as const };
  const ask: HuddleAgentAsk = { user, huddleId: "room", agent: "Codex", lines: [line], line, signal: new AbortController().signal };
  await assert.rejects(huddleReply(ask), /OpenAI.*no key/);
  assert.equal(requests.length, 0);
  await setVendorKey(user, "openai", "sk-" + "x".repeat(40));
  assert.equal(await huddleReply(ask), "Ada owns the prototype.");
  const first = requests[0];
  assert.equal(first.model, "gpt-meeting-test");
  assert.equal(first.tools, undefined);
  assert.match(first.messages[1].content, /<huddle .*who owns the prototype/s);
  assert.doesNotMatch(first.messages[0].content, /schedule_meeting/);
  tool = "spoken";
  await assert.rejects(huddleReply({ ...ask, agent: "codex" }), /spoken reply cannot use tools/);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].messages.length, 2);
});

test("a Codex builder seat prepares a meeting on its own board for a person to review", async () => {
  const user = upsertUser("ada@example.test", "Ada");
  await setVendorKey(user, "openai", "sk-" + "x".repeat(40));
  const boardId = createBoardRow("Team");
  setMember(boardId, user.id, "owner");
  const section = editBoard(boardId, "system", (doc) => appendSection(doc, "Design").id);
  const { postAgent, seatKind } = await import("../src/posted.ts");
  const { seat } = postAgent(boardId, section, "api:openai", user, undefined, { alias: "Codex", role: "builder" });
  tool = "schedule";
  requests.length = 0;
  await runAgent({ user, boardId, section, prompt: "Set up a meeting", kind: seatKind(seat), as: seat.alias, emit() {}, signal: new AbortController().signal });
  assert.match(requests[0].messages[0].content, /schedule_meeting.*Never send invitations/);
  assert.ok(requests[0].tools);
  assert.match(requests[1].messages.at(-1)!.content, /draft/);
  const cards = [...boardMaps(getBoard(boardId).doc).objects.values()].filter((o) => o.kind === "panel" && o.panel === "huddle" && o.sectionId === section);
  assert.equal(cards.length, 2);
});

test("only T3 agents with board tools get meeting instructions", () => {
  const brief = { board: "b", section: "Design", person: "Ada", name: "Codex", digest: "", text: "" };
  assert.match(t3Brief({ ...brief, tools: true }), /schedule_meeting.*starts_at.*huddle_transcript/);
  assert.doesNotMatch(t3Brief({ ...brief, tools: false }), /schedule_meeting/);
});
