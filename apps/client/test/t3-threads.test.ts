/** T3's threads as Foundation lists them (src/t3/threads.ts): nesting, folding older ones, tones and marks */
import test from "node:test";
import assert from "node:assert/strict";
import { prMark, shortAgo, stateWords, threadIds, threadList, toneOf, whereMark, type T3Work } from "../src/t3/threads.ts";

const NOW = Date.parse("2026-12-07T12:00:00Z");
const ago = (h: number) => new Date(NOW - h * 3600_000).toISOString();
const w = (id: string, extra: Partial<T3Work> = {}): T3Work => ({ id, title: id, project: "Foundation", agent: "claudeAgent", model: "m", state: "idle", updatedAt: ago(1), ...extra });

test("forks and subagents nest under the thread they came from, oldest first; an unlisted parent leaves a root", () => {
  const list = threadList([w("a"), w("b", { parent: { id: "a", as: "fork" }, createdAt: ago(0.5) }), w("c", { parent: { id: "a", as: "subagent" }, createdAt: ago(0.8) }), w("d", { parent: { id: "gone", as: "fork" } })], NOW);
  const a = list.recent.find((n) => n.work.id === "a")!;
  assert.deepEqual(a.children.map((n) => n.work.id), ["c", "b"]);
  assert.ok(list.recent.some((n) => n.work.id === "d"), "a parent that isn't listed: it stands alone");
  assert.equal(list.recent.length, 2);
});

test("a loop in the lineage never hangs or drops a thread", () => {
  const list = threadList([w("a", { parent: { id: "b", as: "fork" } }), w("b", { parent: { id: "a", as: "fork" } })], NOW);
  assert.deepEqual(threadIds([...list.pinned, ...list.recent, ...list.older]).sort(), ["a", "b"]);
});

test("pinned first, then recent by latest activity; older ones (settled, or at rest a day) fold; live ones never do", () => {
  const list = threadList(
    [
      w("old", { updatedAt: ago(30) }),
      w("settled", { settled: true }),
      w("pinned", { pinned: true, updatedAt: ago(90) }),
      w("new", { updatedAt: ago(0.1) }),
      w("stuck", { state: "error", updatedAt: ago(48) }),
      w("parent", { updatedAt: ago(72) }),
      w("busy-child", { parent: { id: "parent", as: "subagent" }, state: "working", updatedAt: ago(72) }),
    ],
    NOW,
  );
  assert.deepEqual(list.pinned.map((n) => n.work.id), ["pinned"]);
  assert.deepEqual(list.recent.map((n) => n.work.id), ["new", "stuck", "parent"]);
  assert.deepEqual(list.older.map((n) => n.work.id).sort(), ["old", "settled"]);
  assert.equal(list.recent[2].live, true, "a parent with a child at work counts as live");
  // a child's fresh activity keeps an old parent recent
  const kept = threadList([w("p", { updatedAt: ago(40) }), w("k", { parent: { id: "p", as: "fork" }, updatedAt: ago(1) })], NOW);
  assert.deepEqual(kept.recent.map((n) => n.work.id), ["p"]);
});

test("the Today panel's tones: an agent at work violet, waiting warn, failed bad, at rest none", () => {
  assert.deepEqual((["working", "waiting", "error", "idle"] as const).map((state) => toneOf({ state })), ["agent", "warn", "bad", undefined]);
  assert.equal(stateWords({ state: "waiting", waitingFor: "input" }), "waiting for your answer");
  assert.equal(stateWords({ state: "waiting" }), "waiting for your approval");
});

test("a pull request's merge mark: its state, and what stands in its way only while it is open", () => {
  const url = "https://github.com/form/foundation/pull/7";
  assert.deepEqual(prMark({ number: 7, url, state: "open", checks: "passing", mergeable: "mergeable" }), { kind: "open", words: "Pull request #7, open, checks passing" });
  assert.deepEqual(prMark({ number: 7, url, state: "open", draft: true, checks: "failing" }), { kind: "draft", issue: "failing", words: "Pull request #7, a draft, checks failing" });
  assert.equal(prMark({ number: 7, url, state: "open", checks: "failing", mergeable: "conflicting" }).issue, "conflicting");
  assert.equal(prMark({ number: 7, url, state: "open", checks: "pending" }).issue, "pending");
  assert.deepEqual(prMark({ number: 7, url, state: "merged", checks: "failing" }), { kind: "merged", words: "Pull request #7, merged" });
  assert.equal(prMark({ number: 7, url, state: "closed" }).kind, "closed");
  assert.equal(prMark({ number: 7, url }).kind, "linked");
});

test("where a thread runs: this computer, its model here or in the cloud", () => {
  assert.deepEqual(whereMark({ name: "Kimi (local)", where: "local" }, "OFFICE"), { model: "local", words: "Runs on OFFICE, and so does its model" });
  assert.equal(whereMark({ name: "Claude", where: "cloud" }).words, "Runs on this computer; Claude's model answers from the cloud");
  assert.equal(whereMark(undefined).model, "cloud");
});

test("a short age", () => {
  assert.deepEqual([ago(0), ago(0.5), ago(5), ago(50), ago(24 * 30)].map((iso) => shortAgo(iso, NOW)), ["now", "30m", "5h", "2d", "4w"]);
  assert.equal(shortAgo("", NOW), "");
});
