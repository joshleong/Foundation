/**
 * Foundation's own T3 on the 0.1 contract (orchestration protocol 2), the one its pinned T3 speaks
 * (src/t3pin.json), against the stand-in as T3 0.1.14 (t3-standin.mjs, T3_STANDIN_VERSION). The stand-in
 * refuses what the real 0.1.14 refuses: a socket that doesn't ask for protocol 2, the old HTTP dispatch
 * route, and a `providers` settings patch. So a pass here means Foundation spoke the new contract.
 *
 * Checked: the same sign-in, then the socket on protocol 2; the board's tools land on the built-in Claude
 * agent through `providerInstances`, and the preview tunnel is turned off; a thread is started with
 * `projects.mutate` + `orchestration.launchThread`, continued with `message.dispatch` (queued behind a run
 * under way, at once when at rest) and stopped with `thread.stop`, always supervised; the shell stream's new
 * names and thread shape are read into the same work rows, with what a thread waits on, why it failed and
 * its folder; adding and turning on agents writes the new settings layout. The 0.0.44 contract is checked in
 * t3host.test.ts and t3threads.test.ts. Nothing here runs a real agent.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { standinLauncher } from "./t3-standin.ts";

const dir = mkdtempSync(join(tmpdir(), "foundation-t3host-v2-"));
process.env.FOUNDATION_DATA_DIR = join(dir, "data");
process.env.FOUNDATION_ADMIN_EMAILS = "";
process.env.FOUNDATION_T3_PORT = String(27000 + Math.floor(Math.random() * 2000));
process.env.FOUNDATION_T3_READY_MS = "8000";
process.env.T3_CLI = standinLauncher(dir, { T3_STANDIN_DIR: dir, T3_STANDIN_VERSION: "0.1.14" });

const { startT3, stopT3, t3Host, startT3Thread, continueT3Thread, interruptT3Thread, addT3Agent, enableT3Agent, BOARD_TOOL_ARGS } = await import("../src/t3host.ts");

after(() => {
  stopT3();
});

const file = (name: string) => join(dir, name);
const json = (name: string) => JSON.parse(readFileSync(file(name), "utf8"));
const sent = () => (existsSync(file("dispatch.json")) ? (json("dispatch.json") as Array<Record<string, any>>) : []);
const until = async (what: string, ok: () => boolean, ms = 6000) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) assert.fail(`waited ${ms} ms for: ${what} (state: ${JSON.stringify(t3Host())}, sent: ${JSON.stringify(sent())})`);
    await new Promise((r) => setTimeout(r, 30));
  }
};
const tell = (c: object) => writeFileSync(file("control.json"), JSON.stringify({ ...c, n: Math.random() }));
const work = (id: string) => t3Host().work.find((w) => w.id === id);
const folder = join(dir, "work", "parts");
let threadId = "";

test("Start signs in to a T3 0.1 and opens its socket on protocol 2; the board's tools and a closed preview tunnel are in its settings", async () => {
  const s = await startT3("Ada");
  assert.equal(s.state, "running", s.detail);
  assert.deepEqual([s.version, s.computer, s.source, s.startedBy, s.leftOn], ["0.1.14", "STANDIN-PC", "named", "Ada", true]);
  await until("the providers", () => t3Host().agents.length === 2);
  assert.deepEqual(t3Host().agents.map((a) => [a.id, a.state, a.boardTools]), [["claudeAgent", "ready", true], ["codex", "missing", false]]);
  // the built-in Claude agent's launch line, through providerInstances (a `providers` patch is refused by 0.1)
  assert.equal(json("builtin.json").launchArgs, BOARD_TOOL_ARGS);
  // 0.1's preview tunnel is on until told otherwise: Foundation turns it off
  assert.equal(json("tunnel.json").enablePreviewTunnel, false);
  assert.deepEqual(t3Host().work, []);
});

test("a thread starts with projects.mutate and orchestration.launchThread, supervised, in its own folder, under the title given", async () => {
  const started = await startT3Thread({ agent: "claudeAgent", title: "Parts list", text: "Price the parts", folder, projectTitle: "Foundation · parts" });
  threadId = started.threadId;
  assert.equal(started.model, "claude-opus-5-5");
  const [project, launch] = sent();
  assert.equal(sent().length, 2);
  assert.deepEqual(
    { rpc: project.rpc, type: project.type, title: project.title, workspaceRoot: project.workspaceRoot, make: project.createWorkspaceRootIfMissing, extra: Object.keys(project).filter((k) => !["rpc", "type", "commandId", "projectId", "title", "workspaceRoot", "createWorkspaceRootIfMissing"].includes(k)) },
    { rpc: "projects.mutate", type: "project.create", title: "Foundation · parts", workspaceRoot: folder, make: true, extra: [] },
  );
  assert.equal(launch.rpc, "orchestration.launchThread");
  assert.deepEqual(
    { threadId: launch.threadId, projectId: launch.projectId, title: launch.title, generateTitle: launch.generateTitle, modelSelection: launch.modelSelection, runtimeMode: launch.runtimeMode, interactionMode: launch.interactionMode, workspaceStrategy: launch.workspaceStrategy, creationSource: launch.creationSource, text: launch.initialMessage.text, attachments: launch.initialMessage.attachments },
    { threadId, projectId: project.projectId, title: "Parts list", generateTitle: false, modelSelection: { instanceId: "claudeAgent", model: "claude-opus-5-5" }, runtimeMode: "approval-required", interactionMode: "default", workspaceStrategy: { type: "root" }, creationSource: "web", text: "Price the parts", attachments: [] },
  );
  assert.match(launch.commandId, /^[0-9a-f-]{36}$/);
  // the shell stream's `thread.updated` is read into the same row, with the folder it works in
  await until("the thread at work", () => work(threadId)?.state === "working");
  const { updatedAt, createdAt, ...row } = work(threadId)!;
  assert.deepEqual(row, { id: threadId, title: "Parts list", project: "Foundation · parts", agent: "claudeAgent", model: "claude-opus-5-5", state: "working", folder });
  assert.ok(!Number.isNaN(Date.parse(updatedAt)), "its last activity is a time");
  assert.ok(createdAt === undefined || !Number.isNaN(Date.parse(createdAt)), "when it was made, when T3 says, is a time");
  // a second thread in the same folder reuses the project
  await startT3Thread({ agent: "claudeAgent", title: "Again", text: "And the bolts", folder, projectTitle: "Foundation · parts" });
  assert.deepEqual(sent().slice(2).map((c) => c.rpc), ["orchestration.launchThread"]);
  assert.equal(sent()[2].projectId, project.projectId);
});

test("waiting on a person, a follow-up queued behind it, at rest, a follow-up that runs at once", async () => {
  tell({ do: "approve", id: threadId });
  await until("waiting for approval", () => work(threadId)?.state === "waiting");
  assert.equal(work(threadId)?.waitingFor, "approval");
  const before = sent().length;
  await continueT3Thread(threadId, "Also the washers");
  const queued = sent()[before];
  assert.deepEqual(
    { rpc: queued.rpc, type: queued.type, threadId: queued.threadId, text: queued.text, attachments: queued.attachments, modelSelection: queued.modelSelection, dispatchMode: queued.dispatchMode, createdBy: queued.createdBy, creationSource: queued.creationSource },
    { rpc: "orchestration.dispatchCommand", type: "message.dispatch", threadId, text: "Also the washers", attachments: [], modelSelection: { instanceId: "claudeAgent", model: "claude-opus-5-5" }, dispatchMode: { type: "queue_after_active" }, createdBy: "user", creationSource: "web" },
  );
  // a follow-up never loosens a thread: it carries no runtime mode of its own (the thread was made supervised)
  assert.equal("runtimeMode" in queued, false);
  tell({ do: "finish", id: threadId });
  await until("at rest", () => work(threadId)?.state === "idle");
  assert.equal(work(threadId)?.waitingFor, undefined);
  await continueT3Thread(threadId, "Now the total");
  assert.deepEqual(sent().at(-1)!.dispatchMode, { type: "start_immediately" });
  await until("at work again", () => work(threadId)?.state === "working");
});

test("a thread is stopped with thread.stop; a failed one says why; an archived one leaves the pane", async () => {
  await interruptT3Thread(threadId);
  const stop = sent().at(-1)!;
  assert.deepEqual({ rpc: stop.rpc, type: stop.type, threadId: stop.threadId }, { rpc: "orchestration.dispatchCommand", type: "thread.stop", threadId });
  await until("stopped: at rest", () => work(threadId)?.state === "idle");
  tell({ do: "fail", id: threadId });
  await until("failed", () => work(threadId)?.state === "error");
  assert.equal(work(threadId)?.error, "The provider stopped answering.");
  const had = t3Host().work.length;
  tell({ do: "archive", id: threadId });
  await until("archived: gone", () => !work(threadId));
  assert.equal(t3Host().work.length, had - 1);
});

test("a turn T3 refuses says so in T3's words; nothing goes over the old HTTP route", async () => {
  await assert.rejects(startT3Thread({ agent: "claudeAgent", title: "No", text: "REFUSE this", folder, projectTitle: "Foundation · parts" }), /the provider refused this turn/);
  await assert.rejects(continueT3Thread("not-a-thread", "hello"), /doesn't have that thread/);
  // every command this file sent went over the socket (the stand-in's HTTP dispatch is 404 on 0.1, and it records only what it took)
  assert.ok(sent().every((c) => typeof c.rpc === "string"));
  const r = await fetch(`http://127.0.0.1:${t3Host().port}/api/orchestration/dispatch`, { method: "POST", body: "{}" });
  assert.notEqual(r.status, 200);
});

test("adding and turning on agents writes 0.1's settings: instances only, the built-in agent's entry kept, the key T3's alone", async () => {
  const agents = await addT3Agent({ preset: "kimi", where: "cloud", apiKey: "sk-secret-kimi" });
  assert.ok(agents.some((a) => a.id === "kimi-cloud"));
  const kept = json("settings.json");
  assert.deepEqual(Object.keys(kept), ["kimi-cloud"]);
  assert.equal(kept["kimi-cloud"].driver, "claudeAgent");
  assert.equal(kept["kimi-cloud"].config.launchArgs, BOARD_TOOL_ARGS);
  // replacing the map didn't drop the built-in Claude agent's launch line
  assert.equal(json("builtin.json").launchArgs, BOARD_TOOL_ARGS);
  // the key is T3's: never in what Foundation says back
  assert.equal(JSON.stringify(t3Host()).includes("sk-test-kimi"), false);
  // a built-in agent that is off (Codex here stands for one) is turned on as the instance named after its driver
  await enableT3Agent("codex");
  const after = json("settings.json");
  assert.deepEqual([after.codex.driver, after.codex.enabled], ["codex", true]);
  assert.ok(after["kimi-cloud"], "and the added agent is still there");
  assert.equal(json("builtin.json").launchArgs, BOARD_TOOL_ARGS);
});
