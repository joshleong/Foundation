/** `#/design` → T3 threads: the list in both looks, from fixtures (nothing reaches a T3) */
import { T3Threads, type T3ThreadsAgent } from "./T3Threads";
import type { T3Work } from "./threads";

const NOW = Date.parse("2026-12-07T12:00:00Z");
const ago = (m: number) => new Date(NOW - m * 60_000).toISOString();
const PR = "https://github.com/form-industries/foundation/pull/";

const AGENTS: T3ThreadsAgent[] = [
  { id: "claudeAgent", name: "Claude", driver: "claudeAgent", where: "cloud" },
  { id: "codex", name: "Codex", driver: "codex", where: "cloud" },
  { id: "kimi-local", name: "Kimi (local)", driver: "claudeAgent", where: "local", added: { preset: "kimi" } },
];

export const DEMO_THREADS: T3Work[] = [
  { id: "t1", title: "T3 threads list: nesting and merge marks", project: "Foundation", agent: "claudeAgent", model: "claude-opus-5-5", state: "working", updatedAt: ago(1), branch: "feat/t3-threads", worktree: "C:\\Dev\\Foundation\\.claude\\worktrees\\t3-threads", pr: { number: 312, url: `${PR}312`, state: "open", draft: true, checks: "pending" } },
  { id: "t1a", title: "Read T3's lineage", project: "Foundation", agent: "claudeAgent", model: "claude-opus-5-5", state: "idle", updatedAt: ago(9), createdAt: ago(40), parent: { id: "t1", as: "subagent" } },
  { id: "t1b", title: "Try the Today tones", project: "Foundation", agent: "codex", model: "gpt-6", state: "waiting", waitingFor: "approval", updatedAt: ago(3), createdAt: ago(20), parent: { id: "t1", as: "fork" } },
  { id: "t2", title: "Phone layout for the shell", project: "Foundation", agent: "codex", model: "gpt-6", state: "error", error: "The provider stopped answering (rate limit); it can be asked again in 4 minutes.", updatedAt: ago(14), pr: { number: 309, url: `${PR}309`, state: "open", checks: "failing", mergeable: "conflicting" } },
  { id: "t3", title: "Fan solve on the runner", project: "Vision", agent: "kimi-local", model: "kimi-k3", state: "idle", updatedAt: ago(70), pr: { number: 468, url: `${PR}468`, state: "merged" } },
  { id: "t4", title: "Company servers runbook", project: "Foundation", agent: "claudeAgent", model: "claude-opus-5-5", state: "idle", updatedAt: ago(60 * 30), pinned: true },
  { id: "t5", title: "Section seams, dashed", project: "Foundation", agent: "claudeAgent", model: "claude-opus-5-5", state: "idle", updatedAt: ago(60 * 50), pr: { number: 301, url: `${PR}301`, state: "merged" } },
  { id: "t6", title: "Slack bridge retry", project: "Foundation", agent: "codex", model: "gpt-6", state: "idle", updatedAt: ago(60 * 80), settled: true, pr: { number: 288, url: `${PR}288`, state: "closed" } },
];

const noop = { open: () => {}, openOutside: () => {}, startNew: () => {}, archive: () => {} };

export function T3ThreadsDemo() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "var(--space-5)", alignItems: "start" }} data-t3-threads-demo>
      <figure style={{ margin: 0 }}>
        <figcaption className="ds-caption">Over the Today panel: Today's tones</figcaption>
        <div className="today" style={{ position: "static", display: "block", height: 420 }}>
          <T3Threads work={DEMO_THREADS} agents={AGENTS} computer="OFFICE" look="today" openId="t1" canWrite actions={noop} now={NOW} />
        </div>
      </figure>
      <figure style={{ margin: 0 }}>
        <figcaption className="ds-caption">Opened full: a card on the paper</figcaption>
        <div style={{ height: 420, display: "flex" }}>
          <T3Threads work={DEMO_THREADS} agents={AGENTS} computer="OFFICE" look="grid" openId="t2" canWrite actions={noop} now={NOW} />
        </div>
      </figure>
      <figure style={{ margin: 0 }}>
        <figcaption className="ds-caption">A viewer: no new thread, no archive</figcaption>
        <div style={{ height: 200, display: "flex" }}>
          <T3Threads work={DEMO_THREADS.slice(3, 5)} agents={AGENTS} look="grid" canWrite={false} actions={noop} now={NOW} />
        </div>
      </figure>
    </div>
  );
}
