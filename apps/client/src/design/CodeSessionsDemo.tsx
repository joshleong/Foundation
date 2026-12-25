import type { CSSProperties } from "react";
import type { CodeSession, CodeSessions, CodeTool } from "@foundation/protocol";
import { CodeSessionList } from "../shell/CodeSessions";
import { toast } from "../state/ui";

/** The side menu's Sessions (2026-12-24), with made-up sessions: nothing here is read from this computer. */
const MIN = 60_000;
export function madeUpSessions(now = Date.now()): CodeSessions {
  const s = (tool: CodeTool, project: string, title: string, ago: number, more: Partial<CodeSession> = {}): CodeSession => ({ tool, id: `${tool}-${title}`, title, project, root: `C:/Work/${project}`, working: false, at: now - ago * MIN, ...more });
  return {
    at: now,
    sources: (["claude", "codex", "antigravity", "devin", "t3"] as const).map((tool) => ({ tool, found: true })),
    sessions: [
      s("claude", "greenhouse", "Watch the vents open as it warms", 0, { working: true, branch: "feat/vents" }),
      s("codex", "greenhouse", "Tidy the sensor readings", 1, { working: true }),
      s("t3", "orchard", "Which rows need water", 6, { waiting: true }),
      s("claude", "greenhouse", "Humidity chart, day and night", 48, { worktree: "humidity" }),
      s("antigravity", "greenhouse", "A page for the seed list", 190),
      s("claude", "orchard", "Map the rows by variety", 260),
      s("devin", "orchard", "Move the harvest log to SQLite", 60 * 30),
      s("codex", "weather-kite", "Read the wind from the tail", 60 * 52),
    ],
  };
}
export function CodeSessionsDemo() {
  const pane = { width: 272, padding: "var(--space-2) 0", borderRadius: "var(--radius-pane)" } as CSSProperties;
  return (
    <div className="side-pane is-marked f-paper" style={pane} data-design-code-sessions>
      <div className="side-sessions">
        <CodeSessionList found={madeUpSessions()} onOpen={(s) => toast(`Would open “${s.title}”`, "ok")} />
      </div>
    </div>
  );
}
