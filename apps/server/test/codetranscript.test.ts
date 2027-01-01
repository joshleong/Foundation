/**
 * What was said in a coding session (codetranscript.ts), read from made-up homes:
 *  - what is asked, thought, said and done, in order, with the plan it keeps; a thought its tool sealed is counted, never guessed at;
 *  - a page at a time from the end, meeting without a gap; nothing that looks like a secret; nothing written;
 *  - only a session the list shows, and only for the person who connected the computer; the desktop's reader answers the same.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { zstdCompressSync } from "node:zlib";
import type { CodeSession, UserInfo } from "@foundation/protocol";

const base = mkdtempSync(join(tmpdir(), "foundation-said-"));
const temp = join(base, "tmp");
mkdirSync(temp);
Object.assign(process.env, { TEMP: temp, TMP: temp, TMPDIR: temp, HOME: base, USERPROFILE: base, APPDATA: join(base, "apps"), XDG_CONFIG_HOME: join(base, "apps"), LOCALAPPDATA: join(base, "local"), CODEX_HOME: join(base, "codex"), FOUNDATION_CLAUDE_HOME: join(base, "claude"), FOUNDATION_DATA_DIR: join(base, "data"), FOUNDATION_LOCAL_SCAN_MS: "3600000" });

const { codeHomes, readCodeSessions } = await import("../src/codesessions.ts");
const { codeTranscriptOf, readCodeTranscript } = await import("../src/codetranscript.ts");
const { run } = await import("../src/db.ts");
const { closeBoards } = await import("../src/boards.ts");
const local = await import("../src/localdev.ts");
after(() => {
  local.resetLocal();
  closeBoards();
});

const uuid = (n: number) => `0000000${n}-0000-4000-8000-000000000000`;
const homes = codeHomes();
const work = join(base, "Work", "greenhouse");
mkdirSync(join(work, ".git"), { recursive: true });
const NOW = Date.now();
const at = (min: number) => new Date(NOW - min * 60_000).toISOString();
// built from pieces, so the repository's secret scan doesn't take the stand-in for a real one
const KEY = ["sk", "ant", "made-up-for-this-test"].join("-");
const lines = (l: object[]) => l.map((x) => JSON.stringify(x)).join("\n") + "\n";
const claude = (n: number, l: object[]) => {
  mkdirSync(join(homes.claude, "projects", "p"), { recursive: true });
  writeFileSync(join(homes.claude, "projects", "p", `${uuid(n)}.jsonl`), lines(l));
};
const said = (type: "user" | "assistant", content: unknown, min: number, more: object = {}) => ({ type, cwd: work, entrypoint: "cli", timestamp: at(min), message: { content, ...(type === "assistant" ? { model: "claude-made-up" } : {}) }, ...more });
claude(1, [
  said("user", `Open the vents when it warms. ${KEY}<system-reminder>not a person's words</system-reminder>`, 30),
  said("assistant", [{ type: "thinking", thinking: "The motor only knows open and shut." }, { type: "text", text: "I'll look at the motor." }], 29),
  said("assistant", [{ type: "thinking", thinking: "", signature: "x" }, { type: "tool_use", id: "t1", name: "TodoWrite", input: { todos: [{ content: "Read the motor", status: "completed" }, { content: "Turn it", status: "in_progress" }] } }], 28),
  said("assistant", [{ type: "tool_use", id: "t2", name: "Bash", input: { command: `curl -H "Authorization: Bearer ${KEY}"`, description: "Ask the vent" } }, { type: "tool_use", id: "t3", name: "Read", input: { file_path: "C:\\Work\\greenhouse\\src\\motor.ts" } }], 27),
  said("user", [{ type: "tool_result", tool_use_id: "t2", is_error: true }, { type: "tool_result", tool_use_id: "t3" }], 26),
  said("assistant", [{ type: "text", text: "a helper's words" }], 25, { isSidechain: true }),
  { type: "attachment", timestamp: at(24), attachment: { type: "queued_command", prompt: "a program's notice", origin: { kind: "peer" } } },
  { type: "attachment", timestamp: at(23), attachment: { type: "queued_command", prompt: [{ type: "text", text: "And the blinds too" }, { type: "image" }], origin: { kind: "human" } } },
]);
claude(2, [said("user", "Count to four hundred", 90), ...Array.from({ length: 400 }, (_, i) => said("assistant", [{ type: "text", text: `n${i} ${"x".repeat(9000)}` }], 60))]);

const db = (file: string, sql: string) => {
  mkdirSync(join(file, ".."), { recursive: true });
  const d = new DatabaseSync(file);
  d.exec(sql);
  d.close();
};
const rollout = join(homes.codex, "r1.jsonl");
db(join(homes.codex, "state_5.sqlite"), `create table threads (id text, title text, cwd text, git_branch text, updated_at_ms integer, rollout_path text, archived integer, source text, thread_source text);
  insert into threads values ('${uuid(3)}', 'Tidy the readings', '${work}', 'main', ${NOW}, '${rollout}', 0, 'vscode', 'user');`);
const thread = lines([
  { type: "turn_context", timestamp: at(9), payload: { model: "made-up-codex" } },
  { type: "response_item", timestamp: at(9), payload: { type: "message", role: "user", content: [{ type: "input_text", text: "Tidy the readings" }] } },
  { type: "response_item", timestamp: at(8), payload: { type: "reasoning", summary: [{ text: "**Sorting by hour**" }] } },
  { type: "response_item", timestamp: at(8), payload: { type: "reasoning", summary: [], encrypted_content: "x" } },
  { type: "event_msg", timestamp: at(7), payload: { type: "item_completed", item: { type: "CommandExecution", command: ["sh", "-c", "ls"], exit_code: 1 } } },
  { type: "response_item", timestamp: at(6), payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: "Sorted." }] } },
]);
writeFileSync(rollout, thread);

const listed = async () => (await readCodeSessions(homes, 30, NOW)).sessions;
const find = async (tool: string, n: number) => (await listed()).find((s) => s.tool === tool && s.id === uuid(n))!;
const snapshot = () => (readdirSync(base, { recursive: true }) as string[]).filter((f) => !/^data|-(shm|wal)$/.test(f)).map((f) => `${f} ${statSync(join(base, f)).mtimeMs}`);

test("what was asked, thought, said and done, in order, with its plan and how each step went; nothing written", async () => {
  const s = await find("claude", 1);
  const was = snapshot();
  const got = (await readCodeTranscript(s, undefined, homes))!;
  assert.deepEqual(got.items.map((i) => [i.kind, i.tool ?? null, i.ok ?? null]), [["user", null, null], ["reasoning", null, null], ["assistant", null, null], ["tool", "TodoWrite", null], ["tool", "Bash", false], ["tool", "Read", true], ["user", null, null]], "what was typed while it worked is asked too");
  assert.match(got.items[0].text, /^Open the vents when it warms\. sk-ant-…$/);
  assert.equal(got.items[4].text, "Ask the vent");
  assert.equal(got.items[5].text, "greenhouse/src/motor.ts");
  assert.deepEqual(got.plan, [{ text: "Read the motor", status: "done" }, { text: "Turn it", status: "active" }]);
  assert.equal(got.sealed, 1);
  assert.equal(got.model, "claude-made-up");
  assert.equal(got.before, null);
  for (const no of [KEY, "helper's words", "not a person's words", "a program's notice"]) assert.ok(!JSON.stringify(got).includes(no), no);
  assert.deepEqual(snapshot(), was);
});

test("a long one comes a page at a time from its end, and the pages meet without a gap", async () => {
  const s = await find("claude", 2);
  const last = (await readCodeTranscript(s, undefined, homes))!;
  assert.match(last.items.at(-1)!.text, /^n399 /);
  assert.equal(last.items[0].kind, "user", "the last page goes back to what was asked");
  // from the middle: each page stops where the one after it began
  let before = Math.floor(statSync(join(homes.claude, "projects", "p", `${uuid(2)}.jsonl`)).size * 0.9);
  const seen: string[] = [];
  for (let page = 0; page < 40; page++) {
    const got = (await readCodeTranscript(s, before, homes))!;
    seen.unshift(...got.items.map((i) => i.text.split(" ")[0]));
    if (got.before === null) break;
    assert.ok(got.before < before);
    before = got.before;
  }
  assert.equal(seen[0], "Count");
  assert.deepEqual(seen.slice(1), Array.from({ length: seen.length - 1 }, (_, i) => `n${i}`));
});

test("Codex the same, and once it has packed the record away", async () => {
  const s = await find("codex", 3);
  const open = (await readCodeTranscript(s, undefined, homes))!;
  assert.deepEqual(open.items.map((i) => [i.kind, i.text]), [["user", "Tidy the readings"], ["reasoning", "**Sorting by hour**"], ["tool", "ls"], ["assistant", "Sorted."]]);
  assert.equal(open.items[2].ok, false);
  assert.equal(open.sealed, 1);
  writeFileSync(`${rollout}.zst`, zstdCompressSync(readFileSync(rollout)));
  unlinkSync(rollout);
  assert.deepEqual((await readCodeTranscript(s, undefined, homes))!.items, open.items);
});

test("only a session the list shows: a name is looked up and never made into a path", async () => {
  const l = await listed();
  assert.equal((await codeTranscriptOf({ tool: "claude", id: uuid(1) }, l)).items.length, 7);
  for (const [tool, id] of [["claude", uuid(9)], ["codex", uuid(1)], ["claude", `../p/${uuid(1)}`], ["sh", uuid(1)]]) await assert.rejects(codeTranscriptOf({ tool, id }, l), /isn't on this computer/);
});

test("only the person who connected the computer, in person", async () => {
  const who = (id: string, role: "admin" | "member"): UserInfo => ({ id, email: `${id}@formindustries.com`, name: id, color: "#000", role });
  const [ada, ben] = [who("ada", "admin"), who("ben", "admin")];
  for (const u of [ada, ben]) run("insert or ignore into users (id, email, name, color, role, created_at) values (?, ?, ?, ?, ?, ?)", u.id, u.email, u.name, u.color, u.role, NOW);
  const named = { tool: "claude", id: uuid(1) };
  await assert.rejects(local.codeTranscript(ada, true, named), /isn't connected/);
  await local.connectLocal(ada, true);
  assert.equal((await local.codeTranscript(ada, true, named)).items.length, 7);
  await assert.rejects(local.codeTranscript(ben, true, named), /only they can read them/);
  await assert.rejects(local.codeTranscript(ada, false, named), /read by a person/);
  local.stopLocal(ada, true);
  await assert.rejects(local.codeTranscript(ada, true, named), /isn't connected/);
});

test("the desktop app's reader: an empty line is the list, one naming a session is what was said in it", async () => {
  const child = spawn(process.execPath, ["--import", "tsx", join(import.meta.dirname, "..", "src", "codesessions-cli.ts")], { env: process.env, stdio: ["pipe", "pipe", "ignore"] });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stdin.end(`\n${JSON.stringify({ tool: "claude", id: uuid(1) })}\n${JSON.stringify({ tool: "claude", id: "../x" })}\nnot json\n`);
  await new Promise((r) => child.on("close", r));
  const [list, one, none, bad] = out.trim().split("\n").map((l) => JSON.parse(l) as { sessions?: CodeSession[]; items?: unknown[]; error?: string });
  assert.ok(list.sessions!.some((s) => s.id === uuid(1)));
  assert.equal(one.items!.length, 7);
  assert.ok(none.error && bad.error);
});
