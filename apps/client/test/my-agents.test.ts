/**
 * This person's agents, wherever they are (t3/where.ts, t3/threads.ts, protocol sessiontown.ts): whose T3 a window has, its
 * threads as sessions of the projects they work on, and where in the city one of them is.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { deskWords, dressTown, placeOfSession, plannedTown, settle, townProjects, type CodeSession } from "@foundation/protocol";
import { t3Where } from "../src/t3/where";
import { threadSessions, type T3Work } from "../src/t3/threads";

const NOW = Date.UTC(2026, 11, 31, 12);
const caps = (t3: boolean, loaded = true) => ({ loaded, local: { t3 } });

test("a window in the app has its own T3 at a server elsewhere, and the server's at one on this computer", () => {
  // elsewhere: whatever that server says of itself, and before it has said anything
  for (const c of [caps(false), caps(true), caps(true, false)]) assert.equal(t3Where(c, true, "https://grid.example.com"), "app");
  assert.equal(t3Where(caps(true), true, "http://192.168.1.4:4410"), "app");
  assert.equal(t3Where(caps(true), true, "http://localhost:4410"), "server");
  assert.equal(t3Where(caps(false), true, "http://localhost:4410"), "app");
  // in a browser there is no app to run one
  assert.equal(t3Where(caps(true), false, "http://localhost:4410"), "server");
  assert.equal(t3Where(caps(false), false, "https://grid.example.com"), null);
});

const work = (id: string, more: Partial<T3Work> = {}): T3Work => ({ id, title: id, project: "Titled", agent: "codex", model: "m", state: "idle", updatedAt: new Date(NOW - 60_000).toISOString(), folder: "C:\\Work\\orchard\\", ...more });

test("a thread is a session of the project in its folder", () => {
  const [a] = threadSessions([work("a", { state: "working", branch: "feat/rows", worktree: "C:/Work/trees/rows" })], NOW);
  assert.deepEqual(a, { tool: "t3", id: "a", title: "a", project: "orchard", root: "C:\\Work\\orchard", folder: "C:/Work/trees/rows", worktree: "rows", branch: "feat/rows", working: true, at: NOW - 60_000, own: true });
  // one asked from a grid works on Foundation; one with no folder goes by its project's name
  assert.equal(threadSessions([work("b", { folder: "C:\\data\\t3-work\\company\\k3-1" })], NOW)[0].project, "Foundation");
  assert.equal(threadSessions([work("c", { folder: undefined })], NOW)[0].project, "Titled");
  // older than a month it is not listed, unless it still waits for someone
  const old = new Date(NOW - 40 * 86_400_000).toISOString();
  assert.deepEqual(threadSessions([work("d", { updatedAt: old }), work("e", { updatedAt: old, state: "waiting" })], NOW).map((s) => [s.id, s.waiting]), [["e", true]]);
});

test("where one of them is: its project's building, its desk, and who shares the floor", () => {
  const towns = (["capital", "making"] as const).map((w, i) => plannedTown({ id: `home-${w}`, work: w, seed: 11 + i, by: { name: "You", kind: "person" }, at: NOW, of: "sessions" }));
  const s = (id: string, project: string, more: Partial<CodeSession> = {}): CodeSession => ({ tool: "claude", id, title: id, project, root: `C:/Work/${project}`, working: false, at: NOW - 10 * 86_400_000, ...more });
  const all = [s("busy", "orchard", { working: true }), s("waits", "orchard", { waiting: true }), s("fresh", "orchard", { at: NOW - 3_600_000 }), s("old", "orchard"), s("other", "loom"), ...threadSessions([work("thread", { state: "working" })], NOW)];
  const projects = townProjects(all);
  const settled = settle(towns, projects);
  const dressed = towns.map((t) => dressTown(t, projects, settled, NOW));
  const at = (x: CodeSession) => placeOfSession(dressed, x)!;
  assert.equal(at(all[0]).building.name, "orchard");
  // T3's own thread is in the same building as the Claude sessions on that project
  assert.equal(at(all[5]).building.id, at(all[0]).building.id);
  assert.deepEqual(at(all[0]).mates.map((z) => z.session!.id).sort(), ["fresh", "old", "thread", "waits"]);
  assert.notEqual(at(all[4]).building.id, at(all[0]).building.id);
  assert.match(deskWords(at(all[0])), /^At work at desk \d, (ground floor|floor \d+)$/);
  assert.match(deskWords(at(all[1])), /^At the door, waiting for you/);
  assert.match(deskWords(at(all[2])), /^Out in the town/);
  assert.match(deskWords(at(all[3])), /where it left off$/);
  assert.equal(placeOfSession(dressed, { tool: "codex", id: "nobody" }), null);
});
