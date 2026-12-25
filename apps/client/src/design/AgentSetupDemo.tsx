/**
 * #/design → Agent setup (2026-11-24): the add flow's kinds, Claude's three ways each with one line saying
 * how it stands, the API key (stored, refused, Forget… asked in place), the model list, federated identity
 * (the form, set, Remove… asked in place, a non-admin), an older server, and connecting a Claude Code you
 * run yourself (default and code mode). At 260, 400 and 560 px (DESIGN principle 7).
 */

import type { ReactNode } from "react";
import { AssistantStart, CLAUDE_WAYS, CloudGlyph, KindHead, KindList, OtherWays, SessionGlyph, StepFoot, StepIndex, WayCard, kindSteps, type KindId } from "../shell/AddAgent";
import { ApiKeyForm, ClaudeKeyView, ClaudeModelPickerView, FederationView, McpConnectView, OLDER_WORDS, OlderCard, Readiness, wayState } from "../shell/AgentSetup";
import { GuideCard } from "../shell/GuideCard";
import { LocalModelView } from "../shell/LocalModelSetup";
import { Connection, DecisionChoices, SetupHeading } from "../shell/SetupChoices";
import { SharedAgentForm } from "../shell/SharedAgentForm";
import { SharedCouncilView } from "../shell/SharedCouncil";
import { guideForKeyError } from "../lib/keyGuides";
import type { ClaudeModels, ClaudeStatus, FederationState } from "../lib/claudeAgents";

const FED_WHY = "Federated identity isn't set up. An admin gives Foundation the organization's id, the federation rule (fdrl_…) made for this server in the Claude Console (Settings → Workload identity), optionally its service account and workspace, and the file this server's identity provider keeps its token in.";
const STATUS: ClaudeStatus = {
  account: { installed: true, version: "2.1.4", signedIn: false, why: "run `claude` once in a terminal here" },
  api: { configured: true, source: "stored", last4: "x7Qa", model: "claude-opus-5-6" },
  federated: { configured: false, why: FED_WHY },
};
const AGENTS = {
  account: { ready: false, service: "Claude Code isn't set up on the server" },
  api: { ready: true, service: "the Anthropic API, on Foundation's key (claude-opus-5-6)" },
  federated: { ready: false, service: "the Anthropic API, once federated identity is set up", why: FED_WHY },
};
const MODELS: ClaudeModels = {
  source: "live",
  models: [
    { id: "claude-opus-5-6", name: "Claude Opus 5.6" },
    { id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6" },
    { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" },
  ],
};
const FED_SET: FederationState = { configured: true, source: "stored", organizationId: "6b5af527-c7f3-45d6-98e5-62dbdc91afcf", federationRuleId: "fdrl_01HqK7", workspaceId: "wrkspc_xyz789", identityTokenFile: "/var/run/secrets/anthropic/token" };
const URL_ = "http://localhost:4410/mcp?board=company";
const TOKEN = "fnd_9c1e…d07a";
const COMMANDS = { plain: `claude mcp add foundation --transport http "${URL_}" --header "Authorization: Bearer ${TOKEN}"`, code: `claude mcp add foundation --transport http "${URL_}&mode=code" --header "Authorization: Bearer ${TOKEN}"` };
const kindWords = (id: string) => (id === "claude" ? { ok: true, words: "ready" } : id === "openai" ? { ok: true, words: "ready · one here" } : id === "t3" ? { ok: false, words: "T3 is off" } : { ok: false, words: "needs a key" });

// 2026-12-09: the guided sequence. The kind grid; a kind's page (head, step index, foot) in two states; other ways; a guide card of each tone.
const GEMINI = { label: "Gemini", company: "Google", keyPage: "https://aistudio.google.com/apikey" };
const GEMINI_STEPS = kindSteps("gemini", { wayPicked: false, connected: false, connectWhy: "Store a Google key first", onApi: false });
const CLAUDE_STEPS = kindSteps("claude", { wayPicked: true, connected: true, connectWhy: "", onApi: true });
const noop = () => {};
const OTHERS = [
  { id: "gcp", glyph: <CloudGlyph />, name: "Use a Google Cloud project instead", line: "Vertex AI or workload identity. Not built in Foundation yet." },
  { id: "t3", glyph: <SessionGlyph />, name: "Run it as a T3 session instead", line: "T3 runs no Amazon model.", off: true },
];

function Guided({ kind, width }: { kind: KindId; width: number }) {
  const gemini = kind === "gemini";
  const steps = gemini ? GEMINI_STEPS : CLAUDE_STEPS;
  return (
    <div className="agents-pane-specimen is-tall" style={{ width }}>
      <div className="agents-scroll">
        <div className="add-agent" data-design-guided={kind}>
          <KindHead kind={kind} />
          <StepIndex steps={steps} pick={gemini ? "connect" : "character"} far={gemini ? 0 : 3} />
          {gemini ? (
            <div className="add-connect">
              <div className="add-main">
                <Readiness ok={false} warn={false} words="No Google key yet" />
                <ApiKeyForm company={GEMINI.company} keyPage={GEMINI.keyPage} uses="Gemini seats" hint="AIza…" />
                <GuideCard guide={guideForKeyError(GEMINI, { message: "Google doesn't know that key. Copy it again from aistudio.google.com (the whole key, with the copy button) and paste it here.", code: "key-refused", status: 400 }, { open: noop })} onDismiss={noop} />
              </div>
              <OtherWays ways={OTHERS} />
            </div>
          ) : (
            <p className="add-note">One step's body shows here: the characters, on this step.</p>
          )}
          <StepFoot why={gemini ? "Store a Google key first" : undefined} />
        </div>
      </div>
    </div>
  );
}

/** a panel of the add flow, at a width */
function Pane({ width, children, ...hook }: { width: number; children: ReactNode; "data-design-guides"?: true }) {
  return (
    <div className="agents-pane-specimen is-tall" style={{ width }}>
      <div className="agents-scroll add-agent" {...hook}>{children}</div>
    </div>
  );
}

function GuideTones() {
  return (
    <Pane width={400} data-design-guides>
      <GuideCard guide={guideForKeyError(GEMINI, { message: "The key is real, but its Google Cloud project hasn't turned the Gemini API on. Make the key in AI Studio (it turns the API on), or enable the Generative Language API for that project.", code: "key-no-api", status: 400 }, { open: noop })} onDismiss={noop} />
      <OlderCard />
      <GuideCard guide={{ tone: "next", code: "t3-off", title: "T3 isn't running yet", body: "T3 is a program on this computer that runs these agents and keeps their sign-ins and keys. Foundation starts and stops it.", action: { label: "Start T3", onPress: noop } }} />
      <GuideCard guide={{ tone: "ok", code: "key-stored", title: "The Google key is stored", body: "Every Gemini seat on this server runs on it. Next: pick the model this seat runs.", action: { label: "Pick the model", onPress: noop } }} onDismiss={noop} />
    </Pane>
  );
}

function GuideArts() {
  const err = (code: string, message: string) => <GuideCard key={code} guide={guideForKeyError(GEMINI, { message, code }, { open: noop, retry: noop })} onDismiss={noop} />;
  return (
    <Pane width={400}>
      {err("key-restricted", "The key is real, but it is restricted (to a website, an app, an address or other APIs), so this server can't use it.")}
      {err("key-no-billing", "Google knows the key, but its account can't be charged or is over its quota. Check billing on Google's site, then try again.")}
      {err("vendor-unreachable", "Couldn't reach Google to check the key, so it wasn't saved. Is this computer online?")}
      <GuideCard guide={{ tone: "next", art: "key-in", title: "Paste the key", body: "The server checks it with Google before keeping it, encrypted." }} />
    </Pane>
  );
}

// a model on the server's own computer (2026-12-24): to connect, connected, and an address nothing answers at
const LOCAL = { vendor: "local" as const, label: "Local", company: "this computer", configured: false, model: "", keyPage: "https://ollama.com/download", keyHint: "http://127.0.0.1:11434/v1" };
const LOCAL_ON = { ...LOCAL, configured: true, model: "qwen3:8b", address: "http://127.0.0.1:11434/v1" };
function LocalModel() {
  return (
    <div className="adapt-row" data-design-local-model>
      {[260, 400].map((width) => (
        <Pane key={width} width={width}>
          <LocalModelView local={LOCAL} admin fault={width === 400 ? { title: "That address wasn't kept", message: "Nothing answered there. Is the model server running?", code: "local-unreachable" } : null} onFaultGone={noop} />
          <LocalModelView local={LOCAL_ON} admin />
          <LocalModelView local={{ ...LOCAL_ON, address: undefined }} admin={false} />
        </Pane>
      ))}
    </div>
  );
}

function Flow({ open }: { open: "api" | "federated" }) {
  return (
    <div className="add-agent">
      <KindList kind="claude" words={kindWords} />
      <div className="add-connect">
        {CLAUDE_WAYS.map((w) => {
          const st = wayState(w.id, AGENTS[w.id], STATUS);
          return (
            <WayCard key={w.id} id={w.id} title={w.title} what={w.what} ok={st.ok} state={st.short} on={w.id === open}>
              <Readiness {...st} />
              {w.id === "api" ? <ClaudeKeyView api={STATUS.api} admin /> : <FederationView fed={{ configured: false, source: null, why: FED_WHY }} admin />}
              <ClaudeModelPickerView list={MODELS} value="claude-opus-5-6" />
            </WayCard>
          );
        })}
      </div>
    </div>
  );
}

export function AgentSetupDemo() {
  return (
    <div className="sec-crew-demo">
      <div className="agents-pane-specimen" style={{ width: 260 }} data-design-shared-council>
        <SharedCouncilView groups={[
          { id: "*", name: "Whole grid", seats: [{ id: "one", name: "Maple", role: "builder" }, { id: "two", name: "Aster", role: "lead" }] },
          { id: "section", name: "Design review", seats: [{ id: "three", name: "Wren", role: "reviewer" }] },
        ]} />
      </div>
      <div className="adapt-row">
        {[260, 400, 560].map((width) => (
          <div key={width} className="agents-pane-specimen is-tall" style={{ width }} data-design-shared-add={width}>
            <div className="agents-scroll">
              <SharedAgentForm place={width === 400 ? "review" : "*"} placeName={width === 400 ? "Design review" : "this grid"}
                members={[{ name: "Mira", id: "mira", place: "review", home: "Design review", role: "challenger" }]}
                providers={["Claude", "ChatGPT", "Gemini", "Kimi", "Amazon"].map(name => ({ key: name.toLowerCase(), name }))}
                onPick={noop} />
            </div>
          </div>
        ))}
      </div>
      <div className="adapt-row" data-design-guided-row>
        {[260, 400, 560].map((w) => (
          <div key={w} className="agents-pane-specimen is-tall" style={{ width: w }} data-design-assistant-setup={w}>
            <div className="agents-scroll">
              <div className="add-agent">
                <AssistantStart place="this grid"
                  decisions={<DecisionChoices access={{ jev: false, openai: true, openaiOverride: false, claude: true, desktop: true, screen: true }} onPick={noop} />}
                  mcp={<button type="button" className="setup-link">Using Claude Code yourself?</button>}>
                  <KindList kind={null} words={kindWords} ready={{ id: "claude", name: "Claude", review: noop }} />
                </AssistantStart>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="adapt-row">
        {[260, 400, 560].map((w) => (
          <div key={w} className="agents-pane-specimen" style={{ width: w }} data-design-openai={w}>
            <div className="agents-scroll add-agent">
              <SetupHeading>Manage API keys and default models.</SetupHeading>
              <div className="set-rows">
                <Connection title="ChatGPT" provider="chatgpt" status="Set up" ready={false}>
                  <ApiKeyForm company="OpenAI" keyPage="https://platform.openai.com/api-keys" uses="ChatGPT seats and previews with this key" hint="sk-…" />
                </Connection>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="adapt-row">
        <Guided kind="gemini" width={400} />
        <Guided kind="claude" width={260} />
      </div>
      <div className="adapt-row" data-design-guide-row>
        <GuideTones />
        <GuideArts />
      </div>
      <div className="adapt-row">
        {[260, 400, 560].map((w) => (
          <div key={w} className="agents-pane-specimen is-tall" style={{ width: w }}>
            <div className="agents-scroll">
              <Flow open={w === 400 ? "federated" : "api"} />
            </div>
          </div>
        ))}
      </div>
      <div className="adapt-row">
        <div className="agents-pane-specimen is-tall" style={{ width: 400 }}>
          <div className="agents-scroll add-agent">
            {CLAUDE_WAYS.map((w) => (
              <Readiness key={w.id} {...wayState(w.id, AGENTS[w.id], STATUS)} />
            ))}
            <ClaudeKeyView api={{ configured: false, source: null, model: "claude-opus-5-6" }} admin error="Anthropic didn't accept that key (401 invalid x-api-key)." />
            <ClaudeKeyView api={STATUS.api} admin askingForget />
            <ClaudeKeyView api={{ configured: true, source: "env", last4: "b21F", model: "claude-opus-5-6" }} admin={false} />
            <ClaudeModelPickerView list={{ ...MODELS, source: "builtin" }} value="claude-sonnet-5-6" disabled />
          </div>
        </div>
        <div className="agents-pane-specimen is-tall" style={{ width: 400 }}>
          <div className="agents-scroll add-agent">
            <FederationView fed={FED_SET} admin />
            <FederationView fed={FED_SET} admin start="asking" />
            <FederationView fed={{ configured: false, source: null }} admin error="organizationId: the organization's id, a uuid (Claude Console → Settings → Organization)." />
            <FederationView fed={null} admin={false} />
            <p className="setup-older">{OLDER_WORDS}</p>
          </div>
        </div>
        <div className="agents-pane-specimen is-tall" style={{ width: 400 }}>
          <div className="agents-scroll add-agent">
            <McpConnectView commands={null} onClose={() => {}} />
            <McpConnectView commands={COMMANDS} />
          </div>
        </div>
      </div>
      <LocalModel />
    </div>
  );
}
