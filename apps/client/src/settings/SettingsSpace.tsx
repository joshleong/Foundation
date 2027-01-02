/**
 * Settings, as a place inside Foundation (2026-11-15; sorted again 2026-12-31): the top bar and the side menu stay, and
 * the open paper holds Settings' tabs. Every tab is something a person sets or connects:
 *
 *  - **General**: you, how it looks, getting around, and where ChatForm keeps its conversations.
 *  - **Notifications**: how you hear when someone needs you, on this device, while Foundation is closed, and by email.
 *  - **Agents**: Claude's three ways (this computer's account, an API key with its model, federated), the other labs'
 *    models, connecting a Claude Code you run yourself as an MCP client, T3's agents (docs/agent-harness.md), and what
 *    agents may do on this computer's machines.
 *  - **Avatars**: the characters made for the council, and which one each connected agent wears.
 *  - **Services**: your own links (Google Calendar, Flowform, HyperForm), a JetKVM, and what the server is connected to.
 *  - **Places**: the folders on this computer Foundation may read, its projects and the games' art books.
 *  - **People** (admins): who has signed in to this server, and their role.
 *  - **Updates**: this app's version, and what each release changed.
 *
 * Two pages have no tab: a row opens them (place.ts SETTINGS_PAGES). Services → JetKVM → Set up is the JetKVM steps, and
 * General → Renderer → Choose is the engine that draws the grid. The plan is a grid of its own, and the design language a
 * page of its own; ⌘K opens both. The Beta line (backend/line.ts) keeps the tabs it had.
 */

import { CardPaperSetting } from "./CardPaperPicker";
import { IS_MAC } from "../lib/keys";
import { setWheelMode, wheelMode } from "../lib/wheel";
import { setEmptyCardWhere, useEmptyCardWhere } from "../lib/sectionStart";
import { useEffect, useState } from "react";
import type { UserInfo } from "@foundation/protocol";
import { chooseNight, nightChoice, onNight } from "@foundation/ui";
import { api, logout } from "../lib/api";
import { TOP_BAR, floorInsets, toast, useUi } from "../state/ui";
import { SETTINGS_PAGES, SETTINGS_TABS, goSettings, setStartsOn, startsOn, type Place, type SettingsTab } from "../lib/place";
import { useCapabilities } from "../lib/capabilities";
import { PeopleSection } from "./PeopleSection";
import { ChatServerSetting } from "./ChatServerSetting";
import { SoundSetting, TellSetting } from "../chat/TellSetting";
import { ReachSetting } from "../chat/ReachSetting";
import { PlacesTab } from "./PlacesTab";
import { RemoteSetupTab } from "./RemoteSetupTab";
import { POSTS, ReleasesTab } from "./SettingsPage";
import { ServicesTab } from "./ServicesTab";
import { RendererTab } from "../rune/RendererTab";
import { useEngine } from "../rune/engine";
import { UpdatesSection } from "../update/UpdateCard";
import { T3Block } from "../shell/AgentsPane";
import { useClaude } from "../lib/claudeAgents";
import { CLAUDE_WAYS, claudeAgentFor } from "../shell/AddAgent";
import { AgentServers, COUNCIL_UPDATE, LOCAL_CLAUDE } from "../shell/SharedAgentForm";
import { ClaudeKey, ClaudeModelPicker, Federation, McpConnect, Readiness, wayState } from "../shell/AgentSetup";
import { LocalModelSetup } from "../shell/LocalModelSetup";
import { VendorKey, VendorModelPicker } from "../shell/VendorSetup";
import { Connection, DecisionSetup, SetupHeading } from "../shell/SetupChoices";
import { setVendorModel, useVendors } from "../lib/vendorAgents";
import { useAvailable } from "../lib/agentsAvailable";
import { initials } from "../shell/Presence";
import { Still } from "../characters/Avatar";
import { chooseAvatar, readyCharacters, useRoster, type RosterCharacter } from "../characters/roster";
import { ProviderMark, providerOf, type Provider } from "../characters/providers";
import { openCharacterStudio } from "../lib/characterStudio";
import "./settings-space.css";
import { ToBeImplemented } from "../backend/ToBeImplemented";
import { settingsSurface } from "../backend/surfaces";
import { FLOWFORM } from "../backend/line";

const LABEL: Record<SettingsTab, string> = {
  general: "General",
  notifications: "Notifications",
  agents: "Agents",
  avatars: "Avatars",
  services: "Services",
  places: "Places",
  people: "People",
  releases: FLOWFORM ? "Releases" : "Updates",
  plan: "Plan",
  design: "Design language",
  remote: "Remote",
  renderer: "Renderer",
};

export function SettingsSpace({ place, user }: { place: Extract<Place, { kind: "settings" }>; user: UserInfo }) {
  const ui = useUi();
  const caps = useCapabilities();
  const insets = floorInsets(ui);
  // People is for admins of a full Foundation server: a shared grid server has no list of them
  const people = user.role === "admin" && caps.grids !== "sync";
  const tab = place.tab === "people" && !people ? "general" : place.tab;
  const parent = SETTINGS_PAGES[tab];
  const current = parent ?? tab;
  // a tab with nothing to set on this server isn't offered (its address still says why)
  const offered = SETTINGS_TABS.filter((t) => t === current || FLOWFORM || (t === "people" ? people : t === "places" ? caps.local.places : true));
  return (
    <div className="settings-space" style={{ left: insets.left, right: insets.right, top: TOP_BAR }} data-settings-tab={tab}>
      <header className="settings-strip">
        <h1>Settings</h1>
        <nav className="settings-tabs" aria-label="Settings">
          {offered.map((t) => (
            <a key={t} href={`#/settings/${t}`} className={`settings-tab${current === t ? " is-current" : ""}`} aria-current={current === t ? "page" : undefined}>
              {LABEL[t]}
            </a>
          ))}
        </nav>
      </header>
      <div className="settings-body">
        {parent && (
          <a className="set-back" href={`#/settings/${parent}`}>
            ← {LABEL[parent]}
          </a>
        )}
        {settingsSurface(tab) ? <ToBeImplemented surface={settingsSurface(tab)!} inline /> : <TabBody tab={tab} rest={place.rest} user={user} />}
      </div>
    </div>
  );
}

function TabBody({ tab, rest, user }: { tab: SettingsTab; rest: string; user: UserInfo }) {
  switch (tab) {
    case "notifications":
      return (
        <div className="set-page">
          <Notifications />
        </div>
      );
    case "agents":
    case "avatars":
      return <AgentSettings tab={tab} user={user} />;
    case "services":
      return <ServicesTab admin={user.role === "admin"} />;
    case "places":
      return <PlacesTab />;
    case "people":
      return (
        <div className="set-page">
          <PeopleSection user={user} />
        </div>
      );
    case "releases":
      return (
        <>
          {!FLOWFORM && (
            <div className="set-page is-over-releases">
              <Updates />
            </div>
          )}
          <ReleasesTab posts={POSTS} route={`#/settings/releases${rest ? `/${rest}` : ""}`} />
        </>
      );
    case "remote":
      return <RemoteSetupTab />;
    case "renderer":
      return <RendererTab />;
    default:
      return <GeneralTab user={user} />;
  }
}

// ---------------------------------------------------------------- parts

export function Group({ heading, note, children }: { heading: React.ReactNode; note?: string; children: React.ReactNode }) {
  return (
    <section className="set-group">
      <div className="set-group-head">
        <h2>{heading}</h2>
        {note && <p>{note}</p>}
      </div>
      <div className="set-rows">{children}</div>
    </section>
  );
}

/** where the "Bring work here" card shows in an empty section (lib/sectionStart.ts) */
function EmptyCardRow() {
  const where = useEmptyCardWhere();
  return (
    <Row
      name="The card in an empty section"
      detail={where === "first" ? "Shown only in a grid's top-left section, while it's empty. Other new sections start bare." : "Shown in the middle of every empty section until something is put in it."}
    >
      <Seg
        label="The card in an empty section"
        value={where}
        options={[
          { id: "first", label: "First section only" },
          { id: "every", label: "Every empty section" },
        ]}
        onChange={setEmptyCardWhere}
      />
    </Row>
  );
}

export function Row({ name, detail, children }: { name: string; detail?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="set-row">
      <div className="set-row-text">
        <span className="set-row-name">{name}</span>
        {detail && <span className="set-row-detail">{detail}</span>}
      </div>
      {children && <div className="set-row-act">{children}</div>}
    </div>
  );
}

/** a choice among a few: the settings tabs' own segmented pill */
export function Seg<T extends string>({ value, options, onChange, label, disabled }: { value: T; options: Array<{ id: T; label: string }>; onChange(v: T): void; label: string; disabled?: boolean }) {
  return (
    <div className="set-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} disabled={disabled} className={`set-seg-btn${value === o.id ? " is-on" : ""}`} onClick={() => value !== o.id && onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- General

function GeneralTab({ user }: { user: UserInfo }) {
  const engine = useEngine();
  const [scheme, setScheme] = useState(nightChoice);
  const [start, setStart] = useState(startsOn);
  const [wheel, setWheel] = useState(wheelMode());
  // the orb in the side menu changes the scheme too
  useEffect(() => onNight(() => setScheme(nightChoice())), []);
  return (
    <div className="set-page">
      <Group heading="You">
        <Row
          name={user.name}
          detail={
            <>
              {user.email} · {user.role === "admin" ? "Admin" : user.role === "viewer" ? "View only" : "Member"}
            </>
          }
        >
          <span className="me-avatar" style={{ background: user.color }}>
            {initials(user.name)}
          </span>
          <button
            type="button"
            className="f-pill"
            onClick={async () => {
              await logout();
              window.location.reload();
            }}
          >
            Sign out
          </button>
        </Row>
      </Group>

      <Group heading="Appearance" note="Kept on this device.">
        <Row name="Colour scheme" detail="Day is paper and ink; night is greys and white. The orb beside your name switches too.">
          <Seg
            label="Colour scheme"
            value={scheme}
            options={[
              { id: "day", label: "Day" },
              { id: "night", label: "Night" },
              { id: "system", label: "Follow the system" },
            ]}
            onChange={(v) => {
              chooseNight(v);
              setScheme(v);
            }}
          />
        </Row>
        <Row name="Card paper" detail="For notes, tables, checklists, text with a background, CAD and Huddle lobbies. Grey follows day and night. A CAD card with a paper of its own keeps it." />
        <CardPaperSetting />
        {!FLOWFORM && (
          <Row name="Renderer" detail={engine === "rune" ? "Rune draws the grid on the GPU. It's experimental." : "The web renderer draws the grid. Rune, a faster one on the GPU, is experimental."}>
            <button type="button" className="f-pill" onClick={() => goSettings("renderer")}>
              Choose
            </button>
          </Row>
        )}
      </Group>

      <Group heading="Getting around" note="Kept on this device.">
        <Row name="When Foundation opens" detail="Today is the Shiba, your todos and the company's apps.">
          <Seg
            label="When Foundation opens"
            value={start}
            options={[
              { id: "today", label: "Today" },
              { id: "grid", label: "The grid I had open" },
            ]}
            onChange={(v) => {
              setStartsOn(v);
              setStart(v);
            }}
          />
        </Row>
        <Row
          name="The wheel on a grid"
          detail={wheel === "auto"
            ? "Pan with two fingers. Pinch or turn the mouse wheel to zoom."
            : wheel === "zoom"
              ? "Scroll to zoom around the pointer. Hold Shift to pan sideways."
              : `Scroll to pan. Pinch or hold ${IS_MAC ? "⌘" : "Ctrl"} while scrolling to zoom.`}
        >
          <Seg
            label="The wheel on a grid"
            value={wheel}
            options={[
              { id: "auto", label: "Auto" },
              { id: "zoom", label: "Zooms" },
              { id: "pan", label: "Pans" },
            ]}
            onChange={(v) => {
              setWheelMode(v);
              setWheel(v);
            }}
          />
        </Row>
        <EmptyCardRow />
      </Group>

      <Group heading="ChatForm's server" note="Where this device's ChatForm keeps its conversations. Everything else stays on the Foundation server.">
        <ChatServerSetting />
      </Group>

      {/* the Beta line has no tabs for these: they stay here */}
      {FLOWFORM && (
        <>
          <Notifications />
          <AgentLimits viewer={user.role === "viewer"} />
          <Updates />
          <PeopleSection user={user} />
        </>
      )}
    </div>
  );
}

function Notifications() {
  return (
    <Group heading="When someone needs you" note="Each conversation's own Tell me about still applies.">
      <TellSetting />
      <SoundSetting />
      <ReachSetting />
    </Group>
  );
}

function Updates() {
  return (
    <section className="set-group">
      <UpdatesSection />
    </section>
  );
}

interface Prefs {
  computer_use: "ask" | "never";
}

/** what agents may do beyond writing a grid: the one choice, and the rules that aren't one */
function AgentLimits({ viewer }: { viewer: boolean }) {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  useEffect(() => {
    api<{ prefs: Prefs }>("/api/prefs").then((r) => setPrefs(r.prefs), () => {});
  }, []);
  const choose = async (value: Prefs["computer_use"]) => {
    const before = prefs;
    setPrefs({ computer_use: value });
    try {
      setPrefs((await api<{ prefs: Prefs }>("/api/prefs", { method: "POST", json: { key: "computer_use", value } })).prefs);
    } catch (e) {
      setPrefs(before);
      toast((e as Error).message, "bad");
    }
  };
  return (
    <Group heading="What agents may do" note="Starting a machine and running a command in one always wait for a person's press. An agent can only propose them.">
      <Row
        name="Using a machine's desktop"
        detail={
          prefs?.computer_use === "never"
            ? "Off for you: nobody can let an agent drive a machine's screen, keyboard and mouse on your behalf."
            : "An agent can see and drive a machine's desktop only after you press Let agents use this desktop on that machine's card. You can take it back there."
        }
      >
        <Seg
          label="Using a machine's desktop"
          value={prefs?.computer_use ?? "ask"}
          disabled={!prefs || viewer}
          options={[
            { id: "ask", label: "Ask me on each machine" },
            { id: "never", label: "Never" },
          ]}
          onChange={(v) => void choose(v)}
        />
      </Row>
      <Row name="Folders agents may read" detail="Only the folders an admin approved.">
        <button type="button" className="f-pill" onClick={() => goSettings("places")}>
          Places
        </button>
      </Row>
    </Group>
  );
}

// ---------------------------------------------------------------- Agents

function AgentSettings({ tab, user }: { tab: "agents" | "avatars"; user: UserInfo }) {
  const caps = useCapabilities();
  if (!FLOWFORM && !caps.loaded) return <p className="set-empty" role="status">Checking the server…</p>;
  if (FLOWFORM || caps.grids !== "sync") return tab === "agents" ? <AgentsTab user={user} t3={caps.local.t3} /> : <AvatarsTab user={user} />;
  if (tab === "avatars") return <SharedAvatars />;
  return (
    <div className="set-page" data-settings-shared-agents>
      <Group heading="Shared councils" note="This server can’t run agents or check what’s installed on your computer.">
        <Row name="Add an agent" detail={caps.gridCouncil ? "Open the council on a grid or section and choose Add. Everyone on that grid can see the seat and its role." : COUNCIL_UPDATE} />
        <Row name="Claude Code" detail={LOCAL_CLAUDE}>
          <AgentServers />
        </Row>
      </Group>
    </div>
  );
}

interface Integrations {
  agent: { subscription: boolean; subscriptionNote?: string | null; api: boolean; model: string };
}

function AgentsTab({ user, t3 }: { user: UserInfo; t3: boolean }) {
  const claude = useClaude();
  const available = useAvailable();
  const [s, setS] = useState<Integrations | null>(null);
  const admin = user.role === "admin";
  // an older server has no Claude routes: what it can say comes from its integrations, as before
  useEffect(() => {
    if (claude.older) api<Integrations>("/api/integrations").then(setS, () => {});
  }, [claude.older]);
  const st = claude.status;
  return (
    <div className="set-page">
      <div className="setup-preferences">
        <section className="setup-claude setup-agents">
          <SetupHeading>Manage connections and default models. Add a seat from Agents on your grid.</SetupHeading>
          <div className="set-rows" data-settings-claude>
            {claude.older ? (
              <>
                <p className="setup-older" data-settings-older>
                  The Foundation server is older than this app: it has one Claude, on whatever this computer has. Restart it for the three ways, the stored key and the model list.
                </p>
                <Row name="Claude account on this computer" detail={!s ? "Asking the server…" : s.agent.subscription ? "Claude Code is installed on the server's computer." : (s.agent.subscriptionNote ?? "Claude Code isn't on the server's PATH. Install it and sign in (`claude`).")}>
                  <span className={`f-dot ${s?.agent.subscription ? "is-ok" : "is-warn"}`} />
                </Row>
                <Row name="API key" detail={!s ? "Asking the server…" : s.agent.api ? `On credits, ${s.agent.model}.` : "No API key. Set ANTHROPIC_API_KEY on the server."}>
                  <span className={`f-dot ${s?.agent.api ? "is-ok" : "is-warn"}`} />
                </Row>
              </>
            ) : CLAUDE_WAYS.map((w) => {
                const state = wayState(w.id, claudeAgentFor(w.id, available.agents, false), st);
                const title = { api: "Claude API", account: "Claude Code", federated: "Claude · Organization" }[w.id];
                return (
                  <div key={w.id} className="setup-way" data-settings-way={w.id}>
                    <Connection title={title} provider="claude" ready={state.ok} status={state.ok ? "Ready" : !state.short ? "Checking…" : admin || w.id === "account" ? "Set up" : "Not connected"}>
                      <Readiness {...state} attr={w.id} />
                      {w.id === "account" && <span className="set-row-detail">Run Claude Code on this computer and sign in. Foundation starts its own sessions on your Claude plan.</span>}
                      {w.id === "api" && (
                        <>
                          <ClaudeKey api={st?.api ?? null} admin={admin} />
                          <ClaudeModelPicker status={st} admin={admin} />
                        </>
                      )}
                      {w.id === "federated" && <Federation admin={admin} configured={!!st?.federated.configured} />}
                    </Connection>
                  </div>
                );
              })}
          </div>
          <VendorsGroup admin={admin} />
        </section>
        {!FLOWFORM && <DecisionSetup settings />}
      </div>

      <section className="set-group setup-claude" data-settings-mcp>
        <McpConnect viewer={user.role === "viewer"} />
      </section>

      <section className="set-group">
        <div className="set-group-head">
          <h2>T3 sessions</h2>
          <p>Run Claude Code, Codex or a local model with T3 on this computer. Each uses its own sign-in or key.</p>
        </div>
        {!t3 ? (
          <div className="set-rows">
            <Row name="Hosted server" detail="T3 runs on a local computer and is turned off on a hosted Foundation server. Connect your own Claude Code over MCP above, or use one of the three Claude ways." />
          </div>
        ) : (
          <div className="set-t3">
            <T3Block viewer={user.role === "viewer"} admin={admin} section={null} />
          </div>
        )}
      </section>

      <AgentLimits viewer={user.role === "viewer"} />
    </div>
  );
}

/** models from other labs, run by Foundation on their APIs (2026-12-02, server vendors.ts): a key and a default model each; then the one on this computer, an address and a model */
function VendorsGroup({ admin }: { admin: boolean }) {
  const vendors = useVendors();
  const toastErr = (e: Error) => toast(e.message, "bad");
  if (vendors.older) return null;
  return (
    <div className="set-rows" data-settings-vendors>
      {[...vendors.list, ...(vendors.local ? [vendors.local] : [])].map((v) => (
        <div key={v.vendor} className="setup-way" data-settings-vendor={v.vendor}>
          <Connection title={v.vendor === "local" ? "Local model" : v.label} provider={v.vendor === "openai" ? "chatgpt" : v.vendor} ready={v.configured} status={v.configured ? (v.vendor === "local" ? "Ready" : "Key saved") : admin ? "Set up" : v.vendor === "local" ? "Not connected" : "No key"}>
            {v.vendor === "local" ? <LocalModelSetup local={v} admin={admin} /> : (
              <>
                {v.configured && <Readiness ok warn={false} words={`${v.company} · ${v.model || "Default model"}`} attr={`vendor-${v.vendor}`} />}
                <VendorKey vendor={v} admin={admin} />
              </>
            )}
            {v.configured && admin && <VendorModelPicker vendor={v} value={null} onPick={(m) => void setVendorModel(v.vendor, m).catch(toastErr)} />}
          </Connection>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Avatars

function SharedAvatars() {
  const roster = useRoster();
  const ready = readyCharacters(roster);
  return (
    <div className="set-page" data-settings-shared-avatars>
      <section className="set-group">
        <div className="set-group-head">
          <h2>Council avatars</h2>
          <p>Avatars on the shared grid are read-only.</p>
        </div>
        {!roster.loaded ? <p className="set-empty" role="status">Loading avatars…</p> : ready.length === 0 ? <p className="set-empty">No avatars on this grid yet.</p> : <CharacterGallery ready={ready} avatars={roster.avatars} />}
      </section>
    </div>
  );
}

interface T3HostLite {
  agents?: Array<{ id: string; name: string; driver: string; where: "cloud" | "local"; added?: { preset: string } }>;
}

function AvatarsTab({ user }: { user: UserInfo }) {
  const roster = useRoster();
  const ready = readyCharacters(roster);
  const [host, setHost] = useState<T3HostLite | null>(null);
  useEffect(() => {
    api<T3HostLite>("/api/t3host").then(setHost, () => setHost({}));
  }, []);
  const viewer = user.role === "viewer";
  // every agent that has a name of its own: this computer's, then any name someone already dressed
  const agents = [
    { name: "Claude", provider: "claude" as Provider, where: "The server's own agent, and any crew it sends" },
    ...(host?.agents ?? []).filter((a) => a.name !== "Claude").map((a) => ({ name: a.name, provider: providerOf(a), where: a.where === "local" ? "On this computer" : "In the cloud" })),
  ];
  for (const n of Object.keys(roster.avatars)) if (!agents.some((a) => a.name === n)) agents.push({ name: n, provider: providerOf({ name: n }), where: "Chosen on a council" });
  const sets = [...new Set(ready.map((c) => c.set))];
  return (
    <div className="set-page">
      <Group heading="Who wears what" note="An agent keeps its character on every grid. Without a choice it takes one by its name, and no two agents in a council share one while there are enough.">
        {agents.map((a) => {
          const worn = ready.find((c) => c.id === roster.avatars[a.name]);
          return (
            <div key={a.name} className="set-row avatar-assign" data-avatar-agent={a.name}>
              <span className="avatar-face">
                {worn ? <Still character={worn} role={worn.form === "mesh" ? "portrait" : "thumb"} /> : <span className="avatar-face-none">✦</span>}
                <ProviderMark provider={a.provider} />
              </span>
              <div className="set-row-text">
                <span className="set-row-name">{a.name}</span>
                <span className="set-row-detail">{a.where}</span>
              </div>
              <select
                className="set-pick"
                aria-label={`The character ${a.name} wears`}
                disabled={viewer || !roster.loaded}
                value={worn?.id ?? ""}
                onChange={(e) => void chooseAvatar(a.name, e.target.value || null).catch((err: Error) => toast(err.message, "bad"))}
              >
                <option value="">Chosen by its name</option>
                {sets.map((s) => (
                  <optgroup key={s} label={s}>
                    {ready.filter((c) => c.set === s).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          );
        })}
      </Group>

      <section className="set-group">
        <div className="set-group-head">
          <h2>
            The characters <span className="set-count">{ready.length}</span>
          </h2>
          <p>Made on the Character studio grid: inspiration, a sheet, then a mesh avatar or a 3D model.</p>
          <button type="button" className="f-pill" onClick={() => void openCharacterStudio()}>
            Open the Character studio
          </button>
        </div>
        {roster.loaded && ready.length === 0 && <p className="set-empty">No characters yet. Open the Character studio: the starter set walks on by itself.</p>}
        <CharacterGallery ready={ready} avatars={roster.avatars} />
      </section>
    </div>
  );
}

function CharacterGallery({ ready, avatars }: { ready: RosterCharacter[]; avatars: Record<string, string> }) {
  return (
    <div className="avatar-gallery">
      {ready.map((c) => (
        <CharacterTile key={c.id} c={c} wornBy={Object.entries(avatars).filter(([, id]) => id === c.id).map(([n]) => n)} />
      ))}
    </div>
  );
}

function CharacterTile({ c, wornBy }: { c: RosterCharacter; wornBy: string[] }) {
  return (
    <figure className="avatar-tile" data-avatar-character={c.name}>
      <div className="avatar-tile-view">
        <Still character={c} role={c.form === "mesh" ? "portrait" : "thumb"} />
      </div>
      <figcaption>
        <b>{c.name}</b>
        <span>
          {c.set} · {c.form === "mesh" ? "mesh avatar" : "3D"}
        </span>
        {wornBy.length > 0 && <span className="avatar-worn">worn by {wornBy.join(", ")}</span>}
      </figcaption>
    </figure>
  );
}
