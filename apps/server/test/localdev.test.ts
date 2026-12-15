/**
 * This computer (localdev.ts): the projects being built here, read from Claude Code's transcripts and git into a
 * grid of their own.
 *
 *  - only an admin, as a person, connects or stops it; the grid is members-only, its connector's;
 *  - a session in a worktree folds into its repository's section; a temporary folder is never a project;
 *  - the plan steps (update_plan's whole list and its advance, TodoWrite), the wrap-up, the PR and the title are read;
 *  - the newest screenshot is kept in the archive for the preview card; git's branch and changes are read;
 *  - a section with three local cards is laid once per project, and looking again lays nothing new;
 *  - nothing in the project is written; the transcript is read on from where it was left;
 *  - its two maps are the server's alone; stopping keeps the grid and says so.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";
import type { PanelDoc, UserInfo } from "@foundation/protocol";

const base = mkdtempSync(join(tmpdir(), "foundation-local-"));
// the temp folder is never a project: move it aside, so the test's project (beside it) can be one
const temp = join(base, "tmp");
mkdirSync(temp);
process.env.TEMP = process.env.TMP = process.env.TMPDIR = temp;
process.env.FOUNDATION_DATA_DIR = join(base, "data");
process.env.FOUNDATION_CLAUDE_HOME = join(base, "claude");
process.env.FOUNDATION_LOCAL_SCAN_MS = "3600000";

const { boardMaps, LOCAL_GRID_ID, LOCAL_PORT, localKey, placedMap } = await import("@foundation/protocol");
const { closeBoards, getBoard, SERVER_MAPS } = await import("../src/boards.ts");
const { run, one, all } = await import("../src/db.ts");
await import("../src/timeline.ts");
const { canSeeBoard } = await import("../src/members.ts");
const local = await import("../src/localdev.ts");

after(() => {
  local.resetLocal();
  closeBoards?.();
});

const admin: UserInfo = { id: "u-admin", email: "ada@formindustries.com", name: "Ada", color: "#000", role: "admin" };
const member: UserInfo = { id: "u-kai", email: "kai@formindustries.com", name: "Kai", color: "#000", role: "member" };
for (const u of [admin, member]) run("insert or ignore into users (id, email, name, color, role, created_at) values (?, ?, ?, ?, ?, ?)", u.id, u.email, u.name, u.color, u.role, Date.now());

// a project: a git checkout with one change and a declared dev server
const proj = join(base, "Dev", "Gizmo");
mkdirSync(join(proj, ".claude"), { recursive: true });
const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { cwd: proj, stdio: "ignore" });
git("init", "-q", "-b", "main");
writeFileSync(join(proj, "readme.md"), "# Gizmo\n");
writeFileSync(join(proj, ".claude", "launch.json"), JSON.stringify({ configurations: [{ name: "web", port: 1 }] }));
git("add", ".");
git("commit", "-q", "-m", "First light");
// its origin carries a token in its address, as a clone with a pasted token does: never shown (built from pieces, so
// the repository's secret scan doesn't take the stand-in for a real one)
const TOKEN = ["ghp", "stand", "in"].join("_");
git("remote", "add", "origin", ["https://kai", `${TOKEN}@github.com/example/gizmo.git`].join(":"));
writeFileSync(join(proj, "readme.md"), "# Gizmo\nnow with wheels\n");
const before = statSync(join(proj, "readme.md")).mtimeMs;

// its transcripts, where Claude Code keeps them
const folder = join(base, "claude", "projects", "C--Dev-Gizmo");
mkdirSync(folder, { recursive: true });
const line = (o: object) => `${JSON.stringify(o)}\n`;
const at = (i: number) => new Date(Date.now() - (100 - i) * 1000).toISOString();
const shot = Buffer.alloc(20_000, 7).toString("base64");
const main = join(folder, "s-main.jsonl");
writeFileSync(
  main,
  [
    line({ type: "user", cwd: proj, gitBranch: "main", entrypoint: "claude-desktop", timestamp: at(1), message: { role: "user", content: "Make the wheels turn" } }),
    line({ type: "custom-title", customTitle: "Wheels that turn" }),
    line({ type: "assistant", cwd: proj, timestamp: at(2), message: { content: [{ type: "tool_use", name: "mcp__ccd_turn__update_plan", input: { items: [{ content: "Read the axle", status: "in_progress" }, { content: "Turn the wheels", status: "pending" }, { content: "Check it", status: "pending" }] } }] } }),
    line({ type: "assistant", cwd: proj, timestamp: at(3), message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: join(proj, "readme.md") } }, { type: "tool_use", name: "mcp__ccd_turn__update_plan", input: { advance: true } }] } }),
    line({ type: "user", cwd: proj, timestamp: at(4), message: { content: [{ type: "tool_result", content: [{ type: "image", source: { type: "base64", media_type: "image/png", data: shot } }] }] } }),
    line({ type: "pr-link", prNumber: 7, prUrl: "https://github.com/example/gizmo/pull/7" }),
  ].join(""),
);
// a session in one of its worktrees (CLI, a TodoWrite list)
writeFileSync(
  join(folder, "s-wt.jsonl"),
  line({ type: "user", cwd: join(proj, ".claude", "worktrees", "spokes-1a2b"), gitBranch: "claude/spokes", entrypoint: "sdk-cli", timestamp: at(5), message: { role: "user", content: "Add spokes" } }) +
    line({ type: "assistant", cwd: join(proj, ".claude", "worktrees", "spokes-1a2b"), message: { content: [{ type: "tool_use", name: "TodoWrite", input: { todos: [{ content: "Draw spokes", status: "completed" }, { content: "Ship", status: "in_progress" }] } }] } }),
);
// and one in the temp folder, which is never a project
writeFileSync(join(folder, "s-tmp.jsonl"), line({ type: "user", cwd: join(temp, "scratch"), message: { role: "user", content: "hello" } }));

test("only an admin, as a person, connects this computer, and the grid is theirs", async () => {
  await assert.rejects(async () => local.connectLocal(member, true), /Only an admin/);
  await assert.rejects(async () => local.connectLocal(admin, false), /needs a person/);
  assert.equal(local.localStatus(member, true).connected, false);
  // someone's device opened the grid by its id before it was connected: the row is named after the id
  getBoard(LOCAL_GRID_ID);
  const st = await local.connectLocal(admin, true);
  assert.equal(st.on, true);
  await local.localScanning();
  assert.equal(canSeeBoard(member, LOCAL_GRID_ID), false);
  assert.equal(canSeeBoard({ ...member, role: "member", id: admin.id }, LOCAL_GRID_ID), true);
  assert.equal(one<{ name: string }>("select name from boards where id = ?", LOCAL_GRID_ID)?.name, "This computer");
  assert.equal(one<{ role: string }>("select role from board_members where board_id = ? and user_id = ?", LOCAL_GRID_ID, admin.id)?.role, "owner");
});

test("a project's sessions, plan, screenshot and changes are read, worktrees folded in, temp ignored", async () => {
  const { projects } = await local.scanOnce();
  assert.deepEqual(
    projects.map((p) => p.name),
    ["Gizmo"],
  );
  const p = projects[0];
  assert.equal(p.key, localKey(proj));
  assert.equal(p.sessions.length, 2);
  const lead = p.sessions.find((s) => s.id === "s-main")!;
  assert.equal(lead.title, "Wheels that turn");
  assert.equal(lead.source, "claude-desktop");
  assert.deepEqual(
    lead.steps!.map((s) => s.state),
    ["done", "doing", "todo"],
  );
  assert.deepEqual(lead.pr, { number: 7, url: "https://github.com/example/gizmo/pull/7" });
  assert.equal(lead.edits, 1);
  const wt = p.sessions.find((s) => s.id === "s-wt")!;
  assert.equal(wt.worktree, "spokes-1a2b");
  assert.equal(wt.source, "claude-cli");
  assert.deepEqual(
    wt.steps!.map((s) => s.state),
    ["done", "doing"],
  );
  assert.equal(p.git?.branch, "main");
  assert.equal(p.git?.dirty, 1);
  assert.equal(p.git?.commits[0]?.subject, "First light");
  assert.equal(p.git?.remote, "https://github.com/example/gizmo");
  assert.ok(!JSON.stringify(p).includes(TOKEN));
  assert.equal(p.server?.port, 1);
  assert.equal(p.server?.live, false);
  // the screenshot is in the archive, for this grid
  assert.ok(p.preview);
  const f = one<{ board_id: string; mime: string; size: number }>("select board_id, mime, size from files where id = ?", p.preview!.fileId);
  assert.equal(f?.board_id, LOCAL_GRID_ID);
  assert.equal(f?.size, 20_000);
  // nothing in the project was written
  assert.equal(statSync(join(proj, "readme.md")).mtimeMs, before);
  assert.deepEqual(readdirSync(join(proj, ".claude")), ["launch.json"]);
});

test("a section is laid once, with its Preview, its Changes and a card per session wired into the Preview; the maps are the server's", async () => {
  const m = boardMaps(getBoard(LOCAL_GRID_ID).doc);
  const cards = () => [...m.objects.values()].filter((o): o is PanelDoc => o.kind === "panel" && o.panel === "local");
  assert.equal(m.sections.size, 1);
  assert.deepEqual(cards().map((c) => c.node).sort(), ["changes", "preview", "session", "session"]);
  const sessions = cards().filter((c) => c.node === "session");
  assert.deepEqual(sessions.map((c) => c.sessionId).sort(), ["s-main", "s-wt"]);
  assert.equal(sessions.find((c) => c.sessionId === "s-main")?.name, "Wheels that turn");
  assert.ok(sessions.every((c) => c.source === localKey(proj) && c.sectionId === cards()[0].sectionId && c.createdBy === "This computer"));
  // each session builds the app: a wire from its out port into the Preview's in port
  const preview = cards().find((c) => c.node === "preview")!;
  const app = preview.ports.find((p) => p.name === LOCAL_PORT.app && p.dir === "in")!;
  for (const s of sessions) {
    const out = s.ports.find((p) => p.name === LOCAL_PORT.builds && p.dir === "out")!;
    assert.ok([...m.links.values()].some((l) => l.from.panel === s.id && l.from.port === out.id && l.to.panel === preview.id && l.to.port === app.id));
  }
  // the server laid them: none is stamped as a person's
  assert.ok(cards().every((c) => !placedMap(getBoard(LOCAL_GRID_ID).doc).has(c.id)));
  assert.equal(m.local.get(localKey(proj))?.name, "Gizmo");
  assert.equal(m.localWatch.get("state")?.on, true);
  await local.scanOnce();
  assert.equal(m.sections.size, 1);
  assert.equal(cards().length, 4);
  assert.equal(m.links.size, 2);
  assert.ok((SERVER_MAPS as readonly string[]).includes("local") && (SERVER_MAPS as readonly string[]).includes("localWatch"));
});

test("a project's commits are on its section's timeline, once each, as the system's", async () => {
  const m = boardMaps(getBoard(LOCAL_GRID_ID).doc);
  const section = [...m.sections.keys()][0];
  const events = () => all<{ section_id: string; kind: string; actor_kind: string; actor_id: string | null; text: string; data_json: string }>("select section_id, kind, actor_kind, actor_id, text, data_json from timeline_events where board_id = ? and kind = 'build.commit'", LOCAL_GRID_ID);
  assert.equal(events().length, 1);
  const e = events()[0];
  assert.equal(e.section_id, section);
  assert.equal(e.actor_kind, "system");
  assert.equal(e.actor_id, null);
  assert.match(e.text, /First light/);
  assert.equal(JSON.parse(e.data_json).url, `https://github.com/example/gizmo/commit/${JSON.parse(e.data_json).sha}`);
  assert.ok(!e.data_json.includes(TOKEN));
  // a restart forgets what it recorded; the store doesn't take it twice
  local.resetLocal();
  await local.scanOnce();
  assert.equal(events().length, 1);
  // a new commit arrives on the next look (git looks again when the sessions move, or after a minute)
  git("commit", "-q", "-am", "Wheels");
  await local.scanOnce(Date.now() + 61_000);
  assert.deepEqual(events().map((x) => x.text.split(" ").slice(1).join(" ")).sort(), ["First light", "Wheels"]);
});

test("session cards follow their sessions: renamed, laid, and taken away with their wires; a Progress card goes; a cut wire stays cut", () => {
  const doc = new Y.Doc();
  const m = boardMaps(doc);
  const s = (id: string, title: string) => ({ id, title, source: "claude-cli" as const, state: "idle" as const, at: 1, edits: 0 });
  const project = { key: "c:/dev/kit", name: "Kit", path: "C:\\Dev\\Kit", sessions: [s("a", "Axle"), s("b", "Bolt")], at: 1 };
  // a grid laid before session cards: a Progress card, and a Preview with no ports
  const sec = { id: "sec_old", name: "Kit", c0: 0, r0: 0, c1: 0, r1: 0 };
  m.sections.set(sec.id, sec);
  for (const node of ["preview", "progress", "changes"]) m.objects.set(`pnl_${node}`, { id: `pnl_${node}`, kind: "panel", panel: "local", node, source: project.key, sectionId: sec.id, name: node, x: 0, y: 0, float: false, bornAt: 0, w: 400, h: 400, ports: [] });
  m.grid.set("tracks", { cols: [1760], rows: [640] });
  assert.equal(local.layOut(doc, [project]), true);
  const cards = () => [...m.objects.values()].filter((o): o is PanelDoc => o.kind === "panel" && o.panel === "local");
  assert.ok(!m.objects.has("pnl_progress"));
  assert.ok((m.objects.get("pnl_preview") as PanelDoc).ports.some((p) => p.name === LOCAL_PORT.app));
  assert.deepEqual(cards().filter((c) => c.node === "session").map((c) => c.name).sort(), ["Axle", "Bolt"]);
  assert.equal(m.links.size, 2);
  assert.equal(m.grid.get("tracks")!.rows[0], local.LOCAL_ROW_H);
  // laid as it should be: nothing to do
  assert.equal(local.layOut(doc, [project]), false);
  // a person cuts Bolt's wire: it stays cut
  const bolt = cards().find((c) => c.sessionId === "b")!;
  for (const [id, l] of m.links) if (l.from.panel === bolt.id) m.links.delete(id);
  assert.equal(local.layOut(doc, [project]), false);
  assert.equal(m.links.size, 1);
  // Axle is renamed, Bolt leaves the list, Cog arrives
  const next = { ...project, sessions: [s("c", "Cog"), s("a", "Axle, turning")] };
  assert.equal(local.layOut(doc, [next]), true);
  assert.deepEqual(cards().filter((c) => c.node === "session").map((c) => `${c.sessionId}:${c.name}`).sort(), ["a:Axle, turning", "c:Cog"]);
  assert.ok(!m.objects.has(bolt.id));
  assert.equal(m.links.size, 2);
  assert.ok([...m.links.values()].every((l) => m.objects.has(l.from.panel) && m.objects.has(l.to.panel)));
});

test("a transcript is read on from where it was left", async () => {
  appendFileSync(main, line({ type: "assistant", cwd: proj, message: { content: [{ type: "tool_use", name: "mcp__ccd_turn__wrap_up", input: { recap: "The wheels turn. Not pushed." } }] } }));
  const { projects } = await local.scanOnce();
  const lead = projects[0].sessions.find((s) => s.id === "s-main")!;
  assert.equal(lead.recap, "The wheels turn. Not pushed.");
  assert.equal(lead.steps!.length, 3);
});

test("stopping keeps the grid and says it stopped; only an admin in person stops it", () => {
  assert.throws(() => local.stopLocal(member, true), /Only an admin/);
  const st = local.stopLocal(admin, true);
  assert.equal(st.on, false);
  const m = boardMaps(getBoard(LOCAL_GRID_ID).doc);
  assert.equal(m.localWatch.get("state")?.on, false);
  assert.equal(m.sections.size, 1);
});

test("plan steps: a whole list, advance, done and start", () => {
  let s = local.applyPlan([], { items: [{ content: "a", status: "in_progress" }, { content: "b", status: "pending" }, { content: "c", status: "pending" }] });
  s = local.applyPlan(s, { advance: true });
  assert.deepEqual(s.map((x) => x.state), ["done", "doing", "todo"]);
  s = local.applyPlan(s, { done: [2], start: 3 });
  assert.deepEqual(s.map((x) => x.state), ["done", "done", "doing"]);
  assert.deepEqual(local.parseStatus("## main...origin/main [ahead 2, behind 1]\n M a.ts\n?? b.ts\n"), { branch: "main", ahead: 2, behind: 1, dirty: 2, files: [{ status: "M", path: "a.ts" }, { status: "??", path: "b.ts" }] });
  assert.deepEqual(local.worktreeOf("C:\\Dev\\Vision\\.claude\\worktrees\\motor-lab"), { root: "C:\\Dev\\Vision", worktree: "motor-lab" });
});

test("the side menu's Sessions: the grid's projects, to someone who can see the grid, and no one else", () => {
  const seen = local.localSessions(admin, canSeeBoard);
  assert.equal(seen.connected, true);
  assert.deepEqual(
    seen.projects.map((p) => p.name),
    ["Gizmo"],
  );
  assert.throws(() => local.localSessions(member, canSeeBoard), /no such board/);
});

test("a remote is shown as a page with no name, password or token in it, or not at all", () => {
  assert.equal(local.webRemote("git@github.com:example/gizmo.git"), "https://github.com/example/gizmo");
  assert.equal(local.webRemote(["https://kai", `${TOKEN}@github.com/example/gizmo.git\n`].join(":")), "https://github.com/example/gizmo");
  assert.equal(local.webRemote("ssh://git@gitlab.example.com/team/sub/repo"), "https://gitlab.example.com/team/sub/repo");
  assert.equal(local.webRemote(["https://x-access-token", "abc@GitHub.com/example/gizmo/"].join(":")), "https://github.com/example/gizmo");
  assert.equal(local.webRemote("C:/Dev/Gizmo"), null);
  assert.equal(local.webRemote("file:///srv/git/gizmo.git"), null);
  assert.equal(local.webRemote("javascript:alert(1)//x/y"), null);
  assert.equal(local.webRemote(""), null);
});

test("a thread of Foundation's own T3 is a session of the project it works in, marked as its own", () => {
  const s = local.ownT3Session(
    { id: "th1", title: "Spokes", project: "Gizmo", agent: "claude-1", model: "opus", state: "waiting", waitingFor: "approval", updatedAt: new Date(5000).toISOString(), folder: proj, branch: "t3/spokes", worktree: join(proj, ".t3", "spokes"), pr: { number: 9, url: "https://github.com/example/gizmo/pull/9" } },
    "Garnet",
    0,
  );
  assert.equal(s.source, "t3");
  assert.equal(s.own, true);
  assert.equal(s.agent, "Garnet");
  assert.equal(s.at, 5000);
  assert.equal(s.worktree, "spokes");
  assert.deepEqual(s.pr, { number: 9, url: "https://github.com/example/gizmo/pull/9" });
  assert.match(s.recap ?? "", /approve/);
});
