/**
 * A section's right-click menu, for both renderers: the web section opens it
 * from its own surface (SectionView), and Rune's board from the grid's hit on
 * what Rune drew (GridViewport). One list, so the two can't drift.
 */

import { TEXT_PX } from "@foundation/protocol";
import { SECTION_MODE_INFO } from "../lib/sectionModes";
import { openNeuron } from "../neuron/open";
import { newCharacter } from "../lib/characterStudio";
import { addCollection, addCharacterPipeline } from "../lib/collections";
import { api } from "../lib/api";
import { activeBoard } from "../sync/board";
import { getUi, toast } from "../state/ui";
import { openNoteRecorder } from "../notes/open";
import { addSectionAs } from "./SectionStartPicker";
import { sectionStartDefault } from "../lib/sectionStart";
import {
  CONTENT_PAD,
  SECTION_HEADER,
  addNote,
  addText,
  NOTE_H,
  NOTE_W,
  addPanel,
  startMachine,
  startVm,
  startRemote,
  createMap,
  createTable,
  getState,
  levelUp,
  openLevel,
  requestRemoveSection,
  requestSnap,
  sectionCardRect,
  sectionFit,
  setActiveSection,
  setSectionHost,
  splitSection,
  splitSections,
  mergePlan,
  mergeSections,
  pickSection,
  setSectionMode,
  setTablesFolded,
  tidySection,
  modeOf,
  archivePlan,
  archiveSection,
  type PanelMeta,
  type Section,
} from "../state/store";
import { openAgentsPane } from "./SectionCrew";
import { askGrid, gridOfSection, openAsGrid } from "../lib/subgrid";
import { openGrid } from "../lib/grids";
import { keepAgentsCard } from "./SectionAgents";
import { setUi } from "../state/ui";
import type { MenuGroup, MenuItem } from "./menuLayout";
import { addChatPicker } from "../chat/gridChatPlace";
import { FLOWFORM } from "../backend/line";
import { newDrawing } from "../vector/drawings";
import { pingAboutSection } from "../chat/ping";
import { clipActs } from "./cardMenu";
import { keys } from "../lib/keys";
import { CHAT_CARD } from "../chat/gridChat";
import { logicMenuItems } from "../lib/logicNodes";
import { toolMenuItems } from "../lib/formTools";

export interface SectionMenuContext {
  /** where the menu was opened, on screen (the ping picker opens there) */
  screen?: { x: number; y: number };
  /** the app the section hosts, or the one card that could fill it */
  host: PanelMeta | null;
  hostable: PanelMeta | null;
  /** an opened section filling its own grid */
  isOpen: boolean;
  /** a section that is a grid of sections */
  isGrid: boolean;
  canRemove: boolean;
  /** open the file dialog for this section */
  upload(): void;
  /** with the section's own actions as a row of icons along the bottom (Rune's board, which has no bar to right-click) */
  withGrid?: boolean;
}

/** `pt`: where it was right-clicked, in the grid's world (live things land there, not in the flow) */
export function sectionMenuItems(section: Section, pt: { x: number; y: number } | null, { host, hostable, isOpen, isGrid, canRemove, upload, screen, withGrid }: SectionMenuContext): MenuItem[] {
  // live things land where you clicked, not in the flow
  const at = (w: number, h: number) => {
    const st = getState();
    if (!pt) return {};
    const card = sectionCardRect(st.grid, section);
    const f = sectionFit(section.id);
    // centred on the click (in the section's fitted content), kept inside what's visible of the section
    const roomW = (card.w - 2) / f - CONTENT_PAD * 2;
    const roomH = (card.h - 2 - SECTION_HEADER) / f - CONTENT_PAD * 2;
    const x = Math.min((pt.x - card.x - 1) / f - CONTENT_PAD - w / 2, roomW - w);
    const y = Math.min((pt.y - card.y - 1 - SECTION_HEADER) / f - CONTENT_PAD - h / 3, roomH - h);
    return { float: true, x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)) };
  };
  const channels = Object.values(getState().panels).filter((p) => p.panel === "slack" && p.channel);
  const tellSlack: MenuItem[] = channels.slice(0, 3).map((c) => ({
    icon: "↗",
    label: `Send ${c.name} a link here`,
    action: () =>
      void api(`/api/slack/channels/${c.channel}/share`, { method: "POST", json: { board: activeBoard()?.boardId ?? "company", objectId: section.host ?? section.id, title: section.name } })
        .then(() => toast(`Sent ${c.name} a link to ${section.name}`, "ok"))
        .catch((err) => toast((err as Error).message, "bad")),
  }));
  // where each sits (menuLayout.ts): Add and Live are two columns side by side; the grid's own actions are a
  // row of icon buttons along the bottom, each named on roll-over
  const tag = (group: MenuGroup, items: MenuItem[]): MenuItem[] => items.map((it) => ({ ...it, group }));
  return [
    // (2026-12-09, Josh: "the ping feature should be able to ping humans and agents so no need to have the council
    // feature in the context menu": Ping reaches a person or an agent, chat/ping.ts)
    // someone, in ChatForm, about this section (chat/ping.ts)
    { icon: "@", label: "Ping…", hint: "A person or an agent, in ChatForm, about this section", action: () => pingAboutSection(section.id, screen?.x ?? window.innerWidth / 2 - 150, screen?.y ?? 120) },
    // a card copied off a grid (lib/cardClipboard.ts) goes down where the section was right-clicked
    ...(clipActs.canPaste?.() ? [{ icon: "⎘", label: `Paste  ${keys("mod+V")}`, action: () => clipActs.paste?.(screen ?? undefined) }] : []),
    ...tag("add", [
    // each panel's caption says what's in it (2026-12-10, Josh: "the names of the categories should be more detailed")
    { heading: "Add to this section" },
    { icon: "¶", label: "Note", action: () => addNote(section.id, undefined, at(NOTE_W, NOTE_H)) },
    // a line of words set large, where you clicked (2026-12-12: here, not on the bottom bar)
    { icon: "T", label: "Text", action: () => addText(section.id, at(TEXT_PX * 6, TEXT_PX * 1.4)) },
    // a voice or video note opens the recorder (notes/); never a viewer's
    ...(getUi().role === "viewer" ? [] : [{ mark: "record" as const, icon: "◉", label: "Record note", action: () => openNoteRecorder(section.id) }]),
    { icon: "⊞", label: "Table", action: () => createTable(section.id) },
    { icon: "◍", label: "Map", action: () => createMap(section.id) },
    ...(FLOWFORM || getUi().role === "viewer" ? [] : [{ mark: "drawing" as const, icon: "✎", label: "Drawing", hint: "Shapes, lines, words and pictures you can edit", action: () => newDrawing(section.id) }]),
    { icon: "⇪", label: "Media", action: () => upload() },
    {
      mark: "app" as const,
      icon: "◳",
      label: "App or page",
      action: () => {
        setActiveSection(section.id);
        setUi({ command: true });
      },
    },
    ]),
    ...tag("live", [
    { heading: "Live: people, agents" },
    { icon: "✦", label: "Agents card", agent: true, action: () => keepAgentsCard(section.id, at(380, 440)) },
    { mark: "pane" as const, icon: "◨", label: "Agents", action: () => openAgentsPane(section.id) },
    { mark: "huddle" as const, icon: "◐", label: "Huddle", action: () => addPanel(section.id, { panel: "huddle", name: "Huddle", ...at(560, 420) }) },
    { mark: "channel" as const, icon: "#", label: "Chat channel", hint: "A ChatForm conversation, on the grid", action: () => void addChatPicker(section.id, at(CHAT_CARD.w, CHAT_CARD.h)) },
    { mark: "bridge" as const, icon: "#", label: "Slack channel", action: () => addPanel(section.id, { panel: "slack", name: "Slack", ...at(420, 520) }) },
    ...tellSlack,
    ]),
    ...tag("machines", [
    { heading: "Machines and computers" },
    // one VM, three weights (2026-12-02, Josh): the section bar holds them in one button
    { mark: "containers" as const, icon: "▣", label: "Docker VM", action: () => startMachine(section.id, at(760, 520), "docker") },
    { mark: "chip" as const, icon: "▣", label: "Kiri VM", action: () => startMachine(section.id, at(760, 520), "kiri") },
    { mark: "tower" as const, icon: "▣", label: "QEMU VM", action: () => startVm(section.id, at(800, 700)) },
    { mark: "remote" as const, icon: "▣", label: "JetKVM", hint: "Open a JetKVM on your tailnet", action: () => startRemote(section.id, at(480, 400)) },
    { icon: "⎈", label: "Kubernetes", hint: "A cluster: a server and two workers", action: () => void layCluster(section.id) },
    ]),
    ...tag("make", [
    { heading: "Characters, collections" },
    { icon: "☺", label: "3D character", action: () => void newCharacter(section.id, "model") },
    { mark: "mesh" as const, icon: "☺", label: "Mesh", hint: "A character as a mesh", action: () => void newCharacter(section.id, "mesh") },
    { icon: "❖", label: "Collection", action: () => addCollection(section.id, at(360, 420)) },
    { icon: "⇢", label: "Pipeline", hint: "The character pipeline: its nodes and a collection, laid in this section", action: () => void addCharacterPipeline(section) },
    ]),
    // logic nodes on the wires (lib/logicNodes.ts); never a viewer's
    ...(getUi().role === "viewer" ? [] : logicMenuItems(section.id, at)),
    // Vision's tools as cards (lib/formTools.ts); never a viewer's
    ...(getUi().role === "viewer" ? [] : toolMenuItems(section.id, at)),
    // the section's own actions are its bar's menu (sectionBarMenuItems); over its paper the menu is what goes on it
    ...(!withGrid ? [] : tag("grid", [
    ...(host
      ? [
          { icon: "⤢", label: "Fill the screen with it", action: () => requestSnap({ kind: "section" as const, id: section.id }) },
          // a grid's card: open it, or put it back (the undo of Open as its own grid); a hosted app's section can still become a grid
          ...(gridOfSection(host)
            ? [
                { icon: "▦", label: "Open the grid", action: () => openGrid(gridOfSection(host)!) },
                { mark: "putBack" as const, icon: "⤓", label: "Put the grid back into this section…", action: () => askGrid(section.id, "back") },
              ]
            : isOpen
              ? []
              : [{ icon: "▦", label: "Open as its own grid", action: () => askGrid(section.id) }]),
        ]
      : isOpen
        ? [{ icon: "⤡", label: "Back up a level", action: () => levelUp() }]
        : [{ icon: "⤢", label: isGrid ? "Open its grid" : "Open as its own grid", action: () => (isGrid ? openLevel(section.id) : openAsGrid(section.id, host)) }]),
    { icon: "⌬", label: "Neuron view: what flows in and out", action: () => openNeuron({ kind: "section", id: section.id }) },
    { mark: "addLeft" as const, icon: "←", label: "Insert section left", action: () => addSectionAs(section.id, "left", sectionStartDefault()) },
    { mark: "addRight" as const, icon: "→", label: "Insert section right", action: () => addSectionAs(section.id, "right", sectionStartDefault()) },
    { mark: "addAbove" as const, icon: "↑", label: "Insert section above", action: () => addSectionAs(section.id, "above", sectionStartDefault()) },
    { mark: "addBelow" as const, icon: "↓", label: "Insert section below", action: () => addSectionAs(section.id, "below", sectionStartDefault()) },
    { icon: "◫", label: "Split column", action: () => splitSection(section.id, "h") },
    { icon: "⬓", label: "Split row", action: () => splitSection(section.id, "v") },
    ...(host
      ? [{ icon: "◱", label: `Show ${host.name} as a card`, action: () => setSectionHost(section.id, null) }]
      : hostable
        ? [{ icon: "◳", label: `Let ${hostable.name} fill the section`, action: () => setSectionHost(section.id, hostable.id) }]
        : []),
    {
      icon: "🗑",
      label: "Remove section…",
      danger: true,
      disabled: !canRemove,
      action: () => requestRemoveSection(section.id),
    },
    ])),
  ];
}

/**
 * The menu over a section's bar (2026-12-09, Josh: "context menu when over the bar should show more of the features
 * of the section"): the section itself, in words. Its name, how it is framed and opened, how its cards lie, what
 * flows through it and who works in it, the sections around it, and removing it.
 */
export function sectionBarMenuItems(section: Section, { host, hostable, isOpen, isGrid, canRemove, rename }: Pick<SectionMenuContext, "host" | "hostable" | "isOpen" | "isGrid" | "canRemove"> & { rename(): void }): MenuItem[] {
  const id = section.id;
  const viewer = getUi().role === "viewer";
  const grid = host ? gridOfSection(host) : null;
  return [
    ...(viewer ? [] : [{ icon: "✎", label: "Rename…", action: rename }]),
    { icon: "⤢", label: "Fit", action: () => requestSnap({ kind: "section" as const, id }) },
    ...(isOpen
      ? [{ icon: "⤡", label: "Back up a level", action: () => levelUp() }]
      : grid
        ? [
            { icon: "▦", label: "Open the grid", action: () => openGrid(grid) },
            { mark: "putBack" as const, icon: "⤓", label: "Put the grid back…", action: () => askGrid(id, "back") },
          ]
        : [{ icon: "▦", label: isGrid ? "Open its grid" : "Open as its own grid", action: () => (isGrid ? openLevel(id) : host ? askGrid(id) : openAsGrid(id, host)) }]),
    ...(host || isGrid || viewer
      ? []
      : [
          { divider: true as const },
          { heading: "How its cards lie" },
          ...SECTION_MODE_INFO.map((m) => ({ icon: m.mark, label: m.label, on: modeOf(section) === m.mode, hint: m.tip, row: "lay", short: m.label, action: () => setSectionMode(id, m.mode) })),
          // re-organizing is a press, never what a switch of mode does (2026-12-14, Josh); each mode keeps its own places
          { mark: "tidy" as const, icon: "▤", label: "Tidy", hint: TIDY_HINT[modeOf(section)], action: () => tidySection(id) },
          ...foldItems(id),
        ]),
    { divider: true as const },
    { icon: "⌬", label: "Neuron view", hint: "What flows in and out", action: () => openNeuron({ kind: "section", id }) },
    { mark: "pane" as const, icon: "◨", label: "Agents", action: () => openAgentsPane(id) },
    ...(host
      ? [{ icon: "◱", label: "Show as a card", action: () => setSectionHost(id, null) }]
      : hostable
        ? [{ icon: "◳", label: "Fill the section", action: () => setSectionHost(id, hostable.id) }]
        : []),
    ...(viewer
      ? []
      : [
          { divider: true as const },
          { heading: "Split and insert" },
          { icon: "◫", label: "Split into two columns", row: "shape", action: () => splitSection(id, "h") },
          { icon: "⬓", label: "Split into two rows", row: "shape", action: () => splitSection(id, "v") },
          { mark: "addLeft" as const, icon: "←", label: "Insert a section left", row: "shape", gap: true, action: () => addSectionAs(id, "left", sectionStartDefault()) },
          { mark: "addRight" as const, icon: "→", label: "Insert a section right", row: "shape", action: () => addSectionAs(id, "right", sectionStartDefault()) },
          { mark: "addAbove" as const, icon: "↑", label: "Insert a section above", row: "shape", action: () => addSectionAs(id, "above", sectionStartDefault()) },
          { mark: "addBelow" as const, icon: "↓", label: "Insert a section below", row: "shape", action: () => addSectionAs(id, "below", sectionStartDefault()) },
          { divider: true as const },
          { icon: "☐", label: "Pick  Shift+click", hint: "Pick it with others, to merge or split them", action: () => pickSection(id) },
          // off the grid with every card kept, restored from the grid's ⓘ; not an opened section's (2026-12-09)
          ...(isOpen ? [] : [archiveItem(id)]),
          { icon: "🗑", label: "Delete…", danger: true, disabled: !canRemove, action: () => requestRemoveSection(id) },
        ]),
  ];
}

/** its tables folded to their bars, or opened, all at once: whichever there is something to do */
function foldItems(id: string): MenuItem[] {
  const tables = Object.values(getState().tables).filter((t) => t.sectionId === id && !t.pinned);
  const folded = tables.filter((t) => t.folded).length;
  const all = tables.length === 1 ? "its table" : "its tables";
  return [
    ...(folded < tables.length ? [{ icon: "▸", label: `Fold ${all}`, hint: "To their bars; what reads them keeps drawing", action: () => setTablesFolded(id, true) }] : []),
    ...(folded ? [{ icon: "▾", label: `Open ${all}`, action: () => setTablesFolded(id, false) }] : []),
  ];
}

/** what Tidy does in each mode (store.tidySection) */
const TIDY_HINT = {
  grid: "Pack every card up, in reading order",
  flow: "Order the cards as they read now, top to bottom",
  free: "Stand every card clear of the others",
} as const;

/** Archive, on a menu: off the grid with every card kept; when it can't be, the row says why and is not pressed */
function archiveItem(id: string): MenuItem {
  const plan = archivePlan(id);
  const name = getState().sections[id]?.name ?? "section";
  return "why" in plan
    ? { icon: "⊟", label: `Archive: ${plan.why.toLowerCase()}`, disabled: true, action: () => {} }
    : { icon: "⊟", label: "Archive", hint: "Off the grid, every card kept", action: () => archiveSection(id) && toast(`${name} is archived, every card kept. Restore it from the grid's ⓘ`, "ok") };
}

/**
 * The menu of several sections picked together with Shift (2026-12-09, Josh: "a right click context menu that allows
 * me to merge or split them"). Merge is offered only when they make a rectangle between them; why not is said.
 */
export function pickedSectionsMenu(ids: string[]): MenuItem[] {
  const plan = mergePlan(ids);
  const n = ids.length;
  return [
    { mark: "merge" as const, icon: "▭", label: "why" in plan ? `Merge into one: ${plan.why.toLowerCase()}` : `Merge ${n}`, disabled: "why" in plan, action: () => void mergeSections(ids) },
    { icon: "◫", label: "Split columns", action: () => splitSections(ids, "h") },
    { icon: "⬓", label: "Split rows", action: () => splitSections(ids, "v") },
    { divider: true },
    { icon: "✕", label: "Clear", action: () => pickSection(null, "clear") },
  ];
}

/** a Kubernetes cluster's cards laid in a section: a server and two workers, nothing running until a person starts it */
function layCluster(sectionId: string) {
  const board = activeBoard()?.boardId;
  if (!board) return;
  void api<{ cluster: string }>(`/api/boards/${encodeURIComponent(board)}/clusters`, { method: "POST", json: { section: sectionId, workers: 2 } })
    .then(() => toast("A Kubernetes cluster is laid: a server and two workers. Start the cluster on any of them.", "ok"))
    .catch((e: Error) => toast(e.message, "bad"));
}
