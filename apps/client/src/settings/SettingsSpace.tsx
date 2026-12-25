/**
 * Settings, as a place inside Foundation (2026-11-15): the top bar and the side menu stay, and the
 * open paper holds Settings' tabs. The first tab is the settings themselves:
 *
 *  - **General** — how it looks (day, night, the system's), what the app opens on, what agents may do
 *    on this computer's machines, updates, and you.
 *  - **Agents** — Claude's three ways (this computer's account, an API key with its model, federated),
 *    connecting a Claude Code you run yourself as an MCP client, and T3's agents (docs/agent-harness.md).
 *  - **Avatars** — the characters made for the council, and which one each connected agent wears.
 *  - **Plan** and **Design language** — these two are grids: Foundation's own boards (the plan as a
 *    kanban card filling one section; the design language a section per chapter). On those tabs only
 *    the strip is drawn here; the grid underneath is the shell's canvas.
 *  - **Services**, **Places**, **Renderer**, **Releases** — as before.
 *  - **Remote** — the JetKVMs on the company tailnet, and how to put one there (RemoteSetupTab).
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
import { SETTINGS_TABS, goSettings, setStartsOn, startsOn, type Place, type SettingsTab } from "../lib/place";
import { useCapabilities } from "../lib/capabilities";
import { PeopleSection } from "./PeopleSection";
import { ChatServerSetting } from "./ChatServerSetting";
import { CalendarConnect } from "./CalendarConnect";
import { SoundSetting, TellSetting } from "../chat/TellSetting";
import { ReachSetting } from "../chat/ReachSetting";
import { PlacesTab } from "./PlacesTab";
import { RemoteSetupTab } from "./RemoteSetupTab";
import { POSTS, ReleasesTab, ServicesTab } from "./SettingsPage";
import { RendererTab } from "../rune/RendererTab";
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
import { FLOORPLAN_URL } from "../shell/SidePane";
import { initials } from "../shell/Presence";
import { Still } from "../characters/Avatar";
import { chooseAvatar, readyCharacters, useRoster, type RosterCharacter } from "../characters/roster";
import { ProviderMark, providerOf, type Provider } from "../characters/providers";
import { openCharacterStudio } from "../lib/characterStudio";
import { openPlanGrid } from "../plan/planLive";
import "./settings-space.css";
import { ToBeImplemented } from "../backend/ToBeImplemented";
import { settingsSurface } from "../backend/surfaces";
import { FLOWFORM } from "../backend/line";

const LABEL: Record<SettingsTab, string> = { general: "General", agents: "Agents", avatars: "Avatars", plan: "Plan", design: "Design language", services: "Services", places: "Places", remote: "Remote", renderer: "Renderer", releases: "Releases" };

/**
 * the tabs that are grids of Foundation's own (the shell opens the grid; see systemgrids.ts on the server).
 * The Beta line (backend/line.ts), M1: none, while flowform-server has no such grids; Plan and Design
 * language show "To be implemented" (src/backend/surfaces.ts).
 */
export const SETTINGS_GRIDS: Partial<Record<SettingsTab, "plan" | "design">> = FLOWFORM ? {} : { plan: "plan", design: "design" };

export function SettingsSpace({ place, user }: { place: Extract<Place, { kind: "settings" }>; user: UserInfo }) {
  const ui = useUi();
  const insets = floorInsets(ui);
  const grid = SETTINGS_GRIDS[place.tab];
  return (
    <div className={`settings-space${grid ? " is-grid" : ""}`} style={{ left: insets.left, right: insets.right, top: TOP_BAR }} data-settings-tab={place.tab}>
      <header className="settings-strip">
        <h1>Settings</h1>
        <nav className="settings-tabs" aria-label="Settings">
          {SETTINGS_TABS.map((t) => (
            <a key={t} href={`#/settings/${t}`} className={`settings-tab${place.tab === t ? " is-current" : ""}`} aria-current={place.tab === t ? "page" : undefined}>
              {LABEL[t]}
            </a>
          ))}
        </nav>
        {place.tab === "plan" && (
          <>
            <button type="button" className="settings-strip-link" onClick={() => void openPlanGrid()} data-open-plan-grid>
              As a grid of its cards ↗
            </button>
            <a className="settings-strip-link" href={FLOORPLAN_URL} target="_blank" rel="noopener">
              App floorplan ↗
            </a>
          </>
        )}
        {place.tab === "design" && (
          <a className="settings-strip-link" href="#/design">
            As one page ↗
          </a>
        )}
      </header>
      {!grid && (
        <div className="settings-body">
          {settingsSurface(place.tab) ? (
            <ToBeImplemented surface={settingsSurface(place.tab)!} inline />
          ) : place.tab === "general" ? (
            <GeneralTab user={user} />
          ) : place.tab === "agents" || place.tab === "avatars" ? (
            <AgentSettings tab={place.tab} user={user} />
          ) : place.tab === "releases" ? (
            <ReleasesTab posts={POSTS} route={`#/settings/releases${place.rest ? `/${place.rest}` : ""}`} />
          ) : place.tab === "places" ? (
            <PlacesTab />
          ) : place.tab === "remote" ? (
            <RemoteSetupTab />
          ) : place.tab === "renderer" ? (
            <RendererTab />
          ) : (
            <ServicesTab />
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- parts

export function Group({ title, note, children }: { title: React.ReactNode; note?: string; children: React.ReactNode }) {
  return (
    <section className="set-group">
      <div className="set-group-head">
        <h2>{title}</h2>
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

interface Prefs {
  computer_use: "ask" | "never";
}

function GeneralTab({ user }: { user: UserInfo }) {
  const ui = useUi();
  const [scheme, setScheme] = useState(nightChoice);
  const [start, setStart] = useState(startsOn);
  const [wheel, setWheel] = useState(wheelMode());
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  // the orb in the top bar changes the scheme too
  useEffect(() => onNight(() => setScheme(nightChoice())), []);
  useEffect(() => {
    api<{ prefs: Prefs }>("/api/prefs").then((r) => setPrefs(r.prefs), () => {});
  }, []);
  const savePref = async (patch: Partial<Prefs>) => {
    const before = prefs;
    setPrefs((p) => (p ? { ...p, ...patch } : p));
    try {
      for (const [key, value] of Object.entries(patch)) setPrefs((await api<{ prefs: Prefs }>("/api/prefs", { method: "POST", json: { key, value } })).prefs);
    } catch (e) {
      setPrefs(before);
      toast((e as Error).message, "bad");
    }
  };
  return (
    <div className="set-page">
      <Group title="Appearance">
        <Row name="Colour scheme" detail="Day is paper and ink; night is greys and white. The orb in the top bar switches too.">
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
      </Group>

      <Group title="Cards" note="Paper for Huddle lobbies, notes, tables, checklists, text with a background and CAD on this device. Choose Grey to follow day and night. Individual CAD choices take priority.">
        <CardPaperSetting />
      </Group>

      {!FLOWFORM && <CalendarConnect />}

      <Group title="When Foundation opens" note="Kept on this device.">
        <Row name="Open on" detail="Today is the Shiba, your todos and the company's apps.">
          <Seg
            label="Open on"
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
        <Row name="Side menu" detail={ui.pane ? "Open. It stays the way you leave it; the top bar's first button folds it." : "Folded. It stays the way you leave it; the top bar's first button opens it."} />
      </Group>

      <Group title="ChatForm's server" note="Where this device's ChatForm keeps its conversations. Everything else stays on the Foundation server.">
        <ChatServerSetting />
      </Group>

      <Group title="Notifications" note="How you hear when someone needs you. Each conversation's own Tell me about still applies.">
        <TellSetting />
        <SoundSetting />
        <ReachSetting />
      </Group>

      <Group title="Agents on this computer" note="What agents may do beyond writing a grid. Nothing that runs code or spends money starts without a person.">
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
            disabled={!prefs || user.role === "viewer"}
            options={[
              { id: "ask", label: "Ask me on each machine" },
              { id: "never", label: "Never" },
            ]}
            onChange={(v) => void savePref({ computer_use: v })}
          />
        </Row>
        <Row name="Starting a machine" detail="Always a person's press, from a browser. An agent can only propose one." />
        <Row name="Running a command in a machine" detail="Each command an agent wants to run waits on the machine's card for your Run or Decline." />
        <Row name="Folders agents may read" detail="Only the folders an admin approved.">
          <button type="button" className="f-pill" onClick={() => goSettings("places")}>
            Places
          </button>
        </Row>
      </Group>

      <section className="set-group">
        <UpdatesSection />
      </section>

      <Group title="You">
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

      {user.role === "admin" && <PeopleSection user={user} />}
    </div>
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
      <Group title="Shared councils" note="This server can’t run agents or check what’s installed on your computer.">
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
      <Group title="Who wears what" note="An agent keeps its character on every grid. Without a choice it takes one by its name, and no two agents in a council share one while there are enough.">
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
