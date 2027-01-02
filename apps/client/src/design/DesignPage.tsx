/**
 * The living design language (#/design) — DESIGN.md made visible. Every
 * token, type step, radius, motion curve and effect Foundation uses, rendered
 * from the real tokens so it can't drift. New UI behaviour lands here first.
 */

import { ScreensDemo } from "./ScreensDemo";
import { OutputDemo } from "../presentation/OutputDemo";
import { StreamMark } from "../presentation/Stream";
import { SendDemo } from "./SendDemo";
import { VaultDemo } from "./VaultDemo";
import { CodeSessionsDemo } from "./CodeSessionsDemo";
import { MenuArrangeDemo, MenuMarksDemo } from "./MenuArrangeDemo";
import { GridOffsetChoice } from "../shell/Profile";
import { ErrorCard } from "../components/ErrorCard";
import { JevSetup } from "../shell/JevSetup";
import { VoiceDesk } from "../shell/VoiceDesk";
import { FLOWFORM } from "../backend/line";
import { HandRing, HandsCard } from "../hands/Hands";
import "./ink-demo.css";
import { TalkLauncher } from "../shell/Talk";
import { RegionDemo } from "../shell/VoiceRegion";
import { CouncilTalkView } from "../shell/CouncilTalk";
import { CouncilDialogSpecimen } from "./CouncilDialogSpecimen";
import { VmSetupView, VmStatusView } from "../panels/LocalVm";
import { RemotePickerView, RemoteStatusView, type Tailnet } from "../panels/RemoteDesktop";
import { RemoteKvmsView, RemoteSetupView } from "../settings/RemoteSetupTab";
import { ProgressiveImageDemo, SPECIMEN_ART } from "./ProgressiveImageDemo";
import { PeopleSectionView, type ServerRole, type ServerUser } from "../settings/PeopleSection";
import { CouncilView, type CouncilSeat } from "../characters/Council";
import { CrewMark } from "../shell/Crew";
import { CrewFacesDemo, useDemoFaces } from "./CrewFacesDemo";
import { AgentInfoBody } from "../characters/AgentInfo";
import { RunCard } from "../characters/RunCard";
import { ThoughtChain } from "../characters/ThoughtChain";
import { readyCharacters, useRoster } from "../characters/roster";
import { ShibaDot } from "../today/notices";
import { ShibaTalk } from "../today/ShibaTalk";
import { PROVIDER_NAME, ProviderMark } from "../characters/providers";
import { Group, Row, Seg } from "../settings/SettingsSpace";
import { ServiceState } from "../settings/ServicesTab";
import { EgressView, type EgressState } from "../shell/EgressSettings";
import "../panels/system-cards.css";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { DESIGN_CHAPTERS, type CrewLook, type DesignChapter } from "@foundation/protocol";
import { motion } from "motion/react";
import { durations, easings, isNight, setNight, springs } from "@foundation/ui";
import { initAsciiWind2 } from "../login/asciiWind2";
import { SignInCode } from "../login/SignInCode";
import { DEMO_PROFILES } from "../login/demoProfiles";
import { BrowserChoice } from "../login/BrowserChoice";
import { Loading } from "../components/Loading";
import { JobWhat } from "../panels/JobWhat";
import { Mark } from "../brand/Mark";
import { UpdateCard } from "../update/UpdateCard";
import { ServerSwitchView, type ServerSwitchViewProps } from "../server/ServerSwitch";
import { BackendDemo } from "../backend/BackendDemo";
import { FOLDER_DEFAULT, type CompanyServer } from "../server/model";
import { serverRows, type GridSeen, type RowsFrom, type ServerLook } from "../server/servers";
import { ServerNoteView, type NetworkSectionProps } from "../server/ServerAbout";
import type { NetworkSession, ServerInfo } from "../server/info";
import type { UpdatePhase } from "../update/updater";
import { NightOrb } from "../shell/NightOrb";
import { InfoGlyph } from "../shell/TopBar";
import { WindowControls } from "../shell/WindowControls";
import { SunGlyph, MicGlyph, SearchGlyph } from "../shell/glyphs";
import { DEFAULT_BAR, viewTools } from "../shell/gridTools";
import { ToolStrip } from "../shell/GridToolbar";
import { MediaTrayBody } from "../shell/MediaTray";
import { ToolArt, type ToolArtId } from "../components/ToolArt";
import { CouncilGlyph } from "../characters/CouncilGlyph";
import { TrailSpecimen } from "../trail/TrailGrid";
import { TraceView, type TraceRun } from "../characters/RunTrace";
import type { TrailLane } from "../trail/model";
import { FitGlyph, LayGlyph, LayoutGlyph, LaySwitch } from "../components/SectionView";
import { FlowBar } from "../components/FlowScroll";
import { modeInfo } from "../lib/sectionModes";

/** the three modes, whichever line this build is (the Beta line's switch offers two) */
const ALL_MODES = (["grid", "flow", "free"] as const).map(modeInfo);
import { FlowLattice } from "../components/FlowLattice";
import { SectionLayoutEditor } from "../components/SectionLayoutEditor";
import { arrange, carryTo, cellAtPx, firstFree, gridSpec, rectOf, type Item } from "../lib/cellGrid";
import type { FlowLattice as Lattice } from "../state/store";
import type { GridPlace, SectionLayout } from "@foundation/protocol";
import { AppGlyph, ArchiveGlyph, MoreGlyph, SectionToolsGlyph, ToolSheetBody, TrashGlyph, VM_CHOICES, VmGlyph, VmMenuBody, sectionTools } from "../components/SectionTools";
import { SectionStartBody } from "../components/SectionStartPicker";
import type { Section } from "../state/store";
import { TOOLS } from "../shell/Tools";
import { LinesSpecimen } from "./LinesSpecimen";
import { FlowMotionSpecimen } from "./FlowMotionSpecimen";
import { NoteSpecimen } from "./NoteSpecimen";
import { ChannelSpecimen, SheetSpecimen } from "./SheetSpecimen";
import { PipeRest } from "../shell/PipeParts";
import { pipeCrossings, polyline, route, routeSides, sideToward, type Side } from "../shell/wireGeometry";
import { tunnelGeometry } from "../shell/wireGeometry";
import { SENDING_MS } from "../shell/deliveries";
import { ShibaRoom } from "../today/ShibaRoom";
import { AppChip, AppRow, FocusRow, GoalRow, HyperFormLine } from "../today/Today";
import type { HyperFormState } from "../today/hyperformLogic";
import type { CompanyApp, CompanyGoal, FocusItem, Goal, Mood } from "../today/model";
import { IS_NOTICE } from "../today/Today";
import { NoticeList, todayNotices } from "../today/TodayNotices";
import { TodayPanel, type TodayActions, type TodayPanelData } from "../today/TodayPanel";
import { SavedHuddlesPicker } from "../today/SavedHuddlesPicker";
import { ActiveGridsPanel } from "../today/ActiveGrids";
import { BellButton } from "../chat/Bell";
import type { Notice, Seen } from "../chat/notifyLogic";

const NOW = Date.now();
const SAMPLE_COMPANY: CompanyGoal[] = [
  { id: "cg1", title: "Fly the PTHP demonstrator", detail: "First tethered hover", owner: "Ada", status: "active", progress: 0.45, dueAt: NOW + 40 * 864e5, board: "company", objectId: null },
  { id: "cg2", title: "Every station on FactoryForm work orders", detail: "", owner: "", status: "active", progress: 0.7, dueAt: null, board: "company", objectId: null },
];
const SAMPLE_FOCUS: FocusItem[] = [
  { id: "goal:cg1", kind: "goal", title: "Fly the PTHP demonstrator", why: "A company goal you carry · 45% · due 24 Dec", board: "company", boardName: "Form Industries", href: "#", at: NOW },
  { id: "ask:a", kind: "ask", title: "Upload the latest stator STEP", why: "Kai asked you for CAD · 1 d overdue", board: "rim-drive", boardName: "Rim drive", href: "#", at: NOW, tone: "bad" },
  { id: "stage:s", kind: "stage", title: "03 · CAD", why: "You own this stage · 2 to tick", board: "company", boardName: "Form Industries", href: "#", at: NOW, tone: "warn" },
  { id: "mention:m", kind: "mention", title: "@Ada can you sign off the bearing loads before Friday?", why: "You're tagged in a note on Rim drive", board: "rim-drive", boardName: "Rim drive", objectId: "note_m", sectionId: "sec_b", sectionName: "Bearings", href: "#", at: NOW - 3 * 3600e3 },
  { id: "changes:c", kind: "changes", title: "6 changes on Form Industries", why: "Foundation Agent, Kai · latest: laid out 4 images", board: "company", boardName: "Form Industries", href: "#", at: NOW, tone: "agent" },
  { id: "related:r", kind: "related", title: "Winding thermal model", why: "Matches “thermal”, from your work", board: "motors", boardName: "Motors", href: "#", at: 0 },
];
/** what was said to Ada in ChatForm, as the bell's list has it: a mention (not seen), a DM (not seen), an agent's @channel (seen) */
const SAMPLE_PARTY = {
  kai: { kind: "person" as const, id: "u_kai", name: "Kai Moreno", color: "var(--viz-3)" },
  mei: { kind: "person" as const, id: "u_mei", name: "Mei Tan", color: "var(--viz-5)" },
  wren: { kind: "agent" as const, id: "Wren", name: "Wren", via: "claude" as const, forName: "Kai Moreno" },
};
const sampleMsg = (id: string, author: Notice["message"]["author"], minsAgo: number, text: string, channel: string, seq: number, root: string | null = null): Notice["message"] => ({
  id, channel, seq, author, type: "text", text, root, createdAt: NOW - minsAgo * 60_000, editedAt: null, deletedAt: null, files: [], reactions: [], replyCount: 0, lastReplyAt: null, pinned: false, mentions: [],
});
const SAMPLE_NOTICES: Notice[] = [
  { id: "n1", why: "mention", channel: { id: "ch_rim", name: "rim-drive", kind: "open" }, message: sampleMsg("n1", SAMPLE_PARTY.kai, 4, "@ada the stator STEP is the old rev, can you re-export before Mei quotes it?", "ch_rim", 41, "m_root") },
  { id: "n2", why: "direct", channel: { id: "ch_mei", name: "Mei Tan", kind: "dm" }, message: sampleMsg("n2", SAMPLE_PARTY.mei, 38, "Quote's in for the bearings. Shall I confirm it today?", "ch_mei", 12) },
  { id: "n3", why: "everyone", channel: { id: "ch_gen", name: "general", kind: "open" }, message: sampleMsg("n3", SAMPLE_PARTY.wren, 300, "@channel the flow report for rev C is on the grid.", "ch_gen", 88) },
];
const SAMPLE_SEEN: Seen = { allAt: 0, ids: ["n3"] };

const SAMPLE_GOALS: Goal[] = [
  { id: "g1", title: "Freeze the rim-drive CAD for the PTHP build", detail: "Stator and bearings signed off", status: "active", progress: 0.6, dueAt: NOW + 8 * 864e5, board: null, objectId: null, source: "foundation" },
  { id: "g2", title: "Onboard Kai to FactoryForm work orders", detail: "", status: "done", progress: 1, dueAt: null, board: null, objectId: null, source: "foundation" },
];
const SAMPLE_APPS: CompanyApp[] = [
  { id: "factoryform", name: "FactoryForm", role: "Inventory, stations, work orders", url: "#", glyph: "⚙" },
  { id: "partform", name: "PartForm", role: "Every part and BOM", url: "#", glyph: "▤", signIn: "hyperform" },
  { id: "fleetform", name: "FleetForm", role: "The fleet", url: null, glyph: "⛬" },
];
const HOUR = 3600_000;
/** what a person with HyperForm linked sees: each row's deploys, and a project the list doesn't name */
const SAMPLE_HYPERFORM_APPS: CompanyApp[] = [
  { id: "deployform", name: "DeployForm", role: "Unit inventory and installs", url: "#", glyph: "⚑", signIn: "hyperform", deploy: { project: "deployform", service: "web", status: "active", lastDeploy: "active", deployedAt: Date.now() - 2 * HOUR, access: "members" } },
  { id: "gantt", name: "Form Gantt", role: "Gantt charts, shared by group", url: "#", glyph: "▬", signIn: "hyperform", deploy: { project: "gnatt-chart", service: "web", status: "active", lastDeploy: "failed", deployedAt: Date.now() - 26 * HOUR, access: "project" } },
  { id: "hf-metal-quotes-web", name: "Metal Quotes", role: "On HyperForm", url: "#", glyph: "◇", signIn: "hyperform", deploy: { project: "metal-quotes", service: "web", status: "building", lastDeploy: "building", deployedAt: null, access: "project" } },
];
const SAMPLE_HYPERFORM: HyperFormState = { connected: true, server: "dock.apps.normallab.co", readAt: Date.now() - 3 * 60_000, projects: 9, error: null };

const SAMPLE_TODOS: Goal[] = [
  { id: "t1", title: "Send the Part 33 test plan to the DER", detail: "", status: "active", progress: 0, dueAt: NOW + 2 * 864e5, board: null, objectId: null, source: "foundation", kind: "todo", assignedBy: "Josh Leong" },
  { id: "t2", title: "Book the wind tunnel for January", detail: "", status: "active", progress: 0, dueAt: null, board: null, objectId: null, source: "foundation", kind: "todo" },
];
const SAMPLE_MY_GOALS: Goal[] = [
  { ...SAMPLE_GOALS[0], board: "rim-drive", objectId: "note_m", link: { title: "Bearing loads", boardName: "Rim drive" } },
  SAMPLE_GOALS[1],
];
const SAMPLE_PANEL: TodayPanelData = {
  today: {
    person: { name: "Ada Lovelace", email: "ada@formindustries.com", first: "Ada" },
    profile: { title: "Propulsion engineer", team: "Rim drive", focus: "" },
    company: { goals: SAMPLE_COMPANY, canSet: true },
    goals: SAMPLE_MY_GOALS,
    todos: SAMPLE_TODOS,
    superAdmin: true,
    focus: SAMPLE_FOCUS,
    apps: [...SAMPLE_APPS, ...SAMPLE_HYPERFORM_APPS],
    sources: { dataroom: { connected: false, note: "" } },
    at: NOW,
  },
  wants: SAMPLE_FOCUS.filter((f) => !IS_NOTICE(f)).slice(0, 3),
  notices: { rows: todayNotices({ notices: SAMPLE_NOTICES, seen: SAMPLE_SEEN, focus: SAMPLE_FOCUS }), unseen: 2, now: NOW, onOpen: () => {}, onAll: () => {} },
  appStatus: {},
  pointed: new Set(),
};
const DEMO_ACTIONS: TodayActions = {
  saveGoal: async () => {},
  saveCompanyGoal: async () => {},
  findNotes: async (q) => [{ board: "rim-drive", boardName: "Rim drive", objectId: "note_m", title: "Bearing loads" }, { board: "motors", boardName: "Motors", objectId: "note_t", title: "Winding thermal model" }].filter((n) => n.title.toLowerCase().includes(q.toLowerCase())),
  loadSuperAdmins: async () => [{ email: "josh@formindustries.co", fixed: true, addedBy: null }, { email: "mei@formindustries.com", fixed: false, addedBy: "Josh Leong" }],
  setSuperAdmin: async () => [{ email: "josh@formindustries.co", fixed: true, addedBy: null }],
  loadAssign: async () => ({ people: [{ id: "u_ada", name: "Ada Lovelace", email: "" }, { id: "u_kai", name: "Kai Moreno", email: "" }], assigned: [{ ...SAMPLE_TODOS[0], to: "Ada Lovelace" }] }),
  assignTodo: async () => [],
};

function TodayDemo() {
  const [mood, setMood] = useState<Mood>("idle");
  return (
    <div className="design-today">
      <div className="design-today-room">
        <ShibaRoom mood={mood} maxFps={24} />
        <div className="today-veil" aria-hidden />
        <div className="design-today-words">
          <p className="today-eyebrow" data-mood={mood}>
            {mood === "idle" ? "Wednesday, November 11" : mood}
          </p>
          <p className="today-line">Good afternoon, Ada.{"\n"}3 things want you today.</p>
        </div>
      </div>
      <div className="design-today-moods">
        {(["idle", "listening", "thinking", "speaking"] as Mood[]).map((m) => (
          <button key={m} className={`f-pill${m === mood ? " is-agent" : ""}`} onClick={() => setMood(m)}>
            {m}
          </button>
        ))}
      </div>
      <div className="design-today-state today-state">
        {/* the panel's tabs (2026-12-03): Overview, then Company (a super admin sets the goals and keeps the list of
            super admins), Todos (yours, and the ones given you; a super admin assigns), My goals (each may link a note),
            Notifications, Apps. Press a tab: the actions here change nothing */}
        <ActiveGridsPanel onRestore={async () => {}} grids={[
          { board: "studio", name: "Heat exchangers", portal: "pnl_review", huddles: 2, devices: 3, agents: 4,
            review: { id: "recap_demo", at: Date.now() - 600000, savedAt: Date.now() - 540000, replies: 4, cards: 2 } },
          { board: "samples", name: "Material samples", portal: "pnl_samples", huddles: 1, devices: 1, agents: 2,
            restore: { id: "restore_sample", pending: false },
            previousReview: { id: "recap_earlier", at: Date.now() - 90060000, savedAt: Date.now() - 90000000, replies: 8, cards: 3 } },
          { board: "layout", name: "Studio layout", portal: "pnl_layout", huddles: 1, devices: 1, agents: 0,
            restore: { id: "restore_wait", pending: true } },
        ]} />
        <SavedHuddlesPicker openGrid={() => {}} sample={[
          { id: "studio", name: "Heat exchangers" }, { id: "samples", name: "Material samples", parent: "studio" },
          { id: "layout", name: "Studio layout" }, { id: "review", name: "Prototype review and field notes" },
        ]} />
        <div data-design-today-panel>
          <TodayPanel data={SAMPLE_PANEL} actions={DEMO_ACTIONS} initialTab="today" />
        </div>
        <section className="today-group">
          <h2 className="f-eyebrow">
            Company goals <span className="today-count">2</span>
          </h2>
          {SAMPLE_COMPANY.map((g) => (
            <GoalRow key={g.id} goal={g} onDone={() => {}} />
          ))}
        </section>
        {/* what was said to you (2026-11-26): ChatForm's mentions and DMs, and a note that tags you on a grid; each a
            press from where it was said. Unseen rows carry the accent's dot; the empty state below */}
        <NoticeList rows={todayNotices({ notices: SAMPLE_NOTICES, seen: SAMPLE_SEEN, focus: SAMPLE_FOCUS })} unseen={2} now={NOW} onOpen={() => {}} onAll={() => {}} onSeeAll={() => {}} />
        <div data-design-notices-empty>
          <NoticeList rows={[]} unseen={0} />
        </div>
        <section className="today-group">
          <h2 className="f-eyebrow">
            Todos <span className="today-count">7</span>
          </h2>
          {SAMPLE_FOCUS.filter((f) => !IS_NOTICE(f)).map((f, i) => (
            <FocusRow key={f.id} item={f} pointed={i === 2} />
          ))}
          {SAMPLE_GOALS.map((g, i) => (
            <GoalRow key={g.id} goal={g} pointed={i === 0} />
          ))}
        </section>
        {/* the apps as Today's panel lists them: the row opens one in your browser, ⤢ opens it in Foundation */}
        <section className="today-group" data-design-apps>
          <h2 className="f-eyebrow">Apps</h2>
          {SAMPLE_APPS.map((a, i) => (
            <AppRow key={a.id} app={a} status={i === 0 ? "ok" : i === 1 ? "warn" : undefined} />
          ))}
          <HyperFormLine state={{ ...SAMPLE_HYPERFORM, connected: false, readAt: null, projects: 0 }} />
        </section>
        {/* with the person's HyperForm linked: where each app is in its deploys, and what the list didn't name */}
        <section className="today-group" data-design-hyperform>
          <h2 className="f-eyebrow">Apps · HyperForm linked</h2>
          {SAMPLE_HYPERFORM_APPS.map((a) => (
            <AppRow key={a.id} app={a} />
          ))}
          <HyperFormLine state={SAMPLE_HYPERFORM} />
        </section>
      </div>
      <nav className="today-chips design-today-chips">
        {SAMPLE_APPS.map((a, i) => (
          <AppChip key={a.id} app={a} status={i === 0 ? "ok" : i === 1 ? "warn" : undefined} />
        ))}
      </nav>
    </div>
  );
}
import { CardMenuDemo, ReleaseHistoryDemo, ReleasePageDemo, ThemesDemo } from "./ThemeDemos";
import { PrimitivesDemo } from "./PrimitivesDemo";
import { HISTORY, POSTS, PlanBoard, ReleasesTab, type NewCardInput, type SyncState } from "../settings/SettingsPage";
import type { ReleasePost } from "../settings/releases";
import { syncSentence } from "../settings/plan";
import type { Plan } from "@foundation/protocol";
import { PlanCardDemo } from "../plan/PlanCardDesign";
import { ArtCardDemo } from "../art/ArtCardDesign";
import { SectionEmpty } from "../panels/SectionEmpty";
import { SlackMarkView } from "../components/SlackMark";
import { SectionCrewView, type CrewFace } from "../components/SectionCrew";
import { SectionAgentsChipView, SectionAgentsView } from "../components/SectionAgents";
import { BlockKindRows, RichToolbar } from "../components/RichText";
import { FormatGlyph } from "../components/FormatToggle";
import { rankBlocks, renderNote } from "../notes/blocks";
import "../notes/blocks.css";
import { AgentRow, AgentsPaneBody, T3AddForm, T3BlockView, type AgentRowData, type AgentsPlace, type T3Host, type T3Preset } from "../shell/AgentsPane";
import { KeysLine, MachineAskList, MachinePickerView, StartLine } from "../panels/MachineView";
import { MachineTools } from "../panels/MachineTools";
import { MachineHeadSpecimens } from "./MachineSpecimens";
import { FlowSpecimens } from "./FlowSpecimens";
import { Stepper } from "../components/Stepper";
import { WAY_WORDS, wayOf } from "../shell/wireWay";
import "../panels/tool.css";
import { NodeSpecimens } from "./NodeSpecimens";
import { FlowReadDemo } from "./FlowReadDemo";
import { GridPeopleDemo } from "./GridPeopleDemo";
import { ToolSpecimens } from "./ToolSpecimens";
import { VisionFace } from "../panels/VisionView";
import { PageOpeningDemo } from "./PageOpeningDemo";
import { BrowserDownloadsDemo } from "./BrowserDownloadsDemo";
import { ChartDemo } from "./ChartDemo";
import { ChartKindsDemo } from "./ChartKindsDemo";
import { ChecklistDemo, ChecklistFlowDemo } from "./ChecklistDemo";
import { CityDemo } from "./CityDemo";
import { ReviewSpecimens } from "./ReviewSpecimens";
import { NeuronGlyph } from "../neuron/NeuronGlyph";
import { NeuronDemo } from "./NeuronDemo";
import { TwinSpecimens } from "./TwinSpecimens";
import { AgentsMayLine, AgentUseLine, DesktopWell, ViewSwitch } from "../panels/MachineViewDesktop";
import { IoLines } from "../panels/MachineViewIo";
import { HostedLines, HostedStart, type HostedMenuApp } from "../panels/MachineHosted";

/** the recipes the #/design specimens show (the real ones come from GET /api/hosted) */
const HOSTED_SPECIMEN: HostedMenuApp[] = [
  {
    name: "creation",
    title: "Creation",
    about: "The creative studio's dev server: its flow templates and model catalogue as tables, names and notes written back.",
    sibling: "Creation",
    image: "node:22-bookworm",
    port: 1420,
    out: [
      { name: "recipes", file: "recipes.csv", about: "one row per flow template" },
      { name: "models", file: "models.csv", about: "one row per model in the catalogue" },
    ],
    in: [{ name: "recipes", file: "recipes.csv", about: "template names and descriptions, by id" }],
  },
  { name: "example", title: "Stock example", about: "A tiny stand-in app: a stock list it serves, gives as a table and takes back.", sibling: null, image: "node:22-bookworm", port: 8080, out: [{ name: "items", file: "items.csv" }], in: [{ name: "items", file: "items.csv" }] },
];
import type { MachineAsk, SlackSectionState } from "@foundation/protocol";
import { IS_MAC, keys } from "../lib/keys";
import * as Y from "yjs";
import { loadNoteEditor } from "../components/NoteView";
import { renderMarkdown } from "../utils/markdown";
import { TrayView } from "../shell/UploadTray";
import type { SearchHit } from "@foundation/protocol";
import { Draggable } from "../shell/SearchPane";
import { Clipboard, HitPicture } from "../shell/Clipboard";
import { glyphOf } from "../lib/hits";
import { fan } from "../lib/pickupMath";
import type { UploadItem } from "../lib/uploads";
import { snippetHtml } from "../lib/snippet";
import { RuneDesign } from "../rune/RendererTab";
import { CardBar, CardButton, CardMore, CardPill } from "../components/CardChrome";
import { ExpandGlyph } from "../components/Fullscreen";
import { AppConnection, AppTrustTip } from "../panels/AppConnection";
import { CardChromeDemo } from "./CardChromeDemo";
import { FormatBarDemo } from "./FormatBarDemo";
import { CardPaperPicker } from "../settings/CardPaperPicker";
import type { CardPaper } from "../lib/cardPaper";
import { CadLooksDemo } from "./CadLooksDemo";
import { MediaStackDemo } from "./MediaStackDemo";
import { DelightCardsDemo } from "./DelightCardsDemo";
import { PictureCutDemo } from "./PictureCutDemo";
import { LoopDemo } from "./LoopDemo";
import { SubGridDemo } from "./SubGridDemo";
import { PointerDemo } from "./PointerDemo";
import { CharacterStudioDemo } from "./CharacterStudioDemo";
import { CollectionDemo } from "./CollectionDemo";
import { TrailMarksDemo } from "./TrailMarksDemo";
import { MarginNotesDemo } from "./MarginNotesDemo";
import { LocalDemo } from "./LocalDemo";
import { ChatFormDemo } from "../chat/ChatDesign";
import { UploaderDemo } from "./UploaderDemo";
import { UsabilityDemo } from "./UsabilityDemo";
import { AgentSetupDemo } from "./AgentSetupDemo";
import { CadFeedDemo } from "./CadFeedDemo";
import { CaptureDemo } from "./CaptureDemo";
import { MediaNotesDemo } from "./MediaNotesDemo";
import { TimelineDemo } from "../timeline/TimelineDesign";
import { DelightTimelineDemo } from "./DelightTimelineDemo";
import { TextDemo } from "./TextDemo";
import { DrawingDemo, DrawingPanelDemo, PaintDemo } from "./DrawingDemo";
import { PluginsDemo } from "./PluginsDemo";
import { SectionLinesDemo, TableFoldDemo } from "./SectionLinesDemo";
import { NewSectionDemo } from "./NewSectionDemo";
import { BackToGrid } from "../components/BackToGrid";

const SURFACES = ["void", "abyss", "panel", "raise", "carrier", "carrier-faint", "carrier-grab", "face-line"];
const INKS = ["frost", "mist", "dim"];
const ACCENTS = ["pulse", "volt", "moss", "agent", "ok", "warn", "bad", "on-fill", "highlight"];
// every combo the app prints, and the longest one (Ctrl+Shift+Z) to prove a chip never wraps
const COMBOS = ["mod+K", "mod+F", "mod+L", "mod+U", "mod+J", "mod+\\", "mod+1", "mod+W", "mod+enter", "shift+mod+Z"];
const TYPE = [
  { size: 32, weight: 600, label: "Display 32", font: "var(--font-display)", sample: "Foundation" },
  { size: 24, weight: 600, label: "Title 24", font: "var(--font-sans)", sample: "Airform Max program" },
  { size: 16, weight: 500, label: "Heading 16", font: "var(--font-sans)", sample: "Fan shroud, rev C" },
  { size: 13, weight: 400, label: "Body 13 (default)", font: "var(--font-sans)", sample: "Noa uploaded the STEP; Vision is simulating the inlet." },
  { size: 12, weight: 500, label: "Control 12", font: "var(--font-sans)", sample: "Open · Run · Connect" },
  { size: 11, weight: 600, label: "Eyebrow 11 · .22em caps", font: "var(--font-sans)", sample: "COMPANY", eyebrow: true },
];

/** which of the page's sections make up each chapter of the design grid (protocol DESIGN_CHAPTERS), by title */
export const CHAPTER_SECTIONS: Record<DesignChapter, string[]> = {
  foundations: ["The mark", "Surfaces", "Ink & accents", "Usability & contrast", "Themes", "Type", "Shape", "Layers"],
  controls: ["Controls", "Key labels", "Panels that adapt"],
  motion: ["Motion", "Effects"],
  floor: ["The floor", "All Grids, arranged by hand and sorted", "Chrome on call", "Timeline", "Server switch", "Signing in an app", "Desktop updates"],
  cards: ["Using a card", "A card's menu, pinned and minimized", "Adding files", "Progressive cached images", "Note", "Voice and video notes", "The capture clipboard", "Send to a device", "Screens in the room", "The vault", "Pictures and links from elsewhere", "Writing together", "Chart", "Every kind of chart"],
  search: ["Out of search, into the hand"],
  live: ["Huddles and Slack", "The Slack board"],
  chat: ["ChatForm"],
  machines: ["Machines", "Vision desktop"],
  agents: ["Running a job", "The crew", "Voice control", "Agents in a section", "Agents in the section", "Agent setup"],
  council: ["The council", "Behind the grid", "Trail on the grid", "Collections", "Foundation's avatars"],
  today: ["Today and the Shiba", "Today's row, what the Shiba says, adding an agent"],
  own: ["Settings, and grids inside grids", "People on a hosted server", "Who can see a grid", "What agents may send outside", "Plan board", "Release notes", "Release page", "Rune renderer", "This computer"],
};
/** which sections draw here: a chapter's (its card on the design grid, or one shelf of the library) and those matching the search */
interface Filter {
  show: (title: string) => boolean;
  query: string;
}
const Only = createContext<Filter | null>(null);
/** each section's chapter, by title */
const CHAPTER_OF = new Map(Object.entries(CHAPTER_SECTIONS).flatMap(([ch, titles]) => titles.map((t) => [t, ch as DesignChapter] as const)));
/** every section's note by title, in page order, gathered as the sections render: what the library's menu and search read */
const NOTES = new Map<string, string>();
const chapterName = (title: string) => DESIGN_CHAPTERS.find((c) => c.id === CHAPTER_OF.get(title))?.name ?? "More";
/** every word of the query is in the section's title, note or chapter */
function matches(query: string, title: string, note: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${title} ${note} ${chapterName(title)}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}
const sectionId = (title: string) => `design-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

/** made-up people, in made-up profiles (Which browser profile) */
/**
 * The design language. As a page of its own (`#/design`) it is a library: chapters and their sections in a
 * menu on the left, a search over every title and note, and the sections themselves on the right
 * (`#/design/<chapter>` opens one chapter). On the design grid each chapter is a card: `chapter` draws
 * just that chapter's sections, bare.
 */
export function DesignPage({ chapter }: { chapter?: DesignChapter }) {
  const filter = useMemo<Filter | null>(() => {
    if (!chapter) return null;
    const titles = new Set(CHAPTER_SECTIONS[chapter] ?? []);
    return { show: (t) => titles.has(t), query: "" };
  }, [chapter]);
  if (!chapter) return <DesignLibrary />;
  return (
    <Only.Provider value={filter}>
      <div className="design-page is-chapter">
        <DesignSections />
      </div>
    </Only.Provider>
  );
}

/** a shelf of the library: one chapter, or the sections no chapter claims yet */
interface Shelf {
  id: DesignChapter | "more";
  name: string;
  show: (title: string) => boolean;
}
const SHELVES: Shelf[] = [
  ...DESIGN_CHAPTERS.map((c) => ({ id: c.id, name: c.name, show: (t: string) => CHAPTER_OF.get(t) === c.id })),
  { id: "more", name: "More", show: (t: string) => !CHAPTER_OF.has(t) },
];

function useHash(): string {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
}

function DesignLibrary() {
  const hash = useHash();
  const open = SHELVES.find((s) => hash.replace(/^#\/design\/?/, "").split(/[/?]/)[0] === s.id)?.id ?? null;
  const [query, setQuery] = useState("");
  const q = query.trim();
  const main = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  // the sections fill NOTES as they render; draw the menu again once they have
  const [, setIndexed] = useState(false);
  useEffect(() => setIndexed(true), []);

  const all = [...NOTES.keys()];
  const shelves = SHELVES.map((s) => ({ ...s, titles: all.filter((t) => s.show(t)) })).filter((s) => !all.length || s.titles.length || s.id !== "more");
  const found = shelves.map((s) => ({ ...s, titles: s.titles.filter((t) => matches(q, t, NOTES.get(t) ?? "")) }));
  // a search looks through every chapter; otherwise the open chapter, or all of them
  const shown = found.filter((s) => (q ? s.titles.length > 0 : !open || s.id === open));
  const hits = found.reduce((n, s) => n + s.titles.length, 0);
  const openName = SHELVES.find((s) => s.id === open)?.name;

  const go = (title: string) => {
    const ch = CHAPTER_OF.get(title) ?? "more";
    if (!q && open && open !== ch) window.location.hash = `#/design/${ch}`;
    setPending(title);
  };
  // a new chapter opens at its top; a section picked in the menu scrolls into view once it's drawn
  useEffect(() => {
    if (!pending && main.current) main.current.scrollTop = 0;
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pending) return;
    const el = main.current?.querySelector<HTMLElement>(`#${CSS.escape(sectionId(pending))}`);
    if (el) {
      el.scrollIntoView({ block: "start" });
      setActive(pending);
    }
    setPending(null);
  }, [pending, open, q]);
  // the menu marks the section at the top of the page
  useEffect(() => {
    const root = main.current;
    if (!root) return;
    let frame = 0;
    const spy = () => {
      frame = 0;
      const top = root.getBoundingClientRect().top + 96;
      let at: string | null = null;
      for (const el of root.querySelectorAll<HTMLElement>("[data-design-section]")) {
        if (el.getBoundingClientRect().top > top) break;
        at = el.dataset.designSection ?? null;
      }
      setActive(at ?? root.querySelector<HTMLElement>("[data-design-section]")?.dataset.designSection ?? null);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(spy);
    };
    spy();
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      root.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [open, q]);
  // a specimen that takes the focus as it draws (the council's input) doesn't keep it: the page opens with nothing
  // focused, and typing a search that brings such a specimen in keeps typing in the search
  useEffect(() => {
    const a = document.activeElement;
    if (a instanceof HTMLElement && main.current?.contains(a)) a.blur();
  }, [open]);
  useEffect(() => {
    if (main.current?.contains(document.activeElement)) search.current?.focus();
    if (main.current) main.current.scrollTop = 0;
  }, [q]);
  // "/" goes to the search, from anywhere but a field
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="design-page design-library">
      <aside className="design-nav" aria-label="The design language">
        <a className="design-nav-brand" href="#/design" onClick={() => setQuery("")}>
          <Mark size={20} />
          <span>Design language</span>
        </a>
        <label className="design-search">
          <SearchGlyph size={14} />
          <input
            ref={search}
            type="search"
            value={query}
            placeholder="Search tokens, components…"
            aria-label="Search the design language"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setQuery("");
              if (e.key === "Enter" && q) {
                const first = found.find((s) => s.titles.length)?.titles[0];
                if (first) go(first);
              }
            }}
          />
          {query ? (
            <button className="design-search-clear" aria-label="Clear the search" onClick={() => setQuery("")}>
              ×
            </button>
          ) : (
            <kbd className="f-kbd">/</kbd>
          )}
        </label>
        <nav className="design-nav-list">
          {!q && (
            <a className={`design-nav-chapter${open ? "" : " is-open"}`} href="#/design" aria-current={open ? undefined : "page"}>
              <span>Everything</span>
              <span className="design-nav-count">{all.length}</span>
            </a>
          )}
          {q && <div className="design-nav-found">{hits ? `${hits} ${hits === 1 ? "section" : "sections"}` : "Nothing found"}</div>}
          {found.map((s) => {
            if (q && !s.titles.length) return null;
            const isOpen = !q && open === s.id;
            const expanded = q || isOpen || !open;
            return (
              <div key={s.id} className="design-nav-group">
                <a
                  className={`design-nav-chapter${isOpen ? " is-open" : ""}`}
                  href={`#/design/${s.id}`}
                  aria-current={isOpen ? "page" : undefined}
                  onClick={() => setQuery("")}
                >
                  <span>{s.name}</span>
                  <span className="design-nav-count">{s.titles.length}</span>
                </a>
                {expanded && (
                  <ul>
                    {s.titles.map((t) => (
                      <li key={t}>
                        <button className={`design-nav-section${active === t ? " is-here" : ""}`} onClick={() => go(t)}>
                          {t}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>
      </aside>

      <main ref={main} className="design-main">
        <header className="design-head">
          <div>
            <div className="f-eyebrow">{q ? "Search" : open ? "Foundation design language" : "Form Industries · one design language"}</div>
            <h1>{q ? `“${q}”` : (openName ?? "Foundation design language")}</h1>
          </div>
          <div className="capsule-spacer" />
          <NightOrb onToggle={() => setNight(!isNight())} />
          <a className="f-pill" href="#/board">
            ← Back to the grid
          </a>
        </header>

        {!q && !open && (
          <p className="design-lede">
            Warm printed paper, ink, one federal blue — shared with Vision, the Data Room, FactoryForm and Creation. The work brings the colour; colour means state.
            Agents wear violet. Everything floats on glass over a living grid. This page renders the real tokens; <code>DESIGN.md</code> is the contract.
          </p>
        )}

        {shown.map((s) => (
          <div key={s.id} className="design-chapter" data-chapter={s.id}>
            {(q || !open) && (
              <div className="design-chapter-head">
                <span className="f-eyebrow">{s.name}</span>
                <span className="design-nav-count">{s.titles.length}</span>
              </div>
            )}
            <Only.Provider value={{ show: s.show, query: q }}>
              <DesignSections />
            </Only.Provider>
          </div>
        ))}
        {q && !hits && (
          <div className="design-empty">
            <p>Nothing in the design language matches “{q}”.</p>
            <p>Try a token (pulse, raise), a component (pill, card, huddle) or a chapter (motion, machines).</p>
            <button className="f-pill" onClick={() => setQuery("")}>
              Clear the search
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

/** every section of the design language; the Only filter around it says which draw */
function DesignSections() {
  const windStop = useRef<(() => void) | undefined>(undefined);
  // the wind starts when its section draws (a chapter or a search can bring it in later) and stops when it goes
  const wind = useCallback((el: HTMLDivElement | null) => {
    windStop.current?.();
    windStop.current = el ? initAsciiWind2(el, "wind") : undefined;
  }, []);
  const [replay, setReplay] = useState(0);

  return (
    <>
      <Section title="The mark" note="Two leaves, one over the other: a low one over one twice its height, each rounded at its top left and bottom right. Blue on paper and glass; the white original on a solid fill or dark ground.">
        <div className="mark-specimens">
          {[64, 32, 20, 16].map((n) => (
            <span key={n} className="mark-specimen">
              <Mark size={n} />
            </span>
          ))}
          {[64, 32, 20, 16].map((n) => (
            <span key={`f${n}`} className="mark-specimen" data-ground="fill">
              <Mark size={n} tone="on-fill" />
            </span>
          ))}
        </div>
      </Section>

      <Section title="Surfaces" note="Paper by day, graphite by night: greys and white, with yellow and orange only where something needs you. The orb mixes every token — try it.">
        <div className="swatches">
          {SURFACES.map((s) => (
            <Swatch key={s} name={s} />
          ))}
        </div>
      </Section>

      <Section title="Ink & accents" note="Ink flips hard at the midpoint so contrast holds. One accent; violet only for agents.">
        <div className="swatches">
          {[...INKS, ...ACCENTS].map((s) => (
            <Swatch key={s} name={s} />
          ))}
        </div>
        <div className="swatches viz">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div key={i} className="swatch-chip" style={{ background: `var(--viz-${i})` }} title={`--viz-${i}`} />
          ))}
          <span className="design-note">Data uses --viz-1…8 in order.</span>
        </div>
      </Section>

      <Section
        title="Usability & contrast"
        note="Every ink, state and accent token meets WCAG 2.2 AA (≥ 4.5:1) against all four surfaces in both Day and Night, and --color-on-fill meets ≥ 4.5:1 on every solid fill. Keyboard focus uses a 2px --color-pulse ring with forced-colors fallback, disabled pills never press-scale, and physics springs honour prefers-reduced-motion."
      >
        <UsabilityDemo />
      </Section>

      <Section title="Themes" note="The interface wears the theme of what is in focus (the shell sets data-theme on the root; packages/ui setTheme). Paper is the default and follows the orb. A grid may pin Always day or Always night for everyone on it (its ⓘ pane → Look). The room is Today: the floor's panes go clear and their ink goes white over the Shiba's room. An app opened as a tab is its own look inside its frame, with paper around it. Each is also a class (.f-paper, .f-day, .f-night, .f-room) for a surface that must wear one whatever is in focus. Anything that resolves tokens by hand (a terminal's colours) listens to onLook and reads them again.">
        <ThemesDemo />
      </Section>

      <Section title="Shared primitives (Day, Night, Room)" note="Scoped CSS-Module React primitives (apps/client/src/ui/): Button, IconButton (with --hit-min 24 px pointer and 44 px coarse-pointer hit pads), Select, and ThemeTrio rendering every specimen across Day, Night, and Room side by side.">
        <PrimitivesDemo />
      </Section>

      <Section title="Type" note="Hanken Grotesk (OFL, bundled). Display prefers Lufga where licensed. Scale 11/12/13/14/16/20/24/32 — no half sizes.">
        <div className="type-ramp">
          {TYPE.map((t) => (
            <div key={t.label} className="type-row">
              <span className="type-label">{t.label}</span>
              <span className={t.eyebrow ? "f-eyebrow" : ""} style={t.eyebrow ? undefined : { font: `${t.weight} ${t.size}px/1.25 ${t.font}`, letterSpacing: t.size >= 24 ? "-0.02em" : undefined }}>
                {t.sample}
              </span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Shape" note="Paper 3 · card 5 · pane 8 · pill 999 — nothing in between; corners stay quiet. The one exception is an agent's thought bubble, 18: a pill while it is one line, as round as one once it wraps. Space 2/4/8/12/16/24/32.">
        <div className="shapes">
          {[
            ["paper", "3"],
            ["card", "5"],
            ["pane", "8"],
            ["bubble", "18"],
            ["pill", "999"],
          ].map(([n, v]) => (
            <div key={n} className="shape" style={{ borderRadius: `var(--radius-${n})` }}>
              <b>{n}</b>
              <span>{v}px</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Layers" note="Higher values sit in front within the same stacking context. Each card orders its own tools. The shell orders the panels and menus above the grid.">
        <Layers />
      </Section>

      <Section title="Controls" note="One primary (ink) per bar. Accent blue is for a single forward action; violet means an agent will act.">
        <div className="controls-row">
          <button className="f-pill">Secondary</button>
          <button className="f-pill is-primary">Primary</button>
          <button className="f-pill is-accent">Accent</button>
          <button className="f-pill is-agent">✦ Agent</button>
          <button className="f-pill" disabled>
            Disabled
          </button>
          <span className="f-kbd">{keys("mod+K")}</span>
          <span className="f-dot is-ok is-live" />
          <span className="f-dot is-warn" />
          <span className="f-dot is-bad" />
          <span className="f-dot is-agent" />
        </div>
        <div className="glass-demo">
          <div className="glass-demo-bg" />
          <div className="f-glass glass-demo-pane">
            <div className="f-eyebrow">Glass</div>
            <p>One backdrop-filter per region: blur 18 · saturate 1.4 · fill 72% · edge 14%.</p>
          </div>
        </div>
      </Section>

      <Section
        title="The way back"
        note="2026-12-09, Josh: “it was very difficult to get back to the grid, the preview took over the screen.” Anything that takes over the screen (a picture full, a cell's picture, the neuron view, a table as a sheet, a note full size) says how to leave in words, the same pill on each: an arrow, Back to the grid, Esc on its tip. Opened, the keyboard is on it; Esc leaves (a line being typed is let go of first, and an overlay opened inside another leaves first); closed, the camera and the keyboard are where they were."
      >
        <div className="controls-row" data-design-way-back>
          <BackToGrid onClick={() => {}} />
          <span className="f-kbd">Esc</span>
        </div>
      </Section>

      <Section
        title="A table, picked and marked"
        note="2026-12-09, Josh: “the selection is off center of the cell”; “sort functions, filter, conditional formatting”. One ring round what is picked, laid on the grid lines (a pixel up and left, 2 px, the same on every side), square; whole rows or columns take in their numbers or letters, and a pick lights only its own axis. A mark tints a cell in a data colour (--viz-*), its words a shade darker; the colours read the same by day and by night. A column with a filter shows a funnel by its letter, one with marks a dot."
      >
        <div className="controls-row" data-design-table-marks style={{ gap: 0 }}>
          {(["good", "warn", "bad", "info", "violet"] as const).map((tone) => (
            <div key={tone} className="cell" data-mark={tone} style={{ width: 92, height: 36, borderTop: "1px solid var(--color-line)" }}>
              {tone === "good" ? "Green" : tone === "warn" ? "Amber" : tone === "bad" ? "Red" : tone === "info" ? "Blue" : "Violet"}
            </div>
          ))}
          <div className="cell sel" style={{ width: 92, height: 36, borderTop: "1px solid var(--color-line)", boxShadow: "inset 0 0 0 2px var(--color-pulse)" }}>
            Picked
          </div>
        </div>
      </Section>

      <Section
        title="Key labels"
        note="Shortcuts print for the machine they're on: ⌘ on a Mac, Ctrl on Windows and Linux (lib/keys.ts — the handlers take either). A chip is one line and never shrinks; where a panel is too tight for it, the panel drops the chip, not the words around it."
      >
        <div className="keys-table">
          {[
            { label: "Mac", mac: true },
            { label: "Windows · Linux", mac: false },
          ].map((p) => (
            <div key={p.label} className="keys-row">
              <span className="keys-os">
                {p.label}
                {p.mac === IS_MAC && <span className="keys-here"> · this machine</span>}
              </span>
              {COMBOS.map((c) => (
                <span key={c} className="f-kbd">
                  {keys(c, p.mac)}
                </span>
              ))}
              <button className="hud-round hud-search f-glass" aria-label="Search" data-kbd={keys("mod+F", p.mac)}>
                <SearchGlyph size={16} />
              </button>
              <div className="f-tip is-on keys-tip">
                Ask the agent about this section <span className="f-kbd">{keys("mod+J", p.mac)}</span>
              </div>
            </div>
          ))}
        </div>
        {[680, 440].map((h) => (
          <div key={h} className="adapt-row keys-sections">
            {[260, 400, 560].map((w) => (
              <div key={w} className="keys-section" style={{ width: w, height: h }}>
                <SectionEmpty name={`Section · ${w} × ${h}`} onUpload={() => {}} onNote={() => {}} onAsk={() => {}} onFocus={() => {}} />
              </div>
            ))}
          </div>
        ))}
      </Section>

      <Section title="Motion" note="Springs move things; curves fade things. Overshoot only on arrivals (pop). Delight under 600 ms, only after a real completion.">
        <div className="motion-grid">
          {Object.entries(springs).map(([name, s]) => (
            <div key={name} className="motion-card">
              <motion.div
                key={replay}
                className="motion-ball"
                initial={{ x: 0 }}
                animate={{ x: 180 }}
                transition={{ type: "spring", stiffness: s.stiffness, damping: s.damping, mass: s.mass }}
              />
              <div className="motion-label">
                <b>{name}</b> k{s.stiffness} c{s.damping}
              </div>
            </div>
          ))}
          {Object.entries(easings).map(([name, e]) => (
            <div key={name} className="motion-card">
              <motion.div key={replay} className="motion-ball is-curve" initial={{ x: 0 }} animate={{ x: 180 }} transition={{ duration: durations.rise / 1000, ease: e as unknown as [number, number, number, number] }} />
              <div className="motion-label">
                <b>{name}</b> ({e.join(", ")})
              </div>
            </div>
          ))}
        </div>
        <button className="f-pill" onClick={() => setReplay((r) => r + 1)}>
          Replay
        </button>
      </Section>

      <Section title="What flows along a wire" note="Point near either end of a wire to see its path across sections. A port's card opens on the page's top layer, beside its pill, never under the next card: its name, type, a peek and a sample of the value (rows as a small table, a picture as a thumbnail, fields, text), and where it's wired. A wire with something on it carries a chip at a constant screen size: a peek, or what the card it feeds is doing, from real state only (the server's word on a fed table, a character stage's progress, a card running or failed); a spinner in the agent violet while it works. Pressing a wire opens its bar with the sample and Disconnect (⌫ too; ⌘Z puts it back). A table wired into shows its lens: where its rows come from, what passed, Rows where and Columns.">
        <FlowSpecimens />
      </Section>

      <Section title="Entering a number" note="2026-12-06, from Creation's Stepper (itself Vision's): a number on a card is one pill that reads less, the value with its unit, more. 24 tall on the well's ground with a hairline, the value in the code face in tabular figures, the unit dim beside it. − and + walk the step the value is written in (120 by 1, 0.4 by 0.1) and repeat while held; ↑ ↓ step, Shift or PageUp / PageDown ten steps, Home and End go to an end the range has. Typed in place and kept on Enter or on leaving, as typed, inside its bounds. A value with none of its own (End mill) shows the tool's in dim, and emptying the field goes back to it. A viewer sees the value without the buttons (Depth). The ring is the pill's, in the focus colour. Shown at 260 and 400.">
        <StepperDemo />
      </Section>

      <Section title="Logic nodes" note="A small card on the wires that computes: split, watch, filter, gate, timer, collect, merge, count, pick, template. The server runs it; the card draws what the server says. Its glyph and op, its params set in place (a clause as text, an interval as a choice), how many times it fired in tabular figures, and one line that is always the server's why: what changed when it fires, what it waits for when it holds, the reason when it fails. Its edge carries the state's tone: ok, held in the wire's blue, error, paused in amber. It lights once when its out value changes, never at rest.">
        <NodeSpecimens />
      </Section>

      <Section title="What a line brings, read" note="2026-12-24. A note a line fills with one short answer (a number with its unit, yes or no) is a figure: display type at 300, as large as its card has room for, from 24 to 72 px, at the foot under the note's name. Any longer words, or a note nothing is wired into, are a page. It stays a figure when the grid is drawn small. A logic node one cell high keeps its sign, Pause and its rule, whole. Picking a card lights the whole way its data came and where it goes on to, not only its own lines: each card further off is fainter (whole, 80, 60, 42 %), and the light that travels it sets off 0.3 s later. Nothing moves with reduced motion, or until a card is picked.">
        <FlowReadDemo />
      </Section>

      <Section title="Who can see a grid" note="2026-12-25. In a grid's ⓘ pane on a shared server, for its admins: one line says who, everyone or only the people listed, with one button to change it. Changing says who gains or loses the grid and waits for a press; adding and taking off happen at once, and the last one taken off has Undo. Admins are first and have no Take off, because they see every grid. An address nobody has signed in with yet is an outlined face. What is shown is always the server's last answer. Here: open, listed, the same in a narrow pane, and the company's own grid, which is always open. Made-up people; the presses work on this page only.">
        <GridPeopleDemo />
      </Section>

      <Section title="Vision tools" note="One of Vision's design tools as a card a person runs: WoodForm's organiser with its CNC G-code, ShapeForm's surfboard, the PEO power stage, SystemForm's day, ComputeForm's node. A logic node's language a size up: the tool and what it does, its values as a compact form (a number with its unit, a choice, words; a field the params wire sets shows the wire's value, marked), one accent Run (only a person presses it, at the server's computer), the server's line (running with its seconds, then who ran it and how long it took, or the tool's own reason it failed), the tool's one sentence with its numbers, its figures in tabular type, and its files: a .nc or .dxf opens as text in the card, an .svg as a picture, a model goes on a CAD card. Changed values after a run say the results are for other values until the next. Open in Vision is a plain link. An agent that set one up is named in violet. Here: WoodForm idle, ShapeForm ok with its files, the PEO stage failed, SystemForm stale with a field from the wire, at 360, 260 and 560; then Vision missing, and a viewer's.">
        <ToolSpecimens />
      </Section>

      <Section title="Vision desktop" note="The window stays on this computer. Projects, systems and CAD reach the grid only when someone publishes a list or adds a model. These examples use sample rows and never open Vision.">
        <div data-design-vision-native style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-4)" }}>
          {([["window", 260], ["systems", 400], ["cad", 560]] as const).map(([tab, width]) => (
            <div key={tab} style={{ width, height: 260, background: "var(--color-raise)", borderRadius: "var(--radius-card)", boxShadow: "var(--shadow-sheet)" }}>
              <VisionFace initial={tab} title="Vision desktop" outputs={{
                projects: [["id", "title"], ["p1", "Workshop gantry"]],
                systems: [["id", "title", "components", "connections"], ["s1", "Gantry drive", 6, 8], ["s2", "Dust collection", 4, 3]],
                cad: [["id", "title", "revisionNumber", "file"], ["d1", "Guide rail", 3, "rail.step"], ["d2", "Bearing block", 1, "bearing-block.stl"]],
              }} />
            </div>
          ))}
        </div>
      </Section>

      <Section title="Review films" note="A review film made by Creation, shared to a grid so the creative team works through its timed notes. The film plays in a well at 16:9 (the deepest ground, day or night); under it, the film's length as its shots, each note a tick in its status tone and the playhead. Counts of open, to fix and resolved in tabular figures. The notes in film order: a press on a note's timecode plays the film from there; its shot, its words and who left it (here, when it was left on Foundation). Its status is one of three, Open, To fix and Resolved, pressed in place, and the tone is the note's edge (warn to fix, ok resolved, plain open), never a fill behind words; who set it and when follows. The note at the playhead is lifted. At the foot, a note at the current time with the shot it falls in. A viewer sees the status as a word and no controls. Here at 680 and 380, then a viewer's.">
        <ReviewSpecimens />
      </Section>

      <Section title="Sheet and channels" note="A table full size is a spreadsheet over its grid. One slim header: the way back, the path and the table's name, small. One ribbon: undo and redo, number kinds and decimals, marks, colours, borders, alignment, merge, rules, sort and filter, rows and columns, freezing, totals. The formula bar names the cell, holds what was typed and grows when asked; while a formula is typed, the functions that begin with it are offered, then how the one being filled in is called, and a press on a cell or a drag over several writes the reference. Each cell a formula names is outlined in the colour of its name. The panel (functions, names, what is read, rules) is closed until asked for. The grid's tables are tabs along the foot, by section. Channels: every wire, map binding and formula reference is one system of lines that rests under the sections: about 1 px on the screen, there at its two ends and nearly gone between, with a small dot where it leaves and arrives. A line meets the side that faces the other card, runs in the gaps and never through a card; several into one card make one trunk that ends once; cards that touch get a short link. The pointer on a card lights its own lines and leaves the rest; on an input or output (a port's pill, or a line's dot) it also lifts the layer over the cards and steps the rest back to 10 %.">
        <LinesSpecimen />
        <FlowMotionSpecimen />
        <ChannelSpecimen />
        <SheetSpecimen />
      </Section>

      <Section title="Neuron view" note="A stage. A grid, a section or a card is a column outlined down the middle: its council on top, the subject, its console at the foot. What feeds it floats in the field to its left, what it feeds or could feed in the field to its right, each a node with its tags and a look at what it carries. A thick road runs from each node to a port on the column's edge on the grid's own rules (square out, one long 45°, square in), tinted by the type of data; packets ride it only while its source holds a value, and a road that isn't wired yet is dots. Each road carries its label on its last straight run before the column. Pick a node up: it lifts, its road follows, and let go it glides on and settles inside its field. Under 1040 px the stage folds: the subject first, plain lists, no roads.">
        <NeuronDemo />
      </Section>

      <Section title="FactoryForm's twin" note="FactoryForm's digital twin on a card (the factoryform-twin connector). Simulated run: the run FactoryForm plays, always marked Simulated (an outline, not a state colour), its state in words, the step, and a bar in the accent that glides between the stream's states; then station twins, open alerts and whether the twin page is current. CAD: the floor (glTF, DXF) and each station cell, a format tag and what it is. Not answering, or an older FactoryForm with no twin API, is said in the hatched well, with Start FactoryForm for an admin at the server's computer and who can start it for anyone else.">
        <TwinSpecimens />
      </Section>

      <Section title="Effects" note="ASCII wind (sign-in), the paper shader (grid), agent rings, live wires. Each has a frame budget and a reduced-motion still.">
        <div className="effects">
          <div className="effect-card">
            <div ref={wind} className="effect-wind ascii-wind" data-ascii-wind />
            <a className="effect-label" href="#/design/sign-in">
              ASCII wind · move the cursor, press to ripple · full size ↗
            </a>
          </div>
          <div className="effect-card effect-ring">
            <div className="ring-card">
              <span className="f-dot is-agent is-live" /> Agent working
            </div>
            <div className="effect-label">Agent ring · violet, breathing 2.4 s</div>
          </div>
          <div className="effect-card effect-wire">
            <WireDemo />
            <div className="effect-label">Wires · 45° roads, lanes, and a tunnel where one passes under</div>
          </div>
          <div className="effect-card effect-wire">
            <WireWaysDemo />
            <div className="effect-label">A wire is a highway · since 2026-12-11 every route is one solid light line, its data running along it as solid segments while it is brought forward (pointed at, picked, or its card picked): made on this grid, on a timer, read from outside the grid are said in its tooltip, not by a dash. The colour is still the kind of data</div>
          </div>
          <div className="effect-card effect-wire">
            <WireStatesDemo />
            <div className="effect-label">At rest a wire is quiet, empty or holding a value (its tooltip says which); a value arriving lights it for 2.4 s</div>
          </div>
          <div className="effect-card effect-wire">
            <AppSectionsDemo />
            <div className="effect-label">App sections · neighbours join straight across the gap; apps apart, by one long diagonal from facing edges</div>
          </div>
        </div>
      </Section>

      <Section title="The floor" note="A tab is a space (a grid ▦, a presentation ▶, a web page ◳); ＋ makes a grid space. The left pane files spaces by recent or by project folder; the ⓘ on a space's tab opens that space's own people and activity in its place; a session with the agent opens from Ask in the bottom bar. Cards pass behind the top bar, menu, session and pinned chat. A light blur keeps their shapes visible while you read. The view stays centred between the panes. That hairline is the edge you drag: it turns blue under the pointer, and a double-click resets the width.">
        <div className="floor-demo">
          <header className="top-bar">
            <span className="top-btn is-on">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
                <rect x="1.5" y="2.5" width="13" height="11" rx="2.5" />
                <path d="M6 2.5v11" />
              </svg>
            </span>
            <nav className="tabs">
              <span className="tab is-space is-current is-board">
                <span className="tab-main">
                  <span className="tab-glyph">◉</span>
                  <span className="tab-title">Form Industries</span>
                  <StreamMark live />
                  <span className="f-dot is-ok" />
                </span>
                <span className="tab-info">
                  <InfoGlyph />
                </span>
                <span className="tab-close">✕</span>
              </span>
              <span className="tab is-space">
                <span className="tab-main">
                  <span className="tab-glyph">▦</span>
                  <span className="tab-title">Rim-drive fan</span>
                </span>
              </span>
              <span className="tab is-space">
                <span className="tab-main">
                  <span className="tab-glyph">▶</span>
                  <span className="tab-title">Design review</span>
                </span>
              </span>
              <span className="tab is-space">
                <span className="tab-main">
                  <span className="tab-glyph">◳</span>
                  <span className="tab-title">FactoryForm</span>
                </span>
              </span>
            </nav>
            <span className="tab-new-wrap">
              <span className="top-btn tab-new">＋</span>
              <span className="top-btn tab-new-more">
                <svg width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
                  <path d="M1 2.5l3 3 3-3" />
                </svg>
              </span>
            </span>
            <div className="top-tools">
              {/* 2026-11-17: the top right is the built-in tools; search, the council, commands and present went to the bottom bar */}
              <div className="tool-buttons">
                {TOOLS.map((t, i) => (
                  <span key={t.id} className={`top-btn${i === 0 ? " is-on" : ""}`} data-tip={t.tip}>
                    {t.glyph}
                  </span>
                ))}
              </div>
            </div>
            <WindowControls demo />
          </header>
          <aside className="side-pane floor-pane" style={{ width: 200 }}>
            <div className="pane-scroll">
              <section className="pane-group">
                <div className="pane-eyebrow">
                  Spaces
                  <span className="pane-eyebrow-acts">
                    <span className="pane-eyebrow-act">▱</span>
                    <span className="pane-eyebrow-act">＋</span>
                  </span>
                </div>
                <div className="pane-seg">
                  <span className="pane-seg-btn">Recent</span>
                  <span className="pane-seg-btn is-on">Folders</span>
                </div>
                <div className="space-row is-folder">
                  <span className="pane-row space-open">
                    <span className="pane-glyph folder-caret is-open">›</span>
                    <span className="pane-label">Fans</span>
                    <span className="pane-when">2</span>
                  </span>
                </div>
                <div className="space-row" style={{ paddingLeft: 14 }}>
                  <span className="pane-row space-open">
                    <span className="pane-glyph">▦</span>
                    <span className="pane-label">Rim-drive fan</span>
                    <StreamMark live={false} />
                  </span>
                </div>
                <div className="space-row" style={{ paddingLeft: 14 }}>
                  <span className="pane-row space-open">
                    <span className="pane-glyph">▶</span>
                    <span className="pane-label">Design review</span>
                  </span>
                </div>
                <div className="pane-sub">Not in a folder</div>
                <div className="space-row">
                  <span className="pane-row space-open">
                    <span className="pane-glyph">◉</span>
                    <span className="pane-label">Form Industries</span>
                    <StreamMark live />
                  </span>
                </div>
              </section>
            </div>
            <section className="pane-band pane-low pane-low-row">
              <span className="pane-row pane-place is-current">
                <span className="pane-glyph">
                  <SunGlyph />
                </span>
                <span className="pane-label">Settings</span>
              </span>
              <div className="server-switch-place is-bar is-pane">
                <ServerSwitchView {...SWITCH_BASE} rows={onStudio()} local="stopped" open={false} host={null} />
              </div>
            </section>
            <footer className="pane-foot">
              <NightOrb onToggle={() => setNight(!isNight())} />
              {/* you: one button; pressed, your profile opens above it (shell/Profile.tsx) */}
              <span className="pane-me-wrap">
                <span className="pane-me-button">
                  <span className="me-avatar" style={{ background: "var(--color-crew-2)" }}>
                    JL
                  </span>
                  <span className="pane-me">
                    <b>Josh Leong</b>
                    <span className="pane-me-email">josh@formindustries.co</span>
                  </span>
                </span>
              </span>
            </footer>
          </aside>
          <section className="session floor-pane" style={{ left: 200, width: 260 }}>
            <div className="plan">
              <div className="plan-head">
                <span className="pane-eyebrow is-agent">Goal</span>
                <span className="plan-count">1/3</span>
              </div>
              <div className="plan-goal">The fan work in one section, with the open questions on a note.</div>
              <ol className="plan-steps">
                <li className="plan-step is-done"><span className="plan-box">✓</span><span>Make the section</span></li>
                <li className="plan-step is-active is-running"><span className="plan-box" /><span>Move the fan cards in</span></li>
                <li className="plan-step is-pending"><span className="plan-box" /><span>Write the questions</span></li>
              </ol>
            </div>
            <div className="session-list">
              <div className="s-steps">
                <span className="s-step is-ok is-link"><span className="step-dot" /><span className="s-step-name">Added a section</span><span className="s-step-detail">Fan</span><span className="s-step-go">↗</span></span>
                <span className="s-step is-run"><span className="step-dot" /><span className="s-step-name">Updated a card</span></span>
              </div>
            </div>
          </section>
          <div className="floor-demo-grid">
            <div className="floor-demo-card is-touched">Fan · touched by the session</div>
            <div className="floor-demo-card">Rim drive</div>
          </div>
          <aside className="search-pane floor-pane" style={{ width: 210 }}>
            <header className="search-head">
              <span className="search-glyph">⌕</span>
              <span className="search-field">fan</span>
            </header>
            <div className="search-results">
              <span className="search-row">
                <span className="search-row-glyph">▤</span>
                <span className="search-row-main">
                  <span className="search-row-title">fan-v3-shroud.step</span>
                  <span className="search-row-snip">Rim-drive <mark>fan</mark> shroud</span>
                </span>
              </span>
              <span className="search-row">
                <span className="search-row-glyph">◳</span>
                <span className="search-row-main">
                  <span className="search-row-title">FactoryForm</span>
                  <span className="search-row-snip">stations, work orders</span>
                </span>
              </span>
            </div>
          </aside>
        </div>
        <div className="floor-demo-caption">Side pane (its foot: the server, Settings, day and night beside you) · a session (goal, steps; its cards ringed on the grid) · search, dragged from onto the grid · the tools at the top right</div>
        {/* the bottom bar (2026-12-10): search bottom left, the tool pill in the middle, talk, ⋯ and the council bottom right */}
        <ToolbarSpecimens />
        <div className="floor-demo-caption">Search stays on the left. The tools in the middle follow the grid, section or card you’re using. Right-click a tool to change the bar or pick favourites. As the room narrows, More tools (+) holds what no longer fits. Voice, More and the council stay on the right.</div>
      </Section>

      <Section title="Side menu, marked and pinned" note="2026-12-24, Josh: “offer more icons for the left panel to help organize better … better ways to visualize and organize”. The lists stand as marks, one press each, and the one that shows says its name. A grid wears the icon its name suggests until you choose another, in one of six quiet colours (right-click, Icon and colour). Pinned grids stand first, in your order. What is inside a grid hangs from a line. The arrow keys walk the rows: right opens, left folds, F2 renames, Alt and an arrow moves.">
        <MenuMarksDemo />
      </Section>

      <Section title="Sessions in the side menu" note="2026-12-24, Josh: “I do so much coding still in Claude Code, I'd like to move some of those sessions over to this panel … Codex, Claude, Antigravity and Devin in there as well, with the appropriate icons”. The tools stand first as marks; a press narrows the list to one. What is at work comes next, then the projects, newest first, each row with its tool's mark and when it last moved. A press opens the session in its own app. These are made up.">
        <CodeSessionsDemo />
      </Section>

      <Section title="All Grids, arranged by hand and sorted" note="Search by grid, section or item name. Use a type filter to narrow the results. In the tree, the arrow reveals child grids and the list button shows notes and tables. Sort by name or recent changes, or drag a row to set a personal order.">
        <MenuArrangeDemo />
      </Section>

      <Section title="Your profile" note="2026-12-04, Josh: “I can't click on my sign in account at the bottom and go to my profile to see if I have the right account, or upload a photo.” You, at the side menu's foot, are one button: your photo (or initials on your colour), your name and your email under it in dim. Pressed, the profile rises above it on the spring, raised paper on the pane radius: your photo large (press it to add or change one: PNG, JPEG, WebP or GIF; a veil says Change), your name, your email in full, and your role and the server you are on in dim. Remove photo and Sign out are plain pills. Esc or a press elsewhere closes it. A photo is yours alone to set, and everyone on the server sees it where they see your name.">
        <div style={{ display: "flex", gap: 24, alignItems: "flex-end", flexWrap: "wrap" }}>
          {[false, true].map((photo) => (
            <div key={String(photo)} style={{ width: 260 }}>
              <div className="profile-card f-paper is-static">
                <span className="profile-photo">
                  <span className="me-avatar is-large" style={{ background: "var(--color-crew-2)", width: 72, height: 72 }}>
                    JL
                  </span>
                  {photo && <span className="profile-photo-hint" style={{ opacity: 1 }}>Change</span>}
                </span>
                <div className="profile-who">
                  <b>Josh Leong</b>
                  <span className="profile-email">josh@formindustries.co</span>
                  <span className="profile-meta">Admin · on localhost:4410</span>
                </div>
                <GridOffsetChoice initial={photo} minutes={345} />
                <div className="profile-actions">
                  {photo && <span className="f-pill">Remove photo</span>}
                  <span className="f-pill">Sign out</span>
                </div>
              </div>
              <div className="pane-foot" style={{ marginTop: 8 }}>
                <span className="pane-me-wrap">
                  <span className={`pane-me-button${photo ? " is-open" : ""}`}>
                    <span className="me-avatar" style={{ background: "var(--color-crew-2)" }}>
                      JL
                    </span>
                    <span className="pane-me">
                      <b>Josh Leong</b>
                      <span className="pane-me-email">josh@formindustries.co</span>
                    </span>
                  </span>
                </span>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Chrome on call" note="Search stays at the foot of the grid. Select a card to see its tools at the bottom right.">
        <div className="oncall-row">
          <div className="oncall-cell">
            <div className="oncall-hud">
              <button className="hud-round hud-search f-glass" aria-label="Search">
                <SearchGlyph size={16} />
              </button>
              <button className="hud-talk f-glass">
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
                  <rect x="5.5" y="1.5" width="5" height="9" rx="2.5" />
                  <path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2" strokeLinecap="round" />
                </svg>
                <span className="f-kbd">Space</span>
              </button>
            </div>
            <div className="effect-label">Search, an icon, and talk (hold Space: what you say goes to the grid's agents)</div>
          </div>
          <div className="oncall-cell">
            <div className="oncall-talking">
              <div className="hud-heard f-glass">
                <span className="hud-heard-dot" />
                <span className="hud-heard-text">lay out all the images from Slack about the Airform PTHP</span>
              </div>
              <button className="hud-talk f-glass is-on">
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
                  <rect x="5.5" y="1.5" width="5" height="9" rx="2.5" />
                  <path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <div className="effect-label">Talking: the words as they're heard; the pill sends them when you stop (Esc drops them)</div>
          </div>
          <div className="oncall-cell">
            <div className="frame-anchor chrome-icons oncall-static" style={{ width: 200, marginBottom: "var(--space-7)" }}>
              <div className="frame-card ctx-active">
                <div className="frame-body oncall-media" />
                <CardPill full={<CardButton label="Full screen"><ExpandGlyph /></CardButton>}>
                  <CardButton label="Mute">&#9834;</CardButton>
                  <CardMore />
                </CardPill>
              </div>
            </div>
            <div className="effect-label">Select a video to mute it, go full screen or open More.</div>
          </div>
          <div className="oncall-cell">
            <div className="section-card oncall-static oncall-section" style={{ width: 800, height: 120 }} data-chrome="rest">
              <div className="section-header" style={{ height: 42 }}>
                <span className="section-name">Design</span>
                <span className="section-coords">B1</span>
                <span className="section-count">3</span>
                <div className="sec-face-tools">
                  <LaySwitch mode="grid" onPick={() => {}} />
                  <span className="sec-face-btn sec-menu"><SectionToolsGlyph /></span>
                </div>
              </div>
            </div>
            <div className="effect-label">At rest the line separates the section name from the work below.</div>
          </div>
          <div className="oncall-cell" data-design-section-modes>
            <div className="section-card oncall-static oncall-section" style={{ width: 800, height: 44, marginBottom: 8 }} data-chrome="rest">
              <div className="section-header" style={{ height: 42 }}>
                <span className="section-name">Design</span>
                <span className="section-count">3</span>
                <div className="sec-face-tools">
                  <LaySwitch mode="grid" onPick={() => {}} modes={ALL_MODES} />
                  <span className="sec-face-btn sec-menu"><SectionToolsGlyph /></span>
                </div>
              </div>
            </div>
            <div className="section-card oncall-static oncall-section" style={{ width: 800, height: 44, marginBottom: 8 }} data-chrome="rest">
              <div className="section-header" style={{ height: 42 }}>
                <span className="section-name">Design</span>
                <span className="section-count">3</span>
                <div className="sec-face-tools">
                  <LaySwitch mode="flow" onPick={() => {}} modes={ALL_MODES} />
                  <span className="sec-face-btn sec-menu"><SectionToolsGlyph /></span>
                </div>
              </div>
            </div>
            <div className="section-card oncall-static oncall-section" style={{ width: 800, height: 44, marginBottom: 8 }} data-chrome="rest">
              <div className="section-header" style={{ height: 42 }}>
                <span className="section-name">Design</span>
                <span className="section-count">3</span>
                <div className="sec-face-tools">
                  <LaySwitch mode="free" onPick={() => {}} modes={ALL_MODES} />
                  <span className="sec-face-btn sec-menu"><SectionToolsGlyph /></span>
                </div>
              </div>
            </div>
            <div className="section-card oncall-static oncall-section" style={{ width: 360, height: 44, marginBottom: 8 }} data-chrome="rest">
              <div className="section-header" style={{ height: 42 }}>
                <span className="section-name">Narrow</span>
                <span className="section-count">3</span>
                <div className="sec-face-tools">
                  <LaySwitch mode="flow" onPick={() => {}} modes={ALL_MODES} />
                  <span className="sec-face-btn sec-menu"><SectionToolsGlyph /></span>
                </div>
              </div>
            </div>
            <div className="effect-label">A section's mode (2026-12-14): Grid, Flow, Free, three picks in one hairline. The one in force is filled with the select colour, its glyph and word in the ink that goes on a fill, and keeps its word at every width; the other two lose theirs under 700 (the last is 360 wide). Each is a small model drawn as a part is, in three tones and one line, and does what its mode does while it is pointed at</div>
          </div>
          <div className="oncall-cell" data-design-section-flow>
            <div className="section-card oncall-static oncall-section active ctx-active is-flow" style={{ width: 800, height: 420 }} data-chrome="rest">
              <div className="section-header" style={{ height: 42 }}>
                <span className="section-name">Reading room</span>
                <span className="section-count">9</span>
                <div className="sec-face-tools">
                  <LaySwitch mode="flow" onPick={() => {}} modes={ALL_MODES} />
                  <span className="sec-face-btn sec-menu"><SectionToolsGlyph /></span>
                </div>
              </div>
              <div className="section-body" style={{ position: "relative", height: 378 }}>
                <div className="section-content" style={{ width: 800, height: 378 }}>
                  {[
                    { x: 28, y: 28, w: 250, h: 150 },
                    { x: 294, y: 28, w: 180, h: 150 },
                    { x: 28, y: 194, w: 190, h: 130 },
                    { x: 234, y: 194, w: 240, h: 130 },
                    { x: 28, y: 340, w: 446, h: 120 },
                  ].map((r, i) => (
                    <div key={i} className="design-lattice-card" style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />
                  ))}
                  <div className="design-lattice-card" style={{ left: 518, top: 28, width: 254, height: 322 }} />
                </div>
                <FlowBar sectionId="design-flow-specimen" fit={1} overflow={640} viewH={378} room={{ x0: 0, w: 446 }} bottoms={[178, 178, 324, 324, 460, 600, 600, 760, 900]} />
              </div>
            </div>
            <div className="effect-label">Flow: cards keep their size and wrap, row by row; the section draws at 100 % and scrolls. One card is pinned to the right (only Flow has pins): it stands the section's height and stays. The section's own scroll bar is at the flow's right edge, a 4 px thumb on no track; at the foot, how many cards are below with the key that reaches them (the key goes once it has been used three times). A press on the pill goes down a page</div>
          </div>
          <div className="oncall-cell" data-design-section-landing>
            <LandingDemo />
          </div>
          <div className="oncall-cell">
            <div className="section-card oncall-static oncall-section active is-flow" style={{ width: 800, height: 300 }} data-chrome="rest">
              <div className="section-body" style={{ position: "relative", height: 300, inset: 0 }}>
                <div className="section-content is-carrying" style={{ width: 800, height: 300 }}>
                  <FlowLattice lattice={{ mode: "flow", grid: gridSpec(0, 744), carry: { x: 266, y: 0, w: 220, h: 150 }, next: null }} height={300} shown />
                  <div className="design-lattice-card" style={{ left: 28, top: 28, width: 250, height: 150 }} />
                  <div className="design-lattice-card" style={{ left: 530, top: 28, width: 200, height: 150 }} />
                  <div className="design-lattice-card is-held" style={{ left: 330, top: 70, width: 220, height: 150 }} />
                  <span className="sec-mode-chip is-flow" style={{ opacity: 1 }}>
                    <LayGlyph mode="flow" />
                    Flow: lands in the order, the others wrap around it
                  </span>
                </div>
              </div>
            </div>
            <div className="effect-label">What is about to happen, drawn where it will happen, the same mark in every mode: Lands here, an outline in the select colour at the size the card will have, held by threads between the paper’s own dots. In Flow it is the card's slot, the others already wrapped around it; in Grid its cells; in Free, for a card carried in from another section, its spot. The chip says the mode's rule</div>
          </div>
          <div className="oncall-cell">
            <div className="section-card oncall-static oncall-section active" style={{ width: 800, height: 420 }} data-chrome="rest">
              <div className="section-header" style={{ height: 42 }}>
                <span className="section-name">Design</span>
                <span className="section-count">3</span>
                <div className="sec-face-tools">
                  <LaySwitch mode="grid" onPick={() => {}} />
                  <span className="sec-face-btn sec-menu"><SectionToolsGlyph /></span>
                </div>
              </div>
              <div className="section-body" style={{ position: "relative", height: 378 }}>
                <div className="section-content" style={{ transform: "scale(0.5)", transformOrigin: "0 0", width: 1600, height: 756 }}>
                  <SpecLattice items={SPEC_CARDS} height={756} />
                </div>
              </div>
            </div>
            <div className="effect-label">Grid, its cells: every place a card can stand, quiet squares down to the section's foot, each card on whole cells and drawn their size (a picture as wide as its cells, its shape kept). Next card is where a new note goes: the first free place that fits it. The cells show while a card is carried, the cells card is open, or the pointer is on Grid; never at rest, never in Free</div>
          </div>
          <div className="oncall-cell">
            <div className="section-card oncall-static oncall-section active" style={{ width: 800, height: 420 }} data-chrome="rest">
              <div className="section-header" style={{ height: 42 }}>
                <span className="section-name">Design</span>
                <span className="section-count">3</span>
              </div>
              <div className="section-body" style={{ position: "relative", height: 378 }}>
                <div className="section-content is-carrying" style={{ transform: "scale(0.5)", transformOrigin: "0 0", width: 1600, height: 756 }}>
                  <SpecLattice items={SPEC_CARDS} height={756} carry={{ id: "note", w: 3, h: 2, to: { c: 0, r: 2 } }} />
                  <div className="design-lattice-card is-held" style={{ left: 120, top: 330, width: 272, height: 176 }} />
                </div>
              </div>
            </div>
            <div className="effect-label">Grid, a card carried in it: the cells it will take are filled under its ghost as it goes, over grid lines a light runs along, all of it inside the section; a card no bigger than it moves straight down out of them, just clear, and a bigger one never moves (the carried card lands in the nearest cells that cover none bigger). Letting go puts it there for everyone. Both docking bands show at the section's edges, and a chip says what letting go here does</div>
          </div>
          {SPEC_LAYOUTS.map((s) => (
            <div className="oncall-cell" key={s.label} data-design-section-layout>
              <div className="section-card oncall-static oncall-section active" style={{ width: 800, height: 420 }} data-chrome="rest">
                <div className="section-header" style={{ height: 42 }}>
                  <span className="section-name">Design</span>
                  <span className="section-count">{SPEC_CARDS.length}</span>
                  <div className="sec-face-tools">
                    <LaySwitch mode="grid" onPick={() => {}} cells={{ open: !!s.open, toggle: () => {} }} />
                    <SectionLayoutEditor sectionId="design-specimen" layout={s.layout} open={!!s.open} />
                    <span className="sec-face-btn sec-menu"><SectionToolsGlyph /></span>
                  </div>
                </div>
                <div className="section-body" style={{ position: "relative", height: 378 }}>
                  <div className="section-content" style={{ transform: "scale(0.5)", transformOrigin: "0 0", width: 1600, height: 756 }}>
                    <SpecLattice items={s.carry ? [...SPEC_CARDS, { id: s.carry.id, w: s.carry.w, h: s.carry.h }] : SPEC_CARDS} height={756} layout={s.layout} carry={s.carry} />
                  </div>
                </div>
              </div>
              <div className="effect-label">{s.label}</div>
            </div>
          ))}
          <SectionRibbonSpecimens />
          <div className="oncall-cell">
            <div className="tool-sheet section-start-sheet is-static" role="menu" aria-label="Start the new section as">
              <SectionStartBody hover="note" onPick={() => {}} />
            </div>
            <div className="effect-label">
              What a new section starts as: a press on a section's + adds one as your default (empty until you choose); a press dragged out of the +
              (held, or right-clicked) opens these tiles beside it. Over one, its sentence below; let go on one to add it; ★ makes it the default
            </div>
          </div>
          <div className="oncall-cell">
            <div className="section-card oncall-static oncall-section" style={{ width: 420, height: 220 }}>
              <div className="section-header" style={{ height: 42 }}>
                <span className="section-name">Research</span>
                <span className="section-coords">C2</span>
                <span className="section-count">14</span>
              </div>
              <div className="section-body">
                <div className="section-content" style={{ transform: "scale(0.4)" }}>
                  {Array.from({ length: 12 }, (_, i) => (
                    <div
                      key={i}
                      className="frame-card"
                      style={{ position: "absolute", left: 28 + (i % 4) * 236, top: 28 + Math.floor(i / 4) * 156, width: 210, height: 130 }}
                    />
                  ))}
                </div>
                <span className="section-more">
                  2 more <span aria-hidden>⤢</span> Expand
                </span>
              </div>
            </div>
            <div className="effect-label">A section never takes the wheel: it lays its cards out at the width that shows them largest and fits them to its body, down to 40%. Past that it says what doesn't fit and offers Expand</div>
          </div>
          <div className="oncall-cell">
            <div className="section-card oncall-static oncall-section expanded" style={{ width: 420, height: 64 }}>
              <div className="section-header" style={{ height: 42 }}>
                <span className="section-name">Research</span>
                <span className="section-coords">C2</span>
                <span className="section-count">14</span>
                <span className="section-back">
                  <span aria-hidden>⤡</span> Back to the board
                </span>
              </div>
            </div>
            <div className="effect-label">Expanded: the section opens as its own grid, at full size and its own width, as long as it needs; neighbours step back to 12%, the wheel pans down through it, Esc or ⤡ closes it</div>
          </div>
        </div>
      </Section>

      <Section
        title="Using a card"
        note={`No card takes the wheel: over a live app, a map, a terminal or a list, the wheel pans the grid and ${IS_MAC ? "⌘" : "Ctrl"}-wheel always zooms it. ${IS_MAC ? "⌥" : "Alt"}-wheel scrolls through a card with more in it than fits (a small mark on the card says so until you dismiss it). ${keys("mod+click")} puts a card in use (a 2 px blue ring; it alone takes the pointer and the wheel until Esc, a click elsewhere, or a pan). Holding ${IS_MAC ? "⌘" : "Ctrl"} rings the card a click would use. ${keys("mod+enter")} or ⤢ opens it full screen: the card itself, not a copy (an app doesn't reload), under a 44 px bar with its name and the way back. Select a card to see its tools at the lower right. Open More for card actions, or expand for the full editor. A pale blue edge appears only while you resize. A card that would lose something (a character) asks before it's removed.`}
      >
        <div className="adapt-row">
          <div className="oncall-cell">
            <div className="frame-card live-specimen" style={{ width: 360, height: 220, position: "relative" }}>
              <div className="live-frame">
                <div className="frame-poster">
                  <div className="frame-poster-name">Moneyform</div>
                  <div className="frame-poster-domain">moneyform.example</div>
                </div>
                <div className="frame-engage" style={{ opacity: 1 }}>
                  <span className="f-pill frame-engage-pill">
                    {keys("mod+click")} to use · {keys("mod+enter")} full screen
                  </span>
                </div>
              </div>
            </div>
            <div className="effect-label">Hold the modifier to see how to use the app. The wheel still pans.</div>
          </div>
          <div className="oncall-cell" data-design-save-app>
            {[
              { state: "save" as const, inputs: ["reorder at"] },
              { state: "trust" as const, origin: "https://stock-count.warehouse.inventory.example:8443" },
              { state: "saved" as const, wires: 2 },
            ].map((connection) => (
              <div key={connection.state}>
                <div className="frame-anchor bar-rise oncall-static" style={{ width: 400 }}>
                  <div className="frame-card panel-card kind-app">
                    <CardBar title="Stock count" />
                    <CardPill full={<CardButton label="Full screen"><ExpandGlyph /></CardButton>}>
                      <AppConnection {...connection} />
                      <CardMore />
                    </CardPill>
                  </div>
                </div>
                {connection.state === "trust" && <AppTrustTip origin={connection.origin} />}
              </div>
            ))}
            <div className="effect-label">Stock count can send rows to a table. To receive the reorder level, save the app and confirm the host. Open the wire count to inspect both connections.</div>
          </div>
          <div className="oncall-cell">
            <div className="frame-card live-specimen" style={{ width: 360, height: 220, position: "relative" }}>
              <div className="live-frame is-engaged">
                <div className="frame-poster">
                  <div className="frame-poster-name">Moneyform</div>
                  <div className="frame-poster-domain">in use</div>
                </div>
              </div>
            </div>
            <div className="effect-label">In use: the ring says the pointer and the wheel are the card's</div>
          </div>
          <div className="oncall-cell">
            <div className="frame-card live-specimen" style={{ width: 420, height: 220, display: "flex", flexDirection: "column", overflow: "hidden" }}>
              <div className="fs-bar">
                <span className="fs-title">Moneyform</span>
                <span className="fs-hint">Esc to return to the grid</span>
                <button className="f-pill">Open in a tab ↗</button>
                <button className="f-pill">Back to the grid</button>
              </div>
              <div style={{ flex: 1, background: "var(--color-abyss)" }} />
            </div>
            <div className="effect-label">Full screen: the card fills the window under its bar</div>
          </div>
        </div>
        <CardChromeDemo />
        <CadLooksDemo />
        <MediaStackDemo />
        <DelightCardsDemo />
        <PictureCutDemo />
        <LoopDemo />
        <PointerDemo />
      </Section>

      <Section title="Adding files" note={`Drop files or whole folders on a section, paste onto the board (${keys("mod+V")}: they land where the pointer is), or pick them (${keys("mod+U")}). A folder comes in as a group, in path order, under a note that names it. Each section keeps its own uploads. Pictures start folded to three small previews. Expand for names, sizes and progress. Three go at a time. It folds to its head, and goes by itself a beat after the last one lands. A failure keeps it open with Retry; its card waits until Retry or Close. Documents (PDF, Word, PowerPoint, Excel, OpenDocument) are searchable by what's inside them a moment after they land, and a result shows the words that matched.`}>
        <UploadsDemo />
      </Section>
      <Section
        title="Progressive cached images"
        note="Every image card, chat picture, search tile, collection and lightbox reads from one two-tier cache (L1 ref-counted RAM LRU + L2 persistent Cache Storage across cookie and bearer transports) backed by quantized server tiers (64, 256, 512, 1024, 2048 px) with ETag/304. Cold loads reveal a ~1.4 KB 64 px preview first and decode the target off the main thread before swapping via opacity; remounts and board switches hit L1 synchronously on frame 1; off-screen cards shed VRAM down to a tiny cached tier after 2.5 s."
      >
        <ProgressiveImageDemo />
      </Section>
      <Section title="Huddles and Slack" note="A huddle is a video portal at a place on the board: Live (green) while people are in it, REC (red, the one convention read without a legend) while it records, tabs and controls along the bottom clear of the hover bar. A Slack card is a channel: posts carry the person's name, ours get a blue rule. Shown at 400 and 560 px; offline says why.">
        <div className="adapt-row">
          {[560, 400].map((w) => (
            <div key={w} className="frame-card live-specimen" style={{ width: w, height: 300 }}>
              <div className="huddle-body">
                <div className="huddle-head">
                  <span className="huddle-status is-live">
                    <span className="f-dot is-ok is-live" />
                    Live · 3
                  </span>
                  <span className="huddle-rec">
                    <span className="huddle-rec-dot" />
                    REC
                  </span>
                  <span className="huddle-channel">Slack</span>
                </div>
                <div className="huddle-stage n-3">
                  {["Josh", "Kai", "Mara"].map((n, i) => (
                    <div key={n} className={`huddle-tile${i === 0 ? " is-self" : ""}`}>
                      <span className="huddle-face is-big">{n[0]}</span>
                      <span className="huddle-name">{i === 0 ? `${n} (you)` : n}</span>
                    </div>
                  ))}
                  <div className="huddle-captions">
                    <b>Kai</b> the clearance is four millimetres
                  </div>
                </div>
                <div className="huddle-controls">
                  <span className="huddle-ctl">●</span>
                  <span className="huddle-ctl is-off">×</span>
                  <span className="huddle-ctl is-rec">
                    <span className="huddle-rec-glyph" />
                  </span>
                  <span className="huddle-ctl-note" />
                  <span className="f-pill huddle-leave">Leave</span>
                  <div className="huddle-tabs">
                    <span className="huddle-tab is-on">Room</span>
                    <span className="huddle-tab">Notes 4</span>
                    <span className="huddle-tab">Archive</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
          <div className="frame-card live-specimen" style={{ width: 400, height: 300 }}>
            <div className="huddle-body">
              <div className="huddle-stage is-empty">
                <div className="huddle-portal">
                  <div className="huddle-empty-title">Nobody's here yet</div>
                  <div className="huddle-empty-note">Join and everyone who looks this way sees you; what's said is transcribed into the archive.</div>
                </div>
              </div>
              <div className="huddle-controls">
                <span className="f-pill is-accent">Start the huddle</span>
                <span className="huddle-ctl-note">Camera and mic stay off until you join</span>
              </div>
            </div>
          </div>
          <div className="frame-card live-specimen" style={{ width: 400, height: 300 }}>
            <div className="huddle-body">
              <div className="huddle-lines">
                <div className="huddle-line is-system">Josh started recording · 4:19 PM</div>
                <div className="huddle-line">
                  <div className="huddle-line-head">
                    <b>Josh</b>
                    <time>4:19 PM</time>
                  </div>
                  <p>Rev C clears the fan by 4 mm — good enough to simulate.</p>
                </div>
                <div className="huddle-line">
                  <div className="huddle-line-head">
                    <b>Kai</b>
                    <time>4:20 PM</time>
                    <i>note</i>
                  </div>
                  <p>Action: I'll send the STEP to Vision for CFD today.</p>
                </div>
              </div>
              <div className="huddle-session-foot">
                <span className="f-pill is-agent">✦ Summarize</span>
                <span className="f-pill">Post notes to Slack</span>
              </div>
            </div>
          </div>
          <div className="frame-card live-specimen" style={{ width: 400, height: 300 }}>
            <div className="slack-body">
              <div className="slack-channel">
                <div className="slack-head">
                  <span className="connector-status is-live">
                    <span className="f-dot is-ok is-live" />
                    Slack
                  </span>
                  <span className="slack-topic">Shrouds, fans and rev C</span>
                </div>
                <div className="slack-messages">
                  <div className="slack-msg">
                    <div className="slack-msg-head">
                      <b>Mara</b>
                      <time>3:18 PM</time>
                    </div>
                    <p>@Kai clearance to the fan looks tight, can we look together?</p>
                  </div>
                  <div className="slack-msg is-ours">
                    <div className="slack-msg-head">
                      <b>Josh via Foundation</b>
                      <time>4:21 PM</time>
                    </div>
                    <p>🎥 Josh invited this channel to a huddle on Foundation.</p>
                  </div>
                </div>
                <div className="slack-actions">
                  <span className="f-pill">↗ Link a place</span>
                  <span className="f-pill">◐ Invite to a huddle</span>
                  <span className="f-pill is-accent slack-send">Send</span>
                </div>
              </div>
            </div>
          </div>
          <div className="frame-card live-specimen" style={{ width: 260, height: 300 }}>
            <div className="slack-body">
              <div className="slack-off">
                <div className="connector-offline">
                  <div className="connector-offline-title">Slack isn't connected</div>
                  <div className="connector-offline-reason">Set SLACK_BOT_TOKEN — create the app from docs/slack-app-manifest.yml</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Section>

      <Section
        title="Today and the Shiba"
        note="Home, before the boards. Vision's ethereal shiba fills the room and is the agent's face: warm paper at rest, lilac while it listens, frosted blue while it thinks, dusk while it speaks. Its words are set at 40 (the one size above 32). The day sits beside it on glass: focus rows by kind (overdue red, owned amber, agent violet), goals with a blue bar, and the company apps as chips in the top bar (dashed when not linked). What the Shiba talks about wears the violet ring. Notifications (2026-11-26) list what was said to you, newest first: a ChatForm mention or DM with its author's face, a note that tags you on a grid with @ and its section; each row is a link to where it happened, one not seen yet bold with the accent's dot on its pill, and Mark all read is the bell's."
      >
        <TodayDemo />
      </Section>

      <Section
        title="Today's row, what the Shiba says, adding an agent"
        note="Today in the top bar's corner is a pill: the Shiba at 16 px (two soft lights turning in a disc, CSS only), the word, and a badge when something waits on you; the bell sits right against it, one pair (2026-11-26), with its own count of what was said to you. Over the Shiba's room everything is white: an answer's prose, its plan as a card, and anything long and literal folded to one line that opens on the right. Adding an agent is four steps on one sheet in the agents panel: who, connect, avatar, add; the open step is ringed violet, a settled one ticks green, a waiting one steps back."
      >
        <TodayPartsDemo />
      </Section>

      <Section title="The Slack board" note="One space with a section for every Slack channel, each kept current with its channel: a Summary note, a Latest note (the newest top-level messages) and the channel's latest images, newest first; a new one takes the first place and the rest move along. Each section wears a live Slack mark beside its count: Slack's octothorpe in the ink (the brand's colours stay out of the chrome), a word and a state dot. Live breathes green: Slack sends what's posted as it's posted. Polling is a still amber dot: the Slack app isn't running, so channels are read in turn while someone looks. Join is a hollow amber dot: the app isn't in the channel, and a press has it join. Offline is red, and the roll-over says why. Beside it, ✦: violet while agents write and keep the summaries, which only a person turns on.">
        <SlackMarks />
      </Section>

      <Section title="ChatForm" note="Foundation's conversations: channels, direct messages, groups, agents and the people beyond the bridges, one model. Its button sits right after Today, of Today's family, with what's for you beside the word (mentions, unread direct messages). The place keeps the top bar and the side menu: a strip with the tabs (Chat · Agents · Inbox · Huddles) and a search field drawn as a line; the sidebar on the floor (sections that fold; unread bold, mentions as the accent pill, muted dim); the timeline, newest at the foot, with day rules held at the top, a New rule in the accent, runs of one author within five minutes; a person is their initials on their colour, an agent its character in a violet ring with the Agent mark and whom it worked for, a ghost its service's monogram and via WhatsApp. Hover bar: quick reactions, react, reply in thread, pin, link, more. The composer is raised paper, ringed blue in focus (a person writes it): markdown tools, @ # :, files as chips with their progress. A thread opens beside it, over the timeline when the place is narrow. Ctrl/⌘+K inside it is the quick switcher. A device can point ChatForm alone at a chat server (Settings, General): then the Chat tab is that server's, with its own sign-in in the empty state's column: one blue pill for Google (a person signs in, never violet), the code of eight while the browser asks This is me, a refusal in the bad colour, and a test server's email fields under a rule. The strip's dim note names the chat server and who this device is there. What that server doesn't have (files, pins, huddles, agents, the inbox) is left out, not greyed.">
        <ChatFormDemo />
      </Section>

      <Section title="Machines" note="A Linux machine or container in a section, on this computer's engine: Kiri or Docker (one wire, the Docker Engine API). The state pill leads: Running (green, breathing), Pulling and Starting (amber, with the engine's own progress), Stopped and Not started (grey), Error (red, in the engine's words), No engine (amber, a hatched well that says why). Kiri installed but asleep is not No engine: the tag says Kiri · asleep and Start wakes it first; a machine whose disk is on a sleeping Kiri is Out of reach (amber), never removed. Then the engine and its version, the image in code type, and published ports as pills that open the port as a page in the section. Start is the one blue action, and only a person presses it: an agent's proposal says so in violet. Running, the shared terminal fills the card (paper, ink, the tokens as its colours); viewers watch it under an amber View only tag. Remove asks twice. A page opened from a port follows its machine: while the machine isn't running the page's poster dims and the machine's state stands over it (the card's own pill, what happened in its words, Start it for a person and Show the machine), and it reloads by itself when the machine runs again; a removed machine, or a card taken off the board, says it's gone. An agent's command (machine_run) waits on the card under the head: violet, the agent's name, the command in code type, its why, and the time left; Run is a person's blue go-ahead beside Decline, and a viewer sees who can answer instead. Running and answered asks shrink to a line (amber running, green exit 0, red otherwise, struck through when declined or unanswered) for two minutes. Shown at 560, 400 and 260 px. Typing (2026-11-15): a plain click in the terminal puts the caret there; while the shell (or the desktop) has the keys the well wears the 2 px in-use ring and a raised line says Keys go to this machine · Esc Esc to leave, and none of the app's shortcuts take a key. The head's Terminal · Desktop switch shows the machine's graphical desktop on the same ground: none yet is a dashed well with Add a desktop (blue, a person's press; the package manager's own progress in amber while it installs). Agents use a desktop only where a person pressed Let agents use this desktop (a plain pill: the person's decision; once given, a violet dot, who and when, and Stop). While an agent drives, a violet line says ✦ who is using this desktop and what it just did, with its last few actions under it; an agent asking without leave gets the same line with the person's button. The pipes sit above the foot on the panel ground: In ← what's wired in, the value in code type, when, and /foundation/in; Out → where it goes, the value, when, and /foundation/out; one dim line on using them from the shell. A viewer sees the same without the buttons.">
        <div className="adapt-row">
          <div className="frame-card live-specimen" style={{ width: 560, height: 320 }}>
            <div className="machine-body is-running">
              <div className="machine-head">
                <span className="machine-state is-ok">
                  <span className="f-dot is-ok is-live" />
                  Running
                </span>
                <span className="machine-engine">Kiri 0.9.0</span>
                <code className="machine-image">ubuntu:24.04</code>
                <span className="machine-ports">
                  <span className="f-pill machine-port">:8080 ↗</span>
                </span>
              </div>
              <div className="machine-term-wrap">
                <pre className="machine-term machine-term-specimen">
                  <span className="t-ok">build-box</span>:<span className="t-pulse">~</span># uname -sm{"\n"}Linux x86_64{"\n"}
                  <span className="t-ok">build-box</span>:<span className="t-pulse">~</span># python3 -m http.server 8080{"\n"}Serving HTTP on 0.0.0.0 port 8080 …{"\n"}
                  <span className="t-cursor"> </span>
                </pre>
                <div className="machine-people">2 here</div>
              </div>
              <div className="machine-controls">
                <span className="f-pill">Stop</span>
                <span className="f-pill">Restart</span>
                <span className="machine-name">build-box</span>
                <span className="f-pill machine-remove">Remove</span>
              </div>
            </div>
          </div>
          <div className="frame-card live-specimen" style={{ width: 520, height: 560 }}>
            <div className="machine-body is-absent">
              <div className="machine-head">
                <span className="machine-state is-idle">
                  <span className="f-dot" />
                  Not started
                </span>
                <span className="machine-engine">Docker 28.3.0</span>
                <code className="machine-image">postgres:17</code>
              </div>
              <MachinePickerView
                m={{ proposedBy: "Foundation Agent", state: "absent", image: "postgres:17" }}
                proposedText="a scratch database for the BOM import"
                engineName="Docker"
                image="postgres:17"
                have={["postgres:17", "nginx:1.27"]}
                tars={[]}
                desk={false}
                viewer={false}
                start={<StartLine label="Start postgres:17 on Docker" />}
              />
            </div>
          </div>
        </div>
        <MachineAsksDemo />
        <AppToolAsksDemo />
        <MachineUseDemo />
        <h3>Full operating systems · native QEMU</h3>
        <div className="adapt-row">{[260, 400, 560].map((width) => <div key={width} className="frame-card live-specimen" style={{ width, height: 700 }}><VmSetupView files={[{ id: "demo-iso", name: "wildos-amd64.iso", size: 3 * 1073741824, sha256: "a2b4c6d8".repeat(8) }]} host={{ available: true, note: "Native QEMU · no WSL or Docker required", maxMemoryMB: 16384, maxCpus: 8 }} /></div>)}</div>
        <div className="adapt-row"><div className="frame-card live-specimen" style={{ width: 560 }}><VmStatusView vm={{ name: "WildOS", os: "WildOS / Linux x86-64", state: "stopped", isoName: "wildos-amd64.iso", memoryMB: 4096, cpus: 2, diskGB: 64, acceleration: "software", bootIso: false, detail: "VM stopped. Its disk is kept." }} /></div><div className="frame-card live-specimen" style={{ width: 400 }}><VmStatusView vm={{ name: "WildOS", os: "WildOS / Linux x86-64", state: "error", isoName: "wildos-amd64.iso", memoryMB: 4096, cpus: 2, diskGB: 64, acceleration: "native", bootIso: true }} viewer error="Not enough available host memory. Close other VMs/apps or configure a smaller VM." /></div></div>
        <h3>A JetKVM on the tailnet</h3>
        <div className="adapt-row">
          <div className="frame-card live-specimen" style={{ width: 480, height: 400 }}><RemotePickerView net={DEMO_TAILNET} onLook={() => {}} /></div>
          <div className="frame-card live-specimen" style={{ width: 480, height: 400 }}><RemotePickerView net={{ available: true, note: "No JetKVM on the tailnet yet. On the JetKVM: Settings → Tailscale → Enable Tailscale, and sign in to the company tailnet.", peers: [] }} onLook={() => {}} /></div>
          <div className="frame-card live-specimen" style={{ width: 320, height: 400 }}><RemotePickerView away /></div>
        </div>
        <div className="adapt-row">
          <div className="frame-card live-specimen" style={{ width: 480, height: 400, display: "flex" }}><RemoteStatusView remote={{ name: "jetkvm", dns: "jetkvm.tail0.ts.net", os: "linux", protocol: "jetkvm", state: "online", setUp: true }} /></div>
          <div className="frame-card live-specimen" style={{ width: 320, height: 400, display: "flex" }}><RemoteStatusView remote={{ name: "jetkvm", dns: "jetkvm.tail0.ts.net", os: "linux", protocol: "jetkvm", state: "offline" }} confirm /></div>
          <div className="frame-card live-specimen" style={{ width: 480, height: 400, display: "flex" }}><RemoteStatusView remote={{ name: "Toro’s Mac Studio", dns: "toros-mac-studio.tail0.ts.net", os: "macOS", protocol: "jetkvm", state: "error", detail: "Toro’s Mac Studio isn't answering as a JetKVM. Check that it's plugged in, or forget it and pick another." }} /></div>
        </div>
        <div className="effect-label">
          The VM menu's fourth choice, <b>JetKVM</b>: Tailscale on the server's computer lists the company tailnet, and each computer is asked whether it's a
          JetKVM. A person picks one, and <b>Open</b> shows its computer in a window of its own, since a JetKVM refuses to be shown inside another page. Its
          password is typed there, never in Foundation. Only at the server's computer, for a person who can edit
        </div>
        <div className="adapt-row">
          <div className="frame-card live-specimen" style={{ width: 640, padding: 24 }}><RemoteKvmsView net={DEMO_TAILNET} onLook={() => {}} /></div>
          <div className="frame-card live-specimen" style={{ width: 640, padding: 24 }}><RemoteSetupView /></div>
        </div>
        <div className="effect-label">
          Settings → <b>Remote</b>: the JetKVMs on the tailnet now, and the steps that put one there
        </div>
        <MachineHeadSpecimens />
        <div className="adapt-row">
          <div className="frame-card live-specimen" style={{ width: 400, height: 220 }}>
            <div className="machine-body is-pulling">
              <div className="machine-head">
                <span className="machine-state is-warn">
                  <span className="f-dot is-warn is-live" />
                  Pulling
                </span>
                <span className="machine-engine">Kiri 0.9.0</span>
                <code className="machine-image">fedora:42</code>
              </div>
              <div className="machine-progress">
                <span className="f-dot is-warn is-live" />
                <span>Pulling fedora:42: 31 MB of 64 MB</span>
              </div>
            </div>
          </div>
          <div className="frame-card live-specimen" style={{ width: 260, height: 220 }}>
            <div className="machine-body">
              <div className="machine-head">
                <span className="machine-state is-warn">
                  <span className="f-dot is-warn" />
                  No engine
                </span>
              </div>
              <div className="connector-offline">
                <div className="connector-offline-title">No container engine is running here</div>
                <div className="connector-offline-reason">Kiri isn't running here (nothing answers at \\.\pipe\kiri)</div>
              </div>
              <div className="connector-foot">
                <span className="f-pill is-agent">✦ How do I set one up?</span>
              </div>
            </div>
          </div>
          <div className="frame-card live-specimen" style={{ width: 260, height: 220 }}>
            <div className="machine-body is-running">
              <div className="machine-head">
                <span className="machine-state is-ok">
                  <span className="f-dot is-ok is-live" />
                  Running
                </span>
                <span className="machine-engine">Kiri 0.9.0</span>
              </div>
              <div className="machine-term-wrap">
                <pre className="machine-term machine-term-specimen">
                  <span className="t-ok">box</span>:<span className="t-pulse">~</span># ls{"\n"}notes.md  src{"\n"}
                </pre>
                <div className="machine-watching">View only: you're watching</div>
              </div>
            </div>
          </div>
        </div>
        <div className="adapt-row">
          <div className="frame-card live-specimen" style={{ width: 520, height: 520 }}>
            <div className="machine-body is-absent">
              <div className="machine-head">
                <span className="machine-state is-idle">
                  <span className="f-dot" />
                  Not started
                </span>
                <span className="machine-engine">Kiri · asleep</span>
                <code className="machine-image">alpine:3.22</code>
              </div>
              <MachinePickerView m={{ state: "absent", image: "ubuntu:24.04" }} engineName="Kiri" asleep image="ubuntu:24.04" have={[]} tars={[]} desk viewer={false} start={<StartLine label="Start ubuntu:24.04 on Kiri" wakes="Kiri" desktop />} />
            </div>
          </div>
          <div className="frame-card live-specimen" style={{ width: 400, height: 220 }}>
            <div className="machine-body is-stopped">
              <div className="machine-head">
                <span className="machine-state is-warn">
                  <span className="f-dot is-warn" />
                  Out of reach
                </span>
                <span className="machine-engine">Kiri · asleep</span>
                <code className="machine-image">alpine:3.22</code>
              </div>
              <div className="machine-well">
                <div className="connector-offline-title">build-box is out of reach</div>
                <div className="connector-offline-reason">Kiri isn't answering here, so this machine is out of reach. Its disk is kept: Start brings Kiri back and runs it again.</div>
              </div>
              <div className="machine-controls">
                <span className="f-pill is-accent">Start on Kiri</span>
                <span className="machine-name">build-box</span>
                <span className="f-pill machine-remove">Remove</span>
              </div>
            </div>
          </div>
        </div>
        <div className="adapt-row">
          <HeldPageDemo width={400} word="Stopped" tone="idle" title="Machine stopped — web-box isn't running" reason="Stopped by Ada. Its disk is kept: Start runs it again." start show />
          <HeldPageDemo width={400} word="Running" tone="ok" live title="web-box is running" reason="Waiting for :80 to answer…" />
        </div>
        <div className="adapt-row">
          <HeldPageDemo width={400} word="Stopped" tone="idle" title="Machine stopped — web-box isn't running" reason="Its disk is kept: Start runs it again." show viewer />
          <HeldPageDemo width={260} word="Not started" tone="idle" kind="removed" title="Machine gone — web-box was removed" reason="Removed by Ada, with its disk. Start makes a fresh one." show />
          <HeldPageDemo width={260} word="Gone" tone="idle" kind="gone" title="Machine gone — web-box isn't on the board any more" reason="This page was port 80 of it. There's nothing left to load." />
        </div>
      </Section>

      <Section title="City" note="2026-12-23. A city its agents live in, seen from a plane. The picture is worked out from what its citizens built, never drawn by hand: their streets, districts and landmarks, with the houses filled in between. By day, low sun from the north west and long shadows; by night, the streets as points of light, lit windows and floodlit landmarks, the two cross-fading with the orb. What moves means something: a crane stands on a building under a day old, a train runs only on a city with a railway out, a plane only with an air route. The card names the city, its age, how many live there and what it makes. Full screen: drag and wheel to look closer, From above or In the city (three dimensions), a line of time to play it from its founding, and at the side who lives there, what they hold to, what they remember and whom they trade with. Here the three model cities, open ground, and one full screen as a viewer has it.">
        <CityDemo />
      </Section>

      <Section title="Checklist" note="2026-12-10. Rules and checks as a stack of cards, for what is more a checklist than a table (certification, compliance, a release's checks). Each item is a small raised card: RULE (must stay true) or CHECK (to verify) in small caps, what it applies to in mist, its state's word at the right; the sentence whole, never cut, and its detail under it; then who set the state and when (or its source page) and three presses, ✓ Passes, ✕ Fails, – Doesn't apply, a pressed one opening it again. The state is the card's left edge, its word and its pressed control (open the line, passes ok, fails bad, doesn't apply dim), never a fill behind words. Items sit under their group (a standard, a programme). The head: how many are done, rules and checks counted, failures in bad, a 3 px meter, where the list came from, and All · Open · Fails · Rules · Checks. At the foot, Rule/Check and a line to add one. Who set a state is the server's to say. A viewer sees it without presses. Here at 440, 320 and a viewer's.">
        <ChecklistDemo />
      </Section>

      <Section title="Rules and tests" note="2026-12-11. A checklist with a table wired into its parts port, drawn as rules splitting into their tests (Rules → tests; List keeps the stack). The rows that came in stand as a terminal at the top (the card's name, how many rows, how they come); a trunk runs down the left and splits at a junction for every rule. A rule card says which rows it covers (Critical is Yes · 6 rows) and splits again into its test cards; a test card says what it checks on each row (UL file is filled in), a 3 px meter, how many pass and fail, and the first that fail. A test with a check on the rows is live: its state is the run's, never a press; a rule with live tests takes theirs. A lane is a highway: a light solid road and a light solid line, as wide as its share of the rows; under the pointer or picked, solid segments run along every lane that carries rows. Never dots. A terminal is a capsule straddling the card's edge; a junction a diamond, hollow for a turn, whole where a lane splits three ways or more. Rolled over, a lane brightens, the rest step back to 28 %, and a glass card says what flows through it: how many rows of how many, by which scope or test, the first four, and the first that fails. Here at 900 on an invented parts table, and a viewer's at 420, where the tests stack under their rule.">
        <ChecklistFlowDemo />
      </Section>

      <Section title="Chart" note="2026-12-23, docs/charts.md. A table on the grid drawn as a graph: the card reads the table live and holds no numbers of its own. The title is the finding, as a sentence. Ink on the card and one accent, for what the chart is about: the row or series in focus, else the highest. Solid is measured or booked, fine lines are projected, dots are simulated, and the key says the word. Guides are dotted, the foot is a ruler, nothing has a box round it. The pointer, or the arrow keys once it has focus, says what stands at a place. A cell that isn't a number is a gap and is named under the chart; what can't be drawn says why in a sentence. Type steps up with the card's width: 11 px under 360, 16 past 1400. Drawn in once, the first time it is seen. Made-up numbers.">
        <ChartDemo />
      </Section>

      <Section title="Every kind of chart" note="2026-12-23, docs/charts.md. Each kind on the question it answers: how much, over time, how things relate, parts of a whole, one number. A headline is worked out from the cells, and a pin is a few words standing on a point. A kind that counts in dots says what one dot is.">
        <ChartKindsDemo />
      </Section>

      <Section title="A page going live, and a sign-in remembered" note="2026-12-10. A page card (PartForm, DeployForm) goes live on a click on its picture, not by being near. While it opens, a glass mark in its bottom right, sized by the card: a ring of three steps (the browser starting, the page loading, its first picture) filled in pulse, a short arc turning over the rest, and the step in words; it shows only once opening takes longer than a moment, counts seconds from four, and past fifteen says why it may be slow (a HyperForm app waking up). Just after a person signs in on a page, a glass sheet in its top right asks Remember this sign-in? with the site and the name (never the password): Not now, and Remember in the accent pill. The key pill in the page's bar lists what is remembered, each with Forget.">
        <PageOpeningDemo />
      </Section>

      <Section title="A download, waiting for a person" note="2026-12-25. What the built-in browser downloads is held on the server until a person answers. A glass sheet in the page's top right, the same as a sign-in's offer: a row for each file with its name, its size, the site it came from, the agent it was for, and when it goes by itself. Throw away, and Keep in the accent pill. Kept, the mark turns ok and the row offers a card on the grid; one that failed says why. Shown at 560, 400 and 260 px.">
        <BrowserDownloadsDemo />
      </Section>

      <Section title="CAD from an app" note="An agent pulls a part's model out of an app card (Airform BOM) into a CAD card to its right, wired from the app's cad port to the card's model port. The model fills the card; a strip on top says where it comes from, when it last changed and was checked, and Refresh (people who can write). Waiting is amber with what it waits on, an error says why in the bad colour, and a card whose wire was cut (or that was pasted) says it is unlinked and keeps its last model. Shown at 260, 400 and 560 px.">
        <CadFeedDemo />
      </Section>

      <Section title="Running a job" note="A job an agent queued (reverse-engineering with REA, a Vision hand-off) waits on its card for a person. Before Run the card shows what will run, from the job itself, never the card's text: the whole target and the whole goal, in code type, wrapping anywhere and scrolling, never cut. Run asks first, on a raised pane inside the card: which program will run (Claude Code, rea-agents, Vision Code), the target and goal again, Run it in violet and Cancel. The press names exactly what it showed; the server runs only that, and refuses if the job changed since. A finished job's text starts with whose output it is.">
        <div className="job-demos">
          {[false, true].map((asking) => (
            <div key={String(asking)} className="job-demo">
              <JobWhat
                what={{ target: "C:\\Users\\ada\\Projects\\shroud-configurator\\resources\\app.asar", goal: "Map how it works: structure, data flow, APIs, and anything we can reuse. Then list every IPC channel the renderer uses, with the arguments each takes.", program: "rea-agents", shown: "" }}
                ask={asking ? { onRun: () => {}, onCancel: () => {} } : undefined}
              />
            </div>
          ))}
        </div>
      </Section>

      <Section title="The crew" note="Agents you can see. Each ask gets an agent with a generated name and a colour of its own from the violet family (six, --color-crew-0…5), and a cursor that glides on a spring to what it's about to change, a beat before the change lands, saying what it's doing in a paper chip. Its picture, the one the council shows for it, sits in its name pill, whose colour is the picture's ring; with none, the ✦ in its colour. A helper says who called it in. Done shows in green where it finished, then the cursor fades and leaves. When an agent brings you somewhere, a glass pill under the top bar says so with Back; if you were busy moving, it asks first (Go, in violet, because an agent will act). Hold Space and the voice sheet rises from the bottom: the mic's own level in violet bars, your words as heard, the crew at work below with Open and Stop; a tap of Space types instead.">
        <CrewDemo />
        <CrewFacesDemo />
      </Section>

      {!FLOWFORM && <Section title="Hands" note="The hand button in the bottom bar opens the camera, and a hand in front of it is a ring on the grid. The ring closes as thumb and finger do, and is full while they hold: a card by its bar, or the paper. Both hands holding pull the paper closer or further. The small picture is a mirror, and says what to do next. Hands press no buttons. The picture never leaves the device.">
        <div className="voice-specimens" data-hands-demo>
          {(["f-day", "f-night"] as const).map((time) => (
            <div key={time} className={`hands-demo ${time}`}>
              <div className="hands-demo-rings">
                {[[0, false], [0.6, false], [1, true]].map(([close, held], i) => (
                  <span key={i}><HandRing close={close as number} held={held as boolean} /></span>
                ))}
              </div>
              <HandsCard state="starting" seen={0} />
              <HandsCard state="on" seen={0} />
              <HandsCard state="on" seen={1} />
              <HandsCard state="on" seen={2} />
            </div>
          ))}
        </div>
      </Section>}

      <Section title="Voice control" note="Preview one spoken or typed step. Draw around a detail to limit the next action to that area. These examples stay on the page.">
        <div className="voice-specimens voice-launcher-demo">
          <div className="f-day"><TalkLauncher /></div>
          <div className="f-night"><TalkLauncher /></div>
        </div>
        <div className="voice-specimens">
          <div className="f-day"><VoiceDesk /></div>
          <div className="f-night"><VoiceDesk /></div>
        </div>
        <div className="voice-specimens">
          <div className="f-day"><RegionDemo /></div>
          <div className="f-night"><RegionDemo /></div>
        </div>
        <div className="voice-specimens" data-jev-demo>
          <div className="f-day"><div className="voice-desk"><JevSetup /></div></div>
          <div className="f-night"><div className="voice-desk"><JevSetup /></div></div>
        </div>
      </Section>

      <Section title="Agents in a section" note="Every section has an agent group: a paper tab that stands right above it, on its top edge, while the pointer is on the section, or always once it's pinned (the pin turns violet; a pin is this device's own). A face is an agent's initial on its own crew colour, with a ring that breathes while it works; done, it keeps its colour and sets back, with no ring; stopped is amber. The tab is drawn at screen size at any zoom, and when its section fills the view it comes down with the view instead of hiding under the top bar. A free agent that comes into the section joins the group on a spring, and leaves it when it moves on. A lead and the helpers it called in stand shoulder to shoulder and the tab says working together; separate asks stand apart and it counts the teams. Press a face to follow that agent. The last button opens the agents pane on the right, where search goes: every agent by the section it's in, what it's doing and the ask it's on, with each team held by a rule in its lead's colour. The section it was opened from comes first, in violet. At the pane's foot, this computer's agents: Foundation's own T3 instance, off until a person presses Start T3 (it's a third-party program). Running, each agent T3 has is a face with how it stands (an ok dot and its plan, amber for needs sign-in, set back on the panel well when it isn't installed) and the threads it's working on under a rule in its colour; the ones turned off in T3 are one dim line. The agents stand in two groups under small caps: In the cloud (what you ask goes to a service, on a plan or a key) and On this computer (a local model server: no key, nothing leaves it). Ask on a ready agent opens a composer on paper, ringed violet while it has focus: the model, a note that it runs supervised and on what, and Ask in violet, because an agent will act; the agent then joins the section's group under its own name. Its threads carry Open (T3's own page, for approvals and the transcript) and Stop. An admin adds Kimi or DeepSeek with a form on paper: which, and where it runs (two segmented controls), then the key (cloud only), the model and the address, with a line that says what a local model server answered.">
        <SectionCrewDemo />
      </Section>

      <Section title="Agents in the section" note="A section says it can be worked in by agents before anyone has asked. At rest its header carries two quiet marks at the right, in dim 11/600 on 22 px pills: ✦ Agents (the ✦ in violet) and ⤢, the way into the section's own grid; the tools take that corner while the pointer is on the section, and carry the same two. With agents at work the chip turns violet on the agent wash and counts them behind a breathing dot. Pressed, it opens the section's agents as a panel in the section's top-right corner, under its header: raised paper, pane radius, a hairline tinted violet, 340 wide, drawn at screen size and moving with the section. It lists who is at work there (a lead and its helpers as one team, with Follow, Open and Stop), the last three things agents made there, and a composer ringed violet in focus: three starters as violet chips, and Ask as the violet pill, because an agent will act. An ask from here brings an agent into this section under its own name and cursor. Keep here puts the same view on the board as a card, for everyone; the right-click menu adds it too (Agents card).">
        <SectionAgentsDemo />
      </Section>

      <Section title="Agent setup" note="Review a ready assistant or choose one from the grid. Jev opens the voice guide separately. Each tile shows a mark, a name, one line of about five words and how it stands (2026-12-09). A kind's own page says in one sentence where it runs and who pays, and leads through its steps on an index (Way, Connect, Model, Character, Name): one step at a time, Back and Next in one place, Other ways under the main path, and errors, warnings and next steps as guide cards with a drawing that acts the step out. Claude has exactly three ways, run by Foundation itself: Claude account on this computer (the server starts Claude Code on the sign-in this computer already has; not a connection to a Claude Code window you have open), API key (straight to Anthropic, on the key's credits) and Federated identity (the organization's sign-in; the server's reason, and a stub says it's a stub, when it isn't set up). A T3 session is the other kind: T3 Code runs Claude, ChatGPT, Gemini, Kimi, DeepSeek or a local model, on whatever that agent is signed in to in T3. Each way shows how it stands: a dot (ok, warn, none) and the server's words. The key is a password field that is emptied the moment it is sent; stored, it is ••••last4 in the code face with Replace and Forget…, which asks in place on a bad-tinted well. The model is a list newest first, the newest marked Latest, with a dim line saying whether it is live from Anthropic or built in. A Claude Code you run yourself is an MCP client acting as you: Create a token, and the ready-to-paste command appears once, with Copy. Keys and tokens are a person's, so nothing here is violet. At 260, 400 and 560 px.">
        <AgentSetupDemo />
      </Section>

      <Section title="The council" note="Each name sits above its portrait. A working agent shows its thoughts above the name and its controls beside it. Press a portrait to speak to one agent, or the speaker on the right to raise the group onto a shared input. The small sleeping figure adds another agent.">
        <CouncilDemo />
        <CharacterStudioDemo />
      </Section>
      <Section title="Behind the grid" note="2026-11-26, Josh: “show how the agent council is thinking, even opening up a hidden grid … the T3 agents … visualized somewhere that you can look at to see what they are working on concurrently.” agenttrail's map (github.com/sodiumsun/agenttrail, MIT) on these tokens, opened by Expand on an agent's thinking (its pane) or See their work (the agents pane's T3 block), over the grid. The grid's sections are cards (raised paper, 300 × 104, card radius) in columns along their wires (the longest chain; five to a column, then the next), a status ring at each corner: an agent's violet arc spinning while one is in it, ok with a check once written, bad with ! when its last step there failed, a mist ring when only read. Editing / Revising / Retrying beside a small spinner when it changed in the last minute; a warn outline and Two at once when two agents write in it within two minutes. Each agent's way through is a dotted line (1 7) in its crew colour, quieter once it has finished; a handoff (one picked up where another finished, within ten minutes) is a dashed bar in the newcomer's colour with “A ⇢ B”. A T3 agent's folder is a dashed agent-tinted card of its files (a glyph by kind, + added, ~ changed, struck when removed). Run cards at the right: the face with a spinning ring at work, where it was asked, what it's doing behind beating dots, its plan, its last five steps with how long each took (bad in red). Pressing one follows it: the others dim and its chain hangs under where it stands on a dashed tether: the ask, then each thought (dashed, italic), tool (filled when it wrote, ringed when it read, red when it failed) and answer, 80 ms apart. Reasoning, a tool's arguments and its answer are the asker's alone; the rest of the grid sees the shape. Wheel zooms, drag pans; near, a section lists the cards changed in it; far, only the names.">
        <TrailDemo />
      </Section>
      <Section title="A run, step by step" note="2026-12-02, Josh: “a little more space between steps and paragraphs will make it easier to read.” The agent's pane shows its last run as a thread of steps (Thinking, under the seat): each thought and answer in the paragraphs it wrote (a blank line starts one; 8 px between them, at 1.6 line height), each step 16 px from the next on the thread. The chain behind the grid takes the same paragraphs, its capsules 12 px apart.">
        <TraceSpecimen />
      </Section>
      <Section title="Trail on the grid" note="2026-12-05, Josh: “I don't see them visualize that they worked on something, even if it is visual that fades with time, or leave notes.” Every card an agent read, changed or made carries its mark: a 2 px trace along the card's left edge and, in the margin, a 24 px chip in that agent's crew colour with an eye (read, dashed ring), a pen (changed) or a spark (made, filled), told apart by shape. Marks fade in steps by age, set on a one-minute clock and never animated: under 5 min full, under an hour 70 %, under a day 40 %, under a week 15 %, then gone. Three agents on a card, then +n. Rolled over: who, what, when; your own run offers See the run. Pressed: that one run's steps, numbered in the order it took them along a dotted line in its colour, no arrows. Notes on a card (a person's from its menu, an agent's leave_note) are a glass pill of faces and a count, with no coloured edge anywhere: inside a picture, a pile, a video or any media card at its bottom right (yours is your photo; a dot for one you haven't opened), hung under any other card; pressed, a glass thread opens beside a media card or under any other, with a line to add the next. Far out only the trace shows; Agents' marks in the grid's ⓘ pane turns them off. On tokens only.">
        <TrailMarksDemo />
      </Section>
      <Section title="Margin notes" note="2026-12-23, the owner: “more notes from the agents should be on the page and around … lots of cad inspiration and notes from designers.” A note about a card can stand open beside it, as round an engineering drawing: its words on the page itself (15/21, at most 40 words, no box, no colour), who wrote it under them (face 16, name 13 in mist), and a 1 px line to the card's edge, or on to the place on it the note points at, ended by a small dot. On the left of a card the words are set towards it. It stands in free room only: it never covers a card or another note, never moves one in a Grid or a Free section, and waits in the card's pill where no side has room; a Flow section wraps the card and its notes as one. As the camera goes out the words are drawn 1.15 and 1.3 times larger in the room they already have, so they read at 60 %; under 50 % the note is a dot on the card's edge. Pressed, the card's thread opens in its place; carried to another side it stands there, let go on the card it goes back in the pill, and the arrow keys do the same. On tokens only.">
        <MarginNotesDemo />
      </Section>

      <Section title="Collections" note="A collection gathers what the cards wired into it make: from the Character studio's flow, a stage's wire brings the pictures drawn there (sheets, expression sheets, portraits) and Output's brings the finished characters; another collection brings what it holds. ❖ in a section's right-click menu, and Character pipeline lays the whole flow into a section with one after Output. Folded (360 × 420) it is a stack of the five newest, fanned 9 px and 2.2° apart and opening wider on roll-over on the spring; Expand opens it to 920 × 700, a grid of tiles at least 140 wide, each on raised paper with a hairline (a character's tinted violet, as an agent's work is). A tile is pressed and pulled out as a copy, lifted as a carried card is; the tile stays, at 45 %, while its copy is out. Lay out in pipes it into a section, where each thing becomes a docked card the section arranges; its output dragged onto a section does the same. On tokens only.">
        <CollectionDemo />
      </Section>

      <Section title="Foundation's avatars" note="2026-12-05, Josh: “be clear that we are exporting it to a server database that is updating them for foundation.” On the Character studio's left, in a section of its own, the uploader, in three parts divided by a strong hairline. On this server: the count and this server's address (mono), the sentence that they are kept in this server's database and worn now by every Foundation connected to it, and who changed the set last; no publishing press, because a finished, approved character wired in is on this server. New avatar (a name, mesh or 3D, its set; nothing is spent) and Wire in sit above the tiles. The tiles are at least 132 wide (104 under 560) on raised paper with a violet hairline, grouped under what brought them: a chip On this server (ok) or Waiting: finish its stages / approve it (warn, the still faded, with Approve), and a line Shipped with the app or Not shipped with the app yet. Ship with the app: what a ship does in a sentence (copies this server's avatars into the app's starter set on main; a release), Ship now as a plain pill beside the Timer, the last ship on raised paper (ok green pushed, bad red failed, its commit), and the tiles Leaving (bad, greyed). History: the newest twenty changes, when and who (an agent's name in violet) and what. A server that can't ship says why and greys its presses. At 560 and 400 wide; on tokens only.">
        <UploaderDemo />
      </Section>

      <Section
        title="Settings, and grids inside grids"
        note="Settings is a place inside Foundation: the side menu stays, a strip of tabs sits under the top bar, and every tab is something to set or connect, as groups of rows on paper (the name in 13/600, what it means in mist 12, the choice at the right as a segmented pill). A connection's row says its state first, a dot and a word: green when it's on, grey when it isn't. What nobody can change isn't a row. A grid can sit inside another: in the side menu's All Grids it's a row one step in under its parent, and on the parent grid a section stands for it (a card with its name, what it holds and Open the grid). Whose model an agent is shows as a bead in the ink: Claude, ChatGPT, Kimi, DeepSeek, Gemini, Grok, Cursor, a local model."
      >
        <SettingsDemo />
        <SubGridDemo />
      </Section>
      <Section
        title="People on a hosted server"
        note="In Settings → People, for admins: everyone who has signed in to this Foundation server and their server-wide role (Admin, Member, View only). The last admin on the server cannot be demoted, so the server is never locked out, and every role change is written to the tamper-evident audit log."
      >
        <PeopleSectionDemo />
      </Section>

      <Section
        title="What agents may send outside"
        note="In a grid's own pane (the ⓘ on its tab), under who can change it: Agents on this board may send to. One group per outside service this server has set up, its name in 13/600 and a badge that says where it runs in words (↗ External service · Slack, a hairline pill in mist). Under it a row per kind of thing an agent would send, said plainly in mist 12, with Allowed by whom (ok green) or Not allowed (dim) beneath, and a switch at the right: blue with the knob over when on. Everything starts off. A person who can edit the grid flips one (on a members-only grid, its owner or an admin); a viewer sees the same rows with the switches held and a line saying who can change them. An agent that wanted to send gets a sentence saying a person has to allow it, and nothing goes. A person's own search from their browser needs none of this. Shown at 272 (the pane's own width), as a viewer, and at 220, the narrowest the pane goes."
      >
        <EgressDemo />
      </Section>

      <Section title="Note" note="Click in a note to write. Select Aa for text styles, lists, links and inline formatting. More lets you hide the background or edit the shared Markdown directly. Full screen opens the note with its complete writing ribbon.">
        <NoteDemo />
      </Section>

      <Section title="Formatting, folded" note="Selecting a note or a table opens one row of tools beside the corner pill, or below it on a narrow card. Aa folds it. More formatting holds the commands that do not fit. Notes and tables remember the setting across devices. Keyboard shortcuts work with the row folded.">
        <FormatBarDemo />
      </Section>

      <Section title="Text" note={`Press T or choose Add text from ${keys("mod+K")}. Double-click to edit. Enter adds a line and ${keys("mod+Enter")} finishes. The box fits the widest line. Pull a corner to resize the type. The controls above the words add emoji, effects or paper.`}>
        <TextDemo />
      </Section>

      <Section title="Note pages and blocks" note={`2026-11-26 (docs/notes.md): a note is also a page of its own. The side menu's Notes lists them as a tree (a note inside a note, ＋ makes one inside); one opens full size on the floor's paper: the pages it sits inside, its title in display 32 (renaming it renames it everywhere), Put on a grid, People and activity, Archive (asks first; nothing is deleted). Dragged from Notes onto a section, or put there from the page, it is a card on that grid: the same note, not a copy, with Open the page (the sheet) in its bar; an edit in either place is in both, live. Full screen on the card opens the same note as the side menu. A grid's own note becomes a page from its card's menu (Make it a page). The words are written in blocks: a slash (/) at a word's start opens the block menu at the caret (raised paper, pane radius, 264 wide: a glyph tile, the name, a hint, its markdown shortcut; the picked row is the pulse tint; recent ones first), and markdown at a block's start turns it (# ## ### - 1. [] > >> ! \`\`\` ---). To-dos are a box in the item's gutter (the pulse, ticked; the words go quiet and struck), Tab and ${keys("shift+Tab")} take an item a level in or out, a callout is a box of its kind's state colour (note pulse, tip ok, important agent, warning warn, caution bad), a toggle folds what's under it from an arrow in its gutter, a page inside is a row with its sheet, a link card shows its host and opens on a press (nothing loads on sight). The handle (six dots, dim) sits beside the block under the pointer: drag it (a pulse line shows where it lands) or press it for Turn into, Duplicate, Move up and down, Delete. Kept as markdown: - [ ], > [!NOTE], <details>, [Title](note:id).`}>
        <NoteSpecimen />
        <NotePagesDemo />
      </Section>

      <Section title="Voice and video notes" note={`2026-11-25, Josh: "where you can leave a short video note for someone to play back." A section's microphone (its tools, next to the note), its right-click menu and ${keys("mod+K")} (Voice note, Video note) open the recorder: raised paper off the section's top-right, drawn on the screen, 300 wide. Voice or Video, then Record: the microphone (and camera) opens only then, and every track stops when the recording stops, is discarded or the recorder closes. While it records, the state colour (red by day, orange at night) breathes on a dot, a meter or the mirrored camera shows it's live, the time counts up in tabular figures to the cap (5 minutes of voice, 2 of video), and the last ten seconds count down in the waiting colour. Review: play it back, Leave it here (the one blue action), Record again, Discard. It uploads, then the card is put down whole (never a placeholder). An upload that fails keeps the clip, with Try again; closing over a clip asks first. A viewer has no microphone. A voice note is a player on paper, 320 × 100 (240 to 560 wide; its height is its own): play, the wave from its 48 steps with what's played in ink (press or drag to go there; arrows step 5 s), elapsed / total, who and when, and 1× · 1.5× · 2×. A video note is the clip at its own shape (320 on its long side) over its first frame, a round play button, who / when / how long under it; it never plays by itself and plays with its sound, in place or full screen. Both are picked up anywhere, and ask before they go: the clip stays in the archive.`}>
        <MediaNotesDemo />
      </Section>

      <Section title="The capture clipboard" note={`2026-12-17, Josh: "a better version of the screen snapshot tool I use every time to reticle select a portion of the screen, save the screenshot to my desktop, and then upload it". A press of the top bar's Clipboard tool, the tray's New capture, or Win+Shift+S once a person has made that Foundation's, holds the screen still under one dim sheet. A bar of glass at its top chooses Region (a reticle of two hairlines, then the pull), Window (the one under the pointer is lit and named) or Screen; the pick is at full light with a hairline and its size in tabular figures. Esc leaves with nothing taken. The capture lands on the board, newest first, and in the Screenshots folder: a picture at its own shape on panel paper, with what it shows and its size under it, and small tags for a video's length, a voice note and its marks. Pressed, it opens: a pen, an arrow, a box and words in six fixed inks that read on any screenshot, Undo, a note, and Talk over it (the microphone opens only on that press). Pulled off the board it goes faint where it was and travels as files: the picture with its marks drawn in, the voice note, and a notes file with the words and what the capture is. 2026-12-23: the board stands in Today's room on glass, with Capture, Record and Meeting pinned at its top and a tab for each. While it records the same place holds the time, the levels and Stop; closed, a pill does.`}>
        <CaptureDemo />
      </Section>

      <Section title="Send to a device" note={`2026-12-24, Josh: "the features of LocalSend, using our Rust engine ... the ability to send files around easily built into Foundation ... see the devices on the network, add Tailscale clients and reach out to devices we know Foundation is installed on." Send lives in the Clipboard, under the deck, on the same glass. One pane: Send and this device's name, Look for devices (the radar; it fades while looking), and Receive, a switch that is the one green thing because receiving is a state, like Live; off, nothing on this device listens. Devices are chips in a grid of 148 px minimum, grouped Yours, Your team's, Nearby and On your tailnet: a glyph tile (phone or computer), the name, and under it in 11 px mist the owner's colour dot and name (only from the team's list, never from the network), then how it was found or when it was last seen. A chip that can take a send is at full ink; one seen but not encrypted, or not here now, steps back. Drop files on a chip, pull a clip onto it, or press it for Files… and The clipboard's words; a chip that is taking a drop gets the blue ring. A send in flight is a 3 px blue bar and its bytes in tabular figures; Sent is green, Declined amber. Someone asking to send you something is a card of strong glass at the bottom right, over the app: who, what (3 photos · 8.3 MB), the words themselves if it is words, Decline and Accept (the main action, ink on the room). What arrived is the Received tab: words on panel paper with Copy, files with Open and Show; pictures also become clips under Captures, from the device that sent them.`}>
        <SendDemo />
      </Section>

      <Section title="Screens in the room" note={`2026-12-25, Josh: "stream foundation to the vibe board, perhaps we can put that in the clipboard app that's in the taskbar as well, push and present to screens, and allow us to select the board we want to stream." A screen is a display in the room (the Vibe Board's browser, a TV, any computer) paired with this server. In the Clipboard, under Send, on the same glass: Screens, and Pair a screen. Each screen is a row: a glyph tile by kind (a board on its feet for a Vibe Board, a screen on a stand for a TV or computer), its name, then in 11 px mist a dot (green when it checked in within 15 s, breathing while it shows a grid) and its state (Showing the grid · by whoever put it there, Following and whose view, Ready, Offline); then the grid to show (a picker, starting on the grid open here) and Show (the main action) or Stop when it already shows that grid; Follow me, a toggle where this window has a grid open, puts that grid up and keeps the screen on what this window shows; a glass pill at the top of the grid says who follows it, with Stop, and goes away with the rest while presenting. ✕ asks Keep or Forget. Pairing takes the code the display shows (mono, in caps, spaces and dashes ignored), a name and the kind. On the display itself, before it has a grid, the room's dark: Foundation · Screen, then the code as the largest thing Foundation draws, read across a room, and where to type it; once paired, its name at rest. Given a grid, it draws the grid live with no chrome, framed whole and framed again while nobody touches it, and the grid's name in a glass pill in the corner.`}>
        <ScreensDemo />
      </Section>

      <Section title="A grid in a window to stream" note={`What a display gets when it can't open Foundation: a window of one grid, shared from this computer in a casting app or a call. It is chosen where a paired screen is, in the grid's right-click menu under Show it on a display, and it is a row under Screens while it is open. The window draws the grid on its own tracks with the read-only card faces of a replay, no chrome, nothing to press: the width filled (scroll for the rows below), the whole grid, or its photos and muted clips one at a time. Beside the grid's name, in the side menu and on its tab, a pill says Ready (amber: open, not yet confirmed) or Streaming (the ok fill), because a person marked it: Foundation can't see the display. With no window open there is no pill and no button.`}>
        <OutputDemo />
      </Section>

      <Section title="The vault" note={`2026-12-25, Josh: "a passwords and api key vault in clipboard ... using a pin code like in airformdata room a fun marimba tone ... thoughtfully designed cards as if it were iOS wallet, make it fun and physical, stack them and make them easy to pull out." The Clipboard's Vault tab, and the iPhone app's. Locked, it is a passcode pad you play: nine glass bars of a marimba (1 to 9 on the keyboard), a dot for each note; a struck bar flashes, lets go a ring and sounds; the wrong tune is a low knock and a shake, with amber dots; the right one climbs. Open, it is a wallet: dyed cards at a bank card's 1.586, heads showing at 56 px, the front one whole at the foot. Press one or pull it up and it slides out to the top with its lines under it while the rest drop into a pile; press or pull it down to put it back. What a card is shows in how it is made: a key has a chip, a computer its vents, an iPhone its outline, a service is a pass with notched sides. The dyes and monograms are our own, never a vendor's. A secret is dots until Show, which hides it again after 30 seconds; Copy is on every head in the stack, says how long the copy lasts, and never passes through the page. Below, pretend vaults with made-up cards: the locked one's tune is 7 8 9 4 5 6.`}>
        <VaultDemo />
      </Section>

      <Section title="Pictures and links from elsewhere" note="Text an agent, a tool, Slack, a README or another app wrote is drawn as markdown, and what it points at stays put until a person chooses. A picture from any address but Foundation's own files (or one written into the text) is a dashed pill on raised paper: Image from and its host in ink, and Load image, which loads that one picture, this time; nothing is remembered. A link says where it really goes: its host in code type, dim 11, beside the words (unless the words already name it), and it opens in a new tab that can't reach back. Only web addresses become links.">
        <ElsewhereDemo />
      </Section>

      <Section title="Writing together" note={`A note at rest is its markdown, tables included. Double-click and it opens as a CodeMirror editor on the note's shared text: monospace, the markdown's own marks dimmed, headings and strong text in weight, links blue — no colour of its own. Every keystroke is shared as it's typed, so two people can write in one note, even in one word, and both keep their words whole. Each person keeps their own colour: someone else's caret is a 2 px bar in it, named while it moves and quiet once it rests; their selection is a 22 % tint. A note at rest names whoever is writing in it with a breathing chip at the bottom right, clear of the bar that drops in at the top. ${keys("mod+Z")} takes back only your own words. The two editors below share one text: type in either.`}>
        <NoteEditorDemo />
      </Section>

      <Section title="Plan board" note="A kanban card on a grid: Foundation's own plan, the local copy of the issues on GitHub. Columns sit on the panel well; cards are raised paper with the title in 13/600 and a meta line in dim 11: a kind dot (red bug, blue plan, amber when it waits on a person), the milestone, the area in code type and the issue number, which links to the issue (a card made here says new in amber until it's synced). Needs you reads amber, Done green. An admin drags a card to another column (the column rings blue) or picks Move to… on the opened card; a moved card keeps an amber hairline and says who moved it until it's synced. Beside the title, + New card opens a form on the panel well, and Sync with GitHub turns while it works, then says what it sent in ok green. Every column's hint takes two lines so the cards start level. Cards travel on the camera spring. Under 720 px the columns stack.">
        <PlanBoardDemo />
      </Section>

      <Section title="Plan card" note="2026-12-05: one card of the plan on the Plan grid, drawn live from the server's file (it holds only which card it is). A line of quiet facts in 11: the kind and the area as hairline chips (a bug's hairline red, one that waits on a person amber), the milestone, moved in an amber tint until the next sync, and the issue in code type on the right (no issue yet, dim, until a sync makes one). The title in 14/600, then three lines of the body in soft ink that open in place on a press. The evidence its slice left (pictures, and a video as ▶) as a strip of thumbnails; a press opens one full over a paper veil, ← → through the rest, Esc back. Feedback is a pill: dim when there is none, amber while a person's waits on an answer (colour means state). Open, a person's row is in ink on a grey rule, an agent's in soft ink on a violet rule with its violet mark; ✓ marks one dealt with and keeps it. At the foot, a line to tell it something, the microphone (Record: it opens only on that press; red while it records, its dot breathing only then) and Send. A pick rings it in the selection colour; Shift adds more, and then one glass line rises at the foot of the window: Tell these 3 cards. A move a person can't make puts the card back with a red ring and says why. Shown at 260, 400 and 560.">
        <PlanCardDemo />
      </Section>

      <Section title="Art card" note="2026-12-25, Josh: “give us the pill context menu to approve, disapprove and add notes … and that propagating back.” One picture, film or 3D object of a game's art book, drawn live: the card holds only which item it is. The art stands whole on a quiet ground, and the card's words are one line, a verdict with who gave it, and the last thing said. A verdict is a filled mark with its own shape as well as its colour, and is all that is left from far off. The pill holds approve, disapprove, a note, a redraw and collect; collected cards are answered together from one bar. A note is typed or said, and what was heard goes in the line to be read before it is sent.">
        <ArtCardDemo />
      </Section>

      <Section title="Out of search, into the hand" note={`A search result is something you pick up. Pull it past 5 px and it comes out of the list as a card: a picture as the picture, anything else as a slip of paper with its mark and name. It follows on the drag spring, lifted 2.5 % on the lift shadow and leaning at most 2.5° about the point it was pressed; its row stays behind, dimmed and dashed. It's a little faint until it's over somewhere it can land; the section under it rings. Let go over the grid and it settles flat as the card arrives under it; anywhere else (or Esc) it flies back into its row. A file that has to be fetched first (from Flowform, from an approved folder) waits where it was put, flat, with a bar moving along its foot. ＋ on a result (or ${keys("mod+click")}) keeps it on the clipboard at the foot of the pane: small cards a little askew on a paper well. Pull one off to carry it; pull the stack's handle to carry them all, fanned, each card under the top one on a looser spring so the stack trails the hand, and they're dealt out one step apart. What lands leaves the clipboard. Try it here: clip a few, pull the stack.`}>
        <PickupDemo />
      </Section>

      <Section title="Desktop updates" note="The desktop app checks its signed feed a few seconds after it opens and puts this card up under the top bar, on glass, when a new version is ready: Update and restart is the one blue action, Later hides it until the next launch, Skip this version until a newer one. Nothing downloads until a person presses Update. The bar fills on the compositor; the mark's panels settle while it works. After the restart it says what changed, once. Settings → Updates shows the same card inline on paper, with Check for updates. Shown at 260, 400 and 560 px.">
        <UpdateDemo />
      </Section>

      <Section title="Timeline" note="2026-11-25, Josh: “a time icon in the section and grid header.” Every grid has a timeline, and every section its part. A clock in the grid's tab beside ⓘ (H, or ⌘K Timeline) opens the band along the grid's foot, on the floor: a hairline above, the paper under it, and it takes its height from the grid as a pane takes its width (framing fits above it; the bottom bar and the grid's council stand on it); it rises from the foot on --dur-pane. It opens on the smallest range that holds the grid's history, fitted to it: a young grid's marks spread across the bar, the unknown before keeping began at most 12 %. The transport (play, 1× 2× 4× where 1× plays the range in a minute, the moment in words in tabular figures, Back to now, the range: Hour, Day, Week, All, close), then six lanes, named: People in their colours, Agents in violet, Behind the scenes hollow violet under them, Changes as ink ticks (removals dim), Chat, Voice and video as round and square marks; a lane with nothing in range folds to a line; the changes' density is the track's texture; before keeping began is hatched behind a dashed edge that says History begins. One pulse playhead through all lanes; hover a mark for who, what and when; press it to go there and frame what it names. The moment sits in a 300 px column at the right (the nearest line marked in the pulse tint, what is withheld its own quiet line, notes play in place); under 900 px it and the lane names fold away and the nearest line rides the transport. While the playhead is off now every section draws its cards as they were, for you only, with a glass banner under the top bar and Back to now (Esc); keys that write stand down. A section's clock (beside its name, always there, and among its tools with the council) opens a slim bar along its foot over its body: its own range and playhead, two condensed rows; scrubbing it takes only that section back (a 2 px pulse ring) and, with the band open, detaches it: its playhead shows on the band as a named marker and Follow the grid joins them again.">
        <TimelineDemo />
        <DelightTimelineDemo />
      </Section>

      <Section title="Server switch" note="2026-12-23, Josh: “too much information, and not enough detail, icons and diagrams … no indication of the grids on the server or where it is.” The pill names the server in use, with its icon and a dot for whether it answers. Pressed, the servers as a map: a line leaves this computer and passes your network, Tailscale and the internet, each server hangs off it at its own stop, and the way to the one in use is lit. A row says whether it answers and how many grids you have there; Use (or Start) is one press. A server's own page is one step behind: the way to it drawn, its grids by name, then sharing, how it runs, and the address and facts, folded. A server tells its grids only to someone signed in there, so before that it says to sign in. Signed in, it opens in the side menu above Settings, on the menu's paper; before that, on glass in the corner.">
        <ServerSwitchDemo />
      </Section>

      <Section title="flowform-server: the server switch, gates and To be implemented" note="M1 (2026-12-03): the app talks only to flowform-server, from Rust. The switch lists its targets, Production and Local (a flowform-server on this computer, for development), or another address; picking one reloads, since the session is per server. Signed in, it shows who (from /auth/me) and Sign out. Update required (426) and maintenance (503) take the whole window until they lift; maintenance checks again every 30 seconds. A surface with no flowform-server backend yet is never removed: it is drawn grayed out (grayscale, a dashed edge, dim ink) with the label To be implemented, as a place, a pane or a single control.">
        <BackendDemo />
      </Section>

      <Section title="Error card" note="Wherever the app reports an error: a small card with the system's code as a chip when the text carries one (EACCES, an exit), the one line that says why, Copy (the whole text), and a cross that puts it away until the error is raised again. More than one line stays behind Details. Where the app knows a way out, it says so and shows the command; the app never runs it. An error that is part of a record (a line in a session's transcript) has no cross. Shown at 260 and 400 px.">
        <ErrorCardDemo />
      </Section>

      <Section title="Signing in an app" note="The desktop app (or a page on another site's server) signs in through Google in the system browser, like a device sign-in. While it waits it shows a code of eight, grouped in fours, from letters and digits that can't be mixed up (no 0/O, 1/I/L, 5/S, 2/Z), in code type, under the waiting line. After Google the browser lands on Foundation's own page (server-rendered, no script, never framed) that says, in plain words, an app on a computer is asking to sign in as this person, shows the same code large, and asks: This is me, sign that app in, or Not me. The app gets its session only after This is me, once; Not me ends it; the whole sign-in is over in five minutes.">
        <div className="signin-demo">
          <div className="login-waiting" role="status">
            <span className="f-dot is-live" />
            <span>Finish signing in with Google in your browser.</span>
            <button type="button" className="f-pill login-cancel">
              Cancel
            </button>
          </div>
          <SignInCode code="HM7Q-4KXT" />
        </div>
      </Section>

      <Section title="Which browser profile" note="2026-12-28, Josh: “ask if possible which chrome client the user wants to login with.” In the desktop app the sign-in lists the profiles the browsers on this computer keep, each with the account it is signed in to; one press opens Google in that one. The one used last time is first, four show, the rest are one press away. The list is read on this computer and stays in the window. A web page can't see profiles, so there Use another Chrome profile makes a link to paste in the other one. These people are made up.">
        <div className="signin-demo" data-design-profiles>
          <BrowserChoice profiles={DEMO_PROFILES} last="chrome/Profile 2" onPick={() => {}} />
        </div>
      </Section>

      <Section title="Loading" note="2026-12-31, Josh: “a procedural dot grid that is forming … that links to the dot grid we have in foundation, have it form ripples and shapes.” The grid's own dots come up from the middle, and each ripple that crosses them leaves another shape standing: a section, a wire between two cards, a chart. The order is read from the words, so a thing always waits under the same dots. Over a grid that is opening they are the paper's own. A press sends a ripple. It comes in after a moment, so a quick load shows nothing, and it never says how far along it is. Small stands in a line, medium in a card, and the page's own is for a grid, and for Foundation itself.">
        <div className="design-loading" data-design-loading>
          <Loading size="small">Opening the note…</Loading>
          <Loading size="small">Opening the replay…</Loading>
          <Loading>Reading bracket.step…</Loading>
          <Loading>Reading the model…</Loading>
          <div className="design-loading-page">
            <Loading size="page">Opening Foundation</Loading>
          </div>
        </div>
      </Section>

      <Section title="Release notes" note="Settings → Updates: docs/blog/<version>.md, newest first. The versions run down a sticky list on the left (the current one raised paper, the one this app is built as tagged in blue); the post reads on the right at 720 px: an eyebrow with the version and date, the title in display 24, the body in mist 14/1.6 with frost headings and bold. Under 720 px the list runs across the top.">
        <div className="design-releases">
          <ReleasesTab posts={DEMO_POSTS} route="" />
        </div>
      </Section>

      <Section title="Release page" note="The Changes tool's first face, and what heads a post in Settings → Updates: a release drawn from its own post. A cover (the mark in pulse, the version in display 300/32, the date, THIS APP on the one running) on a wash of the accent and the agent tint over the panel well; the title in display 20/600; the post's opening paragraph as the description (mist 13/1.55); one bar cut in proportion to the post's parts in the data colours, with the counts (changes · fixes) in dim tabular 11; then each part as a tile on raised paper: its icon on a 14 % wash of its colour, its name 13/600, how many things it lists, and one sentence in mist 12. A tile opens the full notes at its part. On tokens only: white over the room on Today, ink on paper elsewhere.">
        <ReleasePageDemo post={DEMO_POSTS[0]} />
      </Section>

      <Section title="Release history" note="The Changes panel's Releases face (2026-11-27): this app first, then every release Foundation has had (docs/releases.json, from the v* tags; each CI build writes itself on top). The head is raised paper: the mark in pulse, an eyebrow (THIS APP, or THIS APP · FROM THE CHECKOUT), the version in display 300/40 tabular (a checkout adds +n in dim 20), released date and commit in mist 12; then What's new (or a checkout's Not released yet, then what its release changed) as rows of 13/1.4 with each change's kind glyph in dim. The faces' bar carries the version again as a code-face pill at its right, on every face. History: the tally (releases · changes · days since the first) in mist with frost numbers; the rhythm, one bar per day in pulse (a line-coloured stub on days without one); then each day's eyebrow and its releases as rows: a code pill with the version (pulse with on-fill text on the running one), the title 13/500, changes and time in dim 11, NOTES in moss where a person wrote a post. A row opens to its changes, its commit, and the post. The Code face marks the commit each release was cut from with the same pill.">
        <ReleaseHistoryDemo releases={HISTORY} posts={POSTS} />
      </Section>

      <Section title="Section lines" note="2026-12-07, Josh: “a thinner blue line … very light and possibly dashed when showing over a section that is inbetween it, and it should be contiguous”. The line a resize moves is a guide, not an object: one hairline, 1.5 px on the screen at any zoom, from the boundary's first track to its last, over the sections and their cards and under its knob. Solid in the road between sections (--adjust-line, the focus colour at 60 %); across a section that spans it, dashed 4 on 4 off and lighter (--adjust-line-through, 30 %). No ring, no glow, no scaling, and nothing else lights with it. Picked to move with others it is the same hairline in --select with a soft 1.5 px edge. Night: the same line in the room's white.">
        <SectionLinesDemo />
        <NewSectionDemo />
      </Section>

      <Section title="A table, folded" note="A table's bar carries a chevron at its head, after the grip (2026-12-23, the owner: tables can be collapsed). Pressed, the sheet goes: its height and ink ease together over --dur-pane and the card narrows to 464 at most, five cells of the grid. Folded, the bar says the table's name and, at its right in mist 12, its size in words. Folding is the table's own, for everyone; a viewer opens one for themself and nothing is written. What reads it (a chart, a map, a formula) goes on reading. A section's menu folds or opens all of its tables. Reduced motion: at once.">
        <TableFoldDemo />
      </Section>

      <Section title="A drawing, and a long table" note="2026-12-28, Josh: “vector format primitives that we can use to edit the logos and the images with text”. A drawing is a card with no bar and no ground: its shapes, words and pictures are the card. A double press opens it over the grid (vector/VectorEditor.tsx): tools in the bar, layers at the left, what is picked at the right, the sheet between. The picked outline, handles and guides are --select; the drawing's own colours are content, the same day and night. A table past 20 rows shows its first 12 and a foot that says how many there are; pressed, every row is there for everyone, or only for the person looking when they can't write.">
        <DrawingDemo />
      </Section>
      <Section title="Plugins for drawings" note="2026-12-30, Josh: “plugins that you can install into the vector tool on the right side panel, much like figma has a store of plugins”. A plugin is one small script (docs/plugins.md): it says which dials it has, the panel draws them, and it draws shapes. What it made stays a group whose dials can be turned again. A drawing can stand on a bag, a bottle or a tin: drag beside it to turn the thing, drag what is on it to move it. The panel is on tokens; what a plugin draws is content, the same day and night.">
        <PluginsDemo />
      </Section>

      <Section title="A drawing's panel" note="2026-12-30. The panel beside an open drawing (vector/Inspector.tsx), at 260, 400, 560 and its own 284, on one made-up logo: words picked, a ring, two things at once, nothing. Everything here works. Every setting stands in a well: frost at 6 %, no line round it, 32 tall; what is chosen in a well stands up from it on paper. A figure is typed (sums too) or pulled along by its mark, Shift by tens, Alt by tenths. A slider (after Vision's range slider, on our tokens) says its name, a notched scale and its value; the taller notch is where it rests, and a double press goes there. A dial points up when a thing is straight. Held, a control is --color-pulse and the drawing follows; it is written once, on release. Shapes that differ say Mixed.">
        <DrawingPanelDemo />
      </Section>

      <Section title="Paint, and asking for a change" note="2027-01-01, Josh: “some painting features built in … editing via ai”. Two panels of the drawing editor on the same made-up logo. The brush (vector/paint/BrushPanel.tsx): each brush is its own stroke, drawn by the brush itself; the one in hand stands up on paper. A width and how much shows are the brush's own and come back with it. The AI tab (vector/ai/AskPanel.tsx): what an ask is about comes first, then where it may change, then the words; every press that costs says what it costs on itself, and one that is free says free. It is never violet: that is an agent, and this is a person's own press. An area is dashes of paper on a line of --color-pulse, so it reads on any picture. Without a key it says what it needs and who can add it.">
        <PaintDemo />
      </Section>

      <Section title="A card's menu, pinned and minimized" note="Right-click any card: its name, then Frame it, Full screen and Minimize; Pin to the section or Unpin (a table), Let it fill the section or Show as a card (an app), Float or Dock; Inputs and outputs… (the right pane: every port with its type, what is on it now in full, and each card it is wired to); Open as a tab (an app); Copy a link; Remove in the bad colour, last. A viewer gets the ones that change nothing. A table's cells keep their own menu. Pinned, a table leaves the flow and spans its section on the section's own paper: no card under it, its rules only, at the section's exact width; the flow's cards lie over it. A section a person adds starts with one. Minimized, a card is its bar alone (40 tall), always showing, with ▢ to restore.">
        <CardMenuDemo />
      </Section>

      <Section title="Rune renderer" note="A second engine beside the web renderer (Settings → General → Renderer; it's this device's choice, and the web renderer is the default). While Rune draws the board, a quiet glass pill in the bottom bar says so, beside the zoom: a green dot when it's drawing, a breathing blue one while it starts, amber and Rune off when it was asked for and couldn't run (the label says why, and a toast says it once). A press opens the list of where Rune stands. In Settings the two engines are raised cards, the chosen one ringed blue; under them, whether WebGPU and the build are here, then the ledger: each part of the board with one of four words. Never violet: which engine draws is a person's choice.">
        <RuneDesign />
      </Section>

      <Section title="This computer" note="The projects being built on the computer the server runs on, as a grid of their own (Settings → Places → Connect this computer; an admin, in person). A section per git repository, its worktrees folded in, each holding three cards the server keeps: Preview (the newest screenshot a session saw, and the dev server the project declares, its port in the code face with a dot: ok when something answers, ↗ to open it), Progress (the lead session: its title 14/600, where it runs, its plan as a 4 px ok bar with n/m and its steps, done struck, the one under way 600 with a breathing agent-violet box, then its last wrap-up behind a strong hairline; the others as 24 px rows), and Changes (the branch in the code face, ↑↓ against upstream, the changed files with their status letter in warn, ok or bad, the last five commits). Every card wears the local pill: a computer, On this computer, and the watch's dot (ok while it looks, warn when it stopped). The same mark sits beside a section's council chip (Local, or n working here), on the grid's council button, on the grid's tab and its row in the side menu, with the dot at the row's right. Never violet but for a session at work: the computer isn't an agent.">
        <LocalDemo />
      </Section>

      <Section title="Council in dialog" note="A person's one press convenes a council on one ask: the lead frames it and names one proof someone else could run, a challenger (ideally another lab's model) attacks it, the lead answers each objection accepted or rejected, builders build at once, a reviewer runs the proof and may send it back once, the lead consolidates. Role chips are neutral ink with a glyph; violet stays the agents' marks and a turn at work. The bound is said before the press. Rejected objections stay at the end as Still disputed.">
        <CouncilDialogSpecimen />
      </Section>

      <Section title="Panels that adapt" note="Design for the narrowest width first; container queries, never the window. Check 260, 400 and 560 px.">
        <div className="adapt-row">
          {[260, 400, 560].map((w) => (
            <div key={w} className="adapt-panel" style={{ width: w }}>
              <div className="adapt-head">
                <span className="f-dot is-ok" /> FactoryForm <span className="adapt-deco">· live</span>
              </div>
              <div className="adapt-metrics">
                <div>
                  <b>$412k</b>
                  <span>on hand</span>
                </div>
                <div>
                  <b>3</b>
                  <span>below reorder</span>
                </div>
                <div className="adapt-secondary">
                  <b>12</b>
                  <span>open POs</span>
                </div>
              </div>
              <div className="adapt-w">{w}px</div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="On a phone" note="2026-12-07, Josh: “usable, with appropriate size buttons, interactions and visibility … avoid any overlapping”. The same shell at three sizes of floor (state/ui.ts floorSize): compact under 600 px, medium 600 to 899 under a finger, wide otherwise. Off wide, a pane is a sheet over the paper, one at a time, and the top bar is Today, the bell, the menu, the tabs and More. Under a finger every press is --touch-min (44 px) on each side with --touch-gap (8 px) between presses in a bar; the drawing keeps its size. Rules: shell/phone.css.">
        <div data-design-phone style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "var(--space-6)" }}>
          <div>
            <div style={{ display: "flex", gap: "var(--touch-gap)" }}>
              {[0, 1, 2].map((k) => (
                <span key={k} style={{ width: "var(--touch-min)", height: "var(--touch-min)", display: "grid", placeItems: "center", outline: "1px dashed var(--color-line-strong)", borderRadius: "var(--radius-paper)" }}>
                  <span className={`top-btn${k === 1 ? " is-on" : ""}`} style={{ minWidth: 0, minHeight: 0, width: 30, height: 30 }} aria-hidden>
                    <InfoGlyph />
                  </span>
                </span>
              ))}
            </div>
            <p style={{ marginTop: "var(--space-3)", color: "var(--color-mist)", font: "400 var(--text-12) / 1.4 var(--font-sans)" }}>--touch-min 44 · --touch-gap 8: the press (dashed) around a 30 px drawing</p>
          </div>
          <div>
            <div style={{ position: "relative", width: 240, height: 120, background: "var(--color-void)", boxShadow: "0 0 0 1px var(--color-line)", borderRadius: "var(--radius-card)", overflow: "hidden" }}>
              <span style={{ position: "absolute", inset: 0, background: "var(--scrim)" }} />
              <span style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: 150, background: "var(--color-void)", boxShadow: "var(--shadow-pane)", borderRight: "1px solid var(--color-line)" }} />
            </div>
            <p style={{ marginTop: "var(--space-3)", color: "var(--color-mist)", font: "400 var(--text-12) / 1.4 var(--font-sans)" }}>--scrim behind a sheet (medium); compact, the sheet is the whole width</p>
          </div>
        </div>
      </Section>
    </>
  );
}

/** a running machine in use (2026-11-15): where the keys go, the desktop, an agent driving it, and its pipes (640, 560, 400 as a viewer) */
function MachineUseDemo() {
  const now = Date.now();
  const head = (view: "terminal" | "desktop") => (
    <div className="machine-head">
      <span className="machine-state is-ok">
        <span className="f-dot is-ok is-live" />
        Running
      </span>
      <span className="machine-engine">Kiri 0.1.18</span>
      <code className="machine-image">ubuntu:24.04</code>
      <ViewSwitch view={view} />
    </div>
  );
  const foot = (
    <div className="machine-controls">
      <span className="f-pill">Stop</span>
      <span className="f-pill">Restart</span>
      <span className="machine-name">build-box</span>
      <span className="f-pill machine-remove">Remove</span>
    </div>
  );
  const acts = [
    { by: "Kestrel", for: "Ada", did: "looked at the screen", at: now - 14_000 },
    { by: "Kestrel", for: "Ada", did: "double-clicked (69, 180)", at: now - 9_000 },
    { by: "Kestrel", for: "Ada", did: "pressed ctrl+l", at: now - 5_000 },
    { by: "Kestrel", for: "Ada", did: "typed “/foundation”", at: now - 2_000 },
  ];
  const io = { inPreview: "hello from a note", inBytes: 18, inAt: now - 42_000, outPreview: "HELLO FROM A NOTE", outBytes: 18, outAt: now - 8_000 };
  return (
    <>
      <div className="adapt-row">
        <div className="frame-card live-specimen" style={{ width: 640, height: 400 }}>
          <div className="machine-body is-running">
            {head("terminal")}
            <div className="machine-term-wrap has-keys">
              <pre className="machine-term machine-term-specimen">
                <span className="t-ok">build-box</span>:<span className="t-pulse">~</span># tr a-z A-Z &lt;/foundation/in &gt;/foundation/out{"\n"}
                <span className="t-ok">build-box</span>:<span className="t-pulse">~</span># <span className="t-cursor"> </span>
              </pre>
              <KeysLine />
            </div>
            <MachineTools view="terminal" canType canCopy flash={{ text: "Copied 3 lines", tone: "ok" }} onCopy={() => {}} onCopyAll={() => {}} onPaste={() => {}} onPopOut={() => {}} />
            <IoLines
              ins={[{ link: "l1", name: "Note “Input”" }]}
              outs={[
                { link: "l2", name: "Note “Result”" },
                { link: "l3", name: "Chart · data" },
              ]}
              io={io}
              now={now}
              viewer={false}
              inChoices={[{ value: "a|text", label: "Note “Spec”" }]}
              outChoices={[{ value: "b|rows", label: "Table “Parts”" }]}
            />
            {foot}
          </div>
        </div>
        <div className="frame-card live-specimen" style={{ width: 400, height: 400 }}>
          <div className="machine-body is-running">
            {head("terminal")}
            <div className="machine-term-wrap">
              <pre className="machine-term machine-term-specimen">
                <span className="t-ok">build-box</span>:<span className="t-pulse">~</span># <span className="t-cursor"> </span>
              </pre>
              <div className="machine-watching">View only: you're watching</div>
            </div>
            <IoLines ins={[]} outs={[]} now={now} viewer />
          </div>
        </div>
      </div>
      {/* a hosted app's machine (hosted/<name>, MachineHosted.tsx): before Start, and serving with a list out and one in */}
      <div className="adapt-row">
        <div className="frame-card live-specimen" style={{ width: 400, height: 360 }}>
          <div className="machine-body is-absent">
            {/* before Start: the hero, then what it will take and give, each list beside its bay (2026-12-13) */}
            <div className="machine-hosted-before">
              <HostedStart m={{ image: "node:22-bookworm" }} h={{ app: "creation", title: "Creation", port: 1420, state: "ready" }} engine="Kiri" viewer={false} />
              <HostedLines
                h={{ app: "creation", title: "Creation", port: 1420, state: "ready" }}
                lists={{ out: HOSTED_SPECIMEN[0].out, in: HOSTED_SPECIMEN[0].in }}
                now={now}
                viewer
                pulled={() => []}
                wiredIn={() => []}
                tables={[]}
                page={{ name: "Creation" }}
              />
            </div>
          </div>
        </div>
        <div className="frame-card live-specimen" style={{ width: 640, height: 360 }}>
          <div className="machine-body is-running">
            {head("terminal")}
            <HostedLines
              h={{ app: "creation", title: "Creation", port: 1420, state: "serving", sent: { list: "recipes", rows: 3, at: now - 40_000, ok: true, said: "1 recipe values" } }}
              lists={{ out: HOSTED_SPECIMEN[0].out, in: HOSTED_SPECIMEN[0].in }}
              now={now}
              viewer={false}
              pulled={(n) => (n === "recipes" ? [{ link: "l1", name: "Recipes · from Creation" }] : [])}
              wiredIn={(n) => (n === "recipes" ? [{ link: "l2", name: "Recipes · from Creation" }] : [])}
              tables={[{ id: "t1", name: "Recipes · from Creation" }]}
              page={{ name: "Creation", link: "l3", address: "http://127.0.0.1:41944" }}
            />
          </div>
        </div>
      </div>
      <div className="adapt-row">
        <div className="frame-card live-specimen" style={{ width: 560, height: 360 }}>
          <div className="machine-body is-running">
            {head("desktop")}
            <AgentUseLine acts={acts} viewer={false} now={now} watching />
            {/* the ring goes round the machine's screen (1280×800), letterboxed in its well: never the card, never the section */}
            <div className="machine-desk has-keys">
              <span className="machine-desk-ring is-screen" style={{ ["--screen-ar" as string]: "1.6" }} />
            </div>
            <MachineTools view="desktop" canType canCopy flash={{ text: "Copied 42 characters from the machine", tone: "ok" }} onCopy={() => {}} onPaste={() => {}} onPopOut={() => {}}>
              <AgentsMayLine may={{ by: "Ada", at: now - 3 * 60_000 }} viewer={false} now={now} />
              <KeysLine what="this desktop" inline />
            </MachineTools>
          </div>
        </div>
        <div className="frame-card live-specimen" style={{ width: 560, height: 360 }}>
          <div className="machine-body is-running">
            {head("terminal")}
            <AgentUseLine acts={[]} asked={{ by: "Wren", for: "Kai", at: now - 6_000 }} viewer={false} now={now} />
            <div className="machine-term-wrap">
              <pre className="machine-term machine-term-specimen">
                <span className="t-ok">build-box</span>:<span className="t-pulse">~</span># <span className="t-cursor"> </span>
              </pre>
            </div>
            <AgentsMayLine viewer={false} now={now} />
          </div>
        </div>
      </div>
      <div className="adapt-row">
        <div className="frame-card live-specimen" style={{ width: 400, height: 400 }}>
          <div className="machine-body is-running">
            {head("desktop")}
            <DesktopWell state="none" name="build-box" viewer={false} />
          </div>
        </div>
        <div className="frame-card live-specimen" style={{ width: 400, height: 400 }}>
          <div className="machine-body is-running">
            {head("desktop")}
            <DesktopWell state="installing" detail="Setting up xfwm4 (142 of 245)" name="build-box" viewer={false} />
          </div>
        </div>
        <div className="frame-card live-specimen" style={{ width: 400, height: 400 }}>
          <div className="machine-body is-running">
            {head("desktop")}
            <DesktopWell state="error" detail="No recipe: Fedora Linux 42 (Container Image) has neither apt nor apk, and Foundation's desktop installs only on Ubuntu, Debian and Alpine machines. Nothing was changed." name="build-box" viewer={false} />
          </div>
        </div>
        <div className="frame-card live-specimen" style={{ width: 260, height: 420 }}>
          <div className="machine-body is-running">
            {head("desktop")}
            <DesktopWell state="none" name="build-box" viewer />
          </div>
        </div>
      </div>
      {/* when it can't work, the card says exactly why (2026-11-17): an install gone quiet (with Stop), no network, a server older than the app */}
      <div className="adapt-row">
        <div className="frame-card live-specimen" style={{ width: 400, height: 400 }}>
          <div className="machine-body is-running">
            {head("desktop")}
            <DesktopWell state="installing" detail="Downloading xfce4-session (247 packages) · no word from the package manager for 3 min" name="build-box" viewer={false} />
          </div>
        </div>
        <div className="frame-card live-specimen" style={{ width: 400, height: 400 }}>
          <div className="machine-body is-running">
            {head("desktop")}
            <DesktopWell state="error" detail="The machine couldn't reach its package servers, so the desktop wasn't installed (Temporary failure resolving 'archive.ubuntu.com'). Check the machine's network from its terminal (apt-get update), then try again." name="build-box" viewer={false} />
          </div>
        </div>
        <div className="frame-card live-specimen" style={{ width: 400, height: 400 }}>
          <div className="machine-body is-running">
            {head("desktop")}
            <DesktopWell state="error" detail="The Foundation server at localhost:4410 is older than this app and can't add a desktop yet. Restart it (Restart, here or in the server pill at the foot of the side menu; or stop and start it where it runs), then try again. Nothing was changed in the machine." name="build-box" viewer={false} onRestart={() => {}} />
          </div>
        </div>
      </div>
    </>
  );
}

/**
 * An agent's ask to use a saved app's tool, over the app's page (ADR-001 G3): first use and a changed
 * tool waiting, then allowed and declined (560, 400 as a viewer, 260). Allow calls nothing; the agent calls again.
 */
function AppToolAsksDemo() {
  const now = Date.now();
  const tool = (change: "first" | "changed", args: string) => ({ appId: "app_demo", app: "Vision", address: "http://localhost:5174/mcp", description: "Make a part from a sketch: extrudes the closed profile by the given depth.", args, change, defHash: "demo" });
  const first: MachineAsk = { id: "ask_app1", command: "make_part", by: "Kestrel", for: "Ada", state: "waiting", at: now - 8_000, tool: tool("first", '{\n "sketch": "rim-profile-v3",\n "depth_mm": 12,\n "material": "6061-T6"\n}') };
  const changed: MachineAsk = { id: "ask_app2", command: "export_step", by: "Wren", for: "Kai", state: "waiting", at: now - 3_000, tool: tool("changed", '{\n "part": "rim"\n}') };
  const done: MachineAsk[] = [
    { id: "ask_app0", command: "list_parts", by: "Kestrel", for: "Ada", state: "allowed", at: now - 90_000, decidedBy: "Ada", endedAt: now - 80_000, tool: tool("first", "{}") },
    { id: "ask_app3", command: "delete_part", by: "Kestrel", for: "Ada", state: "declined", at: now - 60_000, decidedBy: "Kai", endedAt: now - 50_000, tool: tool("first", '{\n "part": "rim"\n}') },
  ];
  const card = (width: number, height: number, asks: MachineAsk[], viewer = false) => (
    <div className="frame-card live-specimen" style={{ width, height, position: "relative" }}>
      <div className="live-frame">
        <div className="frame-poster">
          <div className="frame-poster-name">Vision</div>
          <div className="frame-poster-domain">localhost:5174</div>
        </div>
        <div className="app-asks">
          <MachineAskList asks={asks} viewer={viewer} now={now} />
        </div>
      </div>
    </div>
  );
  return (
    <div className="adapt-row">
      {card(560, 420, [...done, first])}
      {card(400, 360, [changed], true)}
      {card(260, 360, [first])}
    </div>
  );
}

/** what a grid's agents may send outside (EgressSettings): an editor's pane at 272, a viewer's, and the narrowest pane (220) */
function EgressDemo() {
  const kinds = (service: string, on: Record<string, string | undefined>) => {
    const words: Record<string, Record<string, string>> = {
      Slack: { query: "Search words, to find messages and pictures in Slack", read: "Which channel or file to read, to read its messages or copy a picture in", message: "A message an agent writes, sent to a teammate as a direct message" },
      GitHub: { query: "Search words, to find the company's repositories", read: "Which repository to read, to read its README and recent commits" },
    };
    return Object.entries(words[service]).map(([kind, sends]) => ({ kind, sends, allowed: Boolean(on[kind]), ...(on[kind] ? { allowedBy: on[kind] } : {}) }));
  };
  const services = (on: Record<string, Record<string, string | undefined>>): EgressState["services"] =>
    ["Slack", "GitHub"].map((service) => ({ service, provenance: "external", badge: `External service · ${service}`, configured: true, kinds: kinds(service, on[service] ?? {}) }));
  const editor: EgressState = { services: services({ Slack: { query: "Ada", read: "Ada" } }), canChange: true, who: "Anyone who can edit this grid can change these." };
  const viewer: EgressState = { services: services({ Slack: { query: "Ada" } }), canChange: false, who: "Anyone who can edit this grid can change these." };
  const narrow: EgressState = { services: services({}), canChange: true, who: "This grid's owner or an admin can change these." };
  const [live, setLive] = useState(editor);
  const pane = (width: number, state: EgressState, onToggle?: (s: string, k: string, on: boolean) => void) => (
    <div className="side-pane space-info" style={{ width, border: "1px solid var(--color-line)", borderRadius: "var(--radius-pane)", background: "var(--color-void)" }}>
      <div className="pane-scroll">
        <EgressView state={state} onToggle={onToggle} />
      </div>
    </div>
  );
  const flip = (s: string, k: string, on: boolean) =>
    setLive((cur) => ({ ...cur, services: cur.services.map((x) => (x.service !== s ? x : { ...x, kinds: x.kinds.map((y) => (y.kind !== k ? y : { ...y, allowed: on, allowedBy: on ? "you" : undefined })) })) }));
  return (
    <div className="adapt-row">
      {pane(272, live, flip)}
      {pane(272, viewer)}
      {pane(220, narrow, () => {})}
    </div>
  );
}

/** the crew, laid out still: cursors on a card, the guide pill, the sheet listening and typing */
/** an agent's command on a running machine's card: waiting for a person, then what became of it (560, 400 as a viewer, 260) */
function MachineAsksDemo() {
  const now = Date.now();
  const waiting: MachineAsk = { id: "ask_demo1", command: "apt-get install -y python3-pip && pip install trimesh", why: "to read the STEP export and list its parts", by: "Kestrel", for: "Ada", state: "waiting", at: now - 20_000, expiresAt: now + 100_000 };
  const answered: MachineAsk[] = [
    { id: "ask_demo0", command: "uname -sm", by: "Kestrel", for: "Ada", state: "done", at: now - 90_000, decidedBy: "Ada", exitCode: 0, endedAt: now - 80_000 },
    { id: "ask_demo2", command: "rm -rf /srv/cache", by: "Kestrel", for: "Ada", state: "declined", at: now - 60_000, decidedBy: "Kai", endedAt: now - 50_000 },
  ];
  const card = (width: number, height: number, asks: MachineAsk[], viewer = false) => (
    <div className="frame-card live-specimen" style={{ width, height }}>
      <div className="machine-body is-running">
        <div className="machine-head">
          <span className="machine-state is-ok">
            <span className="f-dot is-ok is-live" />
            Running
          </span>
          <span className="machine-engine">Kiri 0.9.0</span>
          <code className="machine-image">ubuntu:24.04</code>
        </div>
        <MachineAskList asks={asks} viewer={viewer} now={now} />
        <div className="machine-term-wrap">
          <pre className="machine-term machine-term-specimen">
            <span className="t-ok">build-box</span>:<span className="t-pulse">~</span># ls /srv{"\n"}cache exports{"\n"}
            <span className="t-cursor"> </span>
          </pre>
        </div>
      </div>
    </div>
  );
  return (
    <div className="adapt-row">
      {card(560, 400, [...answered, waiting])}
      {card(400, 360, [{ id: "ask_demo4", command: "python3 -m pip list", by: "Wren", for: "Kai", state: "running", at: now - 4_000, decidedBy: "Kai" }, waiting], true)}
      {card(260, 300, [waiting])}
    </div>
  );
}

/** a section at rest and at work, and its agents panel: empty, and with a team and what it made */
function SectionAgentsDemo() {
  const face = (id: string, hue: number, doing: string, extra: Partial<CrewFace> = {}): AgentRowData => ({ id, name: id, hue, status: "working", doing, askerName: "Ada Okafor", task: "", mine: true, ...extra });
  const wren = { ...face("Wren", 0, "writing the parts table"), task: "Build the parts table from the STEP export" };
  const tern = { ...face("Tern", 1, "reading the STEP export", { lead: "Wren", leadName: "Wren" }), task: "Read the STEP header and list its parts" };
  const team = { id: "Wren", members: [wren, tern], together: true };
  const now = Date.now();
  const header = (name: string, working: number, on = false) => (
    <div className="section-card oncall-static oncall-section" style={{ width: 340, height: 64 }}>
      <div className="section-header" style={{ height: 42 }}>
        <span className="section-name">{name}</span>
        <span className="section-coords">A1</span>
        <span className="section-rest">
          <SectionAgentsChipView working={working} on={on} sectionName={name} />
          <button type="button" className="sec-rest-open" aria-label="Open as its own grid">
            ⤢
          </button>
        </span>
      </div>
    </div>
  );
  return (
    <div className="sec-crew-demo sec-agents-demo">
      <div className="oncall-row">
        <div className="oncall-cell">
          {header("Suppliers", 0)}
          <div className="effect-label">At rest: agents can build here</div>
        </div>
        <div className="oncall-cell">
          {header("Parts", 2)}
          <div className="effect-label">Two at work</div>
        </div>
        <div className="oncall-cell">
          {header("Parts", 0, true)}
          <div className="effect-label">Its panel is open</div>
        </div>
      </div>
      <div className="adapt-row">
        <div className="sa-panel sa-specimen" style={{ width: 340 }}>
          <header className="sa-head">
            <span className="sa-title">
              <span className="sa-spark">✦</span>Agents in <b>Suppliers</b>
            </span>
            <button className="crew-row-btn">Keep here</button>
            <button className="crew-row-btn">All agents</button>
            <button className="sa-close">✕</button>
          </header>
          <SectionAgentsView sectionName="Suppliers" teams={null} recent={[]} canAsk />
        </div>
        <div className="sa-panel sa-specimen" style={{ width: 340 }}>
          <header className="sa-head">
            <span className="sa-title">
              <span className="sa-spark">✦</span>Agents in <b>Parts</b>
            </span>
            <button className="crew-row-btn">Keep here</button>
            <button className="crew-row-btn">All agents</button>
            <button className="sa-close">✕</button>
          </header>
          <SectionAgentsView
            sectionName="Parts"
            canAsk
            now={now}
            recent={[
              { at: now - 20_000, who: "Wren", text: "made table “Parts”" },
              { at: now - 240_000, who: "Lark", text: "wrote “Suppliers to call”", for: "Ada Okafor" },
            ]}
            teams={
              <div className="sa-teams">
                <ul className="agents-team is-together" style={{ ["--crew" as string]: "var(--color-crew-0)" }}>
                  <li className="agents-team-label">
                    Working together <span>· one ask, for Ada</span>
                  </li>
                  {team.members.map((m) => (
                    <AgentRow key={m.id} row={m} team={team} acts={<><button className="crew-row-btn">Follow</button>{!m.lead && <><button className="crew-row-btn">Open</button><button className="crew-row-btn is-stop">Stop</button></>}</>} />
                  ))}
                </ul>
              </div>
            }
          />
        </div>
        <div className="sa-panel sa-specimen" style={{ width: 300 }}>
          <header className="sa-head">
            <span className="sa-title">
              <span className="sa-spark">✦</span>Agents in <b>Review</b>
            </span>
            <button className="sa-close">✕</button>
          </header>
          <SectionAgentsView sectionName="Review" teams={null} recent={[]} canAsk={false} />
        </div>
      </div>
    </div>
  );
}

/** an agent's note pointing at a picture and a page elsewhere: the placeholder, and the link's real host */
function ElsewhereDemo() {
  const html = renderMarkdown(
    "## Shroud supplier\n\nThe quote is in [the supplier's portal](https://portal.example-supplier.com/q/4471), and the drawing they sent:\n\n![rev C drawing](https://cdn.example-supplier.com/rev-c.png)\n\nThe model is in [github.com/form/shroud](https://github.com/form/shroud).",
  );
  return (
    <div className="frame-card oncall-static" style={{ position: "relative", width: 400 }}>
      <div className="note-inner">
        <div className="note-rendered" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  );
}

/**
 * The note (one kind since 2026-11-24): at rest, while it's written in (the toolbar's marks on, the two As
 * of its text size), turned to its markdown (the bar's Markdown button on), and set large with its paper
 * taken away (the bar's Background button on). Its emoji (2026-12-04) are the characters themselves, at the size of
 * the line they're in; the bar's Emoji button picks one, and `:name:` types one.
 */
/** the marks a note gained with the style picker, as the specimen shows them */
const NOTE_MARKS_MD = "A ==highlight==, `inline code` and a checklist:\n\n- [ ] print the shroud\n- [x] order filament";

function NoteDemo() {
  const md = "# Launch plan 🚀\n\nShip the **desktop app** this week 🎉, _signed_ and <u>notarised</u>.\n\n- Sign the build ✅\n- ~~Email the list~~ post in #launch\n- Tokyo 🇯🇵 signs off\n\n> Nothing ships on a Friday.";
  const html = renderMarkdown(md);
  const box = (writing: boolean) => (
    // writing (2026-11-25): the toolbar hangs under the card's foot, outside it, so the words keep their place
    <div className="frame-card note-card oncall-static" style={{ position: "relative", width: 400, height: 300, marginBottom: writing ? "calc(var(--space-7) + var(--space-3))" : undefined }}>
      <div className="note-inner" style={{ height: 300 }}>
        <div className={`note-rendered rich-text${writing ? " is-writing" : ""}`} dangerouslySetInnerHTML={{ __html: html }} />
      </div>
      {writing && (
        <div className="rich-bar-slot is-under">
          <RichToolbar marks={{ bold: true, italic: false, underline: false, strike: false, ul: false, ol: false, quote: false, style: "p" }} size="m" onEmoji={() => {}} onImage={() => {}} />
        </div>
      )}
    </div>
  );
  /** The same selected note in Markdown and with a transparent background. */
  const barred = (on: "markdown" | "bare", body: React.ReactNode, size = "m") => (
    <div className="frame-anchor chrome-bar bar-rise oncall-static" style={{ width: 400, marginBlock: "var(--space-7)" }}>
      <div className={`frame-card note-card ctx-active${on === "bare" ? " is-bare" : ""}`}>
        <CardBar title="Launch plan" />
        <CardPill full={<CardButton label="Full screen"><ExpandGlyph /></CardButton>}>
          {on !== "markdown" && <CardButton label="Formatting"><FormatGlyph open={false} /></CardButton>}
          <CardMore />
        </CardPill>
        <div className="frame-body note-body">
          <div className="note-inner card-fill" style={{ ["--h" as string]: "300px" }} data-size={size}>
            {body}
          </div>
        </div>
      </div>
    </div>
  );
  return (
    <div className="adapt-row note-demo">
      <div className="oncall-cell">
        {box(false)}
        <div className="effect-label">Select the note: its formatting tools are out. Press Aa to fold them.</div>
      </div>
      <div className="oncall-cell">
        <div className="rich-kinds is-specimen" role="menu" aria-label="Text style">
          <BlockKindRows current="h2" at={6} />
        </div>
        <div className="note-rendered rich-text" style={{ marginTop: "var(--space-4)", width: 232 }} dangerouslySetInnerHTML={{ __html: renderNote(NOTE_MARKS_MD) }} />
        <div className="effect-label">
          The style picker (2026-12-06, plan note-format-menu): every block a note keeps, each beside its mark and written in its own look, with
          a line on what it's for. The caret is in a heading; the pointer is on Checklist. It hangs on the page, under the bar or over it when the
          floor's tools are in the way. Highlight is <code>==words==</code>, inline code <code>`words`</code>, a picture an archived upload kept
          as <code>![name](/files/…)</code>
        </div>
      </div>
      <div className="oncall-cell">
        {barred("markdown", <div className="note-cm"><div className="note-cm-waiting">{md}</div></div>)}
        <div className="effect-label">Markdown on: the same text, as its markdown</div>
      </div>
      <div className="oncall-cell">
        {barred("bare", <div className="note-rendered rich-text" dangerouslySetInnerHTML={{ __html: renderMarkdown("# Launch week\n\nEverything for **0.4** lives here.") }} />, "xl")}
        <div className="effect-label">With the background off, large text sits directly on the section.</div>
      </div>
    </div>
  );
}

/** a note page's blocks at rest, the slash menu, the handle, and a card showing a page (docs/notes.md) */
function NotePagesDemo() {
  const md = [
    "## Rotor plan",
    "",
    "- [x] Balance the rotor",
    "- [ ] Ask Acme for a quote",
    "  - [ ] Check the lead time",
    "",
    "> [!TIP] Spin it up slowly the first time.",
    "",
    "> [!WARNING] Hot when it runs.",
    "",
    "<details open>",
    "<summary>Specs</summary>",
    "",
    "- 12 V, 3 A",
    "- 1,200 rpm",
    "",
    "</details>",
    "",
    "<details>",
    "<summary>Folded: the test log</summary>",
    "",
    "Nothing here yet.",
    "",
    "</details>",
    "",
    "[Supplier calls](note:supplier-calls)",
    "",
    "https://example.com/datasheets/rotor-r3",
    "",
    "```ts",
    "const rpm = 1200;",
    "```",
  ].join("\n");
  const html = renderNote(md).replace(/>\n</g, "><");
  const found = rankBlocks("");
  return (
    <div className="adapt-row note-pages-demo">
      <div className="oncall-cell">
        <div className="frame-card oncall-static" style={{ position: "relative", width: 440 }}>
          <div className="note-inner">
            <div className="note-rendered rich-text" dangerouslySetInnerHTML={{ __html: html }} />
            <span className="note-block-handle" style={{ top: 14, left: 0, position: "absolute" }} aria-hidden>
              <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor">
                <circle cx="3" cy="3" r="1.1" />
                <circle cx="7" cy="3" r="1.1" />
                <circle cx="3" cy="7" r="1.1" />
                <circle cx="7" cy="7" r="1.1" />
                <circle cx="3" cy="11" r="1.1" />
                <circle cx="7" cy="11" r="1.1" />
              </svg>
            </span>
          </div>
        </div>
        <div className="effect-label">The blocks at rest: to-dos (one ticked, one a level in), a tip and a warning, a toggle open and one folded, a page inside, a link card, code with its language; the handle beside the heading</div>
      </div>
      <div className="oncall-cell">
        <div className="note-slash" style={{ position: "relative", zIndex: "var(--z-base)" }} role="listbox" aria-label="Turn into (example)">
          {found.slice(0, 8).map((b, i) => (
            <div key={b.id} className={"note-slash-item" + (i === 1 ? " is-picked" : "")}>
              <span className="note-slash-glyph" data-block={b.id} aria-hidden />
              <span className="note-slash-words">
                <span className="note-slash-name">{b.name}</span>
                <span className="note-slash-hint">{b.hint}</span>
              </span>
              {b.md && <kbd className="note-slash-md">{b.md}</kbd>}
            </div>
          ))}
        </div>
        <div className="effect-label">The slash menu: every block, its markdown shortcut beside it; the picked one is the pulse tint</div>
      </div>
      <div className="oncall-cell">
        <div className="frame-card note-card is-page oncall-static" style={{ position: "relative", width: 360 }}>
          <CardBar title="Rotor plan" grip={false} />
          <CardPill full={<CardButton label="Full screen"><ExpandGlyph /></CardButton>}>
            <CardButton label="Formatting"><FormatGlyph open={false} /></CardButton>
            <CardMore />
          </CardPill>
          <div className="note-inner" style={{ height: 160 }}>
            <div className="note-rendered rich-text" dangerouslySetInnerHTML={{ __html: renderNote("- [x] Balance the rotor\n- [ ] Ask Acme for a quote\n\n> [!NOTE] The same note as the page: edit it here or there.").replace(/>\n</g, "><") }} />
          </div>
        </div>
        <div className="note-locked" style={{ width: 360 }}>
          A note page you can't open: it's members-only, or it isn't there any more.
        </div>
        <div className="effect-label">On a grid: the page as a card (Open the page in its bar), and what someone sees who can't open it</div>
      </div>
    </div>
  );
}

/** the agent group above a section (one agent, one team, teams side by side, pinned and empty) and the agents pane */
function SectionCrewDemo() {
  const face = (id: string, hue: number, doing: string, extra: Partial<CrewFace> = {}): CrewFace => ({ id, name: id, hue, status: "working", doing, askerName: "Ada Okafor", ...extra });
  const wren = face("Wren", 0, "writing the parts table");
  const tern = face("Tern", 1, "reading the STEP export", { lead: "Wren", leadName: "Wren" });
  const lark = face("Lark", 2, "listing suppliers to call", { lead: "Wren", leadName: "Wren" });
  const basalt = face("Basalt", 3, "checking web-box's port", { askerName: "Kai Ito" });
  const onyx = face("Onyx", 4, "", { status: "done", askerName: "Kai Ito" });
  const specimens: Array<{ label: string; name: string; faces: CrewFace[]; pinned?: boolean }> = [
    { label: "One agent, pointer on the section", name: "Parts", faces: [wren] },
    { label: "A lead and two helpers: one team", name: "Parts", faces: [wren, tern, lark] },
    { label: "Pinned · two asks side by side, one done", name: "Shop floor", faces: [wren, tern, basalt, onyx], pinned: true },
    { label: "Pinned, nobody here", name: "Suppliers", faces: [], pinned: true },
  ];
  const row = (f: CrewFace, task: string, mine = true): AgentRowData => ({ ...f, task, mine });
  const team = (members: AgentRowData[]) => ({ id: members[0].id, members, together: members.length > 1 });
  const places: AgentsPlace[] = [
    { id: "parts", name: "Parts", at: true, teams: [team([row(wren, "Build the parts table from the STEP export"), row(tern, "Read the STEP header and list its parts"), row(lark, "Find a supplier for each part")])] },
    { id: "shop", name: "Shop floor", at: false, teams: [team([row(basalt, "Is web-box serving on port 80?", false)]), team([row(onyx, "Summarise yesterday's huddle", false)])] },
  ];
  const claudeModels = [
    { slug: "claude-opus-5-5", name: "Claude Opus 5.5" },
    { slug: "claude-haiku-4-5", name: "Claude Haiku 4.5" },
  ];
  const t3Running: T3Host = {
    state: "running",
    version: "0.0.44",
    port: 15783,
    since: 0,
    agents: [
      { id: "claudeAgent", driver: "claudeAgent", name: "Claude", enabled: true, installed: true, version: "2.1.319", state: "ready", account: "Claude Team Subscription", models: 12, modelList: claudeModels, where: "cloud" },
      { id: "codex", driver: "codex", name: "Codex", enabled: true, installed: true, version: "0.98.0", state: "sign-in", models: 0, modelList: [], where: "cloud" },
      { id: "kimi-cloud", driver: "claudeAgent", name: "Kimi", enabled: true, installed: true, version: "2.1.319", state: "ready", models: 1, modelList: [{ slug: "kimi-k3", name: "Kimi · kimi-k3" }], model: "kimi-k3", where: "cloud", added: { preset: "kimi", baseUrl: "https://api.moonshot.ai/anthropic" } },
      { id: "deepseek-local", driver: "claudeAgent", name: "DeepSeek (local)", enabled: true, installed: true, version: "2.1.319", state: "ready", models: 1, modelList: [{ slug: "deepseek-r1:14b", name: "DeepSeek · deepseek-r1:14b" }], model: "deepseek-r1:14b", where: "local", added: { preset: "deepseek", baseUrl: "http://127.0.0.1:11434" } },
      { id: "cursor", driver: "cursor", name: "Cursor", enabled: false, installed: false, version: null, state: "off", models: 0, modelList: [], where: "cloud" },
      { id: "grok", driver: "grok", name: "Grok", enabled: false, installed: false, version: null, state: "off", models: 0, modelList: [], where: "cloud" },
    ],
    work: [
      { id: "t1", title: "Build the parts table from the STEP export", project: "Foundation", agent: "claudeAgent", model: "claude-opus-5-5", state: "working", updatedAt: "" },
      { id: "t2", title: "Rim drive: tolerance stack", project: "Fans", agent: "kimi-cloud", model: "kimi-k3", state: "waiting", updatedAt: "" },
    ],
  };
  const t3Presets: Record<string, T3Preset> = {
    kimi: { name: "Kimi", cloud: { baseUrl: "https://api.moonshot.ai/anthropic", model: "kimi-k3" }, local: { baseUrl: "http://127.0.0.1:11434", model: "" } },
    deepseek: { name: "DeepSeek", cloud: { baseUrl: "https://api.deepseek.com/anthropic", model: "deepseek-v4-pro" }, local: { baseUrl: "http://127.0.0.1:11434", model: "" } },
  };
  return (
    <div className="sec-crew-demo">
      <div className="oncall-row">
        {specimens.map((sp) => (
          <div className="oncall-cell" key={sp.label}>
            <div className="section-card oncall-static oncall-section" style={{ width: 300, height: 84 }}>
              <SectionCrewView faces={sp.faces} pinned={!!sp.pinned} shown sectionName={sp.name} />
              <div className="section-header" style={{ height: 42 }}>
                <span className="section-name">{sp.name}</span>
                <span className="section-coords">A1</span>
              </div>
            </div>
            <div className="effect-label">{sp.label}</div>
          </div>
        ))}
      </div>
      <div className="adapt-row">
        <div className="agents-pane-specimen" style={{ width: 360 }}>
          <AgentsPaneBody places={places} count={5} />
        </div>
        <div className="agents-pane-specimen" style={{ width: 300 }}>
          <AgentsPaneBody places={[{ id: "suppliers", name: "Suppliers", at: true, teams: [] }]} count={0} />
        </div>
        <div className="agents-pane-specimen" style={{ width: 300 }}>
          <AgentsPaneBody places={[]} count={0} foot={<T3BlockView host={null} viewer={false} />} />
        </div>
      </div>
      <div className="adapt-row">
        <div className="agents-pane-specimen is-tall" style={{ width: 360 }}>
          <div className="agents-scroll">
            <T3BlockView host={t3Running} viewer={false} admin section={{ id: "parts", name: "Parts" }} askingStart="claudeAgent" />
          </div>
        </div>
        <div className="agents-pane-specimen is-tall" style={{ width: 340 }}>
          <div className="agents-scroll">
            <T3AddForm presets={t3Presets} local={null} start={{ preset: "kimi", where: "cloud" }} />
          </div>
        </div>
        <div className="agents-pane-specimen is-tall" style={{ width: 340 }}>
          <div className="agents-scroll">
            <T3AddForm presets={t3Presets} local={{ baseUrl: "http://127.0.0.1:11434", up: true, models: ["deepseek-r1:14b", "qwen3-coder:30b"] }} start={{ preset: "deepseek", where: "local" }} />
          </div>
        </div>
        <div className="agents-pane-specimen is-short" style={{ width: 300 }}>
          <div className="agents-scroll">
            <T3BlockView host={{ state: "starting", detail: "Starting T3 on port 15783", since: 0, agents: [], work: [] }} viewer={false} />
          </div>
        </div>
        <div className="agents-pane-specimen is-short" style={{ width: 300 }}>
          <div className="agents-scroll">
            <T3BlockView host={{ state: "error", detail: "The T3 program isn't on this computer. Install Vision Code, or set T3_CLI to a t3 program where Foundation's server starts.", since: 0, agents: [], work: [] }} viewer={false} />
          </div>
        </div>
      </div>
    </div>
  );
}

function CrewDemo() {
  const faces = useDemoFaces();
  const cursor = (name: string, hue: number, doing: string, x: number, y: number, extra = "", lead?: string, look: CrewLook | null = null) => (
    <div className={`crew-cursor is-placed${extra}`} style={{ transform: `translate3d(${x}px, ${y}px, 0)`, ["--crew" as string]: `var(--color-crew-${hue})` }}>
      <CrewMark name={name} character={faces[name]} leadName={lead} doing={doing} look={look} />
    </div>
  );
  const row = (name: string, hue: number, doing: string, status = "working", mine = true, extra?: string) => (
    <li className={`crew-row${mine ? " is-mine" : ""} is-${status}`} style={{ ["--crew" as string]: `var(--color-crew-${hue})` }}>
      <span className="crew-row-dot" />
      <span className="crew-row-name">{name}</span>
      <span className="crew-row-doing">
        {doing}
        {extra && <span className="crew-row-for"> · {extra}</span>}
      </span>
      {mine && (
        <span className="crew-row-actions">
          <button className="crew-row-btn">Open</button>
          {status === "working" && <button className="crew-row-btn is-stop">Stop</button>}
        </span>
      )}
    </li>
  );
  return (
    <div className="crew-demo">
      <div className="crew-demo-board">
        <div className="frame-card crew-demo-card" style={{ left: 24, top: 28, width: 300, height: 170 }}>
          <div className="crew-demo-sheet">
            {["Part", "Qty", "Supplier"].map((h) => (
              <b key={h}>{h}</b>
            ))}
            {["Vane, 6061", "12", "Kapaʻa Metals", "Hub bearing", "2", "Pacific Fasteners", "M4 cap screw", "48", "Pacific Fasteners"].map((c, i) => (
              <span key={i}>{c}</span>
            ))}
          </div>
        </div>
        <div className="frame-card crew-demo-card" style={{ left: 360, top: 28, width: 220, height: 120 }}>
          <div className="crew-demo-note">
            <b>Suppliers to call</b>
            <span>Kapaʻa Metals: 3 weeks</span>
          </div>
        </div>
        <div className="crew-layer" style={{ zIndex: "var(--z-overlay)" }}>
          {cursor("Wren", 0, "making table “Parts”", 70, 50)}
          {cursor("Kestrel", 2, "writing “Suppliers to call”", 400, 52, "", "Wren")}
          {cursor("Basalt", 1, "✓ done", 260, 170, " is-done")}
          {cursor("Vega", 4, "the total, 52.62", 232, 118, " is-pointing")}
        </div>
        <div className="effect-label">Cursors at 100 %: Wren aiming at the table it's filling, Kestrel (a helper Wren called in), Basalt done and leaving, Vega pointing at a cell (the laser)</div>
      </div>
      <div className="crew-demo-looks" data-design-looks>
        {(["thinking", "reading", "scanning", "surveying", "writing", "answering", "listening", "elsewhere"] as const).map((look, i) => (
          <div key={look} className="crew-demo-look">
            {cursor(["Wren", "Kestrel", "Basalt", "Vega"][i % 4]!, i % 6, look, 170, 170, "", undefined, look)}
          </div>
        ))}
      </div>
      <div className="effect-label">What a cursor's shape says: thinking, reading a card, scanning a section, surveying the grid, writing, answering, listening in a huddle, and a step that isn't about this grid</div>
      <div className="crew-demo-col">
        <div className="crew-guide crew-follow f-glass" style={{ ["--crew" as string]: "var(--color-crew-1)" }}>
          <span className="crew-guide-dot" />
          <span className="crew-guide-text">
            Following <b>Sirocco</b>
            <span className="crew-guide-note"> · writing “What's here”</span>
          </span>
          <button className="f-pill crew-guide-back">Stop</button>
        </div>
        <div className="crew-guide f-glass" style={{ ["--crew" as string]: "var(--color-crew-0)" }}>
          <span className="crew-guide-dot" />
          <span className="crew-guide-text">
            <b>Wren</b> brought you to <b>Supply chain</b>
            <span className="crew-guide-note"> · the parts table is ready</span>
          </span>
          <button className="f-pill crew-guide-back">← Back</button>
        </div>
        <div className="crew-guide f-glass" style={{ ["--crew" as string]: "var(--color-crew-2)" }}>
          <span className="crew-guide-dot" />
          <span className="crew-guide-text">
            <b>Kestrel</b> wants to show you <b>Suppliers</b>
          </span>
          <button className="f-pill is-agent">Go</button>
          <button className="crew-guide-x">✕</button>
        </div>
        <div className="effect-label">Brought (Back) · asked first, because you were moving (Go)</div>
        <div className="talk-sheet f-glass is-open crew-demo-still" data-mode="listening">
          <div className="talk-input">
            <span className="talk-level is-on">
              {[0, 1, 2, 3, 4].map((i) => (
                <span key={i} style={{ animationDelay: `${i * 90}ms` }} />
              ))}
            </span>
            <p className="talk-heard">make a supply section with the parts and hook up FactoryForm</p>
          </div>
          <ul className="crew-roster">
            <li className="crew-row crew-row-all">
              <span className="crew-row-doing">2 of yours at work</span>
              <span className="crew-row-actions">
                <button className="crew-row-btn is-stop">Stop all</button>
              </span>
            </li>
            {row("Wren", 0, "making table “Parts”")}
            {row("Kestrel", 2, "writing “Suppliers to call”", "working", true, "with Wren")}
            {row("Vega", 4, "searching “thermal map”", "working", false, "for Kai")}
          </ul>
          <div className="talk-hints">
            <span>
              Let go of <span className="f-kbd">Space</span> to send
            </span>
            <span>
              <span className="f-kbd">Esc</span> drops it
            </span>
          </div>
        </div>
        <div className="effect-label">Holding Space: the level, the words, the crew at work</div>
      </div>
    </div>
  );
}

const DEMO_NOTE = [
  "## Fan programme",
  "",
  "Goals:",
  "- ship the fan",
  "- **tooling** by the 14th",
  "",
  "Risks:",
  "- supplier slip, see [the tracker](https://example.com)",
  "",
  "| Part | Qty |",
  "|---|---|",
  "| Shroud | 2 |",
  "| Hub | 1 |",
  "",
].join("\n");

/**
 * Two live note editors on one Y.Text (as Ada's and Kai's browsers would be),
 * each drawing the other's caret, beside the same note at rest: rendered
 * markdown with its table and the chip naming who's writing.
 */
function NoteEditorDemo() {
  const ada = useRef<HTMLDivElement>(null);
  const kai = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(DEMO_NOTE);
  useEffect(() => {
    let gone = false;
    const handles: Array<{ destroy(): void }> = [];
    const doc = new Y.Doc();
    const ytext = doc.getText("note");
    ytext.insert(0, DEMO_NOTE);
    const sync = () => setText(ytext.toString());
    ytext.observe(sync);
    // each person's selection as relative positions, as the board's awareness carries them
    const people = [
      { clientId: 1, name: "Ada", color: "var(--viz-5)", sel: null as null | { anchor: Y.RelativePosition; head: Y.RelativePosition } },
      { clientId: 2, name: "Kai", color: "var(--viz-3)", sel: null as null | { anchor: Y.RelativePosition; head: Y.RelativePosition } },
    ];
    const rel = (i: number) => Y.createRelativePositionFromTypeIndex(ytext, i);
    const abs = (r: Y.RelativePosition) => Y.createAbsolutePositionFromRelativePosition(r, doc)?.index ?? 0;
    // where each starts: Kai after "ship the fan", Ada selecting "supplier slip"
    const kaiAt = DEMO_NOTE.indexOf("ship the fan") + "ship the fan".length;
    people[1].sel = { anchor: rel(kaiAt), head: rel(kaiAt) };
    people[0].sel = { anchor: rel(DEMO_NOTE.indexOf("supplier")), head: rel(DEMO_NOTE.indexOf(", see")) };
    const listeners = new Set<() => void>();
    const source = (me: number) => ({
      get: () =>
        people
          .filter((p) => p.clientId !== me && p.sel)
          .map((p) => {
            const [a, h] = [abs(p.sel!.anchor), abs(p.sel!.head)];
            return { clientId: p.clientId, name: p.name, color: p.color, from: Math.min(a, h), to: Math.max(a, h), head: h };
          }),
      subscribe: (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn)),
      publish: (sel: { anchor: number; head: number } | null) => {
        const p = people.find((x) => x.clientId === me)!;
        if (!sel) return;
        p.sel = { anchor: rel(sel.anchor), head: rel(sel.head) };
        for (const fn of listeners) fn();
      },
    });
    void loadNoteEditor().then((m) => {
      if (gone) return;
      for (const [el, me, um] of [[ada.current, 1, new Y.UndoManager(ytext)], [kai.current, 2, new Y.UndoManager(ytext)]] as const)
        if (el) handles.push(m.mountNoteEditor(el, { ytext, undoManager: um, carets: source(me), at: 0 }));
    });
    return () => {
      gone = true;
      for (const h of handles) h.destroy();
      ytext.unobserve(sync);
      doc.destroy();
    };
  }, []);
  return (
    <div className="adapt-row">
      {(
        [
          ["Ada writing", ada],
          ["Kai writing", kai],
        ] as const
      ).map(([label, ref]) => (
        <div key={label} style={{ display: "grid", gap: 6 }}>
          <span className="design-note">{label}</span>
          <div className="frame-card" style={{ width: 400 }}>
            <div className="note-inner" style={{ height: 300 }}>
              <div ref={ref} className="note-cm" />
            </div>
          </div>
        </div>
      ))}
      <div style={{ display: "grid", gap: 6 }}>
        <span className="design-note">At rest, with Kai still writing</span>
        <div className="frame-card" style={{ width: 300 }}>
          <div className="note-inner" style={{ height: 300 }}>
            <div className="note-writers">
              <span className="note-writer" style={{ ["--peer" as string]: "var(--viz-3)" }}>
                Kai
              </span>
            </div>
            <div className="note-rendered" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** the live Slack mark in each of its states, on a section's header */
function SlackMarks() {
  const now = Date.now();
  const rows: Array<[SlackSectionState, string, string, string]> = [
    [{ channel: "C1", name: "design", state: "live", detail: "Slack sends what's posted here as it's posted", lastAt: now - 4 * 60_000, agents: { by: "Ada", at: now }, summaryBy: "Wren", summaryAt: now - 3 * 60_000 }, "#design", "7", "Live, and agents keep its summary: a breathing green dot, ✦ in violet"],
    [{ channel: "C2", name: "general", state: "polling", detail: "Read about every 40 s while someone has this board open", lastAt: now - 2 * 3600_000 }, "#general", "5", "Polling: a still amber dot; agents off"],
    [{ channel: "C3", name: "random", state: "waiting", detail: "The Slack app isn't in this channel. Press to have it join" }, "#random", "2", "Not in the channel: a hollow amber dot, and Join"],
    [{ channel: "C4", name: "launch", state: "offline", detail: "Slack isn't connected: run the Slack app (npm run slack)" }, "#launch", "2", "Offline: red, and the roll-over says why"],
  ];
  return (
    <div className="oncall-row">
      {rows.map(([st, name, count, label]) => (
        <div className="oncall-cell" key={name}>
          <div className="section-card oncall-static oncall-section" style={{ width: 300, height: 84 }}>
            <div className="section-header" style={{ height: 42 }}>
              <span className="section-name">{name}</span>
              <span className="section-coords">A1</span>
              <span className="section-count">{count}</span>
              <SlackMarkView st={st} viewer={false} />
            </div>
          </div>
          <div className="effect-label">{label}</div>
        </div>
      ))}
    </div>
  );
}

/** the council, still: four agents, one standing (no characters are loaded here, so the seats show their marks) */
/** Today's pill and badge, the Shiba's folds and plan over its room, and the add-an-agent sheet, still */
function TodayPartsDemo() {
  return (
    <div className="design-today-parts" data-design-today-parts>
      <div className="design-today-menu">
        {/* in the top bar's left corner (2026-11-17): what's waiting sits right beside the word */}
        {/* Today and the bell, one pair (2026-11-26): the bell right against the word, never drifting off */}
        <span className="top-today-pair" data-design-today-pair>
          <button className="top-today is-on">
            <ShibaDot size={16} />
            Today
            <span className="pane-badge">3</span>
          </button>
          <BellButton count={2} />
        </span>
        <span className="top-today-pair">
          <button className="top-today">
            <ShibaDot size={16} />
            Today
          </button>
          <BellButton count={0} />
        </span>
      </div>
      <div className="design-today-room">
        <ShibaRoom mood="speaking" maxFps={24} />
        <div className="today-veil" aria-hidden />
        <div className="design-today-talk">
          <ShibaTalk
            large
            exchange={{
              answer: ["Two things first: the stator STEP, then the bearing loads.", "", "```bash", "npm run plan:pull", "npm test", "```"].join("\n"),
              tools: [
                { name: "today", words: "read your day" },
                { name: "search", words: "looked for the stator STEP" },
              ],
              plan: { goal: "Get the rim drive ready for Friday", steps: [{ text: "Upload the stator STEP", status: "done" }, { text: "Sign off the bearing loads", status: "active" }, { text: "Send the review link", status: "pending" }] },
            }}
          />
        </div>
      </div>
      <div className="design-add-agent add-agent">
        <section className="add-step is-done">
          <header className="add-step-head">
            <span className="add-step-n">✓</span>
            <b>Who</b>
            <span className="add-step-sum">Kimi</span>
          </header>
        </section>
        <section className="add-step is-open">
          <header className="add-step-head">
            <span className="add-step-n">2</span>
            <b>Connect</b>
          </header>
          <p className="add-note">Kimi is one of this computer's agents. They run from one program (T3) that Foundation starts and stops; it's off.</p>
          <div>
            <button className="f-pill is-accent">Start this computer's agents</button>
          </div>
        </section>
        <section className="add-step is-wait">
          <header className="add-step-head">
            <span className="add-step-n">3</span>
            <b>Avatar</b>
            <span className="add-step-sum">after it's connected</span>
          </header>
        </section>
        <section className="add-step is-wait">
          <header className="add-step-head">
            <span className="add-step-n">4</span>
            <b>Add</b>
          </header>
        </section>
      </div>
    </div>
  );
}

/** Settings' rows, a grid that stands for a child grid, and the provider beads */
function SettingsDemo() {
  const [scheme, setScheme] = useState("system");
  const [paper, setPaper] = useState<CardPaper>("grey");
  const [use, setUse] = useState("ask");
  return (
    <div className="design-settings" data-design-settings>
      <div className="set-page">
        <Group heading="Appearance">
          <Row name="Colour scheme" detail="Day is paper and ink; night is greys and white.">
            <Seg
              label="Colour scheme"
              value={scheme}
              options={[
                { id: "day", label: "Day" },
                { id: "night", label: "Night" },
                { id: "system", label: "Follow the system" },
              ]}
              onChange={setScheme}
            />
          </Row>
          <Row name="Card paper" detail="Preview paper and ink in this light." />
          <CardPaperPicker value={paper} select={setPaper} />
        </Group>
        <Group heading="Your accounts" note="Yours alone. Each one asks on its own page first, and you can disconnect it here.">
          <Row name="Flowform" detail={<ServiceState on state="Connected to flowform.example, read-only" />}>
            <button type="button" className="f-pill">Disconnect</button>
          </Row>
          <Row name="HyperForm" detail={<ServiceState on={false} state="Not connected" how="The projects it hosts for you and their deploys, on your Today." />}>
            <button type="button" className="f-pill is-accent">Connect HyperForm</button>
          </Row>
        </Group>
        <Group heading="What agents may do" note="Starting a machine and running a command in one always wait for a person's press. An agent can only propose them.">
          <Row name="Using a machine's desktop" detail="An agent can drive a machine's desktop only after you allow it on that machine's card.">
            <Seg
              label="Using a machine's desktop"
              value={use}
              options={[
                { id: "ask", label: "Ask me on each machine" },
                { id: "never", label: "Never" },
              ]}
              onChange={setUse}
            />
          </Row>
        </Group>
      </div>
      <div className="design-settings-side">
        <div className="design-grid-link">
          <div className="grid-link">
            <div className="grid-link-open">
              <span className="grid-link-eyebrow f-eyebrow">A grid inside this one</span>
              <span className="grid-link-name">
                <span className="grid-link-glyph">▦</span>
                Rim drive
              </span>
              <span className="grid-link-facts">3 sections · 14 cards · 1 grid inside</span>
              <span className="grid-link-go f-pill is-accent">Open the grid →</span>
            </div>
            <ul className="grid-link-sections">
              <li>
                <span className="grid-link-sec">Stator</span>
                <span className="grid-link-count">6</span>
              </li>
              <li>
                <span className="grid-link-sec">Bearings</span>
                <span className="grid-link-count">5</span>
              </li>
              <li>
                <span className="grid-link-sec">Test plan</span>
                <span className="grid-link-count">▦ 2</span>
              </li>
            </ul>
          </div>
        </div>
        <div className="design-providers">
          {(["claude", "chatgpt", "kimi", "deepseek", "gemini", "grok", "cursor", "local", "agent"] as const).map((p) => (
            <span key={p} className="design-provider">
              <ProviderMark provider={p} size={24} />
              {PROVIDER_NAME[p]}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function CouncilDemo() {
  // the characters this server has, when it has them: a mesh avatar shows its full width (2026-11-24), a still its own proportions
  const roster = useRoster();
  const ready = readyCharacters(roster);
  const mesh = ready.find((c) => c.form === "mesh" && c.files.mavatar);
  const others = ready.filter((c) => c !== mesh);
  const plan = { goal: "A Supply section with the parts, hooked up to FactoryForm", steps: [{ text: "Read the board", status: "done" as const }, { text: "Make the Supply section", status: "done" as const }, { text: "Add a table of parts", status: "active" as const }, { text: "Hook up FactoryForm", status: "pending" as const }, { text: "Bring Ada there", status: "pending" as const }] };
  const thought = "The parts list has 48 rows; a table reads better than a note, and FactoryForm can fill the lead times.";
  const seats: CouncilSeat[] = [
    { id: "a", name: "Garnet", agentName: "Claude", agentKey: "claude", provider: "claude", where: "cloud", service: "Claude Code on the server, on its Claude subscription", tools: true, place: "sec", postedBy: "Ada", hue: 0, status: "working", doing: "adding a table of parts", task: "Make a Supply section with the parts and hook up FactoryForm", askerName: "Ada", mine: true, mood: "working", crewId: "demo-garnet", session: "demo-garnet", plan, thought, started: Date.now() - 84_000, character: mesh },
    { id: "b", name: "Codex", agentName: "Codex", agentKey: "t3:codex", provider: "chatgpt", where: "cloud", service: "ChatGPT Plus, signed in on this computer", tools: true, place: "sec", postedBy: "Ada", hue: 2, status: "idle", mood: "idle", pending: true, character: others[0] },
    { id: "c", name: "Kimi", agentName: "Kimi", agentKey: "t3:kimi", provider: "kimi", where: "local", service: "a model server on this computer (127.0.0.1:11434)", model: "kimi-k3", tools: true, place: "sec", postedBy: "Kai", hue: 3, status: "idle", mood: "idle", character: others[1] },
    { id: "d", name: "DeepSeek", agentName: "DeepSeek", agentKey: "t3:deepseek", provider: "deepseek", where: "cloud", service: "api.deepseek.com, on your key", tools: false, place: "sec", postedBy: "Kai", hue: 1, status: "idle", mood: "sad", offline: true, why: "its key was turned down", character: others[2] },
  ];
  return (
    <div data-design-council style={{ display: "flow-root" }}>
      <div data-design-council-main style={{ display: "flow-root" }}>
        <CouncilView title="Supply" kind="section" seats={seats} ghost={others[3]} canAsk onSay={() => {}} onAdd={() => {}} onAbout={() => {}} onPanel={() => {}} onClose={() => {}} inline box="open" />
      </div>
      {/* 2026-12-15 (Josh): quiet glass over the grid, the tag right above the head, the box folded to the council's mark until pressed */}
      <div className="f-eyebrow update-demo-label">Over the grid: every piece is quiet glass (the paper half through, blurred, a glass edge), so the work under it still shows and the council doesn't take the eye. Each tag stands centred right above its head, its thoughts over it; where a bar, a pane or the window's edge is in the way the whole head steps clear. The box is the council's mark until pressed (kept per window); open, it says what the council is (ⓘ), opens the conversation, speaks to all, closes</div>
      <div className="design-council-over" data-design-council-box style={{ display: "flow-root" }}>
        <CouncilView title="Supply" kind="section" seats={seats.slice(0, 3)} ghost={others[3]} canAsk onSay={() => {}} onAdd={() => {}} onAbout={() => {}} onPanel={() => {}} onClose={() => {}} inline box="about" />
      </div>
      {/* 2026-12-10 (Josh): two agents working together face each other, their thoughts one conversation between them */}
      {/* the step's act, from the tool: an eye and a thinking figure for a read, a pen and a working one for a write (2026-12-04) */}
      <div className="f-eyebrow update-demo-label">Working together: the one called in stands beside its lead, the two turn to face each other, and their thoughts are one conversation between them, each on its own side. A step that reads is an eye that looks about (the figure thinks), one that writes a pen that writes (it works): the server says which, from the tool; between steps, the dots</div>
      <div data-design-council-pair data-design-council-acts style={{ display: "flow-root" }}>
        <CouncilView
          title="Supply"
          kind="section"
          seats={[
            { ...seats[0]!, id: "pair-lead", doing: "reading “Parts”", act: "read", look: "reading", mood: "thinking", plan: null, thought: undefined },
            { ...seats[2]!, id: "pair-help", name: "Kimi", status: "working", mood: "working", leadName: "Garnet", hue: 3, crewId: "demo-kimi", doing: "changing “Parts”", act: "write", thought: "Three suppliers quote in weeks; I'll put them in days so the column sorts.", started: Date.now() - 30_000, plan: { goal: "Lead times for the parts", steps: [{ text: "Ask FactoryForm", status: "done" }, { text: "Fill the column", status: "active" }] } },
          ]}
          canAsk
          onSay={() => {}}
          onAbout={() => {}}
          onPanel={() => {}}
          inline
        />
      </div>
      {/* the chain itself, at each state: the goal and its ring, the work's icon, a thought, the history folded at the top */}
      <div className="f-eyebrow update-demo-label">The thoughts over a tag: two or three at a time (the goal, the work under way with an icon that moves the way the work does, a line of reasoning, a look at the card it is on), the newest nearest the tag; the older ones fold into the history at the top, which opens the whole thought process</div>
      <div className="design-thoughts" data-design-thoughts style={{ ["--crew" as string]: "var(--color-crew-0)" }}>
        {[
          {
            label: "at work",
            folded: 5,
            shown: [
              { kind: "goal" as const, key: "g", at: 0, goal: plan.goal, done: 2, total: 5, step: "Add a table of parts" },
              { kind: "work" as const, key: "w", at: 1, act: "write" as const, text: "adding a table of parts" },
              { kind: "think" as const, key: "t", at: 2, text: thought },
            ],
          },
          { label: "reading", folded: 2, shown: [{ kind: "work" as const, key: "w", at: 1, act: "read" as const, text: "reading “Parts”" }, { kind: "think" as const, key: "t", at: 2, text: "Twelve parts have no supplier yet." }] },
          { label: "starting", folded: 0, shown: [{ kind: "end" as const, key: "e", at: 0, status: "pending" as const }] },
          { label: "done", folded: 7, shown: [{ kind: "goal" as const, key: "g", at: 0, goal: plan.goal, done: 5, total: 5 }, { kind: "end" as const, key: "e", at: 1, status: "done" as const }] },
          { label: "what it said back", folded: 0, shown: [{ kind: "answer" as const, key: "a", at: 0, text: "Short of three: the stator laminations, the M4 rotor bolts and the Hall sensor boards." }] },
        ].map((c) => (
          <div key={c.label} className="design-thoughts-cell">
            <div className="council-head design-thoughts-head">
              <ThoughtChain shown={c.shown} folded={c.folded} status="working" label={c.label} onHistory={() => {}} onAnswer={() => {}} />
              <span className="council-bar f-paper design-thoughts-tag">
                <span className="council-bar-who">
                  <ProviderMark provider="claude" size={22} />
                  <b className="council-mark-name">Garnet</b>
                </span>
              </span>
            </div>
            <span className="f-eyebrow">{c.label}</span>
          </div>
        ))}
      </div>
      {/* pressed: the bar stays as it is and the line to that agent is a pill of its own under it (2026-11-26) */}
      <div className="f-eyebrow update-demo-label">Pressed: its pill opens into the line to it, from its top-left corner (at work, the line comes in under the bar)</div>
      <div data-design-council-say style={{ display: "flow-root" }}>
        <CouncilView title="Supply" kind="section" seats={[seats[2]]} ghost={others[3]} canAsk onSay={() => {}} onAdd={() => {}} onAbout={() => {}} onClose={() => {}} inline hot="c" />
      </div>
      <div className="f-eyebrow update-demo-label">What each said back to the last line rests under its bar (two lines; pressed, the whole conversation in the panel), or why you can't read it</div>
      <div data-design-council-answers style={{ display: "flow-root" }}>
        <CouncilView
          title="Supply"
          kind="section"
          seats={seats.slice(0, 2).map((s) => ({ ...s, status: "idle" as const, doing: undefined }))}
          canAsk
          onSay={() => {}}
          onAbout={() => {}}
          onPanel={() => {}}
          inline
          answers={new Map([
            [seats[0]?.name ?? "Claude", { text: "Short of three: the 48-slot stator laminations (30 of 48), the M4 rotor bolts and the Hall sensor boards. They're in a table under Supply.", at: Date.now() }],
            [seats[1]?.name ?? "Codex", { withheld: "It read beyond the grid while it worked: only the person it worked for reads its answer", at: Date.now() }],
          ])}
        />
      </div>
      <div className="f-eyebrow update-demo-label">The run card, in the agent's pane and the agents panel: the plan with its reasoning, done</div>
      <div className="design-council-run" style={{ ["--crew" as string]: "var(--color-crew-0)" }}>
        <RunCard run={{ status: "working", doing: "adding a table of parts", plan, thought, started: Date.now() - 84_000 }} variant="full" />
        <RunCard run={{ status: "done" }} variant="row" />
      </div>
      <div className="f-eyebrow update-demo-label">Council conversation · Open the message icon to write to everyone. Pick names to narrow the audience. Escape folds the draft.</div>
      <div className="design-council-talk agents-pane" style={{ height: 440, display: "flex", flexDirection: "column" }}>
        <CouncilTalkView
          title="Supply"
          seats={seats}
          lines={[
            {
              id: "l1",
              place: "s1",
              text: "Which of the parts are we still short of?",
              by: "You",
              mine: true,
              at: Date.UTC(2026, 10, 17, 9, 30),
              all: true,
              replies: [
                { name: seats[0]?.name ?? "Claude", state: "answered", session: "ses_demo", text: "Short of three: the 48-slot stator laminations (we have 30 of 48), the M4 rotor bolts, and the Hall sensor boards. I've put them in a table under Supply." },
                { name: seats[1]?.name ?? "Codex", state: "working" },
                { name: seats[2]?.name ?? "Vision", state: "elsewhere" },
              ],
            },
            {
              id: "l2",
              place: "s1",
              text: "And who supplies the laminations?",
              by: "Kai Moreno",
              mine: false,
              at: Date.UTC(2026, 10, 17, 9, 34),
              all: false,
              replies: [{ name: seats[0]?.name ?? "Claude", state: "answered", withheld: "It read beyond the grid while it worked: only the person it worked for reads its answer" }],
            },
          ]}
          viewer={false}
          onSay={() => {}}
          onAdd={() => {}}
          onAbout={() => {}}
          onSession={() => {}}
        />
      </div>
      <div className="design-agent-info agents-pane agent-info">
        <header className="agents-head">
          Codex <span className="agents-head-n">at rest</span>
        </header>
        <AgentInfoBody
          seat={seats[1]}
          seats={seats}
          sectionId={null}
          viewer={false}
          still
          lines={[
            { id: "a1", place: "board", text: "Which of the parts are we still short of?", by: "You", mine: true, at: Date.now() - 9 * 60_000, all: true, replies: [{ name: seats[1]?.name ?? "Codex", state: "answered", text: "Three: the stator laminations, the M4 rotor bolts and the Hall sensor boards." }] },
            { id: "a2", place: "board", text: "Who supplies the laminations?", by: "Kai Moreno", mine: false, at: Date.now() - 3 * 60_000, all: false, replies: [{ name: seats[1]?.name ?? "Codex", state: "answered", withheld: "It read beyond the grid while it worked: only the person it worked for reads its answer" }] },
            { id: "a3", place: "board", text: "And put their lead times beside them", by: "You", mine: true, at: Date.now() - 20_000, all: false, replies: [{ name: seats[1]?.name ?? "Codex", state: "waiting" }] },
          ]}
        />
      </div>
      <div className="design-agent-info agents-pane agent-info" data-design-agent-working>
        <header className="agents-head">
          Garnet <span className="agents-head-n">at work</span>
        </header>
        <AgentInfoBody seat={seats[0]} seats={seats} sectionId={null} viewer={false} still />
      </div>
    </div>
  );
}

function Layers() {
  const [layers] = useState(() => {
    const style = getComputedStyle(document.documentElement);
    return Array.from(style).filter((name) => name.startsWith("--z-"))
      .map((name) => ({ name, level: Number(style.getPropertyValue(name)) }))
      .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
  });
  return (
    <ol className="design-layers" aria-label="Layers from front to back">
      {layers.map(({ name, level }) => (
        <li key={name}><b>{level}</b><code>{name}</code></li>
      ))}
    </ol>
  );
}

function Section({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  NOTES.set(title, note);
  const filter = useContext(Only);
  if (filter && (!filter.show(title) || !matches(filter.query, title, note))) return null;
  return (
    <section className="design-section" id={sectionId(title)} data-design-section={title}>
      <div className="design-section-head">
        <h2>{title}</h2>
        <p>{note}</p>
      </div>
      {children}
    </section>
  );
}

function Swatch({ name }: { name: string }) {
  return (
    <div className="swatch">
      <div className="swatch-chip" style={{ background: `var(--color-${name})` }} />
      <code>--color-{name}</code>
    </div>
  );
}

/** The wire rules, drawn by the real router: a forward road, a road heading back round two cards, and the crossing between them. */
function WireDemo() {
  const cardA = { x: 20, y: 30, w: 70, h: 50 };
  const cardB = { x: 250, y: 120, w: 70, h: 50 };
  const cardC = { x: 150, y: 20, w: 70, h: 40 };
  const forward = route({ x: 90, y: 50 }, { x: 250, y: 140 }, { src: cardA, dst: cardB });
  const back = route({ x: 220, y: 40 }, { x: 20, y: 60 }, { src: cardC, dst: cardA, lane: 0 });
  const crossings = pipeCrossings([
    { id: "a-forward", points: forward },
    { id: "b-back", points: back },
  ]);
  const t = tunnelGeometry(forward, crossings.get("a-forward") ?? [], 13);
  return (
    <svg viewBox="0 0 340 200" width="100%" height="200" className="wire-demo">
      {[cardA, cardB, cardC].map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} rx={6} className="wire-demo-card" />
      ))}
      <defs>
        <mask id="demo-tun" maskUnits="userSpaceOnUse" x={0} y={0} width={340} height={200}>
          <rect x={0} y={0} width={340} height={200} fill="white" />
          <path d={t.cut} fill="black" />
        </mask>
      </defs>
      <g className="pipe is-live is-lit is-under" style={{ ["--wire-tone" as string]: "var(--viz-2)", ["--pipe-opacity" as string]: 1 }}>
        <path className="pipe-trace" d={polyline(forward)} />
        <g mask="url(#demo-tun)">
          <path className="pipe-lane" d={polyline(forward)} />
          <path className="pipe-wire" d={polyline(forward)} />
          <path className="pipe-pulse" pathLength={100} d={polyline(forward)} />
        </g>
        <path className="pipe-terminal" d={t.terminals} />
      </g>
      <g className="pipe is-live is-lit" style={{ ["--wire-tone" as string]: "var(--color-pulse)", ["--pipe-opacity" as string]: 1 }}>
        <path className="pipe-lane" d={polyline(back)} />
        <path className="pipe-wire" d={polyline(back)} />
        <path className="pipe-pulse" pathLength={100} d={polyline(back)} />
      </g>
    </svg>
  );
}

/** A wire's three routes (shell/wireWay.ts), each holding a value and brought forward: one solid highway each, its data
 *  running (2026-12-11: no dots, no dashes; the route is said in the tooltip). */
function WireWaysDemo() {
  const rows: { y: number; from: { panel?: string; logic?: { op: string } }; label: string }[] = [
    { y: 30, from: {}, label: "A note, a table, a node · " + WAY_WORDS.grid },
    { y: 78, from: { panel: "node", logic: { op: "timer" } }, label: "A timer · " + WAY_WORDS.timed },
    { y: 126, from: { panel: "connector" }, label: "A connector, a machine, an app, an agent · " + WAY_WORDS.away },
  ];
  return (
    <div className="wire-states" data-wire-ways>
      <svg viewBox="0 0 340 160" width="100%" height="160" className="wire-demo">
        {rows.map((r) => {
          const d = polyline([
            { x: 62, y: r.y },
            { x: 278, y: r.y },
          ]);
          return (
            <g key={r.y}>
              <rect x={14} y={r.y - 16} width={48} height={32} rx={6} className="wire-demo-card" />
              <rect x={278} y={r.y - 16} width={48} height={32} rx={6} className="wire-demo-card" />
              <g className="pipe is-live is-picked" data-way={wayOf(r.from)} style={{ ["--wire-tone" as string]: "var(--viz-2)", ["--pipe-opacity" as string]: 1 }}>
                <path className="pipe-lane" d={d} />
                <path className="pipe-wire" d={d} />
                <path className="pipe-pulse" pathLength={100} d={d} />
              </g>
              <text x={170} y={r.y - 10} textAnchor="middle" className="wire-states-label">
                {r.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** A number is stepped (components/Stepper.tsx): with a unit, with bounds, unset (the tool's own, dim), and read-only. */
function StepperDemo() {
  const [wall, setWall] = useState<number | undefined>(3.2);
  const [runs, setRuns] = useState<number | undefined>(6);
  const [cutter, setCutter] = useState<number | undefined>(undefined);
  return (
    <div data-design-stepper style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-5)" }}>
      {[260, 400].map((w) => (
        <div key={w} style={{ width: w, background: "var(--color-raise)", borderRadius: "var(--radius-card)", boxShadow: "var(--shadow-sheet)", padding: "var(--space-3)", boxSizing: "border-box" }}>
          <div className="ftool-params">
            <label className="ftool-field">
              <span className="ftool-field-label">Wall</span>
              <Stepper label="Wall" value={wall} unset={3} min={0.4} max={12} step={0.1} unit="mm" onChange={setWall} onClear={() => setWall(undefined)} field={{ "data-demo-stepper": `wall-${w}` }} />
            </label>
            <label className="ftool-field">
              <span className="ftool-field-label">Runs</span>
              <Stepper label="Runs" value={runs} min={1} max={12} onChange={setRuns} field={{ "data-demo-stepper": `runs-${w}` }} />
            </label>
            <label className="ftool-field">
              <span className="ftool-field-label">End mill</span>
              <Stepper label="End mill" value={cutter} unset={6.35} step={0.01} unit="mm" onChange={setCutter} onClear={() => setCutter(undefined)} field={{ "data-demo-stepper": `cutter-${w}` }} />
            </label>
            <label className="ftool-field">
              <span className="ftool-field-label">Depth</span>
              <Stepper label="Depth" value={420} unit="mm" readOnly onChange={() => {}} />
            </label>
          </div>
        </div>
      ))}
    </div>
  );
}

/** A wire's three states. Send puts a value on the third, as an app's output would: its packets run for SENDING_MS. */
function WireStatesDemo() {
  const [sentAt, setSentAt] = useState(0);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (!sentAt) return;
    setSending(true);
    const t = setTimeout(() => setSending(false), SENDING_MS);
    return () => clearTimeout(t);
  }, [sentAt]);
  const rows: { y: number; cls: string; label: string }[] = [
    { y: 30, cls: "", label: "Nothing on it" },
    { y: 78, cls: " is-live", label: "Holds a value" },
    { y: 126, cls: ` is-live${sending ? " is-sending" : ""}`, label: sending ? "A value arrives" : "Holds a value · press Send" },
  ];
  return (
    <div className="wire-states" data-wire-states>
      <svg viewBox="0 0 340 200" width="100%" height="200" className="wire-demo">
        {rows.map((r) => {
          const pts = [
            { x: 62, y: r.y },
            { x: 278, y: r.y },
          ];
          const d = polyline(pts);
          return (
            <g key={r.y}>
              <rect x={14} y={r.y - 16} width={48} height={32} rx={6} className="wire-demo-card" />
              <rect x={278} y={r.y - 16} width={48} height={32} rx={6} className="wire-demo-card" />
              <g className={`pipe${r.cls}`} style={{ ["--wire-tone" as string]: "var(--viz-2)" }}>
                <g className="pipe-body">
                  <PipeRest id={`state-${r.y}`} own={{ pts, starts: true, ends: true }} d={d} />
                  <path className="pipe-lane" d={d} />
                  <path className="pipe-wire" d={d} />
                  <path className="pipe-pulse" pathLength={100} d={d} />
                </g>
              </g>
              <text x={170} y={r.y - 10} textAnchor="middle" className="wire-states-label">
                {r.label}
              </text>
            </g>
          );
        })}
      </svg>
      <button type="button" className="f-pill wire-states-send" data-wire-send onClick={() => setSentAt(Date.now())}>
        Send
      </button>
    </div>
  );
}

/** Three app sections and the roads between them, by the real side choice and router. */
function AppSectionsDemo() {
  const A = { x: 10, y: 14, w: 110, h: 70 };
  const B = { x: 130, y: 14, w: 110, h: 70 };
  // ends at 164, clear of the caption along the card's foot (as the Wires demo's cards do)
  const C = { x: 200, y: 104, w: 130, h: 60 };
  const land = (r: typeof A, s: Side, at: number) =>
    s === "right" ? { x: r.x + r.w, y: at } : s === "left" ? { x: r.x, y: at } : s === "bottom" ? { x: at, y: r.y + r.h } : { x: at, y: r.y };
  const sab = sideToward(A, B, "right");
  const sba = sideToward(B, A, "left");
  const sac = sideToward(A, C, "right");
  const sca = sideToward(C, A, "left");
  const ab = routeSides(land(A, sab, 50), sab, land(B, sba, 50), sba, { src: A, dst: B });
  const acFrom = land(A, sac, sac === "bottom" ? 60 : 64);
  const acTo = land(C, sca, sca === "top" ? 290 : 134);
  const ac = routeSides(acFrom, sac, acTo, sca, { src: A, dst: C, obstacles: [B] });
  return (
    <svg viewBox="0 0 340 200" width="100%" height="200" className="wire-demo">
      {[A, B, C].map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} rx={8} className="wire-demo-card" />
      ))}
      {[ab, ac].map((pts, i) => (
        <g key={i} className="pipe is-live is-lit" style={{ ["--wire-tone" as string]: i ? "var(--viz-3)" : "var(--color-pulse)", ["--pipe-opacity" as string]: 1 }}>
          <path className="pipe-lane" d={polyline(pts)} />
          <path className="pipe-wire" d={polyline(pts)} />
          <path className="pipe-pulse" pathLength={100} d={polyline(pts)} />
        </g>
      ))}
    </svg>
  );
}

const DEMO_POSTS: ReleasePost[] = [
  { version: "0.3.0", date: "2026-11-09", title: "The plan syncs with GitHub, and the board says what it means", body: `0.3.0 is a polish release.

## The plan, synced with GitHub

- **Sync with GitHub.** It reads every issue first, then sends only what changed here.
- **New card.** A bug, a plan, or something that waits on a person.

## Fixed

- **Wires keep to their edge** at both ends.` },
  { version: "0.2.0", date: "2026-11-08", title: "The crew you can see, sections that fit, and Foundation on Windows", body: "The first release that runs as a desktop app on Windows." },
];

/** The plan board with a small sample plan, moving locally. */
function PlanBoardDemo() {
  const [plan, setPlan] = useState<Plan>(() => ({
    about: "",
    repo: "joshleong/Foundation",
    syncedAt: "2026-11-07T22:00:00.000Z",
    columns: [
      { id: "needs-you", name: "Needs you", hint: "Waits on a person" },
      { id: "next", name: "Next", hint: "Picked up in this order" },
      { id: "doing", name: "Doing", hint: "Someone is on it" },
      { id: "done", name: "Done", hint: "Ran and was checked" },
    ],
    milestones: [
      { id: "crew", name: "The crew", about: "" },
      { id: "polish", name: "Polish", about: "" },
    ],
    cards: [
      { id: "sign-in", title: "Sign Claude Code back in", kind: "hookup", milestone: "crew", area: "agent", status: "needs-you", body: "Run `claude` once and sign in.", issue: 12 },
      { id: "gap", title: "The + buttons in the gaps catch double-clicks", kind: "bug", milestone: "polish", area: "sections", status: "next", body: "Make adding a deliberate press.", issue: 31 },
      { id: "stop", title: "A crew-wide stop", kind: "plan", milestone: "crew", area: "crew", status: "doing", body: "Stop all of yours at once.", issue: 27, moved: { by: "Ada", at: 0, from: "next" } },
      { id: "fit", title: "Sections fit instead of scrolling", kind: "plan", milestone: "polish", area: "sections", status: "done", body: "Expand opens one as its own grid.", issue: 4 },
      { id: "blink", title: "Wire landings blink on undo", kind: "bug", milestone: "polish", area: "wires", status: "next", body: "Made here; the next sync makes it an issue.", issue: null },
    ],
  }));
  const [sync, setSync] = useState<SyncState>({ busy: false });
  // Sync with GitHub, played locally: a moment's work, then the marks clear and the new card gets a number
  const onSync = () => {
    setSync({ busy: true });
    window.setTimeout(() => {
      let moved = 0;
      let created = 0;
      setPlan((p) => ({
        ...p,
        syncedAt: new Date().toISOString(),
        cards: p.cards.map((c) => {
          if (c.moved) moved++;
          if (!c.issue) created++;
          return { ...c, moved: null, issue: c.issue ?? 40 + created };
        }),
      }));
      setSync({ busy: false, said: syncSentence({ moved, created }) });
    }, 1200);
  };
  const onCreate = async (input: NewCardInput) => {
    const card = { id: `demo-${Date.now()}`, title: input.title, kind: input.kind, milestone: input.milestone, area: input.area, status: input.kind === "hookup" ? "needs-you" : "next", body: input.body ?? "", issue: null };
    setPlan((p) => ({ ...p, cards: [...p.cards, card] }));
    return card;
  };
  return (
    <div className="kb-demo">
      <PlanBoard plan={plan} source="server" canMove height={460} sync={sync} onSync={onSync} onCreate={onCreate} onMove={(id, status) => setPlan((p) => ({ ...p, cards: p.cards.map((c) => (c.id === id ? { ...c, status, moved: c.moved ?? (c.status === status ? null : { by: "Ada", at: Date.now(), from: c.status }) } : c)) }))} />
    </div>
  );
}

/** a page opened from a machine's port while the machine isn't running (the specimen of LiveFrame's MachineHold) */
function HeldPageDemo(p: { width: number; word: string; tone: "ok" | "warn" | "bad" | "idle"; live?: boolean; kind?: string; title: string; reason: string; start?: boolean; show?: boolean; viewer?: boolean }) {
  return (
    <div className="frame-card live-specimen" style={{ width: p.width, height: 320 }}>
      <div className="live-frame">
        <div className="frame-poster is-held">
          <div className="frame-poster-name">web-box:80</div>
          <div className="frame-poster-domain">127.0.0.1:49731</div>
          <div className="frame-poster-text">Port 80 of the machine web-box</div>
          <div className={`machine-hold is-${p.kind ?? "stopped"}`}>
            <span className={`machine-state is-${p.tone}`}>
              <span className={`f-dot${p.tone === "idle" ? "" : ` is-${p.tone}`}${p.live ? " is-live" : ""}`} />
              {p.word}
            </span>
            <div className="machine-hold-title">{p.title}</div>
            <div className="machine-hold-reason">{p.reason}</div>
            {(p.start || p.show) && (
              <div className="machine-hold-actions">
                {p.start && <span className="f-pill is-accent">Start it</span>}
                {p.show && <span className="f-pill">Show the machine</span>}
              </div>
            )}
            {p.viewer && <div className="machine-hold-note">View only: someone who can edit this board starts it.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

const UPDATE_NOTES = ["## Foundation 0.3.0", "- Desktop updates: this card", "- A new icon: two leaves on a night tile", "- Signed installers, checked before they run"].join("\n");
const UPDATE_PHASES: Array<{ phase: UpdatePhase; width: number; layout?: "floating" | "inline"; extra?: Record<string, unknown> }> = [
  { phase: "available", width: 400 },
  { phase: "available", width: 260 },
  { phase: "downloading", width: 400, extra: { received: 4.2 * 1048576, total: 9.6 * 1048576 } },
  { phase: "downloading", width: 260 },
  { phase: "installing", width: 400 },
  { phase: "failed", width: 400, extra: { message: "The download's signature didn't match Foundation's key, so nothing was installed." } },
  { phase: "updated", width: 560 },
  { phase: "checking", width: 400, layout: "inline" },
  { phase: "current", width: 400, layout: "inline" },
  { phase: "unreachable", width: 400, layout: "inline" },
  { phase: "off", width: 400, layout: "inline", extra: { message: "This is a development build (tauri dev): pull main to update it." } },
  // an update the server needs (FOUNDATION_MIN_CLIENT): no Later, no Skip, no close
  { phase: "available", width: 400, extra: { required: "0.3.0", onLater: undefined, onSkip: undefined } },
  { phase: "current", width: 400, extra: { required: "0.3.0", version: "0.2.0" } },
  { phase: "off", width: 400, extra: { required: "0.3.0", message: "This page is Foundation 0.2.0, and its server is 0.3.0. Reload to get the server's own page.", onReload: () => {} } },
];

function UpdateDemo() {
  const noop = () => {};
  return (
    <div className="update-demo">
      {UPDATE_PHASES.map((d, i) => (
        <div key={i} style={{ width: d.width }}>
          <div className="f-eyebrow update-demo-label">
            {d.phase} · {d.width} px{d.layout === "inline" ? " · inline" : ""}
          </div>
          <UpdateCard
            phase={d.phase}
            layout={d.layout ?? "floating"}
            version={d.phase === "current" ? "0.3.0" : "0.3.0"}
            current="0.2.0"
            date="2026-11-09T08:00:00Z"
            notes={UPDATE_NOTES}
            onUpdate={noop}
            onLater={noop}
            onSkip={noop}
            onCheck={noop}
            onClose={noop}
            {...d.extra}
          />
        </div>
      ))}
    </div>
  );
}

function ErrorCardDemo() {
  const log = ["The server stopped (exit code: 1):", "(node:51948) ExperimentalWarning: localStorage is not available", "Error: file is not a database"].join("\n");
  return (
    <div className="update-demo">
      {[260, 400].map((w) => (
        <div key={w} style={{ width: w, display: "grid", gap: 8 }}>
          <div className="f-eyebrow update-demo-label">{w}px</div>
          <ErrorCard message="Can't reach the Foundation server (localhost:4410)." />
          <ErrorCard message={log} />
          <ErrorCard message="Foundation's server can't listen on 127.0.0.1:4410 (EADDRINUSE)." help="Another program is listening on port 4410. Close it, then try again." />
          <ErrorCard message="The agent's run ended: OAuth session expired." fixed />
        </div>
      ))}
    </div>
  );
}
// the server selector (server/ServerPanel.tsx): made-up servers, and a still clock so the stills don't move
const NET_NOW = Date.UTC(2026, 10, 20, 15, 30);
const DEMO_COMPANIES: CompanyServer[] = [
  { id: "studio", name: "Studio", url: "https://studio.example.ts.net", about: "The studio's computer, over Tailscale", kind: "computer" },
  { id: "rack", name: "Rack", url: "https://rack.example.ts.net", about: "The machine room, over Tailscale", kind: "rack" },
  { id: "team", name: "Example Team", url: "https://team.example.com", about: "The team's shared server", kind: "team" },
];
const DEMO_GRIDS: GridSeen[] = [
  { id: "company", name: "Example Co", kind: "grid" },
  { id: "g1", name: "Robot cell", kind: "grid" },
  { id: "g2", name: "Spring launch", kind: "deck" },
  { id: "g3", name: "Workshop floor plan and the order things move through it", kind: "grid", role: "viewer" },
  { id: "g4", name: "Parts", kind: "grid" },
  { id: "g5", name: "Hiring", kind: "grid" },
  { id: "g6", name: "Lighting tests", kind: "grid" },
  { id: "g7", name: "Budget", kind: "grid" },
];
const DEMO_LOOKS: Record<string, ServerLook> = {
  "https://studio.example.ts.net": { reach: "up", grids: { say: "list", grids: DEMO_GRIDS } },
  "https://rack.example.ts.net": { reach: "down", grids: { say: "sign-in" } },
  "https://team.example.com": { reach: "up", grids: { say: "sign-in" } },
  "http://192.168.1.20:4410": { reach: "up", grids: { say: "list", grids: DEMO_GRIDS.slice(0, 1) } },
};
const HERE = "http://localhost:4410";
const demoRows = (o: Partial<RowsFrom> = {}) =>
  serverRows({ current: HERE, reach: "up", currentGrids: { say: "list", grids: DEMO_GRIDS.slice(0, 4) }, local: "running", listening: true, desktop: true, companies: DEMO_COMPANIES, known: [], looks: DEMO_LOOKS, ...o });
const INFO_BASE: ServerInfo = {
  name: "Foundation",
  version: "0.3.24",
  kind: "local",
  you: "this-computer",
  serves: ["grids", "files", "chat"],
  signIn: { google: true, invite: false, email: false },
  secure: false,
  address: HERE,
  startedAt: NET_NOW - 3 * 3600_000 - 16 * 60_000,
  people: 1,
  chat: { channels: 6 },
  data: String.raw`C:\Example\Foundation\data`,
  canManage: true,
  network: { on: false, active: false, setBy: "switch", wide: false, urls: [], listening: [], page: { built: true, canBuild: true } },
};
const NET_ON: ServerInfo = {
  ...INFO_BASE,
  kind: "network",
  people: 3,
  network: {
    on: true,
    active: true,
    setBy: "switch",
    wide: false,
    urls: [
      { url: "http://192.168.1.20:4410", label: "Wi-Fi" },
      { url: "http://WORKSHOP.local:4410", label: "this computer's name" },
    ],
    listening: [{ address: "192.168.1.20", iface: "Wi-Fi", ok: true, answers: true, error: null }],
    page: { built: true, canBuild: true },
  },
};
const NET_BASE: Omit<NetworkSectionProps, "info"> = { invite: null, sessions: [], draft: { name: "", email: "" } };
const SESSIONS: NetworkSession[] = [
  { id: "ns_1", user_id: "u_1", name: "Kai Moreno", email: "kai@example.com", addr: "192.168.1.31", ua: "Edge on Windows", via: "invite", created_at: NET_NOW - 42 * 60_000, live: 2, seen: NET_NOW },
  { id: "ns_2", user_id: "u_2", name: "Noa Berg", email: "noa@example.com", addr: "192.168.1.44", ua: "Safari on macOS", via: "invite", created_at: NET_NOW - 5 * 60_000, live: 0, seen: NET_NOW - 60_000 },
];
const SWITCH_BASE: ServerSwitchViewProps = {
  open: true,
  still: true,
  page: { at: "list" },
  rows: demoRows(),
  reach: "up",
  local: "running",
  desktop: true,
  localOurs: true,
  kind: "builtIn",
  builtIn: true,
  runningKind: "builtIn",
  folder: FOLDER_DEFAULT,
  add: { url: "", name: "" },
  info: INFO_BASE,
  network: NET_BASE,
  app: null,
  now: NET_NOW,
};
const STUDIO = "https://studio.example.ts.net";
const STOPPED = { local: "stopped", listening: false, reach: "down" } as const;
const onStudio = (o: Partial<RowsFrom> = {}) => demoRows({ current: STUDIO, currentGrids: { say: "list", grids: DEMO_GRIDS }, local: "stopped", listening: false, looks: { ...DEMO_LOOKS }, ...o });
const oneServer = (id: string) => ({ at: "server", id }) as const;
const SWITCH_STATES: Array<{ label: string; props: Partial<ServerSwitchViewProps> }> = [
  { label: "The servers: this computer's in use", props: {} },
  { label: "On another one: the lit line is the way to it", props: { rows: onStudio(), local: "stopped" } },
  { label: "Just opened: asking the others", props: { rows: demoRows({ looks: {}, reach: "checking", currentGrids: { say: "asking" } }), reach: "checking" } },
  { label: "One server, and nothing else to choose", props: { rows: demoRows({ companies: [] }) } },
  { label: "Signed out", props: { rows: demoRows({ currentGrids: { say: "sign-in" }, looks: { ...DEMO_LOOKS, [STUDIO]: { reach: "up", grids: { say: "sign-in" } } } }) } },
  { label: "Nothing runs here, and nothing else answers", props: { rows: demoRows({ ...STOPPED, looks: Object.fromEntries(DEMO_COMPANIES.map((c) => [c.url, { reach: "down", grids: { say: "sign-in" } } as ServerLook])) }), reach: "down", local: "stopped" } },
  { label: "One server: its grids, and Use", props: { page: oneServer(STUDIO) } },
  { label: "One nobody is signed in to from here", props: { page: oneServer("https://team.example.com") } },
  { label: "One that doesn't answer", props: { page: oneServer("https://rack.example.ts.net") } },
  { label: "The one in use, somewhere else", props: { page: oneServer(STUDIO), rows: onStudio(), local: "stopped", info: { ...INFO_BASE, kind: "hosted", address: STUDIO, network: undefined, data: undefined } } },
  { label: "Connecting", props: { page: oneServer(STUDIO), rows: onStudio({ reach: "checking" }), reach: "checking", local: "stopped", info: null } },
  { label: "This computer, running", props: { page: oneServer("here") } },
  { label: "This computer, nothing running", props: { page: oneServer("here"), rows: demoRows(STOPPED), reach: "down", local: "stopped", info: null } },
  { label: "This computer, starting", props: { page: oneServer("here"), rows: demoRows({ ...STOPPED, local: "starting" }), reach: "down", local: "starting", info: null } },
  {
    label: "It didn't start: Windows reserved the port",
    props: {
      page: oneServer("here"),
      rows: demoRows({ ...STOPPED, local: "failed" }),
      reach: "down",
      local: "failed",
      info: null,
      windows: true,
      message:
        "The server stopped (exit code: 1):\n[app 1795394649] Foundation started its server\n(node:51948) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.\nFoundation's server can't listen on 127.0.0.1:4410 (EACCES): another program holds that port, or Windows has reserved it.",
    },
  },
  { label: "It runs older code than this app", props: { page: oneServer("here"), info: { ...INFO_BASE, build: "v0.3.12-2-g4f0c2a91" }, app: "v0.3.24-0-g0a1b2c3d" } },
  { label: "In a browser: it can't start one", props: { page: oneServer("here"), rows: demoRows(STOPPED), reach: "down", local: "stopped", info: null, desktop: false } },
  { label: "Add a server", props: { page: { at: "add" }, add: { url: "workshop.example.com", name: "Workshop" } } },
  { label: "An address that isn't one", props: { page: { at: "add" }, add: { url: "ftp://files", name: "" }, addError: "A server's address starts with https:// or http://." } },
  { label: "Share on your network: off", props: { page: { at: "network" } } },
  { label: "Share on your network: on, two teammates signed in", props: { page: { at: "network" }, info: NET_ON, network: { ...NET_BASE, sessions: SESSIONS, draft: { name: "Lin", email: "lin@example.com" } } } },
  {
    label: "Invite someone: the code and the link",
    props: {
      page: { at: "network" },
      info: NET_ON,
      network: {
        ...NET_BASE,
        copied: "http://192.168.1.20:4410/#/join/example…",
        invite: { id: "inv_1", email: "lin@example.com", name: "Lin", code: "ABCDE-12345", expiresAt: NET_NOW + 15 * 60_000, links: [{ url: "http://192.168.1.20:4410/#/join/example…", label: "Wi-Fi" }] },
      },
    },
  },
  { label: "On, the page not built (a person presses Build)", props: { page: { at: "network" }, info: { ...NET_ON, network: { ...NET_ON.network!, page: { built: false, canBuild: true, build: { state: "idle", at: null, error: null } } } } } },
  {
    label: "A teammate's view, from another computer on the network",
    props: {
      page: { at: "list" },
      desktop: false,
      rows: demoRows({ current: "http://192.168.1.20:4410", known: [{ url: "http://192.168.1.20:4410", name: "WORKSHOP" }], companies: [], local: "stopped", listening: false, desktop: false }),
      info: { ...NET_ON, you: "network", canManage: false, data: undefined, address: "http://192.168.1.20:4410" },
    },
  },
];

function ServerSwitchDemo() {
  return (
    <div className="update-demo server-switch-demo">
      <div style={{ width: 360 }}>
        <div className="f-eyebrow update-demo-label">The pill, and ChatForm strip's note: a name, never an address</div>
        <div className="server-note-demo">
          <ServerSwitchView {...SWITCH_BASE} open={false} />
          <ServerSwitchView {...SWITCH_BASE} open={false} rows={onStudio()} local="stopped" />
          <ServerSwitchView {...SWITCH_BASE} open={false} rows={onStudio({ reach: "down" })} reach="down" local="stopped" />
          <ServerNoteView name="This computer" />
        </div>
      </div>
      {/* signed in (2026-11-18): it opens in the side menu's own flow, right above the Settings band, on the menu's paper */}
      {([["The list", {}], ["One server", { page: oneServer(STUDIO) }]] as const).map(([label, props]) => (
        <div key={label} style={{ width: 272 }} data-server-demo={`menu-${label}`}>
          <div className="f-eyebrow update-demo-label">In the side menu, 272 wide: {label.toLowerCase()}</div>
          <div className="server-switch-menu-demo">
            <ServerSwitchView {...SWITCH_BASE} {...props} still open host={null} panelOnly />
          </div>
        </div>
      ))}
      <div style={{ width: 220 }} data-server-demo="menu-narrow">
        <div className="f-eyebrow update-demo-label">The menu at its narrowest, 220</div>
        <div className="server-switch-menu-demo">
          <ServerSwitchView {...SWITCH_BASE} rows={onStudio()} local="stopped" still open host={null} panelOnly />
        </div>
      </div>
      {SWITCH_STATES.map((d, i) => (
        <div key={i} style={{ width: 360 }} data-server-demo={i}>
          <div className="f-eyebrow update-demo-label">{d.label}</div>
          <ServerSwitchView {...SWITCH_BASE} {...d.props} onDismissError={() => {}} />
        </div>
      ))}
    </div>
  );
}

const MB = 1024 * 1024;
const TRAY_SENDING: UploadItem[] = [
  { id: 1, name: "front.png", preview: SPECIMEN_ART, path: "Renders/front.png", size: 2.4 * MB, loaded: 2.4 * MB, state: "done" },
  { id: 2, name: "side.png", preview: SPECIMEN_ART, path: "Renders/side.png", size: 2.1 * MB, loaded: 1.3 * MB, state: "sending" },
  { id: 3, name: "shroud-rev-c.step", path: "Renders/CAD/shroud-rev-c.step", size: 18 * MB, loaded: 4 * MB, state: "sending" },
  { id: 4, name: "test-log.xlsx", path: "Renders/test-log.xlsx", size: 220 * 1024, loaded: 0, state: "waiting" },
  { id: 5, name: "intake-spec.pdf", path: "Renders/intake-spec.pdf", size: 1.1 * MB, loaded: 0, state: "waiting" },
];
const TRAY_DONE: UploadItem[] = TRAY_SENDING.map((it) => ({ ...it, loaded: it.size, state: "done" }));
const TRAY_FAILED: UploadItem[] = [
  ...TRAY_DONE.slice(0, 3),
  { id: 6, name: "flythrough.mov", size: 840 * MB, loaded: 312 * MB, state: "failed", error: "network error" },
];

function UploadsDemo() {
  return (
    <div className="oncall-row uploads-demo">
      <div className="oncall-cell">
        <TrayView items={TRAY_SENDING} folded={false} demo />
        <div className="effect-label">A folder on its way: three at a time, the rest waiting; each row names its folder in dim</div>
      </div>
      <div className="oncall-cell">
        <TrayView items={TRAY_SENDING} folded demo />
        <TrayView items={TRAY_DONE} folded demo />
        <div className="effect-label">Folded to its head while it works; all landed (it leaves by itself 2.6 s later)</div>
      </div>
      <div className="oncall-cell">
        <TrayView items={TRAY_FAILED} folded={false} demo />
        <div className="effect-label">Something didn't make it: the tray stays, red, with Retry; its card waits for it</div>
      </div>
      <div className="oncall-cell" style={{ width: 420 }}>
        <div className="search-results">
          <div className="search-row">
            <span className="search-row-glyph">▤</span>
            <span className="search-row-main">
              <span className="search-row-title">intake-spec.pdf</span>
              <span className="search-row-snip" dangerouslySetInnerHTML={{ __html: snippetHtml("Page two of the assembly notes for the rear housing and the clamp bands: the «Osterlund» fan shroud is printed in PETG") }} />
            </span>
            <span className="search-row-src">file</span>
          </div>
          <div className="search-row">
            <span className="search-row-glyph">▤</span>
            <span className="search-row-main">
              <span className="search-row-title">bom.xlsx</span>
              <span className="search-row-snip" dangerouslySetInnerHTML={{ __html: snippetHtml("BOM Part Qty Ventura gasket 12 «03304»-10027") }} />
            </span>
            <span className="search-row-src">file</span>
          </div>
        </div>
        <div className="cmd f-glass design-cmd-specimen">
          <div className="cmd-list">
            <div className="cmd-row is-hit is-sel">
              <span className="cmd-src src-file">File</span>
              <span className="cmd-row-label">bracket.docx</span>
              <span className="cmd-row-hint" dangerouslySetInnerHTML={{ __html: snippetHtml("«Zephyrine» bracket assembly Torque the M6 bolts to 9 Nm then check & sign.") }} />
            </div>
          </div>
        </div>
        <div className="effect-label">What matched, inside the document: the search pane ({keys("mod+F")}) and {keys("mod+K")}, the match in blue and brought forward on its line</div>
      </div>
    </div>
  );
}

// ---------- out of search, into the hand ----------

const DEMO_HITS: SearchHit[] = [
  { source: "file", id: "demo:mark", title: "foundation-mark.svg", snippet: "image/svg+xml", thumb: "/foundation.svg", score: 1 },
  { source: "file", id: "demo:bracket", title: "bracket-rev-c.step", snippet: "STEP · «bracket», 6061-T6", score: 1 },
  { source: "flowform", id: "demo:ff", title: "Kapaa factory walk.mp4", snippet: "Form Industries · 48.2 MB", flowform: { fileId: "demo", kind: "video", origin: "flowform" }, score: 1 },
  { source: "slack", id: "demo:slack", title: "#shop · Kai", snippet: "the «bracket» drawings are in the thread", url: "https://example.com", score: 1 },
];

/** the held card, drawn still: what lib/pickup.ts builds while a result is in the hand */
function HeldStill({ hits, state, count }: { hits: SearchHit[]; state: string; count?: number }) {
  return (
    <div className={`held design-held ${state}`} style={{ height: hits[0].thumb ? 164 : 96 }}>
      {hits
        .map((h, i) => {
          const f = fan(i);
          const picture = Boolean(h.thumb);
          return (
            <div
              key={h.id}
              className={`held-card${picture ? " is-picture" : ""}`}
              style={{ width: picture ? 176 : 232, height: picture ? 132 : 56, transform: `translate3d(${f.dx + 12}px, ${f.dy + 12}px, 0)`, ["--fan" as string]: `${f.rotate}deg` }}
            >
              <div className="held-face">
                {picture ? (
                  <>
                    <HitPicture hit={h} />
                    <span className="held-name">{h.title}</span>
                  </>
                ) : (
                  <>
                    <span className="search-row-glyph">{glyphOf(h)}</span>
                    <span className="held-main">
                      <span className="held-title">{h.title}</span>
                      <span className="held-src">{h.flowform?.origin ?? h.source}</span>
                    </span>
                  </>
                )}
                <i className="held-wait" />
              </div>
              {i === 0 && count ? <span className="held-count">{count}</span> : null}
            </div>
          );
        })
        .reverse()}
    </div>
  );
}

function PickupDemo() {
  return (
    <div className="design-pickup">
      <div className="design-pickup-pane">
        <div className="search-tiles">
          <Draggable hit={DEMO_HITS[0]} className="search-tile" onPress={() => {}}>
            <HitPicture hit={DEMO_HITS[0]} />
            <span className="search-tile-name">{DEMO_HITS[0].title}</span>
          </Draggable>
        </div>
        {DEMO_HITS.slice(1).map((h) => (
          <Draggable key={h.id} hit={h} className="search-row" onPress={() => {}}>
            <span className="search-row-glyph">{glyphOf(h)}</span>
            <span className="search-row-main">
              <span className="search-row-title">{h.title}</span>
              <span className="search-row-snip">{h.snippet.replace(/[«»]/g, "")}</span>
            </span>
            <span className="search-row-src">{h.flowform?.origin ?? h.source}</span>
          </Draggable>
        ))}
        <Clipboard />
      </div>
      <div className="design-pickup-states">
        {(
          [
            ["Lifted, nowhere to land yet", "is-lifted", [DEMO_HITS[1]], 0],
            ["Over the grid", "is-lifted is-over", [DEMO_HITS[0]], 0],
            ["A stack of three", "is-lifted is-over", [DEMO_HITS[1], DEMO_HITS[2], DEMO_HITS[3]], 3],
            ["Put down, waiting for its file", "is-waiting", [DEMO_HITS[2]], 0],
          ] as Array<[string, string, SearchHit[], number]>
        ).map(([label, state, hits, count]) => (
          <figure key={label} className="design-pickup-state">
            <HeldStill hits={hits} state={state} count={count || undefined} />
            <figcaption>{label}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

function PeopleSectionDemo() {
  const [users, setUsers] = useState<ServerUser[]>([
    { id: "u_ada", name: "Ada Lovelace", email: "ada@formindustries.co", color: "var(--viz-1)", role: "admin", created_at: NOW - 18 * 864e5 },
    { id: "u_kai", name: "Kai Moreno", email: "kai@formindustries.co", color: "var(--viz-2)", role: "member", created_at: NOW - 6 * 864e5 },
    { id: "u_maya", name: "Maya Lin", email: "maya@normallab.co", color: "var(--viz-3)", role: "viewer", created_at: NOW - 2 * 864e5 },
  ]);
  const onRole = (id: string, role: ServerRole) => {
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, role } : u)));
  };
  return (
    <div style={{ maxWidth: 680 }}>
      <PeopleSectionView users={users} meId="u_ada" onRole={onRole} />
    </div>
  );
}


/** the grid behind the grid, still: two of T3's agents and a council agent, one section shared, one handoff */
function TrailDemo() {
  const now = useMemo(() => Date.now(), []);
  const t = (s: number) => now - s * 1000;
  const sections = [
    { id: "bom", name: "BOM", c0: 0, r0: 0 },
    { id: "prices", name: "Unit prices", c0: 1, r0: 0 },
    { id: "suppliers", name: "Suppliers", c0: 1, r0: 1 },
    { id: "report", name: "Cost report", c0: 2, r0: 0 },
  ];
  const wires = [
    { from: "bom", to: "prices" },
    { from: "suppliers", to: "prices" },
    { from: "prices", to: "report" },
  ];
  type Step = TrailLane["steps"][number];
  const tool = (o: Partial<Step>): Step => ({ kind: "tool", at: t(30), ms: 120, tool: "add_note", label: "making a note", read: false, ok: true, section: null, card: null, ...o });
  const lanes: TrailLane[] = [
    {
      crew: "kimi", name: "Kimi", hue: 1, via: "t3:kimi", kind: "t3", askerName: "Ada", mine: true, task: "Reconcile the unit prices with the supplier list", status: "working", doing: "filling “Prices”", started: t(140), ended: null, private: false,
      home: { id: "prices", name: "Unit prices" },
      sections: [{ id: "prices", name: "Unit prices", reads: 1, writes: 3 }, { id: "suppliers", name: "Suppliers", reads: 2, writes: 0 }],
      cards: [{ id: "c1", name: "Prices", section: "prices", writes: 3 }],
      steps: [
        tool({ at: t(120), tool: "read_board", label: "reading the board", read: true, ms: 40 }),
        tool({ at: t(110), tool: "concurrent_work", label: "seeing who else is at work", read: true, ms: 12, summary: "1 other agent is working on this grid now: Wren in “Cost report” …" }),
        tool({ at: t(90), tool: "read_card", label: "reading “Supplier list”", read: true, section: "suppliers", ms: 60, input: { id: "Supplier list" } }),
        tool({ at: t(70), tool: "read_card", label: "reading “Quotes”", read: true, section: "suppliers", ms: 30, ok: false, summary: "no card “Quotes” on this board" }),
        { kind: "thought", at: t(60), tool: "", label: "thinking", read: true, ok: true, section: null, card: null, summary: "The supplier list has two prices for the hub bearing; the newer quote is the one the BOM points at, so I'll take that and note the other.\n\nThe quotes card isn't on this board, so the older price stays as a note beside the cell rather than a second row." },
        tool({ at: t(40), tool: "set_cells", label: "filling “Prices”", section: "prices", card: "c1", ms: 210, input: { table: "Prices", range: "B2:B9" } }),
        tool({ at: t(4), tool: "set_cells", label: "filling “Prices”", section: "prices", card: "c1", ms: undefined }),
      ],
      files: [
        { path: "src/reconcile.ts", change: "changed", at: t(8), bytes: 2140 },
        { path: "data/suppliers.csv", change: "added", at: t(50), bytes: 812 },
      ],
      thread: "th1",
      plan: { goal: "Prices that match the supplier list", steps: [{ text: "Read the supplier list", status: "done" }, { text: "Fill the unit prices", status: "active" }, { text: "Note what didn't match", status: "pending" }] },
    },
    {
      crew: "wren", name: "Wren", hue: 2, via: "claude", kind: "council", askerName: "Kai", mine: false, task: "Total the cost per assembly", status: "working", doing: "filling “Cost per assembly”", started: t(200), ended: null, private: false,
      home: { id: "report", name: "Cost report" },
      sections: [{ id: "prices", name: "Unit prices", reads: 1, writes: 1 }, { id: "report", name: "Cost report", reads: 0, writes: 2 }],
      cards: [{ id: "c1", name: "Prices", section: "prices", writes: 1 }, { id: "c2", name: "Cost per assembly", section: "report", writes: 2 }],
      steps: [
        tool({ at: t(150), tool: "read_board", label: "reading the board", read: true }),
        tool({ at: t(80), tool: "set_cells", label: "filling “Prices”", section: "prices", card: "c1" }),
        tool({ at: t(20), tool: "add_table", label: "making “Cost per assembly”", section: "report", card: "c2" }),
        tool({ at: t(6), tool: "set_cells", label: "filling “Cost per assembly”", section: "report", card: "c2" }),
      ],
      files: [], thread: null, plan: null,
    },
    {
      crew: "tern", name: "Tern", hue: 4, via: "t3:claudeAgent", kind: "t3", askerName: "Ada", mine: true, task: "Pull the BOM out of the STEP export", status: "done", doing: "done", started: t(900), ended: t(400), private: false,
      home: { id: "bom", name: "BOM" },
      sections: [{ id: "bom", name: "BOM", reads: 1, writes: 2 }],
      cards: [{ id: "c3", name: "Parts", section: "bom", writes: 2 }],
      steps: [tool({ at: t(800), section: "bom", card: "c3", label: "making “Parts”" }), tool({ at: t(500), section: "bom", card: "c3", label: "filling “Parts”" })],
      files: [], thread: "th2", plan: null,
    },
  ];
  return (
    <div className="live-specimen" style={{ position: "relative" }} data-design-trail>
      <TrailSpecimen lanes={lanes} sections={sections} wires={wires} name="Rim drive" focus="kimi" now={now} />
    </div>
  );
}

/** a seat's last run, step by step: thoughts and answers in paragraphs, with room between steps (2026-12-02) */
function TraceSpecimen() {
  const at = Date.now() - 95_000;
  const run: TraceRun = {
    prompt: "Can you output the CSV from PartForm into the section on the right as a table.",
    status: "done",
    at,
    finishedAt: at + 21_000,
    events: [
      { type: "thinking", text: "PartForm's page is the Airform BOM card. Its Export CSV was pressed a minute ago, so the export is one of the card's lists now.\n\nThe section to its right is Design; the table goes there, wired from the card, so people can see where the rows come from." },
      { type: "tool", name: "card_outlets", input: { card: "pnl_5_h3qft" } },
      { type: "tool_result", name: "card_outlets", ok: true, summary: "2 lists: bom-export.csv (412 rows), Registered parts (50 rows)" },
      { type: "tool", name: "pull_outlet", input: { card: "pnl_5_h3qft", outlet: "page:part-number_name_qty", section: "Design" } },
      { type: "tool_result", name: "pull_outlet", ok: true, summary: "a table in Design, wired from Airform BOM · 412 rows" },
      { type: "text", text: "I put PartForm's CSV export in Design as a table: 412 rows, wired from the Airform BOM card.\n\nPress Export in PartForm again and the same table takes the new rows." },
    ] as TraceRun["events"],
  };
  return (
    <div className="live-specimen" style={{ maxWidth: 380 }} data-design-trace>
      <TraceView run={run} />
    </div>
  );
}

/** the sheet specimen: what a 460-wide section folds */
const DEMO_FOLDED = sectionTools({ id: "demo", name: "Notes" } as Section, { host: null, hostable: null, viewer: false, upload() {} }).filter((t) => ["map", "voice", "vm", "neuron"].includes(t.id));

/** the tailnet as the JetKVM specimens show it (#/design): one set up, one not yet, and a computer that isn't one */
const DEMO_TAILNET: Tailnet = {
  available: true,
  note: "2 JetKVMs on the tailnet",
  tailnet: "tail0.ts.net",
  peers: [
    { id: "a", name: "jetkvm", dns: "jetkvm.tail0.ts.net", os: "linux", online: true, kvm: { setUp: true, sku: "jetkvm-v2" } },
    { id: "b", name: "jetkvm-lab", dns: "jetkvm-lab.tail0.ts.net", os: "linux", online: true, kvm: { setUp: false } },
    { id: "c", name: "office-pc", dns: "office-pc.tail0.ts.net", os: "windows", online: true },
  ],
};

/**
 * A section's head and foot (2026-12-10, Josh: "remove the ribbon element and make it one line again, but keep the slight
 * zoom effect", then "make it trigger on the drop down icon on the top right side"): the same markup SectionView and SectionTools draw, static. One line of tools on the head; on a narrow
 * section what it can spare folds into ⋯; the foot's VM opens its menu.
 */
function SectionRibbonSpecimens() {
  const t = (glyph: React.ReactNode, cls = "") => <span className={"sec-tool " + cls}>{glyph}</span>;
  const head = (more?: boolean) => (
    <div className="section-head">
      <div className="sec-layout">
        <span className="sec-tool sec-layout-more">
          <LayoutGlyph />
        </span>
        <div className="sec-layout-items">
          {t("◫")}
          {t("⬓")}
          {t(<FitGlyph />)}
          {t("▦")}
        </div>
      </div>
      <div className="section-tools">
        <div className="sec-group sec-add">
          {t("⊞")}
          {t("◍")}
          {t("¶")}
          {t("T")}
          {!more && t(<MicGlyph size={14} />)}
          {!more && t("⇪")}
          {more && (
            <span className="sec-tool sec-more is-on">
              <MoreGlyph />
              <span className="sec-more-n">2</span>
            </span>
          )}
        </div>
        <div className="sec-group sec-meta">
          <span className="section-rest">
            <span className="sec-agents-chip">
              <CouncilGlyph size={14} />
              Council
            </span>
            <span className="sec-agents-chip sec-neuron-chip">
              <NeuronGlyph size={16} />
              In · out
            </span>
          </span>
        </div>
        <div className="sec-group sec-ends">
          <span className="sec-word sec-archive">
            <ArchiveGlyph />
            Archive
          </span>
          <span className="sec-word sec-delete">
            <TrashGlyph />
            Delete
          </span>
        </div>
      </div>
    </div>
  );
  const section = (w: number, h: number, name: string, place: string, more?: boolean) => (
    <div className="section-card oncall-static oncall-section is-chrome-open has-foot-out" style={{ width: w, height: h }} data-chrome="open">
      <div className="section-header" style={{ height: 42 }}>
        <span className="section-name">{name}</span>
        <span className="section-coords">{place}</span>
        <span className="section-count">3</span>
        <div className="sec-face-tools">
          {!FLOWFORM && (
            <span className="sec-run">
              <span className="sec-run-tool">
                <NeuronGlyph size={16} />
                <span>Neuron</span>
              </span>
              <span className="sec-run-tool">
                <span className="sec-foot-glyph"><AppGlyph /></span>
                <span>App</span>
              </span>
              <span className="sec-run-tool">
                <span className="sec-foot-glyph"><VmGlyph /></span>
                <span>VM</span>
              </span>
            </span>
          )}
          <span className="sec-face-btn sec-menu is-on">
            <SectionToolsGlyph />
          </span>
        </div>
      </div>
      {head(more)}
      {FLOWFORM && (
        <div className="section-foot is-out">
          <span className="sec-foot-tool">
            <span className="sec-foot-glyph">
              <VmGlyph />
            </span>
            VM
          </span>
          <span className="sec-foot-tool">
            <span className="sec-foot-glyph">◳</span>Open an app
          </span>
        </div>
      )}
    </div>
  );
  return (
    <>
      <div className="oncall-cell">
        {section(960, 240, "Design", "B1")}
        <div className="effect-label">
          A press on its menu, top right (only the menu; the pointer resting on it puts nothing out): the head pushes in from the panel's
          top, one line (its shape · what you add · its marks · Archive and Delete), inside the section; what it opens into (Neuron, App, VM) is on its face, one press each; what's on
          it zooms out from its top a little, no further than 98%, easing in and settling, no spring. The menu again, or
          Esc, puts it away
        </div>
      </div>
      <div className="oncall-cell">
        {section(560, 220, "Notes", "C1", true)}
        <div className="tool-sheet is-static" role="menu" aria-label="More tools for Notes">
          <ToolSheetBody title="Notes" tools={DEMO_FOLDED.slice(0, 2)} onPick={() => {}} />
        </div>
        <div className="effect-label">
          Narrow: under 760 px its shape folds to one press, and what it can spare (lowest first) folds into <b>⋯</b>, a sheet on the screen of
          tiles with a picture and a sentence each
        </div>
      </div>
      <div className="oncall-cell">
        <div className="tool-sheet vm-menu is-static" role="menu" aria-label="VM for Lab">
          <VmMenuBody choices={VM_CHOICES} onPick={() => {}} apps={HOSTED_SPECIMEN} />
        </div>
        <div className="effect-label">
          The foot's <b>VM</b>, pressed: Docker, Kiri or QEMU, lightest first, each with its weight in the machines' moss, or a JetKVM on the tailnet; and
          the apps a machine can host. Nothing starts until a person presses Start
        </div>
      </div>
    </>
  );
}

/** the bottom bar's three places, still (shell/GridToolbar.tsx draws the live one): far out, a section in use, a card picked */
function ToolbarSpecimens() {
  const places: Array<{ name: string; tools: Array<[string, string]> }> = [
    { name: "far out", tools: [["section", "A new section"]] },
    { name: "a section", tools: [["tools", "The section's tools"], ["neuron", "Neuron view"], ["lay-grid", "Grid"], ["lay-flow", "Flow"], ["lay-free", "Free"], ["frame", "Fill the screen with it"]] },
    { name: "a card", tools: [["float", "Free float"], ["pin-left", "Pin left"], ["pin-right", "Pin right"], ["neuron", "Neuron view"], ["full", "Full screen"]] },
  ];
  return (
    <div className="design-hud" data-design-hud>
      {places.map((pl, i) => (
        <div key={pl.name} className="hud" style={{ position: "relative", inset: "auto", left: 0, right: 0 }} data-design-place={pl.name}>
          <div className="hud-left">
            <span className="hud-round hud-search f-glass" aria-label="Search">
              <SearchGlyph size={16} />
            </span>
          </div>
          <ToolStrip
            place={pl.name}
            here={pl.tools.map(([id, label]) => ({ id, label, glyph: "", on: id === "lay-grid", run: () => {} }))}
            bar={DEFAULT_BAR}
            favs={i === 2 ? ["table", "voice"] : []}
            view={viewTools(() => {})}
          />
          <div className="hud-right">
            <span className="hud-talk f-glass">
              <MicGlyph size={15} />
              <span className="f-kbd">Space</span>
            </span>
            <span className="hud-round f-glass" aria-label="More">
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden fill="currentColor">
                <circle cx="3.5" cy="8" r="1.3" />
                <circle cx="8" cy="8" r="1.3" />
                <circle cx="12.5" cy="8" r="1.3" />
              </svg>
            </span>
            <span className="hud-round hud-council f-glass" aria-label="Council">
              <CouncilGlyph />
              <span className="hud-council-n">3</span>
            </span>
          </div>
        </div>
      ))}
      {/* each icon large, and the tray the media one opens into */}
      <div className="design-tool-art" data-design-tool-art>
        {(["note", "text", "table", "map", "media", "voice", "video", "area", "record-area", "app", "slack", "huddle"] as ToolArtId[]).map((id) => (
          <button key={id} type="button" className="mt-way" aria-label={id}>
            <ToolArt tool={id} size={32} />
            <span>{id}</span>
          </button>
        ))}
      </div>
      <div className="media-tray is-still" data-design-media-tray>
        <MediaTrayBody sectionId="" close={() => {}} />
      </div>
    </div>
  );
}

/** cards on a specimen section, in cells: a note, a big picture, a table (content px from lib/cellGrid.ts) */
const SPEC_CARDS: Item[] = [
  { id: "note", w: 3, h: 2, at: { c: 0, r: 0 } },
  { id: "pic", w: 6, h: 4, at: { c: 4, r: 0 } },
  { id: "table", w: 5, h: 3, at: { c: 0, r: 2 } },
];
const SPEC_LAYOUTS: { label: string; layout?: SectionLayout; open?: boolean; carry?: { id: string; w: number; h: number; to: GridPlace } }[] = [
  {
    label:
      "Cells, being set: the button beside Grid / Free opens Across (Auto, or 4, 6, 8, 12 cells across the section), Gap and Tidy. Each pick lays the cards out at once for everyone, and while it is open every cell shows: here eight across, each card on whole cells",
    layout: { columns: 8 },
    open: true,
  },
  {
    label: "A small card carried onto the big picture: it can't move a bigger card, so it lands in the nearest cells that cover none bigger than itself, and Lands here says where",
    carry: { id: "new", w: 2, h: 2, to: { c: 6, r: 1 } },
  },
  { label: "Airy: the same cards, cells 28 apart", layout: { gap: 28 } },
];

/** where a held card lands, on the paper's own dots: it follows the pointer, a cell at a time */
function LandingDemo() {
  const grid = gridSpec(0, 744);
  const card = { w: 3, h: 2 };
  const [at, setAt] = useState<GridPlace>({ c: 2, r: 0 });
  const land = rectOf({ ...at, ...card }, grid);
  return (
    <>
      <div
        className="section-card oncall-static oncall-section active"
        style={{ width: 800, height: 420 }}
        data-chrome="rest"
        data-design-landing
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const next = cellAtPx(e.clientX - box.left - 28 - land.w / 2, e.clientY - box.top - 28 - land.h / 2, grid, card.w);
          const r = Math.min(next.r, 2);
          if (next.c !== at.c || r !== at.r) setAt({ c: next.c, r });
        }}
      >
        <div className="section-body design-dots" style={{ position: "relative", height: 420, inset: 0 }}>
          <div className="section-content is-carrying" style={{ width: 800, height: 420 }}>
            <FlowLattice lattice={{ mode: "grid", grid, carry: land, next: null }} height={420} shown />
          </div>
        </div>
      </div>
      <div className="effect-label">Move the pointer over the paper. The threads both places share stay still, the new ones draw out dot to dot from where the landing was, and the rest fade.</div>
    </>
  );
}

/** a section's cells laid out by its own rules (lib/cellGrid.ts), with the cards drawn where they stand */
function SpecLattice({ items, height, layout, carry }: { items: Item[]; height: number; layout?: SectionLayout; carry?: { id: string; w: number; h: number; to: GridPlace } }) {
  const grid = gridSpec(0, 1500, layout);
  let cells = arrange(items, grid.cols);
  let landing = null;
  if (carry) {
    const r = carryTo(cells, carry.id, carry, carry.to, grid.cols);
    cells = r.cells;
    landing = rectOf(r.at, grid);
  }
  const note = firstFree([...cells.values()], grid.cols, 3, 2);
  const lattice: Lattice = { mode: "grid", grid, carry: landing, next: rectOf({ ...note, w: 3, h: 2 }, grid) };
  return (
    <>
      <FlowLattice lattice={lattice} height={height} shown />
      {[...cells].map(([id, c]) => {
        if (id === carry?.id) return null;
        const r = rectOf(c, grid);
        return <div key={id} className="design-lattice-card" style={{ left: 28 + r.x, top: 28 + r.y, width: r.w, height: r.h }} />;
      })}
    </>
  );
}
