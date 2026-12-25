/**
 * One ring for what is picked and one for keyboard focus (DESIGN.md, "What is picked"; the plan's `one-pick-ring`).
 * Both are drawn from packages/ui/src/tokens.css: --pick-ring, --pick-ring-out and --ring-w for a pick, --focus-ring
 * for focus, --field-halo and --field-line for a field you type in. A rule that draws a ring of its own is refused
 * unless it is listed here, and the lists may only shrink: an entry that matches nothing fails too.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../src", import.meta.url));
const TOKENS = fileURLToPath(new URL("../../../packages/ui/src/tokens.css", import.meta.url));

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));

interface Rule {
  file: string;
  line: number;
  selector: string;
  decls: Array<{ prop: string; value: string }>;
}
function rules(path: string, file: string): Rule[] {
  const src = readFileSync(path, "utf8").replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  return [...src.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map((m) => ({
    file,
    line: src.slice(0, m.index! + m[1]!.length - m[1]!.trimStart().length).split("\n").length,
    selector: m[1]!.trim().replace(/\s+/g, " "),
    decls: m[2]!.split(";").flatMap((d) => {
      const at = d.indexOf(":");
      return at < 0 ? [] : [{ prop: d.slice(0, at).trim(), value: d.slice(at + 1).trim().replace(/\s+/g, " ") }];
    }),
  }));
}
const all = walk(SRC)
  .filter((f) => f.endsWith(".css"))
  .flatMap((f) => rules(f, relative(SRC, f).split(sep).join("/")));

/** the selector without what it says a thing is not */
const says = (selector: string) => selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, "");
const FOCUS = /:focus/;
const PICK = /\.(is-(picked|selected|chosen|on|current|active)|ctx-active)(?![\w-])|\[aria-(selected|pressed|checked)="?true/;
/** each layer of a box-shadow that is a ring: no offset and no blur, only a spread */
const rings = (value: string) =>
  value.split(/,(?![^(]*\))/).map((s) => s.trim()).filter((s) => /^(inset )?0 0 0 (?!0\b)\S+/.test(s) || /^0 0 0 \S+ .*inset$/.test(s));

/** Where you type to an agent or search the whole grid: a line that glows, not a control that is focused. */
const COMPOSERS = [
  { file: "characters/agentpane.css", selector: ".agent-composer-box:focus-within" },
  { file: "characters/council.css", selector: ".council-bar-say .council-say:focus-within" },
  { file: "characters/council.css", selector: ".council-tools-say .council-say:focus-within" },
  { file: "characters/council.css", selector: ".council-say:focus-within" },
  { file: "shell/shell.css", selector: ".session-input:focus-within" },
  { file: "shell/shell.css", selector: ".search-head:focus-within" },
  { file: "today/today.css", selector: ".today-composer:focus-within" },
  { file: "today/today.css", selector: ".today .today-composer:focus-within" },
];

/**
 * An option chosen in a control is not a pick: the language says it is a full fill. These still wear a ring of their
 * own. Fill one when its surface is next touched, and take it out of here.
 */
const CHOSEN: Array<{ file: string; selector: string }> = [
  { file: "App.css", selector: ".map-place-color[aria-checked=\"true\"]" },
  { file: "capture/capture.css", selector: ".ce-inks button.is-on" },
  { file: "characters/council.css", selector: ".agent-info-other.is-on" },
  { file: "characters/council.css", selector: ".council-talk-foot .council-compose.is-on" },
  { file: "characters/council.css", selector: ".council-talk-seat.is-on" },
  { file: "characters/council.css", selector: ".run-step.is-active .run-step-mark" },
  { file: "characters/councilsession.css", selector: ".cs-role-pick.is-on" },
  { file: "chat/chat.css", selector: ".chat-presence.is-on" },
  { file: "chat/chat.css", selector: ".top-today.top-chat.is-on" },
  { file: "components/format-bar.css", selector: ".fmt-swatch.is-on" },
  { file: "components/section-layout.css", selector: ".sec-lay-opt.is-on" },
  { file: "components/sectionCrew.css", selector: ".add-avatar.is-on" },
  { file: "components/sectionCrew.css", selector: ".add-kind.is-on" },
  { file: "components/sectionCrew.css", selector: ".add-way.is-on" },
  { file: "components/sectionCrew.css", selector: ".add-way.is-on .add-way-radio" },
  { file: "components/sectionCrew.css", selector: ".agents-tab.is-on" },
  { file: "panels/character.css", selector: ".char-pick.is-on" },
  { file: "panels/checklist.css", selector: ".checklist-filter.is-on" },
  { file: "panels/filetray.css", selector: ".tray-inks button[aria-checked=\"true\"]::before" },
  { file: "panels/filetray.css", selector: ".tray-seg button[aria-checked=\"true\"]" },
  { file: "panels/live.css", selector: ".machine-chip.is-on" },
  { file: "panels/live.css", selector: ".machine-distro.is-on" },
  { file: "panels/live.css", selector: ".machine-view-tab.is-on" },
  { file: "panels/meeting.css", selector: ".meeting-groups button[aria-pressed=\"true\"]" },
  { file: "panels/pipeline.css", selector: ".pipe-pick.is-on" },
  { file: "panels/remote-desktop.css", selector: ".remote-peer.is-chosen" },
  { file: "rune/rune.css", selector: ".rune-option.is-current" },
  { file: "server/server.css", selector: ".server-switch-kinds .server-switch-kind[aria-checked=\"true\"]" },
  { file: "shell/agentSetup.css", selector: ".setup-model.is-on" },
  { file: "shell/agentSetup.css", selector: ".setup-model.is-on .setup-model-radio" },
  { file: "shell/agentSetup.css", selector: ".setup-t3-agent.is-on" },
  { file: "shell/browser-tool.css", selector: ".btool-tab.is-on" },
  { file: "shell/shell.css", selector: ".artifact.is-chosen" },
  { file: "shell/shell.css", selector: ".hud-round.is-on" },
  { file: "shell/shell.css", selector: ".hud-talk.is-on" },
  { file: "shell/shell.css", selector: ".pane-row.is-current" },
  { file: "shell/spaces.css", selector: ".pane-more-item.is-on .pane-more-glyph" },
  { file: "shell/spaces.css", selector: ".pane-today.is-current" },
  { file: "shell/spaces.css", selector: ".space-row.is-current .space-open" },
  { file: "shell/spaces.css", selector: ".top-today.is-on" },
  { file: "trail/trail.css", selector: ".trail-run.is-on" },
];

/** Not a ring round a thing: the soft edge of a grid line picked to be moved. */
const LINES = [{ file: "App.css", selector: ".gutter-trace.is-picked" }];

/** how many controls may still ring what is chosen; may only go down */
const CEILING = 41;

const listed = (list: Array<{ file: string; selector: string }>, r: Rule) => list.some((e) => e.file === r.file && r.selector.split(/,(?![^(]*\))/).some((s) => s.trim() === e.selector));
const at = (r: Rule, v: string) => `${r.file}:${r.line} ${r.selector.slice(-90)} { ${v} }`;

test("keyboard focus is the one ring: a rule picks its ink and where it sits, never its weight", () => {
  const bad: string[] = [];
  for (const r of all) {
    if (!FOCUS.test(says(r.selector))) continue;
    for (const d of r.decls) {
      if (d.prop === "outline" && !/^(var\(--focus-ring\)|none|0|2px solid transparent)$/.test(d.value)) bad.push(at(r, `outline: ${d.value}`));
      if (d.prop === "outline-width" || d.prop === "outline-style") bad.push(at(r, `${d.prop}: ${d.value}`));
      if (d.prop === "box-shadow" && rings(d.value).length && !listed(COMPOSERS, r)) bad.push(at(r, `box-shadow: ${d.value}`));
    }
  }
  assert.deepEqual(bad, [], "use outline: var(--focus-ring), or --field-halo / --field-line on a field");
});

test("a pick's ring comes from the tokens; the controls that still ring what is chosen are listed", () => {
  const bad: string[] = [];
  for (const r of all) {
    const s = says(r.selector);
    if (!PICK.test(s) || FOCUS.test(s)) continue;
    for (const d of r.decls) if (d.prop === "box-shadow" && rings(d.value).length && !listed([...CHOSEN, ...LINES], r)) bad.push(at(r, `box-shadow: ${d.value}`));
  }
  assert.deepEqual(bad, [], "a pick wears var(--pick-ring) or var(--pick-ring-out); an option chosen in a control is filled");
});

test("a table's ring is the weight of every pick, on the grid lines", () => {
  const ring = all.find((r) => r.file === "App.css" && r.selector === ".sel-ring")!;
  assert.equal(ring.decls.find((d) => d.prop === "border")?.value, "var(--ring-w) solid var(--color-pulse)");
});

test("a scope that sets the accent again sets the focus ring again", () => {
  const bad = [...all, ...rules(TOKENS, "tokens.css")].filter((r) => r.decls.some((d) => d.prop === "--color-pulse") && !r.decls.some((d) => d.prop === "--focus-ring"));
  assert.deepEqual(bad.map((r) => at(r, "--color-pulse")), [], "the ring takes its ink where it is declared");
});

test("the ring lists have no stale entries", () => {
  const stale = [...COMPOSERS, ...CHOSEN, ...LINES].filter((e) => !all.some((r) => listed([e], r) && r.decls.some((d) => d.prop === "box-shadow" && rings(d.value).length)));
  assert.deepEqual(stale, []);
  assert.ok(CHOSEN.length <= CEILING, `${CHOSEN.length} controls ring what is chosen; the ceiling is ${CEILING}`);
});
