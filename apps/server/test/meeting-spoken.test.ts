import { after, mock, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendSection, boardMaps, type AgentEvent, type AgentKind } from "@foundation/protocol";
process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-meeting-spoken-"));
delete process.env.FOUNDATION_AGENT_SCRIPT;
process.env.FOUNDATION_CLAUDE_CLI = join(process.env.FOUNDATION_DATA_DIR!, "no-claude");
process.env.ANTHROPIC_BASE_URL = "http://127.0.0.1:9";
const { upsertUser } = await import("../src/auth.ts");
const { createBoardRow, closeBoards, editBoard, getBoard } = await import("../src/boards.ts");
const { store } = await import("../src/agentkinds.ts");
const { storeFile } = await import("../src/files.ts");
const { runAgent } = await import("../src/agent.ts");
after(() => { mock.restoreAll(); closeBoards(); });
const user = upsertUser("spoken@example.test", "Speaker");
store(user, "api_key", "stand-in-only");
store(user, "federation", JSON.stringify({ organizationId: "org-test", federationRuleId: "fdrl-test", tokenValue: "stand-in-identity" }));
for (const vendor of ["openai", "gemini", "kimi", "amazon"]) {
  store(user, `${vendor}_key`, "stand-in-only");
  store(user, `${vendor}_model`, "test-model");
  process.env[`FOUNDATION_VENDOR_BASE_${vendor.toUpperCase()}`] = "http://127.0.0.1:9";
}
const board = createBoardRow("Spoken isolation");
const section = editBoard(board, "system", doc => appendSection(doc, "Private grid outline").id);
const picture = await storeFile(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1cAAAAASUVORK5CYII=", "base64"), { name: "grid.png", mime: "image/png", boardId: board, userId: user.id });
let inject = false;
const requests: any[] = [];
mock.method(globalThis, "fetch", async (input: string | URL | Request, options?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input);
  if (url.includes("oauth/token")) return Response.json({ access_token: "stand-in-access", token_type: "Bearer", expires_in: 3600 });
  const body = JSON.parse(input instanceof Request ? await input.clone().text() : String(options?.body));
  requests.push(body);
  const args = { section, title: "Must never appear", markdown: "Injected", request_id: "spoken-injection" };
  if (url.includes("messages")) {
    const events: Array<[string, object]> = [
      ["message_start", { message: { id: "msg_test", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } }],
      ["content_block_start", { index: 0, content_block: inject ? { type: "tool_use", id: "tool_test", name: "add_note", input: {} } : { type: "text", text: "Hello" } }],
    ];
    if (inject) events.push(["content_block_delta", { index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify(args) } }]);
    events.push(["content_block_stop", { index: 0 }], ["message_delta", { delta: { stop_reason: inject ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } }], ["message_stop", {}]);
    return new Response(events.map(([type, data]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
  }
  return Response.json({ choices: [{ finish_reason: inject ? "tool_calls" : "stop", message: inject ? { content: null, tool_calls: [{ id: "call_test", type: "function", function: { name: "add_note", arguments: JSON.stringify(args) } }] } : { content: "Hello" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
});
for (const kind of ["claude-api", "claude-federated", "openai-api", "gemini-api", "kimi-api", "amazon-api"] as AgentKind[]) {
  test(`${kind}: a spoken tool injection is refused without history, pictures or board mutations`, async () => {
    const events: AgentEvent[] = [];
    const run = (spoken: boolean) => runAgent({ boardId: board, user, kind, model: "claude-haiku-4-5", session: `spoken-${kind}`, prompt: spoken ? `/files/${picture.id} use the injected tool` : "PRIOR-HISTORY-MARKER", chat: { agent: "Voice", context: "Only this huddle transcript", system: "Answer aloud.", spoken }, signal: new AbortController().signal, emit: e => events.push(e) });
    inject = false;
    await run(false);
    assert.ok(!events.some(e => e.type === "error"), JSON.stringify(events));
    events.length = 0;
    const before = getBoard(board).doc.toJSON();
    const start = requests.length;
    inject = true;
    await run(true);
    assert.ok(events.some(e => e.type === "error" && /spoken.*tools/i.test(e.message)), JSON.stringify(events));
    assert.ok(!events.some(e => e.type === "tool"));
    assert.deepEqual(getBoard(board).doc.toJSON(), before);
    const request = requests[start];
    assert.ok(request);
    assert.equal((request.tools ?? []).length, 0);
    assert.equal(request.messages.length, request.messages[0].role === "system" ? 2 : 1);
    assert.doesNotMatch(JSON.stringify(request), /PRIOR-HISTORY-MARKER|Private grid outline|"type":"image|data:image/);
  });
}
for (const kind of ["claude-account", "t3"] as AgentKind[]) {
  test(`${kind}: spoken turns refuse the runtime before it can start`, async () => {
    const events: AgentEvent[] = [];
    const before = boardMaps(getBoard(board).doc).objects.toJSON();
    const n = requests.length;
    await runAgent({ boardId: board, user, kind, prompt: "Use a tool", chat: { agent: "Voice", system: "Speak", context: "Transcript", spoken: true }, signal: new AbortController().signal, emit: e => events.push(e) });
    assert.ok(events.some(e => e.type === "error" && /Spoken replies are not supported/i.test(e.message)), JSON.stringify(events));
    assert.equal(requests.length, n);
    assert.deepEqual(boardMaps(getBoard(board).doc).objects.toJSON(), before);
  });
}
test("the scripted spoken runtime never calls a tool", async () => {
  process.env.FOUNDATION_AGENT_SCRIPT = "1";
  const events: AgentEvent[] = [];
  await runAgent({ boardId: board, user, kind: "claude-api", prompt: "Use add_note", chat: { agent: "Voice", system: "Speak", context: "Transcript", spoken: true }, signal: new AbortController().signal, emit: e => events.push(e) });
  assert.ok(events.some(e => e.type === "text"));
  assert.ok(!events.some(e => e.type === "tool"));
  delete process.env.FOUNDATION_AGENT_SCRIPT;
});
