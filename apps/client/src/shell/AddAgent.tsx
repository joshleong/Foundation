/**
 * Adding an agent to a council, in the agents panel on the right.
 *
 * 2026-12-09 (Josh: "The agent api options themselves should be presented as a two column grid with very minimal
 * descriptions added"; "in each individual adding of agents I think we should have a index panel that goes to the
 * next step … design this as thoughtful other options and always guide the user to the right way of doing things,
 * show errors and warnings and next steps as cards"): re-cut as a guided sequence.
 *
 *  - **The kind grid.** Two columns of tiles: the mark, the name, one muted line, and how it stands as a quiet chip.
 *  - **The kind's own page.** A head (mark, name, where it runs and who pays, Change) and a step index. One step's
 *    body shows at a time, with Back and Next at the foot in the same place on every step. The steps are a typed
 *    list per kind (`kindSteps`): Claude is Way → Connect → Model (API key and federated only) → Character → Name;
 *    ChatGPT, Gemini, Kimi and Amazon are Connect → Model → Character → Name; a T3 session is Way → Connect →
 *    Character → Name. A step opens only when every step before it is met.
 *  - **Other ways.** Under a Connect step's main path: where a key is made, Claude's other ways, the same agent as a
 *    T3 session, a Claude Code you run yourself. A way that isn't built is shown with the reason, not hidden.
 *  - **Guide cards** (GuideCard.tsx) say what went wrong, what to watch for and what to do next.
 *
 * What a kind is has not changed (2026-11-24, docs/agent-harness.md §1; 2026-12-02 for the other labs): *Claude* is
 * run by Foundation itself in exactly three ways, each with its live readiness from `GET /api/agents/claude`
 * (`claude-account`: this computer's Claude sign-in, not a connection to a Claude Code window you have open;
 * `claude-api`: straight to Anthropic on a key an admin stores; `claude-federated`: the organization's sign-in).
 * *ChatGPT*, *Gemini*, *Kimi* and *Amazon* run on the vendor's API on a key an admin stores (VendorSetup.tsx).
 * *A T3 session* is a program on this computer that T3 Code runs: one way an agent is represented on a council,
 * not the council's harness (Josh, 2026-12-09). Adding to the section or the grid the council is for is kept while
 * the panel is open, even after the council itself is put away. Nothing here starts a program or stores a key
 * without a person's press.
 *
 * An older server (404 on the Claude routes) gets its one Claude agent on the account way, and a card saying the
 * server is older than the app on the other two.
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { api } from "../lib/api";
import { FLOWFORM } from "../backend/line";
import { useCapabilities } from "../lib/capabilities";
import { DecisionSetup, SetupArrow, SetupHeading } from "./SetupChoices";
import { refreshAvailable, useAvailable, type OfferedAgent } from "../lib/agentsAvailable";
import { claudeModels, refreshClaude, useClaude, type ClaudeModel, type ClaudeStatus } from "../lib/claudeAgents";
import { GRID_PLACE, postAgent, usePosted, type AvailableAgent } from "../lib/posted";
import { useCouncilOpen, type CouncilScope } from "../lib/councilOpen";
import { getState, subscribe } from "../state/store";
import { councilHome } from "../characters/councilPlaces";
import { selectSharedMember } from "../lib/openSharedMember";
import { setUi, toast, useUi } from "../state/ui";
import { activeBoard } from "../sync/board";
import { openExternal } from "../utils/media";
import { Still } from "../characters/Avatar";
import { NewAvatar } from "../characters/NewAvatar";
import { startAvatar } from "../lib/characterStudio";
import { ProviderMark, providerOf, type Provider } from "../characters/providers";
import { chooseAvatar, readyCharacters, useRoster, type RosterCharacter } from "../characters/roster";
import { T3AddForm, type T3Agent, type T3Local, type T3Preset } from "./AgentsPane";
import { ClaudeKey, ClaudeModelPicker, Federation, McpConnect, OlderCard, Readiness, wayState, type ClaudeWayId } from "./AgentSetup";
import { VendorConnect, VendorModelPicker } from "./VendorSetup";
import { GuideCard } from "./GuideCard";
import { AgentServers, COUNCIL_UPDATE, LOCAL_CLAUDE, MemberRoles, SharedAgentForm } from "./SharedAgentForm";
import { agentKeyOf, refreshVendors, useVendors, type VendorId } from "../lib/vendorAgents";
import type { CouncilRole } from "@foundation/protocol";
import { RolePicker } from "../characters/CouncilSession";

export type KindId = "claude" | VendorId | "t3";
export type T3WayId = "t3" | "key" | "local";
export type WayId = ClaudeWayId | T3WayId;

/** which of T3's own agents drives each, signed in through T3 */
const T3_DRIVER: Partial<Record<Provider, string>> = { claude: "claudeAgent", chatgpt: "codex", gemini: "antigravity" };

/** one way of connecting an agent */
export interface Way {
  id: WayId;
  title: string;
  what: string;
}

/**
 * The kinds, each with the mark it wears: `line` is the tile's one muted line, `what` the sentence at the head of
 * the kind's own page (where it runs and who pays).
 */
export const KINDS: Array<{ id: KindId; label: string; line: string; what: string; provider?: Provider }> = [
  { id: "claude", label: "Claude", provider: "claude", line: "Account, API key or federation", what: "Run by Foundation itself, in one of three ways: this computer's Claude sign-in, an API key, or your organization's sign-in." },
  { id: "openai", label: "ChatGPT", provider: "chatgpt", line: "OpenAI's API", what: "An admin connects the OpenAI API. The API account pays for this seat." },
  { id: "gemini", label: "Gemini", provider: "gemini", line: "Google's Gemini API", what: "Google's Gemini, run by Foundation on the Gemini API. A key an admin stores here pays." },
  { id: "kimi", label: "Kimi", provider: "kimi", line: "Moonshot's API", what: "Moonshot's Kimi, run by Foundation on Moonshot's API. A key an admin stores here pays." },
  { id: "amazon", label: "Amazon", provider: "amazon", line: "Bedrock's open models", what: "Ergo, Amazon's open-weight model, run by Foundation on Amazon Bedrock's API. A Bedrock key an admin stores here pays." },
  { id: "local", label: "Local model", provider: "local", line: "On this computer, no cost", what: "A model running on the server's own computer or network, such as one from Ollama, run by Foundation. It costs nothing, and what you ask stays there." },
  { id: "t3", label: "A T3 session", line: "A program on this computer", what: "A program on this computer (Claude Code, Codex, Antigravity or a local model), run by T3 Code in a session Foundation starts. Whatever that program is signed in to or keyed with pays." },
];

/** a name and a role suggested when a kind is picked (Josh calls the ChatGPT seat Astra, his challenger, and the Gemini one Neon); both editable */
const SUGGESTED: Partial<Record<KindId, { alias: string; role: CouncilRole }>> = { openai: { alias: "Astra", role: "challenger" }, gemini: { alias: "Neon", role: "builder" } };

/** the vendor a kind is, if it is one (lib/vendorAgents.ts agentKeyOf) */
const VENDOR_KINDS: VendorId[] = ["openai", "gemini", "kimi", "amazon", "local"];
export const vendorOfKindId = (k: KindId | null): VendorId | null => (k && (VENDOR_KINDS as string[]).includes(k) ? (k as VendorId) : null);

/** the agent T3 runs for a kind, where it has one (T3 runs no Amazon model) */
const T3_FOR_KIND: Partial<Record<KindId, Provider>> = { claude: "claude", openai: "chatgpt", gemini: "gemini", kimi: "kimi", local: "local" };

/** Claude's three ways (docs/agent-harness.md §1), with the server's agent key for each */
export const CLAUDE_WAYS: Array<Way & { id: ClaudeWayId; key: string }> = [
  { id: "account", key: "claude", title: "Claude account on this computer", what: "Foundation's server starts Claude Code here, on the Claude sign-in this computer already has. Your Claude plan pays; no key." },
  { id: "api", key: "claude-api", title: "API key", what: "Foundation talks to Anthropic directly, on a key an admin stores here. The key's credits pay." },
  { id: "federated", key: "claude-fed", title: "Federated identity", what: "Your organization's sign-in, exchanged for a short-lived token. Your organization's Anthropic workspace pays." },
];

/** a Claude way as one of the "Other ways" on another way's Connect step */
const CLAUDE_OTHER: Record<ClaudeWayId, { name: string; line: string }> = {
  account: { name: "Use this computer's Claude sign-in", line: "Claude Code here, on your Claude plan. No key." },
  api: { name: "Use an API key", line: "Straight to Anthropic, on a key an admin stores." },
  federated: { name: "Use your organization's sign-in (federated identity)", line: "A short-lived token from your identity provider." },
};

/** an agent T3 runs, and its ways of being connected */
export interface T3Kind {
  id: Provider;
  label: string;
  what: string;
  /** the T3 preset a key or a local model is added as */
  preset?: string;
  /** its own program on this computer, and how that's signed in from a terminal */
  program?: string;
  signIn?: string;
  install?: string;
  /** where a person makes an API key */
  keyPage?: string;
  ways: Array<Way & { id: T3WayId }>;
}

const T3_WAY = (who: string, account: string): Way & { id: T3WayId } => ({ id: "t3", title: `Sign in with your ${account} account`, what: `In T3. No key: it runs on your ${who} plan, and its sessions keep working on Foundation.` });
const KEY_WAY = (vendor: string): Way & { id: T3WayId } => ({ id: "key", title: "An API key, kept by T3", what: `Billed to your ${vendor} account as it's used. T3 keeps the key; Foundation never stores it.` });
const LOCAL_WAY: Way & { id: T3WayId } = { id: "local", title: "A model on this computer", what: "Run by a model server here (Ollama's address by default). No key, and nothing you ask leaves the computer." };

/** the agents a T3 session can run, in the order offered */
export const T3_KINDS: T3Kind[] = [
  { id: "claude", label: "Claude", what: "Anthropic's, through Claude Code in T3", preset: "claude", program: "Claude Code", signIn: "claude", install: "npm install -g @anthropic-ai/claude-code", keyPage: "https://console.anthropic.com/settings/keys", ways: [T3_WAY("Claude", "Claude"), KEY_WAY("Anthropic")] },
  { id: "chatgpt", label: "ChatGPT", what: "OpenAI's, through Codex", program: "Codex", signIn: "codex login", install: "npm install -g @openai/codex", ways: [T3_WAY("ChatGPT", "ChatGPT")] },
  { id: "gemini", label: "Gemini", what: "Google's, through Antigravity", program: "Antigravity", signIn: "antigravity", ways: [T3_WAY("Google", "Google")] },
  { id: "kimi", label: "Kimi", what: "Moonshot's, on a key or a local model", preset: "kimi", keyPage: "https://platform.moonshot.ai/console/api-keys", ways: [KEY_WAY("Moonshot"), LOCAL_WAY] },
  { id: "deepseek", label: "DeepSeek", what: "DeepSeek's, on a key or a local model", preset: "deepseek", keyPage: "https://platform.deepseek.com/api_keys", ways: [KEY_WAY("DeepSeek"), LOCAL_WAY] },
  { id: "local", label: "A local model", what: "runs on this computer, nothing leaves it", preset: "kimi", ways: [LOCAL_WAY] },
];

/** the server's agent for a Claude way: on an older server only the account way has one (its "claude") */
export function claudeAgentFor(way: ClaudeWayId, agents: AvailableAgent[], older: boolean): AvailableAgent | undefined {
  if (older) return way === "account" ? agents.find((a) => a.key === "claude") : undefined;
  const w = CLAUDE_WAYS.find((x) => x.id === way)!;
  return agents.find((a) => a.key === w.key);
}

/** the T3 agent that is this kind connected this way, if this computer has one */
export function t3AgentFor(kind: T3Kind, way: T3WayId, agents: AvailableAgent[]): AvailableAgent | undefined {
  const added = (w: "cloud" | "local") => agents.find((a) => a.key === `t3:${kind.preset}-${w}`);
  if (way === "key") return added("cloud");
  if (way === "local") return kind.id === "local" ? agents.find((a) => a.key.startsWith("t3:") && a.where === "local") : added("local");
  // signed in through T3: its own program's agent, not one added on a key
  return agents.find((a) => a.key.startsWith("t3:") && providerOf(a) === kind.id && !/-(cloud|local)$/.test(a.key));
}

/** the character a new agent gets when nobody picks: an abstract one no agent wears yet, else any free one, else the first */
export function defaultAvatar(ready: RosterCharacter[], worn: Record<string, string>): RosterCharacter | undefined {
  const taken = new Set(Object.values(worn));
  return ready.find((c) => c.set.toLowerCase() === "abstract" && !taken.has(c.id)) ?? ready.find((c) => !taken.has(c.id)) ?? ready.find((c) => c.set.toLowerCase() === "abstract") ?? ready[0];
}

// ---------- the steps of a kind ----------

export type StepId = "way" | "connect" | "model" | "character" | "name";

/** one step of a kind's page: `met` lets the next one open; unmet, `why` is the one line beside Next */
export interface StepDef {
  id: StepId;
  label: string;
  met: boolean;
  why?: string;
}

/** what the steps are computed from: the same state the panel already has */
export interface StepFacts {
  /** a T3 session: which agent T3 runs is chosen (Claude always has a way chosen) */
  wayPicked: boolean;
  /** the agent this way connects can take work */
  connected: boolean;
  /** unconnected: what is missing, in one line */
  connectWhy: string;
  /** Claude: the way runs on the API (a key or federated identity), so the seat has a model to choose */
  onApi: boolean;
}

/** a kind's steps, in order */
export function kindSteps(kind: KindId, f: StepFacts): StepDef[] {
  const way: StepDef = { id: "way", label: "Way", met: kind === "t3" ? f.wayPicked : true, why: "Choose which agent T3 runs" };
  const connect: StepDef = { id: "connect", label: "Connect", met: f.connected, why: f.connectWhy };
  // each has a choice made already (the default model, a character nobody wears, a name chosen for it)
  const model: StepDef = { id: "model", label: "Model", met: true };
  const character: StepDef = { id: "character", label: "Character", met: true };
  const name: StepDef = { id: "name", label: "Name", met: true };
  if (kind === "claude") return [way, connect, ...(f.onApi ? [model] : []), character, name];
  if (kind === "t3") return [way, connect, character, name];
  return [connect, model, character, name];
}

export type StepState = "open" | "done" | "wait";

/**
 * Where the person is among the steps. `pick` is the step they asked for and `far` the furthest they have been;
 * the open step is never past the first unmet one (`limit`), so a key forgotten elsewhere brings them back to it.
 */
export function stepStates(steps: StepDef[], pick: StepId | null, far: number): { current: number; limit: number; states: StepState[] } {
  const unmet = steps.findIndex((s) => !s.met);
  const limit = unmet < 0 ? Math.max(0, steps.length - 1) : unmet;
  const current = Math.min(Math.max(0, steps.findIndex((s) => s.id === pick)), limit);
  const states = steps.map((s, i): StepState => (i === current ? "open" : i <= limit && s.met && (i < current || i <= far) ? "done" : "wait"));
  return { current, limit, states };
}

// ---------- glyphs: the top bar's stroke (shell/glyphs.tsx), at the size of the text beside them ----------

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const glyph = (d: React.ReactNode, size = 14) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden {...S}>
    {d}
  </svg>
);
export const KeyGlyph = () =>
  glyph(
    <>
      <circle cx="4.8" cy="8" r="2.6" />
      <path d="M7.4 8h6.2M11 8v2.2M13.2 8v1.6" />
    </>,
  );
const ComputerGlyph = () => glyph(<path d="M2.8 3.6h10.4v6.6H2.8zM6 12.8h4M8 10.2v2.6" />);
const OrgGlyph = () => glyph(<path d="M3.5 13.5v-10h6v10M9.5 7h3v6.5M2.5 13.5h11M5.6 6h1.8M5.6 8.5h1.8M5.6 11h1.8" />);
export const CloudGlyph = () => glyph(<path d="M4.6 12.2a2.8 2.8 0 0 1-.3-5.6 3.8 3.8 0 0 1 7.3.9 2.4 2.4 0 0 1-.2 4.7z" />);
export const SessionGlyph = () =>
  glyph(
    <>
      <rect x="2" y="3" width="12" height="10" rx="2" />
      <path d="M4.8 6.6l2 1.6-2 1.6M8.4 10h2.8" />
    </>,
  );
const PlugGlyph = () => glyph(<path d="M6 2.5v3M10 2.5v3M4.5 5.5h7v2.2a3.5 3.5 0 0 1-7 0zM8 11.2v2.3" />);
const ChevronGlyph = () => glyph(<path d="M6 3.5l4.5 4.5L6 12.5" />, 12);
const OutGlyph = () => glyph(<path d="M5 11l6.5-6.5M6.5 4.5h5v5" />, 12);
const TickGlyph = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden {...S} strokeWidth={1.5}>
    <path d="M2.5 6.4l2.4 2.4 4.6-5.2" />
  </svg>
);

// ---------- the pieces (also drawn on #/design) ----------

/** a command to run in a terminal, with a press to copy it */
function Cmd({ text }: { text: string }) {
  return (
    <button type="button" className="add-cmd" data-tip="Copy" onClick={() => void navigator.clipboard?.writeText(text).then(() => toast("Copied", "ok"))}>
      <code>{text}</code>
      <span aria-hidden>⧉</span>
    </button>
  );
}

/** one numbered step of a way: ticked when it's done, dimmed until the one before is */
function WayStep({ n, done, wait, title, children }: { n: number; done: boolean; wait?: boolean; title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className={`way-step${done ? " is-done" : wait ? " is-wait" : " is-now"}`} data-way-step={n} data-way-state={done ? "done" : wait ? "wait" : "now"}>
      <span className="way-step-n">{done ? "✓" : n}</span>
      <div className="way-step-body">
        <b>{title}</b>
        {!done && !wait && children}
      </div>
    </li>
  );
}

/** how a thing stands, quietly: a 6 px dot and a word or two. The state's colour is on the dot only. */
export function StateChip({ ok, words }: { ok: boolean; words: string }) {
  if (!words) return null;
  return (
    <span className="add-chip" data-ok={ok ? "yes" : "no"}>
      <i className={`add-chip-dot${ok ? " is-ok" : ""}`} aria-hidden />
      <span>{words}</span>
    </span>
  );
}

/** a kind's mark: the provider's, or T3 on the panel well (never a crew colour: no agent is at work) */
function KindMark({ provider }: { provider?: Provider }) {
  return provider ? (
    <ProviderMark provider={provider} size={28} />
  ) : (
    <span className="add-kind-t3" aria-hidden>
      T3
    </span>
  );
}

type ReadySeat = { id: KindId; name: string; review: () => void };

/** The two targets on a ready card stay separate. Only Review skips the connection steps. */
export function KindList({ kind, words, onPick, ready }: {
  kind: KindId | null; words: (id: KindId) => { ok: boolean; words: string };
  onPick?: (id: KindId) => void; ready?: ReadySeat;
}) {
  return (
    <div className="add-kinds">
      {KINDS.map((x) => {
        const s = words(x.id);
        return (
          <div className="add-kind-card" key={x.id}>
            <button type="button" className={`add-kind${kind === x.id ? " is-on" : ""}`} data-add-kind={x.id} aria-pressed={kind === x.id} onClick={() => onPick?.(x.id)}>
              <KindMark provider={x.provider} />
              <span className="add-kind-text">
                <b>{x.label}</b>
                <span>{x.line}</span>
              </span>
              {ready?.id !== x.id && (
                <span className="add-kind-route">
                  <StateChip ok={s.ok} words={s.words} />
                  <SetupArrow />
                </span>
              )}
            </button>
            {ready?.id === x.id && (
              <button type="button" className="f-pill is-accent" onClick={ready.review} data-add-ready>
                Review {ready.name}
                <SetupArrow />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** A ready seat still needs an explicit Add. Voice decisions are separate from the six council choices. */
export function AssistantStart({ place, decisions, children, mcp }: {
  place: string;
  decisions?: React.ReactNode;
  children: React.ReactNode;
  mcp?: React.ReactNode;
}) {
  return (
    <>
      <section className="setup-agents">
        <SetupHeading>Choose who can answer and edit <b>{place}</b>.</SetupHeading>
        {children}
      </section>
      {decisions}
      {mcp && <div className="setup-start">{mcp}</div>}
    </>
  );
}

/** the head of a kind's own page: its mark, its name, where it runs and who pays, and the way back to the grid */
export function KindHead({ kind, what, onChange }: { kind: KindId; what?: string; onChange?: () => void }) {
  const k = KINDS.find((x) => x.id === kind)!;
  return (
    <header className="add-head" data-add-head={kind}>
      <KindMark provider={k.provider} />
      <div className="add-head-text">
        <b>{k.label}</b>
        <p>{what ?? k.what}</p>
      </div>
      <button type="button" className="add-link" onClick={onChange} data-add-change>
        Change
      </button>
    </header>
  );
}

/** the step index: numbered dots joined by a hairline, the open one marked, done ones ticked; a press goes back to a step, never past an unmet one */
export function StepIndex({ steps, pick, far, onGo }: { steps: StepDef[]; pick: StepId | null; far: number; onGo?: (id: StepId) => void }) {
  const { current, limit, states } = stepStates(steps, pick, far);
  return (
    <ol className="add-index" aria-label="Steps" data-add-index>
      {steps.map((s, i) => {
        const can = i <= limit && i !== current;
        return (
          <li key={s.id} className={`add-index-item is-${states[i]}`} data-add-step={s.id} data-add-state={states[i]}>
            <button type="button" disabled={!can} aria-current={i === current ? "step" : undefined} onClick={() => onGo?.(s.id)} data-tip={i > limit ? steps[limit].why : undefined}>
              <span className="add-index-dot">{states[i] === "done" ? <TickGlyph /> : i + 1}</span>
              <span className="add-index-label">{s.label}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** one way of connecting: a radio card, its sentence, how it stands, and (open, when it's given one) its body */
export function WayCard({ id, title, what, ok, state, on, onPick, children }: { id: string; title: string; what: string; ok: boolean; state: string; on: boolean; onPick?: () => void; children?: React.ReactNode }) {
  return (
    <div className={`add-way${on ? " is-on" : ""}${ok ? " is-ready" : ""}`} data-add-way={id} data-add-way-ready={ok ? "yes" : "no"}>
      <button type="button" className="add-way-head" aria-pressed={on} onClick={onPick}>
        <span className="add-way-radio" aria-hidden />
        <span className="add-way-text">
          <b>{title}</b>
          <span className="setup-runs">{what}</span>
        </span>
        <StateChip ok={ok} words={state} />
      </button>
      {on && children && <div className="add-way-body">{children}</div>}
    </div>
  );
}

/** one of the other ways: where it leads, in a line. `off` is a way that can't be taken here, and `line` says why. */
export interface OtherWay {
  id: string;
  glyph: React.ReactNode;
  name: string;
  line: string;
  onPress?: () => void;
  off?: boolean;
  /** it opens a page in the browser */
  out?: boolean;
  /** a test hook the row carries */
  attr?: string;
}

/** "Other ways": a quiet group of rows under a step's main path */
export function OtherWays({ ways }: { ways: OtherWay[] }) {
  if (!ways.length) return null;
  return (
    <section className="add-others" aria-label="Other ways" data-add-others>
      <span className="add-label">Other ways</span>
      <div className="add-others-list">
        {ways.map((w) => (
          <button key={w.id} type="button" className="add-other" disabled={w.off} onClick={w.onPress} data-add-other={w.id} {...(w.attr ? { [w.attr]: "" } : {})}>
            <span className="add-other-glyph">{w.glyph}</span>
            <span className="add-other-text">
              <b>{w.name}</b>
              <span>{w.line}</span>
            </span>
            {!w.off && <span className="add-other-go">{w.out ? <OutGlyph /> : <ChevronGlyph />}</span>}
          </button>
        ))}
      </div>
    </section>
  );
}

/** the foot of every step, in one place: Back at the left, the reason Next is held (one line), and Next or the last step's own button */
export function StepFoot({ why, onBack, onNext, children }: { why?: string; onBack?: () => void; onNext?: () => void; children?: React.ReactNode }) {
  return (
    <footer className="add-foot">
      <p className="add-foot-why" data-add-why title={why}>
        {why ?? ""}
      </p>
      <button type="button" className="crew-row-btn" onClick={onBack} data-add-back>
        Back
      </button>
      {children || (
        <button type="button" className="f-pill is-accent" disabled={!!why} onClick={onNext} data-add-next>
          Next
        </button>
      )}
    </footer>
  );
}

/** the council the panel was opened for, kept while the panel is open even once the council is put away */
function useAddPlace() {
  const live = useCouncilOpen();
  const [kept, setKept] = useState<CouncilScope | null>(live);
  useEffect(() => {
    if (live) setKept(live);
  }, [live]);
  const scope = live ?? kept;
  const sectionId = scope?.kind === "section" ? scope.id : null;
  const place = sectionId ?? GRID_PLACE;
  const placeName = sectionId ? (getState().allSections[sectionId]?.name ?? "this section") : "this grid";
  return { sectionId, place, placeName };
}

export function AddAgent({ onDone }: { onDone(): void }) {
  const caps = useCapabilities();
  const target = useAddPlace();
  if (!FLOWFORM && !caps.loaded) return <p className="agents-empty" role="status">Checking the server…</p>;
  if (FLOWFORM || caps.grids !== "sync") return <LocalAddAgent target={target} onDone={onDone} />;
  if (!caps.gridCouncil) return (
    <div className="add-agent" data-add-agent>
      <p className="add-lede">{COUNCIL_UPDATE}</p>
      <p className="add-note">{LOCAL_CLAUDE}</p>
      <div><AgentServers /></div>
    </div>
  );
  return <SharedAddAgent key={`${activeBoard()?.boardId}/${target.place}`} target={target} onDone={onDone} />;
}

type AddProps = { target: ReturnType<typeof useAddPlace>; onDone(): void };

const councilSections = () => getState().allSections;

function SharedAddAgent({ target: { place, placeName }, onDone }: AddProps) {
  const { role } = useUi();
  const { agents, loaded } = useAvailable();
  const posted = usePosted();
  const sections = useSyncExternalStore(subscribe, councilSections);
  if (role === "viewer") return <p className="agents-empty">Viewers can see this council. An editor can add agents.</p>;
  if (!loaded) return <p className="agents-empty" role="status">Loading providers…</p>;
  if (!agents.length) return <GuideCard guide={{ tone: "error", title: "Couldn’t load providers", body: "Check your connection to the shared server.", action: { label: "Try again", onPress: () => void refreshAvailable() } }} />;
  return (
    <SharedAgentForm
      place={place}
      placeName={placeName}
      providers={agents}
      members={Object.entries(posted).flatMap(([where, seats]) => seats.map(s => ({
        place: where, id: s.id ?? s.key, name: s.alias?.trim() || s.name, role: s.role ?? "builder",
        home: where === GRID_PLACE || sections[where] ? councilHome(where, sections) : undefined,
      })))}
      onPick={selectSharedMember}
      onAdd={async (agent, details) => {
        const seat = await postAgent(place, agent, undefined, details);
        if (!seat) throw new Error("Open the grid and try again.");
        toast(`${seat.alias ?? seat.name} joined the council of ${placeName}.`, "agent");
        onDone();
      }}
    />
  );
}

function LocalAddAgent({ target: { sectionId, place, placeName }, onDone }: AddProps) {
  const ui = useUi();
  const { agents, t3, host } = useAvailable();
  const claude = useClaude();
  const vendors = useVendors();
  const posted = usePosted();
  const roster = useRoster();
  const ready = readyCharacters(roster);
  const here = new Set((posted[place] ?? []).map((p) => p.key));
  const takenNames = new Set(Object.values(posted).flatMap((l) => l.map((p) => (p.alias ?? p.name).toLowerCase())));
  const admin = ui.role === "admin";

  const [kind, setKind] = useState<KindId | null>(null);
  // the step asked for, and the furthest one reached (the index ticks what is behind)
  const [stepPick, setStepPick] = useState<StepId | null>(null);
  const [far, setFar] = useState(0);
  const [claudeWayPick, setClaudeWay] = useState<ClaudeWayId | null>(null);
  const [t3Pick, setT3Pick] = useState<Provider | null>(null);
  const [t3WayPick, setT3Way] = useState<T3WayId | null>(null);
  const [mcpOpen, setMcpOpen] = useState(false);
  // Gemini on a Google Cloud project: the card that says it isn't built
  const [gcpOpen, setGcpOpen] = useState(false);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [sessionKey, setSessionKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [presets, setPresets] = useState<Record<string, T3Preset>>({});
  const [local, setLocal] = useState<T3Local | null>(null);
  const [claudeList, setClaudeList] = useState<ClaudeModel[] | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  // a Claude on the API (key or federated): the model this seat runs, when the person picks one
  const [seatModelPick, setSeatModel] = useState<string | null>(null);
  // what it plays when the council works in dialog, and the name it goes by (ChatGPT is Astra, Gemini Neon: Josh's names)
  const [role, setRole] = useState<CouncilRole>("builder");
  const [alias, setAlias] = useState("");

  useEffect(() => {
    void refreshAvailable();
    void refreshClaude();
    void refreshVendors();
    const t = setInterval(() => {
      void refreshAvailable();
      void refreshClaude();
      void refreshVendors();
    }, 4000);
    return () => clearInterval(t);
  }, []);

  const older = claude.older;
  const status: ClaudeStatus | null = claude.status;
  const runsOf = (key: string) => (agents.find((a) => a.key === key) as OfferedAgent | undefined)?.runs;

  // Claude: the way picked, else one that's ready, else the account
  const claudeWay: ClaudeWayId = claudeWayPick ?? CLAUDE_WAYS.find((w) => claudeAgentFor(w.id, agents, older)?.ready)?.id ?? "account";
  // a T3 session: the agent picked, then its way (picked, else one that's connected, else its first)
  const tk = T3_KINDS.find((x) => x.id === t3Pick);
  const t3Way: T3WayId | null = tk ? (t3WayPick && tk.ways.some((w) => w.id === t3WayPick) ? t3WayPick : (tk.ways.find((w) => t3AgentFor(tk, w.id, agents)?.ready)?.id ?? tk.ways[0].id)) : null;

  const vendorId = vendorOfKindId(kind);
  const vendor = vendorId === "local" ? (vendors.local ?? undefined) : vendorId ? vendors.list.find((v) => v.vendor === vendorId) : undefined;
  const found: AvailableAgent | undefined = useMemo(() => {
    if (kind === "claude") return claudeAgentFor(claudeWay, agents, older);
    if (vendorId) return agents.find((a) => a.key === agentKeyOf(vendorId));
    if (kind === "t3" && tk && t3Way) return t3AgentFor(tk, t3Way, agents);
    return undefined;
  }, [kind, vendorId, claudeWay, tk, t3Way, agents, older]);
  // T3's own agent for this one, even one it has switched off (it isn't offered as available until it's on)
  const t3Agent: T3Agent | undefined = kind !== "t3" || !tk ? undefined : found?.key.startsWith("t3:") ? host?.agents.find((a) => `t3:${a.id}` === found.key) : host?.agents.find((a) => a.driver === T3_DRIVER[tk.id]);
  const t3On = t3 === "running";
  const session = found?.key === sessionKey;
  const connected = !!found && found.ready;
  const picked = ready.find((c) => c.id === avatar) ?? defaultAvatar(ready, roster.avatars);
  const needsForm = kind === "t3" && !!tk && (t3Way === "key" || t3Way === "local") && !found && t3On;

  useEffect(() => {
    if (!needsForm) return;
    void api<Record<string, T3Preset>>("/api/t3host/presets").then(setPresets).catch(() => {});
    // Claude in T3 on a key: the model is chosen from Anthropic's list, not typed
    if (tk?.preset === "claude") void claudeModels().then((r) => setClaudeList(r?.models ?? null)).catch(() => setClaudeList(null));
  }, [needsForm, tk?.preset]);
  useEffect(() => {
    if (!needsForm || t3Way !== "local" || !tk?.preset) return;
    void api<T3Local>("/api/t3host/local")
      .then(setLocal)
      .catch(() => setLocal(null));
  }, [needsForm, t3Way, tk?.preset]);
  // a key or an identity stored or forgotten changes which agents can take work: ask at once, not on the next tick
  const setUp = `${vendor?.configured ?? ""}:${status?.api.configured ?? ""}:${status?.federated.configured ?? ""}`;
  useEffect(() => {
    void refreshAvailable();
  }, [setUp]);

  const said = (e: unknown) => toast((e as Error).message, "bad");
  const again = () => {
    void refreshAvailable();
    void refreshClaude();
  };
  const startT3 = () => {
    setBusy("t3");
    void api("/api/t3host/start", { method: "POST" })
      .then(() => refreshAvailable())
      .catch(said)
      .finally(() => setBusy(null));
  };
  // T3's page opens here, in the T3 tool on the right (2026-11-17), not in another browser
  const openT3 = () => setUi({ tool: "t3" });
  const enable = (id: string) => {
    setBusy("enable");
    void api(`/api/t3host/agents/${encodeURIComponent(id)}/enable`, { method: "POST" })
      .then(() => refreshAvailable())
      .catch(said)
      .finally(() => setBusy(null));
  };
  const add = async () => {
    if (!found) return;
    setBusy("add");
    try {
      // a new seat with a name of its own: its character is chosen for that name, so a second Claude doesn't re-dress the first
      const own = (found.key === "claude-api" || found.key === "claude-fed" || vendorId) && seatModelPick ? seatModelPick : undefined;
      const seat = await postAgent(place, found.key, own, { role, alias });
      const who = seat?.alias ?? found.name;
      if (picked) await chooseAvatar(who, picked.id).catch(() => {});
      let opened = "";
      if (session && found.key.startsWith("t3:")) {
        const board = activeBoard()?.boardId;
        const sec = sectionId ?? Object.values(getState().sections).find((s) => !s.parent)?.id;
        if (board && sec) {
          await api("/api/t3host/threads", { method: "POST", json: { board, section: sec, agent: found.key.slice(3), as: seat?.alias, text: `You are ${who} (${found.name}), now on the council of ${placeName}. Read the grid, say in one line what you see here, and wait to be asked.` } })
            .then(() => (opened = ", with its own session"))
            .catch((e: Error) => toast(`${who} is added, but its session didn't open: ${e.message}`, "warn"));
        }
      }
      toast(`${who} (${found.name}) is on the council of ${placeName}${opened}`, "agent");
      onDone();
    } catch (e) {
      said(e);
    } finally {
      setBusy(null);
    }
  };

  if (ui.role === "viewer")
    return (
      <div className="add-agent" data-add-agent>
        <p className="agents-empty">Viewers can't add agents to a council.</p>
        <McpConnect viewer />
      </div>
    );

  /** a kind is picked (or, with null, put back): the steps start again, with the name and role suggested for it */
  const pickKind = (id: KindId | null) => {
    setKind(id);
    setStepPick(null);
    setFar(0);
    setSessionKey(null);
    setFormError(null);
    setSeatModel(null);
    setGcpOpen(false);
    if (!id) return;
    const s = SUGGESTED[id];
    setRole(s?.role ?? "builder");
    setAlias(s && !takenNames.has(s.alias.toLowerCase()) ? s.alias : "");
  };

  // ---------- the steps ----------

  const claudeSt = wayState(claudeWay, claudeAgentFor(claudeWay, agents, older), status, older);
  const claudeTitle = CLAUDE_WAYS.find((w) => w.id === claudeWay)!.title;
  const connectWhy =
    kind === "claude"
      ? claudeSt.short
        ? `${claudeTitle}: ${claudeSt.short}`
        : "Asking the server…"
      : vendorId
        ? !vendors.loaded
          ? "Asking the server…"
          : !vendor
            ? vendors.older ? "The server is older than this app" : "Check the connection to Foundation"
            : vendor.configured
              ? (found?.why ?? `Checking the ${vendor.company} key…`)
              : vendorId === "local" ? "Connect the local model first" : `Store your ${vendor.company} key first`
        : !t3On
          ? "Start T3 first"
          : `${found?.name ?? tk?.label ?? "It"} isn't connected yet`;
  const steps = kind ? kindSteps(kind, { wayPicked: !!tk, connected, connectWhy, onApi: claudeWay !== "account" }) : [];
  const { current, limit } = stepStates(steps, stepPick, far);
  const step: StepDef | undefined = steps[current];
  const go = (id: StepId) => {
    const i = steps.findIndex((s) => s.id === id);
    if (i < 0) return;
    setStepPick(id);
    if (i <= limit) setFar((f) => Math.max(f, i));
  };

  const mcpLink = (
    <button type="button" className="setup-link" onClick={() => setMcpOpen(true)} data-add-mcp-link>
      Using Claude Code yourself?
    </button>
  );
  const againBtn = (
    <button type="button" className="f-pill" onClick={again} data-add-again>
      Check again
    </button>
  );

  // ---------- Claude's three ways ----------

  const claudeWays = (
    <>
      <p className="add-note">Three ways to run Claude. Pick one; each says how it stands right now.</p>
      {older && <OlderCard body="Only its own Claude is offered. Restart the server for the API key and federated ways." />}
      {CLAUDE_WAYS.map((w) => {
        const s = wayState(w.id, claudeAgentFor(w.id, agents, older), status, older);
        return <WayCard key={w.id} id={w.id} title={w.title} what={runsOf(w.key) ?? w.what} ok={s.ok} state={s.short} on={claudeWay === w.id} onPick={() => (setClaudeWay(w.id), setSeatModel(null))} />;
      })}
    </>
  );

  const claudeConnect = () => {
    // one line, one state: ready and on what, or what's missing, in the server's words
    const line = <Readiness {...claudeSt} attr={claudeWay} />;
    const head = <span className="add-label">{claudeTitle}</span>;
    if (claudeWay === "account") {
      // a ready agent on this way settles both steps (a test server's scripted stand-in has no Claude Code at all)
      const installed = connected || (!older && !!status?.account.installed);
      const signedIn = connected || (!older && status?.account.signedIn === true);
      return (
        <>
          {head}
          {line}
          <p className="add-note" data-add-account-note>
            It is the same sign-in Claude Code uses on this computer. It is <b>not</b> a connection to a Claude Code window you have open: Foundation starts its own Claude Code for each ask.
          </p>
          <ol className="way-steps">
            <WayStep n={1} done={installed} title="Install Claude Code on this computer">
              <p>In a terminal on the computer Foundation's server runs on:</p>
              <Cmd text="npm install -g @anthropic-ai/claude-code" />
              {againBtn}
            </WayStep>
            <WayStep n={2} done={signedIn} wait={!installed} title="Sign it in, once">
              <p>Run it and follow its sign-in (it opens your browser). Once it's signed in, every Claude on this way uses that sign-in.</p>
              <Cmd text="claude" />
              <p className="way-fine">A machine card's terminal is a computer of its own and can't sign this one in: use this computer's own terminal.</p>
              {againBtn}
            </WayStep>
          </ol>
        </>
      );
    }
    if (older)
      return (
        <>
          {head}
          <OlderCard />
        </>
      );
    if (claudeWay === "api")
      return (
        <>
          {head}
          {line}
          <div className="add-field">
            <ClaudeKey api={status?.api ?? null} admin={admin} onNext={() => go("model")} />
          </div>
        </>
      );
    return (
      <>
        {head}
        {line}
        <p className="add-note">A federation rule in the Claude Console lets this server trade its identity provider's token for a short-lived Anthropic one. Tell Foundation which rule, and where the token is.</p>
        <Federation admin={admin} configured={!!status?.federated.configured} />
      </>
    );
  };

  // ---------- a T3 session ----------

  const starting = busy === "t3" || t3 === "starting";
  const startStep = (n: number) => (
    <WayStep n={n} done={t3On} title={t3On ? "T3 is running" : "Start T3"}>
      {/* the next thing to do, as a card: the press is a person's (nothing here starts T3 by itself) */}
      <GuideCard
        guide={{
          tone: t3 === "error" ? "error" : "next",
          code: t3 === "error" ? "t3-stopped" : "t3-off",
          title: t3 === "error" ? "T3 stopped" : "T3 isn't running yet",
          body: `T3 is a program on this computer that runs these agents and keeps their sign-ins and keys. Foundation starts and stops it.${t3 === "error" ? ` It failed: ${host?.detail ?? "no reason given"}.` : ""}`,
          action: { label: starting ? "Starting…" : "Start T3", onPress: startT3 },
        }}
        actionProps={{ disabled: starting, "data-add-start-t3": "" }}
      />
    </WayStep>
  );
  const form = (where: "cloud" | "local") =>
    tk?.preset && presets[tk.preset] ? (
      <T3AddForm
        key={`${tk.preset}-${where}`}
        presets={{ [tk.preset]: presets[tk.preset] }}
        only
        local={local}
        start={{ preset: tk.preset, where }}
        models={tk.preset === "claude" && claudeList?.length ? claudeList : undefined}
        busy={busy === "form"}
        error={formError}
        onWhere={(w, baseUrl) => {
          if (w !== "local") return;
          setLocal(null);
          void api<T3Local>(`/api/t3host/local?base=${encodeURIComponent(baseUrl)}`)
            .then(setLocal)
            .catch(() => setLocal({ baseUrl, up: false, models: [] }));
        }}
        onCancel={() => setT3Pick(null)}
        onAdd={(input) => {
          setBusy("form");
          setFormError(null);
          void api("/api/t3host/agents", { method: "POST", json: input })
            .then(() => refreshAvailable())
            .catch((e: Error) => setFormError(e.message))
            .finally(() => setBusy(null));
        }}
      />
    ) : (
      <p>Asking T3 what it needs…</p>
    );

  const t3Steps = () => {
    if (!tk || !t3Way) return null;
    if (t3Way === "key")
      return (
        <ol className="way-steps">
          <WayStep n={1} done={connected} title={`Make a key on ${tk.label}'s site`}>
            <p>It opens in your browser. Sign in there, make a key, and copy it.</p>
            {tk.keyPage && (
              <button type="button" className="f-pill" onClick={() => void openExternal(tk.keyPage!)} data-add-key-page>
                Open {new URL(tk.keyPage).host} ↗
              </button>
            )}
          </WayStep>
          {startStep(2)}
          <WayStep n={3} done={connected} wait={!t3On} title="Paste the key into T3">
            {form("cloud")}
          </WayStep>
        </ol>
      );
    if (t3Way === "local")
      return (
        <ol className="way-steps">
          <WayStep n={1} done={connected || Boolean(local?.up)} title="Have a model server running here">
            <p>
              Ollama is the usual one: install it, then pull a model, for example <Cmd text="ollama pull deepseek-r1:14b" />
            </p>
            <button type="button" className="f-pill" onClick={() => void openExternal("https://ollama.com/download")}>
              Open ollama.com ↗
            </button>
          </WayStep>
          {startStep(2)}
          <WayStep n={3} done={connected} wait={!t3On} title="Choose the model">
            {form("local")}
          </WayStep>
        </ol>
      );
    // signed in through T3
    const state = t3Agent?.state;
    const off = t3On && state === "off";
    const missing = t3On && !off && (!found || state === "missing");
    // the turn-on step shows while it's off; the steps after it count on from it
    const extra = off || (t3Agent && t3Agent.enabled === false) ? 1 : 0;
    return (
      <ol className="way-steps">
        {startStep(1)}
        {extra > 0 && (
          <WayStep n={2} done={!off} wait={!t3On} title={`Turn ${t3Agent?.name ?? tk.program ?? tk.label} on`}>
            <p>T3 has it, switched off (it ships that way). Turning it on lets T3 run {tk.program ?? tk.label} when it's asked to.</p>
            <button type="button" className="f-pill is-accent" disabled={busy === "enable" || !t3Agent || !admin} onClick={() => t3Agent && enable(t3Agent.id)} data-add-enable>
              {busy === "enable" ? "Turning it on…" : "Turn it on"}
            </button>
            {!admin && <p className="way-fine">Only an admin can turn an agent on.</p>}
          </WayStep>
        )}
        <WayStep n={2 + extra} done={connected || (t3On && !missing && !off)} wait={!t3On || off} title={`Have ${tk.program ?? tk.label} on this computer`}>
          <p>T3 drives {tk.program ?? tk.label}, and it isn't installed here yet.</p>
          {tk.install && <Cmd text={tk.install} />}
          {againBtn}
        </WayStep>
        <WayStep n={3 + extra} done={connected} wait={!t3On || missing || off} title={`Sign in with your ${tk.label} account`}>
          <p>
            {found?.name ?? tk.label} {found?.why ?? "needs signing in"}. Open T3 and sign in from its settings{tk.signIn ? ", or in a terminal on this computer:" : "."}
          </p>
          {tk.signIn && <Cmd text={tk.signIn} />}
          <span className="way-acts">
            <button type="button" className="f-pill is-accent" onClick={openT3} data-add-open-t3>
              Open T3 to sign in
            </button>
            {againBtn}
          </span>
          <p className="way-fine">It shows as connected here by itself once the sign-in is done.</p>
        </WayStep>
      </ol>
    );
  };

  const t3Ways = (
    <>
      <p className="add-note">A T3 session is one way an agent sits on a council: the seat is the session. Which agent should T3 run? Each is signed in, keyed or local in T3, not in Foundation.</p>
      <div className="setup-t3-agents" role="radiogroup" aria-label="Which agent T3 runs">
        {T3_KINDS.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={t3Pick === x.id} className={`setup-t3-agent${t3Pick === x.id ? " is-on" : ""}`} onClick={() => (setT3Pick(x.id), setT3Way(null), setFormError(null))} data-add-t3-agent={x.id} data-tip={x.what}>
            <ProviderMark provider={x.id} size={18} />
            <span>{x.label}</span>
          </button>
        ))}
      </div>
      {tk && tk.ways.length > 1 && <p className="add-note">There are {tk.ways.length} ways to connect {tk.label} in T3. Pick one; its steps are next.</p>}
      {tk?.ways.map((w) => {
        const a = t3AgentFor(tk, w.id, agents);
        return <WayCard key={w.id} id={`t3-${w.id}`} title={w.title} what={(a as OfferedAgent | undefined)?.runs ?? w.what} ok={!!a?.ready} state={a?.ready ? "connected" : a ? "not yet" : ""} on={t3Way === w.id} onPick={() => (setT3Way(w.id), setFormError(null))} />;
      })}
    </>
  );

  // ---------- other ways: under a Connect step's main path ----------

  const otherWays = (): OtherWay[] => {
    const rows: OtherWay[] = [];
    const keyRow = (url: string): OtherWay => ({ id: "key-page", glyph: <KeyGlyph />, name: "Get a key", line: `Opens ${new URL(url).host}. Make one there and copy it.`, out: true, attr: "data-add-key-page", onPress: () => void openExternal(url) });
    const t3Row = (): OtherWay => {
      const p = kind ? T3_FOR_KIND[kind] : undefined;
      const k = T3_KINDS.find((x) => x.id === p);
      if (!p || !k) return { id: "t3", glyph: <SessionGlyph />, name: "Run it as a T3 session instead", line: "T3 runs no Amazon model.", off: true };
      return {
        id: "t3",
        glyph: <SessionGlyph />,
        name: "Run it as a T3 session instead",
        line: kind === "local" ? "T3 runs the model in a session of its own." : k.program ? `${k.program} on this computer, on its own sign-in.` : `${k.label} in T3, on a key T3 keeps or a local model.`,
        onPress: () => (pickKind("t3"), setT3Pick(p), setT3Way(null)),
      };
    };
    if (kind === "claude") {
      if (claudeWay === "api" && !older && connected) rows.push(keyRow("https://console.anthropic.com/settings/keys"));
      for (const w of CLAUDE_WAYS) {
        if (w.id === claudeWay) continue;
        const o = CLAUDE_OTHER[w.id];
        const tooOld = older && w.id !== "account";
        rows.push({ id: `claude-${w.id}`, glyph: w.id === "account" ? <ComputerGlyph /> : w.id === "api" ? <KeyGlyph /> : <OrgGlyph />, name: o.name, line: tooOld ? "The server is older than this app: restart it first." : o.line, off: tooOld, onPress: () => (setClaudeWay(w.id), setSeatModel(null), setStepPick("connect")) });
      }
      // no T3 row here: nothing under Claude says T3 (Josh, 2026-11-24). A Claude in a T3 session is the T3 kind's own page
      rows.push({ id: "mcp", glyph: <PlugGlyph />, name: "Using Claude Code yourself?", line: "It connects as an MCP client and acts as you.", attr: "data-add-mcp-link", onPress: () => setMcpOpen(true) });
    } else if (vendorId) {
      if (vendor && connected && vendorId !== "local") rows.push(keyRow(vendor.keyPage));
      if (vendorId === "gemini") rows.push({ id: "gcp", glyph: <CloudGlyph />, name: "Use a Google Cloud project instead", line: "Vertex AI or workload identity. Not built in Foundation yet.", onPress: () => setGcpOpen(true) });
      rows.push(t3Row());
    }
    return rows;
  };

  // ---------- one step's body ----------

  const body = (id: StepId) => {
    if (id === "way") return <div className="add-ways">{kind === "claude" ? claudeWays : t3Ways}</div>;
    if (id === "connect")
      return (
        <div className="add-connect" data-add-connect={connected ? "ready" : kind === "claude" ? claudeWay : vendorId ? `vendor-${vendorId}` : (t3Way ?? "none")}>
          {/* the main path: this way's own steps, and nothing of another kind */}
          <div className="add-main" data-add-main>
            {vendorId && <VendorConnect id={vendorId} vendor={vendor} ready={connected} admin={admin} seatModel={seatModelPick} onNext={() => go("model")} />}
            {kind === "claude" && claudeConnect()}
            {kind === "t3" && t3Steps()}
            {connected && kind === "t3" && (
              <p className="add-note is-ok">
                <span className="f-dot is-ok" /> {found!.name} is connected: {found!.where === "local" ? "on this computer, nothing you ask leaves it" : `in the cloud, ${found!.service}`}.
              </p>
            )}
          </div>
          <OtherWays ways={otherWays()} />
          {gcpOpen && vendor && (
            <GuideCard
              data-add-gcp
              guide={{
                tone: "warn",
                code: "gemini-cloud-not-built",
                title: "Gemini on a Google Cloud project is not built yet",
                body: "Foundation can't run Gemini through Vertex AI or workload identity today. A key from AI Studio is the way that works.",
                action: { label: `Open ${new URL(vendor.keyPage).host}`, onPress: () => void openExternal(vendor.keyPage) },
              }}
              onDismiss={() => setGcpOpen(false)}
            />
          )}
          {mcpOpen && <McpConnect onClose={() => setMcpOpen(false)} />}
        </div>
      );
    if (id === "model")
      return (
        <div className="add-model" data-add-model>
          <p className="add-note">The model this seat runs. One is chosen already; press another to change it.</p>
          {kind === "claude" ? <ClaudeModelPicker status={status} admin={admin} seat={{ value: seatModelPick, onPick: setSeatModel }} /> : vendor ? <VendorModelPicker vendor={vendor} value={seatModelPick} onPick={setSeatModel} /> : null}
        </div>
      );
    if (id === "character")
      return (
        <div className="add-avatars">
          {ready.length === 0 && <p className="add-note">No characters are approved yet. It gets the agent's spark until one is; the Character studio makes them.</p>}
          {ready.map((c) => (
            <button key={c.id} type="button" className={`add-avatar${picked?.id === c.id ? " is-on" : ""}`} aria-pressed={picked?.id === c.id} data-add-avatar={c.name} data-tip={`${c.name} · ${c.set}`} onClick={() => setAvatar(c.id)}>
              <Still character={c} role={c.form === "mesh" ? "portrait" : "thumb"} />
            </button>
          ))}
          {picked && (
            <p className="add-note">
              It will appear as <b>{picked.name}</b>
              {avatar ? "" : " (chosen for you; press another to change it)"}.
            </p>
          )}
          {/* the studio opens on its new card; this sheet closes, and its agent can wear it once it is on this server */}
          <NewAvatar label="Make a new one in the studio" onStart={async (n) => (await startAvatar(n)) && (onDone(), true)} />
        </div>
      );
    return (
      <div className="add-final">
        <p className="add-note">
          <b>{found?.name}</b> joins the council of <b>{placeName}</b>. {session ? "Adding it will start a session and ask it to read the grid." : "It waits until someone asks."}
        </p>
        <p className="add-note">
          {kind === "claude" ? claudeTitle : vendor ? (seatModelPick ?? vendor.model) : found?.service}
          {picked && <> · {picked.name}</>}
        </p>
        {found && here.has(found.key) && (
          <p className="add-note" data-add-again-note>
            {found.name} already sits on this council. Adding it again seats another one, with a name, a character and sessions of its own.
          </p>
        )}
        <label className={FLOWFORM ? "add-name" : "add-name member-name"}>
          <span>Its name on the council</span>
          <input type="text" maxLength={40} value={alias} placeholder="One is chosen for it" onChange={(e) => setAlias(e.target.value)} data-add-alias />
        </label>
        {!FLOWFORM && found?.key === "api:openai" && !takenNames.has("codex") && (
          <p className="add-note">
            <button type="button" className="setup-link" onClick={() => { setAlias("Codex"); setRole("builder"); }}>
              Use Codex for meetings
            </button>{" "}
            This names the OpenAI seat Codex and selects Builder. Ask it to prepare a meeting here, then review the invitation.
          </p>
        )}
        {FLOWFORM ? <div className="add-role" data-add-role>
          <span>Its role when the council works in dialog</span>
          <RolePicker value={role} onPick={setRole} words />
        </div> : <MemberRoles value={role} change={setRole} />}
        {found?.key.startsWith("t3:") && (
          <label className="add-check">
            <input type="checkbox" checked={session} onChange={(e) => setSessionKey(e.target.checked ? found.key : null)} />
            <span>
              Start a session in {sectionId ? placeName : "the first section"} and ask it to read the grid once. {found.where === "local" ? "It runs on this computer." : "Your provider may charge for this request."}
            </span>
          </label>
        )}
      </div>
    );
  };

  // how each kind stands, for its tile
  const claudeReady = CLAUDE_WAYS.map((w) => claudeAgentFor(w.id, agents, older)).find((a) => a?.ready);
  const t3Ready = agents.filter((a) => a.key.startsWith("t3:") && a.ready);
  const kindWords = (id: KindId): { ok: boolean; words: string } => {
    const v = vendorOfKindId(id);
    if (v) {
      const a = agents.find((x) => x.key === agentKeyOf(v));
      if (a?.ready) return { ok: true, words: here.has(a.key) ? "ready · one here" : "ready" };
      if (v === "local" && vendors.local) return { ok: false, words: "needs its address" };
      return { ok: false, words: !vendors.loaded ? "asking…" : vendors.older || !a ? "server too old" : "needs a key" };
    }
    return id === "claude"
      ? claudeReady
        ? { ok: true, words: here.has(claudeReady.key) ? "ready · one here" : "ready" }
        : { ok: false, words: !claude.loaded ? "asking…" : "3 ways" }
      : t3On
        ? t3Ready.length
          ? { ok: true, words: `${t3Ready.length} ready` }
          : { ok: false, words: "T3 is running" }
        : { ok: false, words: t3 === "starting" ? "T3 is starting" : "T3 is off" };
  };

  if (!kind || !step) {
    const review = (id: KindId) => {
      pickKind(id);
      setStepPick("name");
    };
    const unused = (a?: AvailableAgent) => a?.ready && !here.has(a.key);
    const firstReady = (): ReadySeat | undefined => {
      for (const way of CLAUDE_WAYS) {
        if (unused(claudeAgentFor(way.id, agents, older))) return { id: "claude", name: "Claude", review: () => { setClaudeWay(way.id); review("claude"); } };
      }
      for (const id of VENDOR_KINDS) {
        const a = agents.find((x) => x.key === agentKeyOf(id));
        if (a && unused(a)) return { id, name: a.name, review: () => review(id) };
      }
      if (t3On) for (const program of T3_KINDS) {
        const way = program.ways.find((w) => unused(t3AgentFor(program, w.id, agents)));
        if (way) return { id: "t3", name: `${program.label} in T3`, review: () => { setT3Pick(program.id); setT3Way(way.id); review("t3"); } };
      }
    };
    return (
      <div className="add-agent" data-add-agent data-add-place={place}>
        <AssistantStart place={placeName} decisions={!FLOWFORM && <DecisionSetup />} mcp={mcpOpen ? <McpConnect onClose={() => setMcpOpen(false)} /> : mcpLink}>
          <KindList kind={kind} words={kindWords} onPick={pickKind} ready={firstReady()} />
        </AssistantStart>
      </div>
    );
  }

  const last = current === steps.length - 1;
  const serverRuns = vendorId ? runsOf(agentKeyOf(vendorId)) : undefined;
  return (
    <div className="add-agent" data-add-agent data-add-place={place} data-add-on={step.id}>
      <KindHead kind={kind} what={serverRuns} onChange={() => pickKind(null)} />
      <StepIndex steps={steps} pick={stepPick} far={far} onGo={go} />
      <div className="add-body" data-add-body={step.id}>
        {body(step.id)}
      </div>
      <StepFoot why={last ? (found ? undefined : "Nothing to add yet") : step.met ? undefined : (step.why ?? "This step isn't done yet")} onBack={() => (current === 0 ? pickKind(null) : go(steps[current - 1].id))} onNext={() => go(steps[current + 1].id)}>
        {last && (
          <button type="button" className="f-pill is-accent" disabled={!found || busy === "add"} onClick={() => void add()} data-add-submit>
            {busy === "add" ? "Adding…" : session ? "Add and ask" : `${found && here.has(found.key) ? "Add another" : "Add"} ${found?.name ?? "it"}`}
          </button>
        )}
      </StepFoot>
    </div>
  );
}
