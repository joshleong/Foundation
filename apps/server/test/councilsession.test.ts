/**
 * A council in dialog (councilsession.ts; protocol council.ts).
 *
 *  - the state machine, who plays what and how the agents' words are read, as pure functions;
 *  - on the scripted runtime: a session runs its phases in order, a reading turn's write is refused and a builder's
 *    lands, the bound and Stop end it and nothing runs after, a failed lead fails it, a missing role is skipped and
 *    said, request_id replays, one session runs per place, a turn given withheld words is private (and withheld from
 *    another reader), no turn calls in help, and a restart stops what was running;
 *  - over HTTP with a stand-in vendor (the real vendor runtime, no network): a full session with a ChatGPT challenger
 *    in order frame → challenge → revise → build ×2 → review (sent back) → rework ×2 → review → consolidate; the seat's
 *    kind and model are the server's (a runtime or kind in the body is ignored); a viewer, an agent bearer and the
 *    service token can't start one.
 */

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer as createHttp, type IncomingMessage } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { CouncilPhaseId, CouncilRole, CouncilSessionState, CouncilTurn } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-councilsession-"));
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
process.env.FOUNDATION_AGENT_SCRIPT = "1";
process.env.FOUNDATION_SCRIPT_STEP_MS = "5";
process.env.FOUNDATION_CREW_TRAVEL_MS = "0";
process.env.FOUNDATION_STARTER_DIR = "";

const P = await import("@foundation/protocol");
const { upsertUser } = await import("../src/auth.ts");
const { createBoardRow, closeBoards, editBoard, getBoard } = await import("../src/boards.ts");
const { _resetCrew, joinCrew, leaveCrew } = await import("../src/crew.ts");
const { runTool } = await import("../src/tools.ts");
const { postAgent, setSeatRole } = await import("../src/posted.ts");
const { run, one } = await import("../src/db.ts");
const S = await import("../src/councilsession.ts");

const ada = upsertUser("ada@formindustries.com", "Ada Lovelace");
const kai = upsertUser("kai@formindustries.com", "Kai Moreno");

// ---------- pure ----------

const seat = (id: string, role?: "lead" | "builder" | "challenger" | "reviewer") => ({ id, name: id, provider: "claude", ...(role ? { role } : {}) });

test("seatsFor: one lead (the first seat when none has the role), every challenger and builder, one reviewer", () => {
  const c = P.seatsFor([seat("a", "builder"), seat("b", "challenger"), seat("c", "lead"), seat("d"), seat("e", "reviewer"), seat("f", "reviewer")]);
  assert.equal(c.lead?.id, "c");
  assert.deepEqual(c.challengers.map((s) => s.id), ["b"]);
  assert.deepEqual(c.builders.map((s) => s.id), ["a", "d"], "a seat with no role builds");
  assert.equal(c.reviewer?.id, "e");
  const none = P.seatsFor([seat("x", "builder"), seat("y", "builder")]);
  assert.equal(none.lead?.id, "x", "no lead: the first seat leads");
  assert.deepEqual(none.builders.map((s) => s.id), ["y"], "and plays nothing else");
  assert.equal(P.seatsFor([]).lead, null);
  assert.equal(P.fullRuns(c), 1 + 1 + 1 + 2 + 1 + 2 + 1 + 1);
});

test("nextPhase: the method in order, one rework at most and only when it fits, and an ended session stays ended", () => {
  const cast = P.seatsFor([seat("l", "lead"), seat("c", "challenger"), seat("b"), seat("r", "reviewer")]);
  const verdict = (sendBack: boolean) => ({ score: 2, sendBack, reasons: [], proofRun: false });
  const turn = (phase: CouncilPhaseId, v?: boolean): CouncilTurn => ({ session: "s", n: 0, phase, role: P.phaseOf(phase).role, seat: "x", name: "x", dependsOn: [], state: "answered", private: false, ...(v === undefined ? {} : { verdict: verdict(v) }) });
  const s = (state: CouncilSessionState, turns: CouncilTurn[] = [], reworked = false, maxTurns = 12) => ({ state, turns, reworked, maxTurns, cast });
  assert.equal(P.nextPhase(s("frame")), "challenge");
  assert.equal(P.nextPhase(s("challenge")), "revise");
  assert.equal(P.nextPhase(s("revise")), "build");
  assert.equal(P.nextPhase(s("build")), "review");
  assert.equal(P.nextPhase(s("review", [turn("review", true)])), "rework");
  assert.equal(P.nextPhase(s("review", [turn("review", false)])), "consolidate");
  assert.equal(P.nextPhase(s("review", [turn("review", true)], true)), "consolidate", "at most one rework");
  const used = [turn("frame"), turn("challenge"), turn("revise"), turn("build"), turn("review", true)];
  assert.equal(P.nextPhase(s("review", used, false, 7)), "consolidate", "a rework that wouldn't leave room to review and consolidate isn't taken");
  assert.equal(P.nextPhase(s("review", used, false, 8)), "rework");
  assert.equal(P.nextPhase(s("rework")), "review");
  assert.equal(P.nextPhase(s("consolidate")), "done");
  for (const end of ["done", "stopped", "failed"] as const) assert.equal(P.nextPhase(s(end)), end);
});

test("the agents' words, read leniently: a verdict, the proof, the rejected objections; the frame carries Josh's method", () => {
  assert.deepEqual(P.parseVerdict('ok\n```json\n{"score": 4, "sendBack": "true", "reasons": ["a", 3, "b"], "proofRun": true, "proofResult": "green", "proofPassed": true}\n```'), { score: 4, sendBack: true, reasons: ["a", "b"], proofRun: true, proofResult: "green", proofPassed: true });
  assert.deepEqual(P.parseVerdict("no json here"), { score: null, sendBack: false, reasons: [], proofRun: false }, "unreadable: no score, no send-back");
  assert.equal(P.parseVerdict('```json\n{"score": 9, "sendBack": true}\n```').score, null, "out of range");
  assert.equal(P.parseVerdict('```json\n{broken\n```').sendBack, false);
  assert.equal(P.parseVerdict('Verdict {"score": 3, "sendBack": false}').score, 3, "a bare object with a score");
  assert.equal(P.parseProof("Goal: x\n**Proof:** npm test passes\nmore"), "npm test passes");
  assert.equal(P.parseProof("nothing"), undefined);
  assert.deepEqual(P.parseRejected("Accepted: 1 — fine\nRejected: 2. colliding — names\n- Rejected: 3 — no"), ["2. colliding — names", "3 — no"]);
  assert.equal(P.proofStanding(undefined), "not run");
  assert.equal(P.proofStanding({ score: 4, sendBack: false, reasons: [], proofRun: true, proofPassed: true }), "run: passed");
  assert.equal(P.proofStanding({ score: 4, sendBack: false, reasons: [], proofRun: true, proofPassed: false }), "run: failed");
  const cast = P.seatsFor([seat("Neon", "lead"), seat("Astra", "challenger"), seat("Wren")]);
  const frame = P.phasePrompt("frame", { ask: "Make it", seat: "Neon", cast, earlier: [] });
  const order = ["1. Add what a top professional", "2. Name the specific methods", "4. Say what, other than you or me", "5. You are the intelligent architect", "5A. Use Astra by ChatGPT"].map((w) => frame.indexOf(w));
  assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), "Josh's words, in his order");
  assert.match(frame, /Proof: <the proof>/);
  assert.ok(frame.startsWith("Council session · frame · the ask: “Make it”"));
  const build = P.phasePrompt("build", { ask: "Make it", seat: "Wren", cast: P.seatsFor([seat("L", "lead"), seat("A"), seat("B")]), earlier: [{ n: 1, phase: "frame", role: "lead", name: "L", text: "plan" }] });
  assert.match(build, /concurrent_work before you change a card/);
  assert.ok(build.split("\n")[0].length < 260 && !build.split("\n")[0].includes("plan"), "the first line never carries an earlier turn's words");
});

// ---------- on the scripted runtime ----------

function grid(name: string) {
  const id = createBoardRow(name);
  editBoard(id, "test", (doc) => P.appendSection(doc, "Council work"));
  return id;
}
const sit = (board: string, role: CouncilRole, key = "claude", alias?: string) => postAgent(board, "*", key, ada, undefined, { role, ...(alias ? { alias } : {}) }).seat;
const ended = async (board: string, id: string, who = ada) => {
  for (let i = 0; i < 400; i++) {
    const s = S.councilSession(board, id, who);
    if (["done", "stopped", "failed"].includes(s.state)) return s;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error("the session didn't end");
};
const notes = (board: string) => [...P.boardMaps(getBoard(board).doc).objects.values()].filter((o) => o.kind === "note").map((o) => o.name);

test("a session runs the method in order: the challenger's write is refused, the builders' land, one rework, the proof and the dispute kept", async () => {
  const g = grid("Dialog");
  sit(g, "lead", "claude", "Neon");
  const astra = sit(g, "challenger", "api:openai", "Astra");
  assert.equal(astra.alias, "Astra");
  assert.equal(astra.kind, "openai-api");
  sit(g, "builder", "claude", "Wren");
  sit(g, "builder", "claude", "Pip");
  sit(g, "reviewer", "claude", "Garnet");
  assert.throws(() => sit(g, "builder", "claude", "astra"), /already goes by/);
  const s0 = S.startSession(g, ada, { place: "board", ask: "Lay out the plan [writes]", maxTurns: 12, request_id: "go1" });
  assert.equal(s0.maxTurns, 12);
  const s = await ended(g, s0.id);
  assert.equal(s.state, "done", s.note);
  assert.deepEqual(s.turns.map((t) => t.phase), ["frame", "challenge", "revise", "build", "build", "review", "rework", "rework", "review", "consolidate"]);
  assert.deepEqual(s.turns.map((t) => t.name), ["Neon", "Astra", "Neon", "Wren", "Pip", "Garnet", "Wren", "Pip", "Garnet", "Neon"]);
  assert.ok(s.turns.every((t) => t.state === "answered" && t.runId), "every turn answered, each tied to its run");
  assert.equal(new Set(s.turns.map((t) => t.runId)).size, 10);
  assert.deepEqual(s.turns[1].dependsOn, [1], "the challenge was given the frame");
  assert.equal(s.turns[5].verdict?.sendBack, true);
  assert.equal(s.turns[8].verdict?.sendBack, false);
  assert.equal(P.proofStanding(s.turns[8].verdict), "run: passed");
  assert.equal(s.reworked, true);
  assert.match(s.proof ?? "", /read_board lists a note/);
  assert.deepEqual(s.disputed, ["2. builders colliding — each writes a note named for itself."]);
  assert.match(s.turns[1].text ?? "", /refused: This turn only reads/, "the challenger tried to write and couldn't");
  const made = notes(g);
  assert.ok(!made.includes("The challenger's note"));
  for (const n of ["Wren's part", "Pip's part", "Wren's fix", "Pip's fix"]) assert.ok(made.includes(n), `${n} landed`);
  // the conversation keeps the ask as a council line
  assert.equal(s.line.startsWith("cl_"), true);
  // the same request_id is the same session
  assert.equal(S.startSession(g, ada, { place: "board", ask: "again", request_id: "go1" }).id, s0.id);
});

test("the bound ends it, and every run started counts", async () => {
  const g = grid("Bound");
  sit(g, "lead");
  sit(g, "challenger");
  sit(g, "builder");
  const s = await ended(g, S.startSession(g, ada, { place: "board", ask: "Bounded", maxTurns: 3 }).id);
  assert.equal(s.state, "done");
  assert.match(s.note ?? "", /bound of 3 runs, before build/);
  assert.equal(P.runsUsed(s), 3);
  assert.equal(P.clampTurns(99), 12);
  assert.equal(P.clampTurns(1), 3);
});

test("Stop ends it and no further run starts; a second session on the place is refused while one runs", async () => {
  const g = grid("Stop");
  sit(g, "lead");
  sit(g, "challenger");
  const s0 = S.startSession(g, ada, { place: "board", ask: "Take it slowly" });
  assert.throws(() => S.startSession(g, ada, { place: "board", ask: "Another" }), /already running/);
  assert.throws(() => S.stopSession(g, s0.id, kai), /Only the person who started it/);
  for (let i = 0; i < 1000 && !S.councilSession(g, s0.id, ada).turns.length; i++) await new Promise((r) => setTimeout(r, 20));
  const stopped = S.stopSession(g, s0.id, ada);
  assert.equal(stopped.state, "stopped");
  await new Promise((r) => setTimeout(r, 1500));
  const s = S.councilSession(g, s0.id, ada);
  assert.equal(s.turns.length, 1, "only the turn at work when Stop came");
  assert.equal(s.turns[0].state, "none");
  assert.match(s.turns[0].reason ?? "", /Stopped/);
  const run0 = one<{ status: string }>("select status from agent_runs where id = ?", s.turns[0].runId);
  assert.equal(run0?.status, "stopped");
  // the place is free again
  const next = S.startSession(g, ada, { place: "board", ask: "Now quickly [pass]" });
  assert.equal((await ended(g, next.id)).state, "done");
});

test("a failed lead fails the session; a missing role is skipped and the session says so", async () => {
  const g = grid("Fail");
  sit(g, "builder");
  const f = await ended(g, S.startSession(g, ada, { place: "board", ask: "Go [fail]" }).id);
  assert.equal(f.state, "failed");
  assert.match(f.note ?? "", /lead's frame turn failed/);
  assert.equal(f.turns.length, 1);
  const s = await ended(g, S.startSession(g, ada, { place: "board", ask: "Alone" }).id);
  assert.equal(s.state, "done");
  assert.deepEqual(s.turns.map((t) => [t.phase, t.state]), [["frame", "answered"], ["challenge", "skipped"], ["revise", "answered"], ["build", "skipped"], ["review", "skipped"], ["consolidate", "answered"]]);
  assert.match(s.turns[1].reason ?? "", /No challenger on this council/);
  assert.equal(P.runsUsed(s), 3, "a skipped phase is no run");
});

test("a turn given words withheld from the grid is private, and withheld from another reader", async () => {
  const g = grid("Private");
  sit(g, "lead");
  sit(g, "challenger");
  const s = await ended(g, S.startSession(g, ada, { place: "board", ask: "Look [private]" }).id);
  assert.equal(s.state, "done", s.note);
  const [frame, challenge, revise] = s.turns;
  assert.equal(frame.private, false);
  assert.equal(challenge.private, true, "it read beyond the grid");
  assert.equal(revise.private, true, "it was given the challenger's words");
  assert.ok(revise.text, "its person reads it");
  const forKai = S.councilSession(g, s.id, kai);
  assert.ok(forKai.turns[0].text, "the frame read only the grid: everyone's");
  for (const t of forKai.turns.slice(1)) {
    if (t.state !== "answered") continue;
    assert.equal(t.text, undefined, `${t.phase} withheld`);
    assert.ok(t.withheld);
  }
  assert.deepEqual(forKai.disputed, [], "the rejected objections came from a private turn");
  assert.equal(forKai.turns[1].agentSession, undefined, "someone else's session isn't handed out");
  // the ask of a run given private words isn't shown on the timeline either
  const ask = one<{ data_json: string }>("select data_json from timeline_events where kind = 'chat.ask' and ref_id = ?", revise.runId);
  assert.equal(JSON.parse(ask!.data_json)._shown, false);
});

test("a council turn: a reading one writes nothing (inner run_code calls included); none calls in help", async () => {
  const g = grid("Turns");
  const reads = joinCrew({ boardId: g, userId: ada.id, userName: ada.name, runId: "run_t1", task: "t" });
  reads.councilTurn = "reads";
  const ctx = { boardId: g, actor: reads.name, userId: ada.id, crew: reads.id };
  await assert.rejects(runTool(ctx, "add_note", { title: "x", markdown: "y" }), /This turn only reads/);
  assert.ok(await runTool(ctx, "read_board", {}));
  const code = (await runTool(ctx, "run_code", { code: "return await foundation.add_note({ title: 'x', markdown: 'y' })" })) as { error?: { message: string } };
  assert.match(code.error?.message ?? "", /only reads/);
  const builds = joinCrew({ boardId: g, userId: ada.id, userName: ada.name, runId: "run_t2", task: "t" });
  builds.councilTurn = "builds";
  const bctx = { boardId: g, actor: builds.name, userId: ada.id, crew: builds.id };
  assert.ok(await runTool(bctx, "add_note", { title: "built", markdown: "y" }));
  await assert.rejects(runTool(bctx, "call_in_help", { task: "do the other half of it" }), /outside the number of runs/);
  leaveCrew(reads, "done");
  leaveCrew(builds, "done");
});

test("a council's reading turns leave the grid as it was: no activity line of their prompt (so none of a private turn's words), and the board's state vector unchanged", async () => {
  const Y = await import("yjs");
  const g = grid("Reading turns");
  sit(g, "lead");
  sit(g, "challenger");
  const doc = getBoard(g).doc;
  const before = Y.encodeStateVector(doc);
  const activityBefore = P.boardMaps(doc).activity.length;
  // frame, challenge (it reads the asker's channels: private), revise (given those words), consolidate: every one reads
  const s = await ended(g, S.startSession(g, ada, { place: "board", ask: "Quietly [private]" }).id);
  assert.equal(s.state, "done", s.note);
  assert.deepEqual(s.turns.map((t) => [t.phase, t.state]), [["frame", "answered"], ["challenge", "answered"], ["revise", "answered"], ["build", "skipped"], ["review", "skipped"], ["consolidate", "answered"]]);
  assert.ok(s.turns[2].private, "the revise turn was given words withheld from the grid");
  const lines = P.boardMaps(doc).activity.toArray().slice(activityBefore).map((a) => a.text);
  assert.deepEqual(lines, [], "no turn wrote an activity line");
  for (const withheld of ["The plan assumes", "builders won't collide", "Accepted:", "council_so_far"]) assert.ok(!JSON.stringify(P.boardMaps(doc).activity.toArray()).includes(withheld), withheld);
  // the crew's presence (its cursor, what it is doing) is awareness, beside the document: it changes no state vector
  assert.deepEqual(Y.encodeStateVector(doc), before, "the grid's document is as it was");
});

test("a seat's role is an editor's change; a restart stops the sessions it was driving", () => {
  const g = grid("Roles");
  const s = sit(g, "builder");
  assert.equal(setSeatRole(g, "*", s.id!, "reviewer", ada).find((p) => p.id === s.id)?.role, "reviewer");
  assert.throws(() => setSeatRole(g, "*", "seat_nobody", "lead", ada), /No such seat/);
  run("insert into council_sessions (id, board_id, place, line_id, ask, by_user, by_name, state, max_turns, cast_json, started_at) values ('cs_old', ?, 'board', 'cl_x', 'old', ?, 'Ada', 'build', 8, ?, ?)", g, ada.id, JSON.stringify(P.seatsFor([])), Date.now());
  run("insert into council_turns (session_id, n, phase, role, seat_id, seat_name, state, at) values ('cs_old', 1, 'build', 'builder', 's', 'Wren', 'working', ?)", Date.now());
  assert.ok(S.settleCouncilSessions() >= 1);
  const s2 = S.councilSession(g, "cs_old", ada);
  assert.equal(s2.state, "stopped");
  assert.equal(s2.note, "the server restarted");
  assert.equal(s2.turns[0].state, "none");
  assert.equal(s2.turns[0].reason, "the server restarted");
});

// ---------- over HTTP, with a stand-in vendor ----------

const serverDir = resolve(import.meta.dirname, "..");
const SERVICE = "s".repeat(40);
const KEYS = { openai: `sk-proj-${"o".repeat(36)}OPEN`, gemini: `AIza${"g".repeat(36)}`, kimi: `sk-${"k".repeat(36)}KIMI` };
const seen: Array<{ auth: string; body: any }> = [];
const readBody = (req: IncomingMessage) =>
  new Promise<string>((ok) => {
    let b = "";
    req.on("data", (d) => (b += d));
    req.on("end", () => ok(b));
  });
/** answers by the phase in its turn's first line: tool calls for a builder (and a challenger's refused write), a verdict for a review */
const vendor = createHttp(async (req, res) => {
  const raw = await readBody(req);
  const body = raw ? JSON.parse(raw) : null;
  const auth = String(req.headers.authorization ?? "");
  const send = (status: number, json: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(json));
  };
  if (!Object.values(KEYS).some((k) => auth === `Bearer ${k}`)) return send(401, { error: { message: "Incorrect API key provided" } });
  if (req.url === "/v1/models") return send(200, { data: [{ id: "gpt-test-1" }, { id: "gemini-test-1" }, { id: "kimi-test-1" }] });
  seen.push({ auth, body });
  const msgs = body.messages as Array<{ role: string; content: string | null }>;
  const lastUser = msgs.map((m) => m.role).lastIndexOf("user");
  const prompt = String(msgs[lastUser].content ?? "");
  const answered = msgs.slice(lastUser).some((m) => m.role === "tool");
  const phase = /^Council session · (\w+)/.exec(prompt)?.[1] ?? "none";
  const me = /^You are (.+?), the /m.exec(prompt)?.[1] ?? "someone";
  const text = (content: string) => send(200, { choices: [{ finish_reason: "stop", message: { content } }], usage: { prompt_tokens: 5, completion_tokens: 5 } });
  const call = (name: string, args: unknown) => send(200, { choices: [{ finish_reason: "tool_calls", message: { content: null, tool_calls: [{ id: `call_${phase}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] });
  if ((phase === "build" || phase === "rework" || phase === "challenge") && !answered) return call("add_note", { section: "Council work", title: `${me} ${phase}`, markdown: "from a vendor" });
  if (phase === "frame") return text("Goal: the plan.\nProof: read_board lists each builder's note");
  if (phase === "challenge") return text("1. It assumes too much.\n2. It assumes builders won't collide.");
  if (phase === "revise") return text("Accepted: 1 — fair.\nRejected: 2 — each writes its own note.");
  if (phase === "build" || phase === "rework") return text(`${me} wrote its note.`);
  if (phase === "review") {
    const again = prompt.includes("· rework ·");
    return text(`\`\`\`json\n${JSON.stringify({ score: again ? 4 : 2, sendBack: !again, reasons: again ? [] : ["thin"], proofRun: true, proofPassed: again })}\n\`\`\``);
  }
  return text("Still disputed: 2.");
});
await new Promise<void>((ok) => vendor.listen(0, "127.0.0.1", ok));
const vendorBase = `http://127.0.0.1:${(vendor.address() as AddressInfo).port}/v1`;

let child: ChildProcess;
let base = "";
const said = { out: "" };

before(async () => {
  const home = mkdtempSync(join(tmpdir(), "foundation-councilsession-http-"));
  const port = await new Promise<number>((ok, fail) => {
    const s = createServer();
    s.once("error", fail);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => ok(port));
    });
  });
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(FOUNDATION_|SLACK_|ANTHROPIC_|GOOGLE_|GITHUB_|MESHY_|T3)/.test(k)) env[k] = v;
  Object.assign(env, {
    FOUNDATION_PORT: String(port),
    FOUNDATION_ROOT: home,
    FOUNDATION_EXIT_WITH_PARENT: "1",
    FOUNDATION_STARTER_DIR: "",
    FOUNDATION_DEV_LOGIN: "1",
    FOUNDATION_ALLOWLIST: "@example.test",
    FOUNDATION_ADMIN_EMAILS: "boss@example.test",
    FOUNDATION_SERVICE_TOKEN: SERVICE,
    FOUNDATION_CLAUDE_CLI: join(home, "no-claude"),
    FOUNDATION_CREW_TRAVEL_MS: "0",
    FOUNDATION_VENDOR_BASE_OPENAI: vendorBase,
    FOUNDATION_VENDOR_BASE_GEMINI: vendorBase,
    FOUNDATION_VENDOR_BASE_KIMI: vendorBase,
    ANTHROPIC_BASE_URL: "http://127.0.0.1:9",
    T3_CLI: join(home, "no-t3"),
    T3_URL: "http://127.0.0.1:9",
    FACTORYFORM_URL: "http://127.0.0.1:9",
  });
  child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], { cwd: serverDir, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  child.stdout!.on("data", (d) => (said.out += d));
  child.stderr!.on("data", (d) => (said.out += d));
  base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 1200 && child.exitCode === null; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) return;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`the server didn't come up:\n${said.out}`);
});

after(async () => {
  child?.stdin?.end();
  child?.kill();
  _resetCrew();
  closeBoards();
  await new Promise<void>((ok) => vendor.close(() => ok()));
});

async function call(method: string, path: string, opts: { cookie?: string; bearer?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.cookie) Object.assign(headers, { cookie: opts.cookie, origin: "http://localhost:1430" });
  if (opts.bearer) headers.authorization = `Bearer ${opts.bearer}`;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${base}${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  const text = await res.text();
  let json: Record<string, any> = {};
  try {
    json = JSON.parse(text);
  } catch {
    /* not json */
  }
  return { status: res.status, text, json, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "" };
}
const signIn = async (email: string) => (await call("POST", "/auth/dev", { body: { email, name: email.split("@")[0] } })).cookie;

test("over HTTP: a full session with a ChatGPT challenger on the vendor's API, each seat as the server knows it; only a person who may edit starts one", async () => {
  const boss = await signIn("boss@example.test");
  const ada = await signIn("ada@example.test");
  const vic = await signIn("vic@example.test");
  for (const [v, key] of Object.entries(KEYS)) assert.equal((await call("PUT", `/api/agents/vendors/${v}/key`, { cookie: boss, body: { key } })).status, 200, v);
  const board = (await call("POST", "/api/boards", { cookie: ada, body: { name: "Dialog over HTTP" } })).json.id as string;
  const seatAs = async (agent: string, role: string, alias: string) => {
    const r = await call("POST", `/api/boards/${board}/agents`, { cookie: ada, body: { place: "*", agent, role, alias } });
    assert.equal(r.status, 200, r.text);
    return r.json.seat;
  };
  assert.equal((await call("POST", `/api/boards/${board}/agents`, { cookie: ada, body: { place: "*", agent: "api:kimi", role: "boss" } })).status, 400, "no such role");
  await seatAs("api:gemini", "lead", "Neon");
  const astra = await seatAs("api:openai", "challenger", "Astra");
  await seatAs("api:kimi", "builder", "Wren");
  await seatAs("api:kimi", "builder", "Pip");
  const garnet = await seatAs("api:gemini", "builder", "Garnet");
  assert.equal((await call("POST", `/api/boards/${board}/agents/role`, { cookie: ada, body: { place: "*", seat: garnet.id, role: "reviewer" } })).status, 200);

  const vicId = (await call("GET", "/api/me", { cookie: vic })).json.user.id as string;
  assert.equal((await call("POST", `/api/boards/${board}/people`, { cookie: boss, body: { userId: vicId, role: "viewer" } })).status, 200);
  const plan = await call("GET", `/api/boards/${board}/council/sessions?place=board`, { cookie: vic });
  assert.equal(plan.status, 200, "a viewer reads");
  assert.equal(plan.json.plan.runs, 10, "the sheet can say how many runs a full session takes");
  assert.equal(plan.json.plan.cast.challengers[0].name, "Astra");
  const start = { place: "board", ask: "Plan it", maxTurns: 12, request_id: "h1", runtime: "script", kind: "claude-account" };
  const token = (await call("POST", "/api/agent/token", { cookie: ada })).json.token as string;
  assert.equal((await call("POST", `/api/boards/${board}/council/sessions`, { bearer: token, body: start })).status, 403, "an agent bearer can't start one");
  assert.equal((await call("POST", `/api/boards/${board}/council/sessions`, { bearer: SERVICE, body: start })).status, 403, "the service token can't");
  assert.equal((await call("POST", `/api/boards/${board}/council/sessions`, { cookie: vic, body: start })).status, 403, "a viewer can't");
  assert.equal((await call("POST", `/api/boards/${board}/agents/role`, { cookie: vic, body: { place: "*", seat: garnet.id, role: "lead" } })).status, 403, "a viewer can't change a role");
  assert.equal((await call("POST", `/api/boards/${board}/council/sessions`, { body: start })).status, 401);
  assert.equal(seen.length, 0, "none of that asked a model anything");

  const r = await call("POST", `/api/boards/${board}/council/sessions`, { cookie: ada, body: start });
  assert.equal(r.status, 200, r.text);
  const again = await call("POST", `/api/boards/${board}/council/sessions`, { cookie: ada, body: start });
  assert.equal(again.json.session.id, r.json.session.id, "request_id replays");
  assert.equal((await call("POST", `/api/boards/${board}/council/sessions`, { cookie: ada, body: { ...start, request_id: "h2" } })).status, 409, "one running session per place");
  let s = r.json.session;
  for (let i = 0; i < 400 && !["done", "stopped", "failed"].includes(s.state); i++) {
    await new Promise((res) => setTimeout(res, 50));
    s = (await call("GET", `/api/boards/${board}/council/sessions/${s.id}`, { cookie: ada })).json.session;
  }
  assert.equal(s.state, "done", `${s.note}\n${said.out.slice(-2000)}`);
  assert.deepEqual(s.turns.map((t: CouncilTurn) => `${t.phase}:${t.name}`), ["frame:Neon", "challenge:Astra", "revise:Neon", "build:Wren", "build:Pip", "review:Garnet", "rework:Wren", "rework:Pip", "review:Garnet", "consolidate:Neon"]);
  assert.equal(s.proof, "read_board lists each builder's note");
  assert.deepEqual(s.disputed, ["2 — each writes its own note."]);
  assert.equal(s.reworked, true);
  // the challenger ran on OpenAI's key and model (the seat's, not the body's runtime), and its write was refused
  const astraAsks = seen.filter((x) => /^Council session · challenge/.test(String(x.body.messages.findLast((m: { role: string }) => m.role === "user").content)));
  assert.ok(astraAsks.length >= 2);
  assert.ok(astraAsks.every((x) => x.auth === `Bearer ${KEYS.openai}` && x.body.model === "gpt-test-1"));
  const refused = astraAsks.at(-1)!.body.messages.find((m: { role: string }) => m.role === "tool");
  assert.match(refused.content, /This turn only reads/);
  const outline = await call("GET", `/api/boards/${board}/outline`, { cookie: ada });
  assert.ok(!outline.text.includes("Astra challenge"), "the challenger's note never landed");
  assert.ok(outline.text.includes("Wren build") && outline.text.includes("Pip rework"), "the builders' did");
  assert.ok(astra.id);
});
