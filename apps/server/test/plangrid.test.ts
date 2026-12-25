/**
 * The Plan grid (plangrid.ts, plantools.ts): the plan's open cards laid out as cards a section per column, kept in step
 * with the file, and feedback on each card that people and agents write and agents answer.
 *
 * In this process (on a copy of docs/plan.json): the reconcile lays every open card, moves one whose column changed in
 * the file, adds a new one, leaves a removed one and a person's arrangement alone, never deletes, and run twice changes
 * nothing; feedback's author, request_id, length and viewer rules; the tools; reading writes no board.
 *
 * Over HTTP against the real server (as person-gate.test.ts starts it): the author of feedback is the session's, a
 * viewer can't post or move, an agent's bearer can't move a card, and the evidence route serves only pictures and
 * videos inside docs/evidence.
 *
 * Nothing reaches GitHub: a stand-in gh that logs every call it gets sees none.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "foundation-plangrid-"));
process.env.FOUNDATION_DATA_DIR = join(dir, "data");
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
const planCopy = join(dir, "plan.json");
process.env.FOUNDATION_PLAN_FILE = planCopy;
copyFileSync(new URL("../../../docs/plan.json", import.meta.url), planCopy);

// a stand-in gh that only writes down that it was called: nothing here may call it
const ghLog = join(dir, "gh-calls.txt");
const gh = join(dir, "gh-log.mjs");
writeFileSync(gh, `import { appendFileSync } from "node:fs";\nappendFileSync(${JSON.stringify(ghLog)}, process.argv.slice(2).join(" ") + "\\n");\nprocess.stdout.write("[]");\n`);
process.env.FOUNDATION_GH = gh;
const ghCalls = () => (existsSync(ghLog) ? readFileSync(ghLog, "utf8").trim().split("\n").filter(Boolean) : []);

// evidence: two cards' folders, a file of another type, a link out of the folder, and a secret beside it
const evidence = join(dir, "evidence");
process.env.FOUNDATION_EVIDENCE_DIR = evidence;
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a5d80000000049454e44ae426082", "hex");
mkdirSync(join(evidence, "2026-12-05_plan-grid"), { recursive: true });
writeFileSync(join(evidence, "2026-12-05_plan-grid", "01_grid-day.png"), PNG);
writeFileSync(join(evidence, "2026-12-05_plan-grid", "02_walkthrough.webm"), Buffer.from("1a45dfa3", "hex"));
writeFileSync(join(evidence, "2026-12-05_plan-grid", "notes.txt"), "not a picture");
writeFileSync(join(evidence, "2026-12-05_plan-grid", "page.html"), "<script>alert(1)</script>");
mkdirSync(join(evidence, "2026-11-07_plan-board"), { recursive: true });
writeFileSync(join(evidence, "2026-11-07_plan-board", "board.jpg"), PNG);
mkdirSync(join(evidence, "not-a-slice"), { recursive: true });
writeFileSync(join(evidence, "not-a-slice", "x.png"), PNG);
const outside = join(dir, "secret");
mkdirSync(outside, { recursive: true });
writeFileSync(join(outside, "secret.png"), PNG);
// a folder that is a link to somewhere else (a junction needs no privilege on Windows)
let linked = true;
try {
  symlinkSync(outside, join(evidence, "2026-12-05_linked-away"), "junction");
} catch {
  linked = false;
}

const Y = await import("yjs");
const { upsertUser } = await import("../src/auth.ts");
const { closeBoards, getBoard, onBoardUpdate } = await import("../src/boards.ts");
const { setBoardRole } = await import("../src/roles.ts");
const { PLAN_GRID, PLAN_SUMMARY, boardMaps, planSectionId, PLAN_FEEDBACK_MAX } = await import("@foundation/protocol");
const plangrid = await import("../src/plangrid.ts");
const { readPlan } = await import("../src/plan.ts");
const { runTool, TOOLS } = await import("../src/tools.ts");

const boss = upsertUser("boss@formindustries.com", "Boss");
const ada = upsertUser("ada@formindustries.com", "Ada");
const val = upsertUser("val@formindustries.com", "Val");

const doc = () => getBoard(PLAN_GRID.id).doc;
const sv = () => Buffer.from(Y.encodeStateVector(doc())).toString("hex");
const planCards = () => [...boardMaps(doc()).objects.values()].filter((o) => o.kind === "panel" && o.panel === "plancard") as Array<{ id: string; source?: string; sectionId: string; bornAt: number; float: boolean; x: number; y: number }>;
const cardFor = (id: string) => planCards().find((c) => c.source === id)!;
const writePlan = (fn: (p: NonNullable<ReturnType<typeof readPlan>>) => void) => {
  const p = readPlan()!;
  fn(p);
  writeFileSync(planCopy, JSON.stringify(p, null, 2));
};

after(() => {
  plangrid.unwatchPlan();
  closeBoards();
});

test("the grid lays a section per column and every open card in its column, Done as one summary", () => {
  const { id, made } = plangrid.openPlanGrid();
  assert.equal(id, PLAN_GRID.id);
  assert.equal(made, true);
  const plan = readPlan()!;
  const m = boardMaps(doc());
  for (const col of plan.columns) assert.ok(m.sections.has(planSectionId(col.id)), `a section for ${col.name}`);
  const open = plan.cards.filter((c) => c.status !== "done");
  assert.equal(planCards().length, open.length + 1, "every open card, and the summary");
  for (const c of open) assert.equal(cardFor(c.id).sectionId, planSectionId(c.status), c.id);
  const done = planCards().filter((c) => c.sectionId === planSectionId("done"));
  assert.deepEqual(done.map((c) => c.source), [PLAN_SUMMARY], "Done holds the summary alone");
  // newest first: in a column, the last card in the file sits first (the smallest bornAt)
  const review = open.filter((c) => c.status === "review");
  const order = planCards().filter((c) => c.sectionId === planSectionId("review")).sort((a, b) => a.bornAt - b.bornAt).map((c) => c.source);
  assert.equal(order[0], review.at(-1)!.id);
  assert.equal(order.at(-1), review[0].id);
  // the cards hold no words of the plan's: only which card they draw
  const any = m.objects.get(cardFor(open[0].id).id) as unknown as Record<string, unknown>;
  assert.equal(any.text, undefined);
  assert.equal(any.body, undefined);
});

test("reconcile run again changes nothing: the same state vector, and no update on the board", () => {
  const before = sv();
  let updates = 0;
  const off = onBoardUpdate((b) => b === PLAN_GRID.id && updates++);
  assert.deepEqual(plangrid.reconcile(), { added: 0, moved: 0 });
  assert.deepEqual(plangrid.openPlanGrid(), { id: PLAN_GRID.id, made: false });
  off();
  assert.equal(sv(), before);
  assert.equal(updates, 0);
});

test("a column changed in the file moves the card to the top of that section; a person's arrangement stays", () => {
  const plan = readPlan()!;
  const [moving, arranged, elsewhere] = plan.cards.filter((c) => c.status === "backlog");
  // a person floats one card inside its section, and takes another out to a section of their own
  const m = boardMaps(doc());
  const a = cardFor(arranged.id);
  doc().transact(() => {
    m.objects.set(a.id, { ...(m.objects.get(a.id) as object), float: true, x: 120, y: 40 } as never);
    m.sections.set("sec_mine", { id: "sec_mine", name: "Mine", c0: 0, r0: 1, c1: 0, r1: 1 });
    const e = m.objects.get(cardFor(elsewhere.id).id)!;
    m.objects.set(e.id, { ...e, sectionId: "sec_mine" });
  }, "person");
  writePlan((p) => {
    for (const c of p.cards) if (c.id === moving.id || c.id === elsewhere.id) c.status = "doing";
  });
  const count = planCards().length;
  assert.deepEqual(plangrid.reconcile(), { added: 0, moved: 1 });
  const moved = cardFor(moving.id);
  assert.equal(moved.sectionId, planSectionId("doing"));
  const doing = planCards().filter((c) => c.sectionId === planSectionId("doing"));
  assert.equal(Math.min(...doing.map((c) => c.bornAt)), moved.bornAt, "at the top of its new column");
  const kept = cardFor(arranged.id);
  assert.deepEqual([kept.float, kept.x, kept.y, kept.sectionId], [true, 120, 40, planSectionId("backlog")], "a person's arrangement isn't touched");
  assert.equal(cardFor(elsewhere.id).sectionId, "sec_mine", "a card a person took out of the plan's sections stays where they put it");
  assert.equal(planCards().length, count, "nothing removed");
});

test("a new card appears at the top of its column; a card removed from the file stays, never deleted", () => {
  const removed = readPlan()!.cards.find((c) => c.status === "next")!;
  writePlan((p) => {
    p.cards = p.cards.filter((c) => c.id !== removed.id);
    p.cards.push({ id: "a-brand-new-card", title: "A brand new card", kind: "plan", milestone: p.milestones[0].id, area: "board", status: "next", body: "New.", issue: null });
  });
  const count = planCards().length;
  assert.deepEqual(plangrid.reconcile(), { added: 1, moved: 0 });
  assert.equal(planCards().length, count + 1);
  const fresh = cardFor("a-brand-new-card");
  const next = planCards().filter((c) => c.sectionId === planSectionId("next"));
  assert.equal(Math.min(...next.map((c) => c.bornAt)), fresh.bornAt);
  assert.ok(cardFor(removed.id), "the removed card's grid card is still there");
  // and again: in step, nothing more
  const before = sv();
  plangrid.reconcile();
  assert.equal(sv(), before);
});

test("the file's own change is followed: a status written to the file moves the card", async () => {
  const card = readPlan()!.cards.find((c) => c.status === "needs-you")!;
  writePlan((p) => {
    p.cards.find((c) => c.id === card.id)!.status = "next";
  });
  for (let i = 0; i < 200 && cardFor(card.id).sectionId !== planSectionId("next"); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(cardFor(card.id).sectionId, planSectionId("next"));
});

// ---------- feedback ----------

const person = (u: { id: string; name: string }) => ({ kind: "person" as const, userId: u.id, name: u.name });
const someCard = () => readPlan()!.cards.find((c) => c.status === "review")!.id;

test("feedback: a request_id replays one row; at most 4000 characters; it must say something", () => {
  const card = someCard();
  const one = plangrid.addFeedback(person(ada), card, { text: "Make the chips quieter", request_id: "r-1" });
  const again = plangrid.addFeedback(person(ada), card, { text: "Make the chips quieter", request_id: "r-1" });
  assert.equal(again.id, one.id);
  assert.equal(plangrid.feedbackOf(card).length, 1);
  assert.equal(one.by_user, ada.id);
  assert.equal(one.by_name, "Ada");
  assert.throws(() => plangrid.addFeedback(person(ada), card, { text: "x".repeat(PLAN_FEEDBACK_MAX + 1) }), /at most 4000/);
  assert.throws(() => plangrid.addFeedback(person(ada), card, { text: "  " }), /Say something/);
  assert.throws(() => plangrid.addFeedback(person(ada), "no-such-card", { text: "hi" }), /No card/);
  // the same request_id from someone else is their own row
  const boss1 = plangrid.addFeedback(person(boss), card, { text: "Agreed", request_id: "r-1" });
  assert.notEqual(boss1.id, one.id);
});

test("a viewer of the Plan grid reads feedback but can't add or resolve it; nor can their agent", async () => {
  setBoardRole(boss, PLAN_GRID.id, val.id, "viewer");
  const card = someCard();
  assert.throws(() => plangrid.addFeedback(person(val), card, { text: "I'd like…" }), /View only/);
  const f = plangrid.feedbackOf(card)[0];
  assert.throws(() => plangrid.resolveFeedback(person(val), card, f.id), /View only/);
  // the agent working for a viewer (on a board where they view, as on the plan grid)
  setBoardRole(boss, "company", val.id, "viewer");
  await assert.rejects(() => runTool({ boardId: "company", actor: "Val's agent", userId: val.id }, "answer_plan_feedback", { card, text: "done", request_id: "v-1" }), /View only/);
  // reading is fine
  const read = (await runTool({ boardId: "company", actor: "Val's agent", userId: val.id }, "plan_feedback", { card })) as { people: unknown[] };
  assert.ok(read.people.length > 0);
});

test("the tools: read_plan cuts bodies unless one card is named; plan_feedback puts people first; an agent's answer is its own, once", async () => {
  const ctx = { boardId: "company", actor: "Claude", userId: ada.id };
  const long = readPlan()!.cards.find((c) => c.body.length > 1300)!;
  const listed = (await runTool(ctx, "read_plan", { query: long.title.slice(0, 30) })) as { cards: Array<{ id: string; body: string; column: string; issue: number | null }> };
  const row = listed.cards.find((c) => c.id === long.id)!;
  assert.ok(row.body.length < long.body.length && row.body.includes("cut"), "cut to 1,200 characters");
  assert.equal(row.column, long.status);
  const whole = (await runTool(ctx, "read_plan", { card: long.id })) as { body: string };
  assert.equal(whole.body, long.body);
  const byColumn = (await runTool(ctx, "read_plan", { status: "doing" })) as { cards: Array<{ column: string }> };
  assert.ok(byColumn.cards.length > 0 && byColumn.cards.every((c) => c.column === "doing"));

  const card = someCard();
  // the input can't name an author: an extra field is not read
  const ans = (await runTool(ctx, "answer_plan_feedback", { card, text: "Chips are quieter now", request_id: "a-1", by_name: "Josh" })) as { id: string; by: string };
  assert.equal(ans.by, "Claude");
  const again = (await runTool(ctx, "answer_plan_feedback", { card, text: "Chips are quieter now", request_id: "a-1" })) as { id: string };
  assert.equal(again.id, ans.id, "the same request_id answers once");
  const fb = (await runTool(ctx, "plan_feedback", { card })) as { people: Array<{ by: string }>; agents: Array<{ by: string }> };
  assert.deepEqual(fb.people.map((p) => p.by), ["Ada", "Boss"]);
  assert.deepEqual(fb.agents.map((p) => p.by), ["Claude"]);
  const row2 = plangrid.feedbackOf(card).find((f) => f.id === ans.id)!;
  assert.equal(row2.by_user, null);
  assert.equal(row2.by_agent, "Claude");
  // answered: the card's count no longer waits on an agent
  assert.equal(plangrid.feedbackSummary()[card].waiting, false);
  plangrid.addFeedback(person(ada), card, { text: "One more thing" });
  assert.equal(plangrid.feedbackSummary()[card].waiting, true);
});

test("resolving is a tick that keeps the row", () => {
  const card = someCard();
  const f = plangrid.feedbackOf(card).at(-1)!;
  const r = plangrid.resolveFeedback(person(boss), card, f.id);
  assert.ok(r.resolved_at);
  assert.equal(r.resolved_by, "Boss");
  assert.ok(plangrid.feedbackOf(card).some((x) => x.id === f.id), "nothing is deleted");
  assert.equal(plangrid.feedbackSummary()[card].waiting, false);
});

test("no tool moves a plan card; reading the plan or its feedback writes no board", async () => {
  // the only plan tools: two reads and an answer
  assert.deepEqual(TOOLS.filter((t) => /plan/.test(t.name) && t.name !== "set_plan").map((t) => t.name).sort(), ["answer_plan_feedback", "plan_feedback", "read_plan"]);
  const before = sv();
  const ctx = { boardId: PLAN_GRID.id, actor: "Claude", userId: ada.id };
  await runTool(ctx, "read_plan", {});
  await runTool(ctx, "plan_feedback", { card: someCard() });
  plangrid.feedbackOf(someCard());
  plangrid.feedbackSummary();
  plangrid.evidenceByCard();
  assert.equal(sv(), before);
});

test("evidence: a card's pictures and videos, listed from its folders, and nothing else", () => {
  const ev = plangrid.evidenceByCard();
  assert.deepEqual(ev["plan-grid"].map((e) => [e.name, e.kind]), [
    ["01_grid-day.png", "image"],
    ["02_walkthrough.webm", "video"],
  ]);
  assert.deepEqual(ev["plan-board"].map((e) => e.name), ["board.jpg"]);
  assert.equal(Object.keys(ev).some((k) => k.includes("slice")), false);
  assert.ok(plangrid.evidenceFile("2026-12-05_plan-grid", "01_grid-day.png").type === "image/png");
  for (const [folder, name] of [
    ["2026-12-05_plan-grid", "notes.txt"],
    ["2026-12-05_plan-grid", "page.html"],
    ["2026-12-05_plan-grid", "../../secret/secret.png"],
    ["..", "secret/secret.png"],
    ["2026-12-05_plan-grid", resolve(outside, "secret.png")],
    [resolve(outside), "secret.png"],
    ["not-a-slice", "x.png"],
    ["2026-12-05_plan-grid", "missing.png"],
  ])
    assert.throws(() => plangrid.evidenceFile(folder, name), /No such evidence/, `${folder} / ${name}`);
  if (linked) assert.throws(() => plangrid.evidenceFile("2026-12-05_linked-away", "secret.png"), /No such evidence/, "a folder that links out");
});

test("nothing reached GitHub: the stand-in gh was never called", () => {
  assert.deepEqual(ghCalls(), []);
});

// ---------- over HTTP ----------

const serverDir = resolve(import.meta.dirname, "..");
const CLIENT = "http://localhost:1430";
let child: ChildProcess;
let base = "";
let said = "";
const httpPlan = join(dir, "plan-http.json");

before(async () => {
  copyFileSync(new URL("../../../docs/plan.json", import.meta.url), httpPlan);
  const home = mkdtempSync(join(tmpdir(), "foundation-plangrid-http-"));
  const port = await new Promise<number>((ok, fail) => {
    const s = createServer();
    s.once("error", fail);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as { port: number };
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
    FOUNDATION_CLAUDE_CLI: join(home, "no-claude"),
    ANTHROPIC_API_KEY: "",
    T3_CLI: join(home, "no-t3"),
    T3_URL: "http://127.0.0.1:9",
    FACTORYFORM_URL: "http://127.0.0.1:9",
    FOUNDATION_DEV_LOGIN: "1",
    FOUNDATION_ALLOWLIST: "@example.test",
    FOUNDATION_ADMIN_EMAILS: "boss@example.test",
    FOUNDATION_PLAN_FILE: httpPlan,
    FOUNDATION_EVIDENCE_DIR: evidence,
    FOUNDATION_GH: gh,
  });
  child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], { cwd: serverDir, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  child.stdout!.on("data", (d) => (said += d));
  child.stderr!.on("data", (d) => (said += d));
  base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 1200 && child.exitCode === null; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) return;
    } catch {
      /* not listening yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`the server didn't come up:\n${said}`);
});

after(() => {
  child?.stdin?.end();
  child?.kill();
});

async function call(method: string, path: string, opts: { cookie?: string; bearer?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.cookie) Object.assign(headers, { cookie: opts.cookie, origin: CLIENT });
  if (opts.bearer) headers.authorization = `Bearer ${opts.bearer}`;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${base}${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  const buf = Buffer.from(await res.arrayBuffer());
  let json: Record<string, any> = {};
  try {
    json = JSON.parse(buf.toString("utf8"));
  } catch {
    /* not JSON */
  }
  return { status: res.status, text: buf.toString("utf8").slice(0, 300), json, type: res.headers.get("content-type") ?? "", bytes: buf, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "" };
}
const signIn = async (email: string) => {
  const r = await call("POST", "/auth/dev", { body: { email, name: email.split("@")[0].replace(/^./, (c) => c.toUpperCase()) } });
  assert.equal(r.status, 200, r.text);
  return r.cookie;
};

test("over HTTP: the author is the session's; an agent's bearer can't move a card; a viewer can't post or move", async () => {
  const bossC = await signIn("boss@example.test");
  const vic = await signIn("vic@example.test");
  const opened = await call("POST", "/api/system-grids/plangrid", { cookie: bossC, body: {} });
  assert.equal(opened.status, 200, opened.text);
  assert.equal(opened.json.id, PLAN_GRID.id);
  const card = JSON.parse(readFileSync(httpPlan, "utf8")).cards.find((c: { status: string }) => c.status === "backlog").id as string;

  // a person's feedback is theirs, whatever name the body gives
  const mine = await call("POST", `/api/plan/cards/${card}/feedback`, { cookie: bossC, body: { text: "Looks right", by_name: "Mallory", by_user: "u_mallory", request_id: "h-1" } });
  assert.equal(mine.status, 200, mine.text);
  assert.equal(mine.json.feedback.by_name, "Boss");
  assert.equal(mine.json.feedback.by_agent, null);
  const again = await call("POST", `/api/plan/cards/${card}/feedback`, { cookie: bossC, body: { text: "Looks right", request_id: "h-1" } });
  assert.equal(again.json.feedback.id, mine.json.feedback.id);
  const list = await call("GET", `/api/plan/cards/${card}/feedback`, { cookie: vic });
  assert.equal(list.json.feedback.length, 1, "a viewer reads it");

  // the admin's own agent: its feedback is the agent's, and it can't move a card
  const token = (await call("POST", "/api/agent/token", { cookie: bossC })).json.token as string;
  const agentSays = await call("POST", `/api/plan/cards/${card}/feedback`, { bearer: token, body: { text: "On it", by_name: "Boss" } });
  assert.equal(agentSays.status, 200, agentSays.text);
  assert.equal(agentSays.json.feedback.by_user, null);
  assert.equal(agentSays.json.feedback.by_name, "Boss's agent");
  const agentMoves = await call("POST", `/api/plan/cards/${card}`, { bearer: token, body: { status: "doing" } });
  assert.equal(agentMoves.status, 403, agentMoves.text);
  assert.match(agentMoves.json.error, /needs a person/);
  assert.equal(JSON.parse(readFileSync(httpPlan, "utf8")).cards.find((c: { id: string }) => c.id === card).status, "backlog", "the file didn't change");
  const viaTool = await call("POST", `/api/boards/company/tools/read_plan`, { bearer: token, body: { card } });
  assert.match(viaTool.text, /"column":\s*"backlog"/, "and an agent reads it through the tool");

  // a viewer of the Plan grid
  const vicId = (await call("GET", "/api/me", { cookie: vic })).json.user.id;
  assert.equal((await call("POST", `/api/boards/${PLAN_GRID.id}/people`, { cookie: bossC, body: { userId: vicId, role: "viewer" } })).status, 200);
  const vicSays = await call("POST", `/api/plan/cards/${card}/feedback`, { cookie: vic, body: { text: "Can I?" } });
  assert.equal(vicSays.status, 403, vicSays.text);
  const vicMoves = await call("POST", `/api/plan/cards/${card}`, { cookie: vic, body: { status: "doing" } });
  assert.equal(vicMoves.status, 403, vicMoves.text);
  assert.equal(JSON.parse(readFileSync(httpPlan, "utf8")).cards.find((c: { id: string }) => c.id === card).status, "backlog");

  // an admin, in person, moves it: the file changes
  const moved = await call("POST", `/api/plan/cards/${card}`, { cookie: bossC, body: { status: "doing" } });
  assert.equal(moved.status, 200, moved.text);
  assert.equal(JSON.parse(readFileSync(httpPlan, "utf8")).cards.find((c: { id: string }) => c.id === card).status, "doing");
});

test("over HTTP: the evidence route serves a picture to a person, and nothing outside docs/evidence or of another type", async () => {
  const ada2 = await signIn("ada@example.test");
  const ok = await call("GET", "/api/plan/evidence/2026-12-05_plan-grid/01_grid-day.png", { cookie: ada2 });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.type, "image/png");
  assert.deepEqual(ok.bytes, PNG);
  const listed = await call("GET", "/api/plan/grid", { cookie: ada2 });
  assert.deepEqual(listed.json.evidence["plan-grid"].map((e: { name: string }) => e.name), ["01_grid-day.png", "02_walkthrough.webm"]);
  for (const path of [
    "/api/plan/evidence/2026-12-05_plan-grid/notes.txt",
    "/api/plan/evidence/2026-12-05_plan-grid/page.html",
    "/api/plan/evidence/2026-12-05_plan-grid/..%2F..%2Fsecret%2Fsecret.png",
    "/api/plan/evidence/..%2F..%2Fsecret/secret.png",
    "/api/plan/evidence/%2E%2E/secret.png",
    `/api/plan/evidence/2026-12-05_plan-grid/${encodeURIComponent(resolve(outside, "secret.png"))}`,
    `/api/plan/evidence/${encodeURIComponent(outside)}/secret.png`,
    "/api/plan/evidence/not-a-slice/x.png",
    ...(linked ? ["/api/plan/evidence/2026-12-05_linked-away/secret.png"] : []),
  ]) {
    const r = await call("GET", path, { cookie: ada2 });
    assert.ok(r.status === 404 || r.status === 400, `${path}: ${r.status} ${r.text}`);
    assert.notDeepEqual(r.bytes, PNG, `${path} gave the picture`);
  }
  // signed out, or an agent's bearer: not served
  assert.equal((await call("GET", "/api/plan/evidence/2026-12-05_plan-grid/01_grid-day.png")).status, 401);
  const token = (await call("POST", "/api/agent/token", { cookie: ada2 })).json.token as string;
  assert.equal((await call("GET", "/api/plan/evidence/2026-12-05_plan-grid/01_grid-day.png", { bearer: token })).status, 403);
});

test("over HTTP: nothing reached GitHub", () => {
  assert.deepEqual(ghCalls(), []);
});
