/** A city and a suburb of made-up coding sessions, for #/design and the tests: nothing here is read from this computer. */
import { dressTown, settle, townProjects, type City, type CodeSession, type CodeTool, type CodeTranscript } from "@foundation/protocol";
import { modelTown } from "./townModel";

const MIN = 60_000;
const HAS: ReadonlyArray<readonly [project: string, sessions: number]> = [["Greenhouse", 41], ["Salt garden", 26], ["Weather kite", 17], ["Tide clock", 12], ["Seed library", 9], ["Loom", 7], ["Beehive", 4], ["Pottery log", 3], ["Bicycle bell", 2], ["Star chart", 1]];
const WORK = ["Watch the vents open as it warms", "Tidy the sensor readings", "Humidity chart, day and night", "A page for the seed list", "Map the rows by variety", "Move the harvest log to SQLite", "Read the wind from the tail", "Fewer steps to add a row", "Why the pump starts twice", "Print the labels in two sizes", "Check the times at low tide"];
const TOOLS: CodeTool[] = ["claude", "claude", "codex", "claude", "antigravity", "claude", "devin", "codex"];
export function madeUpTownSessions(now: number): CodeSession[] {
  let n = 0;
  return HAS.flatMap(([project, many]) =>
    Array.from({ length: many }, (_, i): CodeSession => {
      const k = n++;
      const [working, waiting] = [i < 3 && (k * 7) % 5 < 2, i === 3 && k % 2 === 0];
      return { tool: TOOLS[k % TOOLS.length], id: `made-up-${k}`, title: WORK[(k * 5) % WORK.length], project, root: `C:/Work/${project}`, working, ...(waiting ? { waiting } : {}), at: working ? now : now - (20 + i * 190 + (k % 7) * 31) * MIN, ...(k % 4 ? {} : { branch: `feat/${project.split(" ")[0].toLowerCase()}` }) };
    }),
  );
}
export function modelSessionTowns(now: number): [City, City] {
  const towns = (["capital", "making"] as const).map((w, i): City => {
    const t = modelTown(w, 11 + i, 0);
    return { ...t, id: `sessions-${w}`, head: { ...t.head, of: "sessions" } };
  });
  const projects = townProjects(madeUpTownSessions(now));
  const settled = settle(towns, projects);
  return [dressTown(towns[0], projects, settled, now), dressTown(towns[1], projects, settled, now)];
}
export const madeUpTalk = (s: CodeSession): CodeTranscript => ({
  session: s,
  before: null,
  model: "claude-opus-5-6",
  sealed: 4,
  plan: [{ text: "Read the vent’s motor and its two switches", status: "done" }, { text: "Open by how warm it is, a little at a time", status: "done" }, { text: "Draw the opening beside the temperature", status: "active" }, { text: "Check it over a day of readings", status: "pending" }],
  items: [
    { kind: "user", text: "The vents open all at once when it warms. Can they follow the temperature instead, and can I see it happen?", at: s.at - 14 * MIN },
    { kind: "reasoning", text: "They ask for two things: a gradual opening, and a way to watch it. The motor only knows open and shut, so the position has to come from how long it runs. The two switches at the ends tell me when it is wrong, so I can start from a known place each morning rather than trusting the count.", at: s.at - 13 * MIN },
    { kind: "assistant", text: "I’ll start with how the motor is driven now, then open it **by degrees** between 21 and 27 °C.", at: s.at - 13 * MIN },
    { kind: "tool", tool: "Read", text: "vents/motor.ts", at: s.at - 12 * MIN, ok: true },
    { kind: "tool", tool: "Read", text: "vents/switches.ts", at: s.at - 12 * MIN, ok: true },
    { kind: "tool", tool: "Grep", text: "openAll", at: s.at - 11 * MIN, ok: true },
    { kind: "tool", tool: "Edit", text: "vents/motor.ts", at: s.at - 9 * MIN, ok: true },
    { kind: "tool", tool: "Bash", text: "Run the vents’ tests", at: s.at - 8 * MIN, ok: false },
    { kind: "reasoning", text: "The failing test starts with the vent half open. It never touches a switch, so the count is off by the first half.", at: s.at - 7 * MIN },
    { kind: "tool", tool: "Edit", text: "vents/motor.ts", at: s.at - 6 * MIN, ok: true },
    { kind: "tool", tool: "Bash", text: "Run the vents’ tests", at: s.at - 5 * MIN, ok: true },
    { kind: "assistant", text: "The vents now follow the temperature, and all 14 tests pass. Next is the drawing: the opening as a line under the temperature.", at: s.at - 3 * MIN },
    { kind: "tool", tool: "Edit", text: "pages/vents.tsx", at: s.at - MIN },
  ],
});
