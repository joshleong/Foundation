// The coding sessions on this computer (codesessions.ts), read from made-up homes: what is listed, what never is, and
// that nothing is written. The records' words beyond a title never come out.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { byProject, CODE_LINK, codeSessionCommand, codeSessionLink } from "@foundation/protocol";
import { codeHomes, readClaude, readCodeSessions, repoOf } from "../src/codesessions.ts";

const base = mkdtempSync(join(tmpdir(), "foundation-code-"));
after(() => rmSync(base, { recursive: true, force: true }));
const NOW = Date.parse("2026-12-20T12:00:00Z");
const MIN = 60_000;
const id = (n: number) => `0000000${n}-0000-4000-8000-000000000000`;

// a repository, a worktree of it made elsewhere, and a temporary folder
const repo = join(base, "Work", "greenhouse");
const tree = join(base, "Trees", "vents");
const temp = join(base, "tmp");
mkdirSync(join(repo, ".git", "worktrees", "vents"), { recursive: true });
mkdirSync(join(repo, "src"));
mkdirSync(tree, { recursive: true });
writeFileSync(join(tree, ".git"), `gitdir: ${join(repo, ".git", "worktrees", "vents")}\n`);
mkdirSync(temp);

const homes = { ...codeHomes({}, base, "linux"), skip: [temp] };
const put = (file: string, text: string, at: number) => {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text);
  utimesSync(file, at / 1000, at / 1000);
};
const SECRET = "the words of the conversation";
const talk = (cwd: string, more: object[] = [], entry = "cli") =>
  [{ type: "user", cwd, gitBranch: "main", entrypoint: entry, message: { content: "Open the vents when it warms" } }, { type: "assistant", message: { content: [{ type: "text", text: SECRET }] } }, ...more].map((x) => JSON.stringify(x)).join("\n") + "\n";
const claude = (n: number, text: string, at: number) => put(join(homes.claude, "projects", "p", `${id(n)}.jsonl`), text, at);
claude(1, talk(join(repo, "src")), NOW - MIN);
claude(2, talk(tree, [{ type: "custom-title", customTitle: "Vents" }]), NOW - 30 * MIN);
claude(3, talk(repo, [], "sdk-ts"), NOW - MIN);
claude(4, talk(temp), NOW - MIN);
claude(5, talk(repo), NOW - 40 * 86_400_000);
claude(6, talk(repo), NOW - 5 * MIN);
claude(7, talk(repo), NOW - 6 * MIN);
const record = (n: number, more: object) => put(join(homes.claudeApp, "a", "b", `local_app${n}.json`), JSON.stringify({ sessionId: `local_app${n}`, cliSessionId: id(n), cwd: repo, title: `App ${n}`, lastActivityAt: NOW, ...more }), NOW);
record(6, {});
record(7, { isArchived: true });
// put away long ago, though its transcript was touched since: still put away
claude(8, talk(repo), NOW - 7 * MIN);
put(join(homes.claudeApp, "a", "b", "local_app8.json"), JSON.stringify({ sessionId: "local_app8", cliSessionId: id(8), cwd: repo, title: "App 8", isArchived: true }), NOW - 90 * 86_400_000);

function database(file: string, sql: string) {
  mkdirSync(join(file, ".."), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(sql);
  db.close();
}
const uri = `file:///${repo.replace(/\\/g, "/").replace(/^\//, "").replace(":", "%3A")}`;
database(join(homes.codex, "state_5.sqlite"), `
  create table threads (id text, title text, cwd text, git_branch text, updated_at_ms integer, rollout_path text, archived integer, source text, thread_source text);
  insert into threads values ('${id(1)}', 'please tidy the readings, they are a mess', '${repo}', 'main', ${NOW - 10 * MIN}, '', 0, 'vscode', 'user'),
    ('${id(2)}', 'A script ran this', '${repo}', null, ${NOW}, '', 0, 'exec', null),
    ('${id(3)}', 'A subagent', '${repo}', null, ${NOW}, '', 0, '{"subagent":1}', 'subagent'),
    ('${id(4)}', 'Put away', '${repo}', null, ${NOW}, '', 1, 'cli', 'user');`);
put(join(homes.codex, "session_index.jsonl"), `${JSON.stringify({ id: id(1), thread_name: "First name" })}\n${JSON.stringify({ id: id(1), thread_name: "Tidy the readings" })}\n{"id":"half`, NOW);
database(join(homes.gemini, "antigravity", "conversation_summaries.db"), `
  create table conversation_summaries (conversation_id text, title text, last_modified_time text, workspace_uris text, status text, killed integer, parent_conversation_id text);
  insert into conversation_summaries values ('g1', 'Seed list', '2026-12-20 11:58:00.1234567+00:00', '["${uri}"]', 'CASCADE_RUN_STATUS_RUNNING', 0, ''),
    ('g2', 'Said it was running days ago', '2026-12-18 09:00:00+00:00', '', 'CASCADE_RUN_STATUS_RUNNING', 0, null);`);
database(join(homes.devin, "sessions.db"), `
  create table sessions (id text, title text, working_directory text, last_activity_at integer, hidden integer);
  insert into sessions values ('calm-otter', 'Move the log', '${repo}', ${Math.floor(NOW / 1000) - 7200}, 0), ('gone', 'Hidden', '${repo}', ${Math.floor(NOW / 1000)}, 1);`);

const snapshot = () => (readdirSync(base, { recursive: true }) as string[]).filter((f) => !/-(shm|wal)$/.test(f)).map((f) => `${f} ${statSync(join(base, f)).mtimeMs}`);

test("each tool's sessions a person sat at, with project, state and last activity; nothing written", async () => {
  const before = snapshot();
  const got = await readCodeSessions(homes, 30, NOW);
  const say = got.sessions.map((s) => [s.tool, s.title, s.project, s.working, s.worktree ?? null, s.desktop ?? null]);
  assert.deepEqual(say.sort(), [
    ["antigravity", "Said it was running days ago", "", false, null, null],
    ["antigravity", "Seed list", "greenhouse", true, null, null],
    ["claude", "App 6", "greenhouse", false, null, "local_app6"],
    ["claude", "Open the vents when it warms", "greenhouse", true, null, null],
    ["claude", "Vents", "greenhouse", false, "vents", null],
    ["codex", "Tidy the readings", "greenhouse", false, null, null],
    ["devin", "Move the log", "greenhouse", false, null, null],
  ]);
  assert.deepEqual(got.sessions.map((s) => s.at), [...got.sessions.map((s) => s.at)].sort((a, b) => b - a));
  assert.ok(!JSON.stringify(got).includes(SECRET));
  assert.deepEqual(got.sources.map((s) => [s.tool, s.found]), [["claude", true], ["codex", true], ["antigravity", true], ["devin", true], ["t3", false]]);
  assert.deepEqual(snapshot(), before);
  // the worktree and the folder inside fold into the one repository
  assert.deepEqual(byProject(got.sessions).map((p) => [p.name, p.sessions.length]), [["greenhouse", 6], ["No folder", 1]]);
  assert.equal(repoOf(join(repo, "src")).root, repo);
});

test("a session that grows is read on, and a tool whose records changed says so without hiding the others", async () => {
  claude(1, readFileSync(join(homes.claude, "projects", "p", `${id(1)}.jsonl`), "utf8") + JSON.stringify({ type: "custom-title", customTitle: "Vents, second go" }) + "\n", NOW);
  writeFileSync(join(homes.codex, "state_9.sqlite"), "not a database, though it has the name of one");
  const got = await readCodeSessions(homes, 30, NOW);
  assert.ok(got.sessions.some((s) => s.title === "Vents, second go"));
  assert.match(got.sources.find((s) => s.tool === "codex")!.note!, /couldn't be read/);
  assert.ok(got.sessions.some((s) => s.tool === "devin"));
});

test("a transcript's title: a person's own over the tool's, and never a command's wrapper", () => {
  const said = readClaude([{ type: "user", cwd: "/a", message: { content: "<command-name>/x</command-name>" } }, { type: "user", message: { content: [{ type: "text", text: "Real words" }] } }, { type: "ai-title", aiTitle: "Named by the tool" }].map((x) => JSON.stringify(x)).join("\n") + "\n{half a li");
  assert.equal(said.first, "Real words");
  assert.equal(said.title, "Named by the tool");
});

test("links open the session where the tool has one, its folder where it doesn't, and match what the app allows", () => {
  const s = { id: id(1), root: "C:\\Work\\my app" };
  assert.deepEqual(codeSessionLink({ ...s, tool: "claude", desktop: "local_ab-1" }), { url: "claude://code/continue?session=local_ab-1", exact: true });
  assert.deepEqual(codeSessionLink({ ...s, tool: "claude" }), { url: `claude://resume?session=${id(1)}`, exact: true });
  assert.deepEqual(codeSessionLink({ ...s, tool: "codex" }), { url: `codex://threads/${id(1)}`, exact: true });
  assert.deepEqual(codeSessionLink({ ...s, tool: "devin" }), { url: "devin://file/C:/Work/my%20app", exact: false });
  assert.equal(codeSessionLink({ tool: "claude", id: "x&prompt=y", root: "" }), null);
  assert.equal(codeSessionLink({ tool: "antigravity", id: "g", root: "" }), null);
  for (const tool of ["claude", "codex", "antigravity", "devin", "t3"] as const) assert.match(codeSessionLink({ ...s, tool })!.url, CODE_LINK);
  for (const bad of ["https://example.com", "claude://resume?session=1&prompt=x", "antigravity://open?prompt=x", "devin://file/C:/x?y"]) assert.doesNotMatch(bad, CODE_LINK);
  assert.equal(codeSessionCommand({ tool: "claude", id: id(1) }), `claude --resume ${id(1)}`);
  assert.equal(codeSessionCommand({ tool: "codex", id: "; rm" }), null);
});
