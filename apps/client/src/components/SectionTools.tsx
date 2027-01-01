/**
 * A section's tools (DESIGN.md "Section header"). Since 2026-12-09 (Josh: "separate the primitives bar from the
 * neuron, agent council icons, and also separate the vm and the open app … into a bottom bar for the section") they
 * stand in three places: the primitives bar on the header (what you add: a table, a map, a note, text, a voice note,
 * a file), the section's own marks to its right (its council, its neuron view, its clock; SectionView hands the chips
 * in as `marks`), then Archive and Delete, and the foot bar along the section's bottom edge (`SectionFoot`: a VM, an
 * app or page). Since the later review that day the head and the foot are out only while the section's menu is
 * pressed (SectionView "Section tools"): they push out from behind the panel and the panel moves in to make room.
 * When the section is too narrow for all of them, the ones it can spare fold into
 * one More button (lib/toolFold.ts decides which), and More opens a sheet drawn on
 * the screen, not scaled with the grid: each folded tool as a tile with a picture
 * of what it makes and a sentence on what it does (2026-12-01, Josh).
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { FLOWFORM } from "../backend/line";
import { keys } from "../lib/keys";
import { LINE, RIBBON, RIBBON_WORDS, foldTools, ribbonRooms, showsNames } from "../lib/toolFold";
import { openNoteRecorder } from "../notes/open";
import { PanelActions } from "../panels/PanelView";
import { MicGlyph } from "../shell/glyphs";
import { SectionClock } from "../timeline/SectionTimeline";
import { setUi, useUi } from "../state/ui";
import { addNote, addText, createMap, createTable, setActiveSection, setSectionHost, startMachine, startRemote, startVm, type PanelMeta, type Section } from "../state/store";
import { FullscreenButton } from "./Fullscreen";
import { RibbonFace } from "./RibbonFace";
import { hostApp, useHostedApps, type HostedMenuApp } from "../panels/MachineHosted";
import "./section-tools.css";
import "./section-ribbon.css";

type Group = "add" | "machines";
/** the tools that stand on the section's foot bar, not its header */
const FOOT_TOOLS = new Set(["app", "fill", "vm"]);
export type ToolArtKind = "empty" | "app" | "fill" | "table" | "map" | "note" | "text" | "voice" | "upload" | "machine" | "os" | "card" | "neuron";

/** what a VM is made of, lightest first: the section's one VM button offers these (2026-12-02, Josh) */
export type VmKind = "docker" | "kiri" | "qemu" | "tailnet";
export interface VmChoice {
  kind: VmKind;
  name: string;
  /** 0: nothing runs here, it opens another computer (a JetKVM on the tailnet) */
  weight: 0 | 1 | 2 | 3;
  weightWord: "Light" | "Medium" | "Heavy" | "Remote";
  desc: string;
}
export const VM_CHOICES: VmChoice[] = [
  { kind: "docker", name: "Docker", weight: 1, weightWord: "Light", desc: "A container on this computer's Docker. Up in seconds, sharing its kernel." },
  { kind: "kiri", name: "Kiri", weight: 2, weightWord: "Medium", desc: "Linux in Kiri's small VM, with a disk of its own and a shared terminal." },
  { kind: "qemu", name: "QEMU", weight: 3, weightWord: "Heavy", desc: "A whole operating system from an ISO: a desktop, windows and a mouse." },
  // 2026-12-11, Josh: "use just tailscale and jetkvm to do the remoting"
  { kind: "tailnet", name: "JetKVM", weight: 0, weightWord: "Remote", desc: "A computer through its JetKVM, over Tailscale: its screen and keys in a window of their own." },
];
export function startVmKind(sectionId: string, kind: VmKind) {
  if (kind === "qemu") startVm(sectionId);
  else if (kind === "tailnet") startRemote(sectionId);
  else startMachine(sectionId, {}, kind);
}

export interface SecTool {
  id: string;
  group: Group;
  /** higher stays on the bar longer (lib/toolFold.ts) */
  keep: number;
  /** its name on the sheet */
  title: string;
  /** its name on the ribbon, where the sheet's is too long for it */
  word?: string;
  /** its roll-over on the bar */
  tip: string;
  /** the sheet's sentence */
  desc: string;
  glyph: ReactNode;
  art: ToolArtKind;
  run(): void;
  kbd?: string;
  cls?: string;
  /** a hook for tests and other code (data-note-open, …) */
  data?: string;
  /** pressed on the bar it opens these as a menu; folded, each is a tile of its own */
  choices?: VmChoice[];
  pick?(kind: VmKind): void;
}

const GROUP_NAME: Record<Group, string> = { add: "Add", machines: "Machines and how it shows" };

export function sectionTools(section: Section, { host, hostable, viewer, upload }: { host: PanelMeta | null; hostable: PanelMeta | null; viewer: boolean; upload(): void }): SecTool[] {
  const id = section.id;
  const out: SecTool[] = [];
  if (hostable)
    out.push({ id: "fill", group: "add", keep: 9, title: `Let ${hostable.name} fill it`, tip: `Let ${hostable.name} fill the section`, desc: `The section becomes ${hostable.name}: the app takes the whole of it, edge to edge.`, glyph: "◳", art: "fill", run: () => setSectionHost(id, hostable.id) });
  if (!host)
    out.push({
      id: "app",
      group: "add",
      keep: 9,
      title: "App or web page",
      tip: "Open an app or link",
      desc: "Open an app, a site or a link here. It runs live, and everyone on the grid sees it.",
      glyph: "◳",
      art: "app",
      kbd: keys("mod+L"),
      run: () => {
        setActiveSection(id);
        setUi({ command: true });
      },
    });
  out.push(
    { id: "table", group: "add", keep: 7, title: "Table", tip: "Add a table", desc: "Rows and columns you and the agents fill in together. Paste a list and it becomes one.", glyph: "⊞", art: "table", run: () => createTable(id) },
    { id: "map", group: "add", keep: 4, title: "Map", tip: "Add a map", desc: "A live map with places pinned on it: sites, people, deliveries.", glyph: "◍", art: "map", run: () => createMap(id) },
    { id: "note", group: "add", keep: 8, title: "Note", tip: "Add a note", desc: "A page of writing: headings, lists, links and pictures, edited by everyone at once.", glyph: "¶", art: "note", run: () => addNote(id) },
    { id: "text", group: "add", keep: 8, title: "Text", tip: "Add text", desc: `Enter starts a line. ${keys("mod+Enter")} finishes. Drag a corner to resize the text or use its buttons to add emoji and effects.`, glyph: "T", art: "text", run: () => addText(id) },
  );
  // a voice or video note (notes/): never a viewer's; it opens the recorder, not the microphone
  if (!viewer)
    out.push({ id: "voice", group: "add", keep: 5, title: "Voice or video note", word: "Voice", tip: "Leave a voice or video note", desc: "Record yourself talking. It's kept with its words written out, for whoever comes next.", glyph: <MicGlyph size={14} />, art: "voice", data: "data-note-open", run: () => openNoteRecorder(id) });
  out.push(
    { id: "upload", group: "add", keep: 6, title: "Image, video or file", word: "File", tip: "Upload an image or video", desc: "Drop in a picture, a film or any file. Uploads are archived, never deleted.", glyph: "⇪", art: "upload", kbd: keys("mod+U"), run: upload },
    {
      id: "vm",
      group: "machines",
      keep: 2,
      title: "VM",
      tip: "Add a VM here: Docker, Kiri, QEMU, or a JetKVM",
      desc: "A machine in the section. Nothing starts until you press Start.",
      glyph: <VmGlyph />,
      art: "machine",
      cls: "sec-vm",
      choices: VM_CHOICES,
      pick: (kind) => startVmKind(id, kind),
      run: () => startVmKind(id, "kiri"),
    },
  );
  if (host)
    out.push({ id: "card", group: "machines", keep: 5, title: `${host.name} as a card`, tip: `Show ${host.name} as a card`, desc: `${host.name} steps back into a card, so the section can hold other things beside it.`, glyph: "◱", art: "card", run: () => setSectionHost(id, null) });
  return out;
}

export function SectionTools({
  section,
  host,
  hostable,
  isOpen,
  canRemove,
  archiveWhy,
  upload,
  onRemove,
  onArchive,
  marks,
  ribbon,
}: {
  section: Section;
  host: PanelMeta | null;
  hostable: PanelMeta | null;
  isOpen: boolean;
  canRemove: boolean;
  /** why it can't be archived (null: it can) */
  archiveWhy: string | null;
  upload(): void;
  /** Delete: asks first (the section's confirm pop) */
  onRemove(): void;
  onArchive(): void;
  /** the section's own marks (its council, its neuron view), drawn after the primitives bar */
  marks?: ReactNode;
  /** two rows (2026-12-27, Josh: "give it a little more room, perhaps two rows … a more ribbon like interface"): the
      section's marks lead as tiles, then what you add, its shape (handed in), and Archive over Delete */
  ribbon?: { shape: ReactNode };
}) {
  const viewer = useUi().role === "viewer";
  // a section an app fills has no foot (the app is its foot): its VM stays on the bar
  const tools = sectionTools(section, { host, hostable, viewer, upload }).filter((t) => !!host || !FOOT_TOOLS.has(t.id));
  const barRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const rooms = useToolRoom(barRef, !!ribbon);
  const words = !!ribbon && showsNames(tools, rooms.words);
  const { shown, folded } = foldTools(tools, words ? rooms.words : rooms.marks, !ribbon ? LINE : words ? RIBBON_WORDS : RIBBON);
  const [sheet, setSheet] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLButtonElement | null>(null);
  const menuTool = menu ? shown.find((t) => t.id === menu && t.choices) : undefined;
  useEffect(() => {
    if (!folded.length) setSheet(false);
  }, [folded.length]);
  useEffect(() => {
    if (menu && !menuTool) setMenu(null);
  }, [menu, menuTool]);

  const button = (t: SecTool) =>
    t.choices ? (
      <button
        key={t.id}
        className={"sec-tool sec-has-menu " + (t.cls ?? "") + (menu === t.id ? " is-on" : "")}
        data-tip={menu === t.id ? undefined : t.tip}
        aria-label={t.tip}
        aria-haspopup="menu"
        aria-expanded={menu === t.id}
        data-tool={t.id}
        onClick={(e) => {
          menuRef.current = e.currentTarget;
          setSheet(false);
          setMenu((m) => (m === t.id ? null : t.id));
        }}
      >
        {t.glyph}
      </button>
    ) : (
      <button key={t.id} className={"sec-tool " + (t.cls ?? "")} data-tip={t.tip} data-kbd={t.kbd} aria-label={t.tip} {...(t.data ? { [t.data]: "" } : {})} onClick={t.run}>
        {ribbon ? <RibbonFace glyph={t.glyph} word={t.word ?? t.title} /> : t.glyph}
      </button>
    );
  const group = (g: Group) => shown.filter((t) => t.group === g).map(button);

  // the section's own marks, how the app shows full screen and the clock never fold
  const meta = (
    <div className="sec-group sec-meta sec-fixed">
      {marks}
      {host && <FullscreenButton id={host.id} />}
      {!ribbon && <SectionClock sectionId={section.id} variant="tool" />}
    </div>
  );

  return (
    <div ref={barRef} className={"section-tools" + (ribbon ? " is-ribbon" : "") + (words ? " has-words" : "") + (sheet || menuTool ? " is-sheet" : "")} role="toolbar" aria-label={`${section.name} tools`}>
      {ribbon && meta}
      {/* the hosted app's own: repo, MCP, open */}
      {host && (
        <div className="sec-group sec-fixed">
          <PanelActions panel={host} ask={false} />
        </div>
      )}
      <div className="sec-group sec-add" role="group" aria-label="Add to the section">{group("add")}</div>
      <div className="sec-group">{group("machines")}</div>
      {folded.length > 0 && (
        <div className="sec-group sec-add">
          <button
            ref={moreRef}
            type="button"
            className={"sec-tool sec-more" + (sheet ? " is-on" : "")}
            data-tip={sheet ? undefined : `${folded.length} more: ${folded.map((t) => t.title.toLowerCase()).join(", ")}`}
            aria-label={`${folded.length} more tools`}
            aria-haspopup="menu"
            aria-expanded={sheet}
            data-sec-more
            onClick={() => {
              setMenu(null);
              setSheet((s) => !s);
            }}
          >
            <MoreGlyph />
            <span className="sec-more-n">{folded.length}</span>
          </button>
        </div>
      )}
      {ribbon ? (
        <div className="sec-group sec-shape sec-fixed">
          {ribbon.shape}
          <SectionClock sectionId={section.id} variant="tool" word="Timeline" />
        </div>
      ) : (
        meta
      )}
      {/* Archive and Delete, last on the head, in words (2026-12-09, Josh: "two new buttons, archive and delete at this
          point in the grey header"); never a viewer's, never an opened section's, and Delete asks first */}
      {!viewer && !isOpen && (
        <div className="sec-group sec-ends sec-fixed" role="group" aria-label={`Archive or delete ${section.name}`}>
          <button
            type="button"
            className="sec-word sec-archive"
            data-tip={archiveWhy ?? "Take it off the grid, keeping every card. Restore it from the grid's ⓘ"}
            aria-label={`Archive ${section.name}`}
            disabled={!!archiveWhy}
            data-sec-archive
            onClick={onArchive}
          >
            <ArchiveGlyph />
            Archive
          </button>
          <button
            type="button"
            className="sec-word sec-delete"
            data-tip={canRemove ? "Delete it and everything in it (asks first)" : "A grid keeps at least one section"}
            aria-label={`Delete ${section.name}…`}
            disabled={!canRemove}
            data-sec-delete
            onClick={onRemove}
          >
            <TrashGlyph />
            Delete
          </button>
        </div>
      )}
      {sheet && <ToolSheet anchor={moreRef} title={section.name} tools={folded} onClose={(refocus) => {
        setSheet(false);
        if (refocus) moreRef.current?.focus();
      }} />}
      {menuTool && (
        <Popover anchor={menuRef} className="tool-sheet vm-menu" label={`${menuTool.title} for ${section.name}`} focus=".vm-choice" cols={() => 1} onClose={(refocus) => {
          setMenu(null);
          if (refocus) menuRef.current?.focus();
        }}>
          {(close) => <VmMenuBody choices={menuTool.choices!} onPick={(c) => {
            close();
            menuTool.pick?.(c.kind);
          }} />}
        </Popover>
      )}
    </div>
  );
}

/**
 * The section's foot bar (2026-12-09): what runs in the section rather than sits in it. A VM (Docker, Kiri, QEMU, a
 * JetKVM; nothing starts until a person presses Start on its card) and an app or web page; a lone app
 * card is offered the whole section. It pushes up out from behind the section's bottom edge on the carrier while the
 * section's menu is pressed, with the head (App.css ".section-head", section-tools.css ".section-foot"). A section that
 * an app fills has none (the app is its foot), and neither has a viewer's.
 *
 * On Foundation these stand on the section's face since 2026-12-28 (`SectionRun`; Josh: "bring up neuron view, or the
 * option to load a full app or vm back to the top level again"), and there is no foot. Foundation Beta keeps it.
 */
export function hasSectionFoot({ host, viewer }: { host: PanelMeta | null; viewer: boolean }): boolean {
  return FLOWFORM && !viewer && !host;
}

/** the section's menu: a panel with its head and foot out */
export function SectionToolsGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
      <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />
    </svg>
  );
}

/** archive: a box with its lid */
export function ArchiveGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="1.75" y="2.5" width="12.5" height="3.5" rx="1" />
      <path d="M3 6v6.5a1 1 0 001 1h8a1 1 0 001-1V6M6.5 8.75h3" />
    </svg>
  );
}

/** delete: a bin */
export function TrashGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9a1 1 0 001 .9h4.6a1 1 0 001-.9L12 4M6.75 6.75v4.5M9.25 6.75v4.5" />
    </svg>
  );
}
export function SectionFoot({ section, host, hostable, open }: { section: Section; host: PanelMeta | null; hostable: PanelMeta | null; open: boolean }) {
  const viewer = useUi().role === "viewer";
  if (!hasSectionFoot({ host, viewer })) return null;
  return (
    <div className={"section-foot" + (open ? " is-out" : "")} role="toolbar" aria-label={`Run in ${section.name}`} data-section-foot inert={!open} onPointerDown={(e) => e.stopPropagation()}>
      <RunTools section={section} hostable={hostable} open={open} className="sec-foot-tool" words={{ vm: "VM", app: "Open an app" }} />
    </div>
  );
}

/**
 * What the section can open into, on its face, one press each: its neuron view (`children`), an app or page, a VM, and
 * for a lone app card the whole section. A viewer has the neuron view alone, and so has a section an app fills or that
 * is a grid. Nothing runs from here: a VM's card waits for a person's Start. Narrow, they keep their marks and lose
 * their words (section-tools.css).
 */
export function SectionRun({ section, host, hostable, grid, children }: { section: Section; host: PanelMeta | null; hostable: PanelMeta | null; grid: boolean; children: ReactNode }) {
  const viewer = useUi().role === "viewer";
  return (
    <span className="sec-run" role="toolbar" aria-label={`Open in ${section.name}`} data-sec-run>
      {children}
      {!viewer && !host && !grid && <RunTools section={section} hostable={hostable} open className="sec-run-tool" words={{ vm: "VM", app: "App", fill: "Fill" }} />}
    </span>
  );
}

const RUN_GLYPH: Record<string, ReactNode> = { app: <AppGlyph />, fill: <FillGlyph /> };

/** the VM and app buttons, and the VM's menu, wherever they stand */
function RunTools({ section, hostable, open, className, words }: { section: Section; hostable: PanelMeta | null; open: boolean; className: string; words: Record<string, string> }) {
  const tools = sectionTools(section, { host: null, hostable, viewer: false, upload: () => {} }).filter((t) => FOOT_TOOLS.has(t.id));
  const [menu, setMenu] = useState(false);
  const vmRef = useRef<HTMLButtonElement | null>(null);
  const vm = tools.find((t) => t.choices);
  const hosted = useHostedApps(menu);
  useEffect(() => {
    if (!open) setMenu(false);
  }, [open]);
  return (
    <>
      {tools.map((t) => (
        <button
          key={t.id}
          ref={t.choices ? vmRef : undefined}
          type="button"
          className={`${className} ${t.cls ?? ""}${t.choices && menu ? " is-on" : ""}`}
          data-tip={t.choices && menu ? undefined : t.tip}
          data-kbd={t.kbd}
          aria-label={t.tip}
          aria-haspopup={t.choices ? "menu" : undefined}
          aria-expanded={t.choices ? menu : undefined}
          data-tool={t.id}
          onClick={t.choices ? () => setMenu((m) => !m) : t.run}
        >
          <span className="sec-foot-glyph" aria-hidden>
            {(!FLOWFORM && RUN_GLYPH[t.id]) || t.glyph}
          </span>
          <span>{words[t.id] ?? t.title}</span>
        </button>
      ))}
      {menu && vm && (
        <Popover anchor={vmRef} className="tool-sheet vm-menu" label={`${vm.title} for ${section.name}`} focus=".vm-choice" cols={() => 1} onClose={(refocus) => {
          setMenu(false);
          if (refocus) vmRef.current?.focus();
        }}>
          {(close) => <VmMenuBody choices={vm.choices!} onPick={(c) => {
            close();
            vm.pick?.(c.kind);
          }} apps={hosted.apps} onHost={(a) => {
            close();
            void hostApp(section.id, a.name);
          }} />}
        </Popover>
      )}
    </>
  );
}

/** an app or page: a window with its bar */
export function AppGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="1.75" y="2.5" width="12.5" height="11" rx="1.75" />
      <path d="M1.75 6h12.5M4.25 4.25h.01M6.25 4.25h.01" />
    </svg>
  );
}

/** a card let out to fill its section */
function FillGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="1.75" y="2.5" width="12.5" height="11" rx="1.75" />
      <path d="M9.5 5h2.25v2.25M11.75 5 9 7.75M6.5 11H4.25V8.75M4.25 11 7 8.25" />
    </svg>
  );
}

/**
 * The room the foldable tools have: the header's width, less its padding, what
 * else sits in it (name, pills, the layout bar), the gaps between them and the
 * parts of this bar that never fold. Widths are layout widths, so the camera's
 * zoom doesn't change what folds.
 */
const ANY = { marks: Infinity, words: -Infinity };
function useToolRoom(barRef: React.RefObject<HTMLDivElement | null>, ribbon: boolean): { marks: number; words: number } {
  const [rooms, setRooms] = useState(ANY);
  const measure = useCallback(() => {
    const bar = barRef.current;
    const head = bar?.parentElement;
    if (!bar || !head) return;
    const hs = getComputedStyle(head);
    let used = parseFloat(hs.paddingLeft) + parseFloat(hs.paddingRight);
    let flow = 0;
    for (const el of Array.from(head.children) as HTMLElement[]) {
      if (el === bar) continue;
      const pos = getComputedStyle(el).position;
      if (pos === "absolute" || pos === "fixed") continue;
      // its full width, not what it shrank to: the tools fold before the name gives way
      used += Math.max(el.offsetWidth, el.scrollWidth);
      flow++;
    }
    used += (parseFloat(hs.columnGap) || 0) * flow;
    const bs = getComputedStyle(bar);
    used += parseFloat(bs.paddingLeft) + parseFloat(bs.paddingRight) + parseFloat(bs.borderLeftWidth) + parseFloat(bs.borderRightWidth);
    let fixed = 0;
    let groups = 0;
    for (const el of Array.from(bar.querySelectorAll<HTMLElement>(":scope > .sec-fixed")))
      if (el.offsetWidth) {
        fixed += el.offsetWidth;
        groups++;
      }
    const width = Math.floor(head.clientWidth - used - 2);
    const away = bar.querySelector<HTMLElement>(".sec-layout-more")?.offsetWidth;
    const shape = away ? 0 : Math.ceil(Array.from(bar.querySelectorAll<HTMLElement>(".sec-shape .sec-tool")).filter((el) => el.offsetWidth).length / RIBBON.rows);
    const next = ribbon ? ribbonRooms({ width, fixed, groups, shape, named: bar.classList.contains("has-words") }) : { marks: width - fixed - groups * LINE.rule, words: -Infinity };
    setRooms((r) => (r.marks === next.marks && r.words === next.words ? r : next));
  }, [barRef, ribbon]);

  useLayoutEffect(() => {
    const bar = barRef.current;
    const head = bar?.parentElement;
    if (!bar || !head) return;
    const ro = new ResizeObserver(measure);
    const watch = () => {
      ro.disconnect();
      ro.observe(head);
      for (const el of Array.from(head.children)) if (el !== bar) ro.observe(el);
      for (const el of Array.from(bar.querySelectorAll(":scope > .sec-fixed"))) ro.observe(el);
    };
    watch();
    // the name turns into an input while renaming, pills come and go
    const mo = new MutationObserver(() => {
      watch();
      measure();
    });
    mo.observe(head, { childList: true });
    mo.observe(bar, { childList: true });
    measure();
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [barRef, measure]);
  return rooms;
}

/** the sheet of folded tools: on the screen under More, kept inside the window */
function ToolSheet({ anchor, title, tools, onClose }: { anchor: React.RefObject<HTMLButtonElement | null>; title: string; tools: SecTool[]; onClose(refocus: boolean): void }) {
  return (
    <Popover
      anchor={anchor}
      className="tool-sheet"
      label={`More tools for ${title}`}
      focus=".tool-tile"
      cols={(el) => getComputedStyle(el.querySelector(".tool-sheet-grid")!).gridTemplateColumns.split(" ").length}
      onClose={onClose}
    >
      {(close) => (
        <ToolSheetBody
          title={title}
          tools={tools}
          onPick={(t, kind) => {
            close();
            if (kind && t.pick) t.pick(kind);
            else t.run();
          }}
        />
      )}
    </Popover>
  );
}

/**
 * A menu drawn on the screen (not scaled with the grid) under its button, kept
 * inside the window: the More sheet and the VM menu. A press or the wheel outside
 * it, or the window resizing, closes it; arrows move between its `focus` items.
 */
function Popover({
  anchor,
  className,
  label,
  focus,
  cols,
  onClose,
  children,
}: {
  anchor: React.RefObject<HTMLButtonElement | null>;
  className: string;
  label: string;
  focus: string;
  cols(el: HTMLElement): number;
  onClose(refocus: boolean): void;
  children(close: () => void): ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number; up: boolean } | null>(null);

  useLayoutEffect(() => {
    const a = anchor.current?.getBoundingClientRect();
    const el = ref.current;
    if (!a || !el) return;
    const place = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const left = Math.max(12, Math.min(a.right - w, vw - w - 12));
      const below = a.bottom + 8;
      const up = below + h > vh - 12 && a.top - 8 - h > 12;
      setAt({ left, top: up ? a.top - 8 - h : Math.max(12, Math.min(below, vh - h - 12)), up });
    };
    place();
    // what it lists can arrive after it opens (the VM menu's hosted apps): placed again as it grows, so it stays on screen
    const grow = new ResizeObserver(place);
    grow.observe(el);
    return () => grow.disconnect();
  }, [anchor]);
  // the first item takes the focus once it's placed (hidden, it can't)
  const placed = at !== null;
  useEffect(() => {
    if (placed) ref.current?.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  }, [placed, focus]);

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return;
      close.current(false);
    };
    // the grid moving under it would leave it pointing at nothing
    const wheel = (e: WheelEvent) => {
      if (!ref.current?.contains(e.target as Node)) close.current(false);
    };
    const resize = () => close.current(false);
    document.addEventListener("pointerdown", down, true);
    window.addEventListener("wheel", wheel, { capture: true, passive: true });
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      window.removeEventListener("wheel", wheel, true);
      window.removeEventListener("resize", resize);
    };
  }, [anchor]);

  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") return onClose(true);
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>(focus) ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const n = ref.current ? cols(ref.current) : 1;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: n, ArrowUp: -n, Home: -999, End: 999 }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    items[Math.max(0, Math.min(items.length - 1, (i < 0 ? 0 : i) + step))]?.focus();
  };

  return createPortal(
    <div
      ref={ref}
      className={className + (at?.up ? " is-up" : "")}
      role="menu"
      aria-label={label}
      style={at ? { left: at.left, top: at.top } : { left: -9999, top: 0, visibility: "hidden" }}
      onKeyDown={onKey}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children(() => onClose(false))}
    </div>,
    document.body,
  );
}

/** the VM menu: Docker, Kiri, QEMU, lightest first, each with its weight. Shared with its specimen on #/design */
export function VmMenuBody({ choices, onPick, apps, onHost }: { choices: VmChoice[]; onPick(c: VmChoice): void; apps?: HostedMenuApp[] | null; onHost?(app: HostedMenuApp): void }) {
  return (
    <>
      <div className="tool-sheet-head">
        <span className="tool-sheet-eyebrow">Add a VM</span>
        <span className="tool-sheet-note">Nothing runs or connects until you press</span>
      </div>
      <div className="vm-choices">
        {choices.map((c) => (
          <button key={c.kind} type="button" role="menuitem" className="vm-choice" data-vm={c.kind} onClick={() => onPick(c)}>
            <span className="vm-choice-mark" aria-hidden>
              <WeightMark weight={c.weight} />
            </span>
            <span className="vm-choice-words">
              <span className="vm-choice-title">
                {c.name}
                <span className="vm-weight-word">{c.weightWord}</span>
              </span>
              <span className="vm-choice-desc">{c.desc}</span>
            </span>
          </button>
        ))}
      </div>
      {/* one of the company's own apps in a machine, from its recipe (hosted/<name>, docs/hosted-apps.md) */}
      {apps !== undefined && (
        <section className="tool-sheet-group vm-hosted" aria-label="Host an app">
          <div className="tool-sheet-head">
            <span className="tool-sheet-eyebrow">Host an app</span>
            <span className="tool-sheet-note">In a machine, its page beside it</span>
          </div>
          {apps === null ? (
            <div className="vm-hosted-none">Reading the recipes…</div>
          ) : apps.length === 0 ? (
            <div className="vm-hosted-none">No recipes on this server (hosted/ in Foundation's folder).</div>
          ) : (
            <div className="vm-choices">
              {apps.map((a) => (
                <button key={a.name} type="button" role="menuitem" className="vm-choice" data-hosted={a.name} onClick={() => onHost?.(a)}>
                  <span className="vm-choice-mark" aria-hidden>
                    <ToolArtMini />
                  </span>
                  <span className="vm-choice-words">
                    <span className="vm-choice-title">
                      {a.title}
                      <span className="vm-weight-word">:{a.port}</span>
                    </span>
                    <span className="vm-choice-desc">{a.about ?? `${a.out.length} lists out, ${a.in.length} in`}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}

/** a hosted app's mark: a page in a frame, on the menu's accent */
function ToolArtMini() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="2" y="3" width="14" height="12" rx="2" stroke="var(--color-line)" />
      <path d="M2 6.5h14" stroke="var(--color-line)" />
      <path d="M5 9.5h5M5 12h3" stroke="color-mix(in srgb, var(--tool-accent) 65%, var(--color-frost))" />
    </svg>
  );
}

/** light, medium, heavy: one, two or all three bars filled, in the tile's accent */
export function WeightMark({ weight, size = 18 }: { weight: 0 | 1 | 2 | 3; size?: number }) {
  // remote: nothing runs here, so no bars; two screens joined by the tailnet
  if (weight === 0)
    return (
      <svg className="vm-weight is-remote" width={size} height={size} viewBox="0 0 18 18" fill="none" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="1.5" y="3" width="6" height="5" rx="1" stroke="var(--color-line)" />
        <rect x="10.5" y="10" width="6" height="5" rx="1" stroke="color-mix(in srgb, var(--tool-accent) 65%, var(--color-frost))" />
        <path d="M4.5 8v4.5h6" stroke="color-mix(in srgb, var(--tool-accent) 65%, var(--color-frost))" strokeDasharray="1.6 1.8" />
      </svg>
    );
  return (
    <svg className={`vm-weight is-${weight}`} width={size} height={size} viewBox="0 0 18 18" aria-hidden>
      {[0, 1, 2].map((i) => (
        <rect key={i} x={1.5 + i * 5.5} y={11 - i * 4} width="4" height={5 + i * 4} rx="1" fill={i < weight ? "color-mix(in srgb, var(--tool-accent) 65%, var(--color-frost))" : "var(--color-line)"} />
      ))}
    </svg>
  );
}

/** the VM button's mark: a screen with a prompt, on a stand */
export function VmGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="1.5" y="2" width="13" height="9" rx="1.5" />
      <path d="M4.5 5l2 1.5-2 1.5M8.5 8h3" />
      <path d="M6 14h4M8 11v3" />
    </svg>
  );
}

/** what the sheet holds: shared with its specimen on #/design */
export function ToolSheetBody({ title, tools, onPick }: { title: string; tools: SecTool[]; onPick(t: SecTool, kind?: VmKind): void }) {
  const groups = (Object.keys(GROUP_NAME) as Group[]).map((g) => ({ g, items: tools.filter((t) => t.group === g) })).filter((x) => x.items.length);
  return (
    <>
      <div className="tool-sheet-head">
        <span className="tool-sheet-eyebrow">More in {title}</span>
        <span className="tool-sheet-note">What didn't fit on the bar</span>
      </div>
      {groups.map(({ g, items }) => (
        <section key={g} className="tool-sheet-group">
          {groups.length > 1 && <h4 className="tool-sheet-label">{GROUP_NAME[g]}</h4>}
          <div className="tool-sheet-grid">
            {items.flatMap((t) =>
              t.choices ? (
                t.choices.map((c) => (
                  <button key={`${t.id}-${c.kind}`} type="button" role="menuitem" className={"tool-tile is-" + t.group} data-tool={t.id} data-vm={c.kind} onClick={() => onPick(t, c.kind)}>
                    <span className="tool-art" aria-hidden>
                      <ToolArt kind={c.kind === "qemu" || c.kind === "tailnet" ? "os" : "machine"} />
                    </span>
                    <span className="tool-tile-words">
                      <span className="tool-tile-title">
                        {c.kind === "tailnet" ? "JetKVM" : `${c.name} VM`}
                        <span className="vm-weight-tag">
                          <WeightMark weight={c.weight} size={14} />
                          {c.weightWord}
                        </span>
                      </span>
                      <span className="tool-tile-desc">{c.desc}</span>
                    </span>
                  </button>
                ))
              ) : (
              <button
                key={t.id}
                type="button"
                role="menuitem"
                className={"tool-tile is-" + t.group}
                {...(t.data ? { [t.data]: "" } : {})}
                data-tool={t.id}
                onClick={() => onPick(t)}
              >
                <span className="tool-art" aria-hidden>
                  <ToolArt kind={t.art} />
                </span>
                <span className="tool-tile-words">
                  <span className="tool-tile-title">
                    {t.title}
                    {t.kbd && <kbd>{t.kbd}</kbd>}
                  </span>
                  <span className="tool-tile-desc">{t.desc}</span>
                </span>
              </button>
              ),
            )}
          </div>
        </section>
      ))}
    </>
  );
}

/** three dots: more on the bar */
export function MoreGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <circle cx="3" cy="7" r="1.4" fill="currentColor" />
      <circle cx="7" cy="7" r="1.4" fill="currentColor" />
      <circle cx="11" cy="7" r="1.4" fill="currentColor" />
    </svg>
  );
}

/**
 * A picture of what each tool makes, 64 × 48, drawn in tokens: paper (`--color-raise`),
 * lines (`--ink-soft`), and the tile's accent (`--tool-accent`, set by its group).
 */
export function ToolArt({ kind }: { kind: ToolArtKind }) {
  const paper = { fill: "var(--color-raise)", stroke: "var(--color-line-strong)", strokeWidth: 1 } as const;
  const ink = { stroke: "var(--color-mist)", strokeWidth: 1.5, strokeLinecap: "round" as const, fill: "none" };
  const accent = "var(--tool-accent)";
  const inner = (() => {
    switch (kind) {
      case "empty":
        return (
          <>
            <rect x="8" y="8" width="48" height="33" rx="4" fill="none" stroke="var(--color-dim)" strokeDasharray="3 3" />
            <path d="M32 19v11M26.5 24.5h11" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          </>
        );
      case "app":
      case "fill":
        return (
          <>
            <rect x="8" y="8" width="48" height="34" rx="4" {...paper} />
            <path d="M8 16h48" stroke="var(--color-line-strong)" />
            <circle cx="13" cy="12" r="1.3" fill="var(--color-dim)" />
            <circle cx="17" cy="12" r="1.3" fill="var(--color-dim)" />
            <rect x="22" y="10" width="28" height="4" rx="2" fill="color-mix(in srgb, var(--color-mist) 16%, transparent)" />
            {kind === "fill" ? (
              <rect x="11" y="19" width="42" height="20" rx="2" fill={accent} opacity="0.85" />
            ) : (
              <>
                <rect x="13" y="21" width="16" height="16" rx="2" fill={accent} opacity="0.85" />
                <path d="M34 23h16M34 28h12M34 33h14" {...ink} />
              </>
            )}
          </>
        );
      case "table":
        return (
          <>
            <rect x="8" y="9" width="48" height="31" rx="3" {...paper} />
            <rect x="8.5" y="9.5" width="47" height="7" rx="2.5" fill={accent} opacity="0.85" />
            <path d="M8 24h48M8 32h48M24 9v31M40 9v31" stroke="var(--color-line-strong)" />
            <path d="M12 28.5h8M28 28.5h7M44 20.5h7M12 36h6" {...ink} />
          </>
        );
      case "map":
        return (
          <>
            <path d="M8 13l15-5 18 5 15-5v29l-15 5-18-5-15 5z" {...paper} />
            <path d="M23 8v29M41 13v29" stroke="var(--color-line-strong)" />
            <path d="M11 30c6-6 12 2 19-4s14-2 23-8" stroke="var(--color-dim)" strokeWidth="1.5" fill="none" strokeDasharray="2 3" />
            <path d="M32 31c-4-5-6-8-6-11a6 6 0 0112 0c0 3-2 6-6 11z" fill={accent} />
            <circle cx="32" cy="20" r="2.2" fill="var(--color-raise)" />
          </>
        );
      case "note":
        return (
          <>
            <path d="M16 6h24l9 9v28H16z" {...paper} />
            <path d="M40 6v9h9" fill="none" stroke="var(--color-line-strong)" />
            <path d="M21 15h12" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
            <path d="M21 22h22M21 27h19M21 32h22M21 37h12" {...ink} />
          </>
        );
      case "text":
        return (
          <>
            <path d="M14 12h36M32 12v34" stroke={accent} strokeWidth="5" strokeLinecap="round" />
            <path d="M14 50h36" strokeDasharray="2 3" {...ink} />
            <path d="M50 20l2-4 2 4 4 2-4 2-2 4-2-4-4-2z" fill={accent} opacity="0.6" />
          </>
        );
      case "voice":
        return (
          <>
            <rect x="26" y="7" width="12" height="21" rx="6" fill={accent} />
            <path d="M21 22a11 11 0 0022 0M32 33v6M26 40h12" {...ink} />
            <path d="M12 20v8M16 16v16M48 16v16M52 20v8" stroke={accent} strokeWidth="1.8" strokeLinecap="round" opacity="0.55" />
          </>
        );
      case "upload":
        return (
          <>
            <rect x="8" y="12" width="36" height="28" rx="3" {...paper} />
            <circle cx="17" cy="20" r="3" fill={accent} opacity="0.85" />
            <path d="M10 37l10-10 7 6 5-4 10 8" stroke="var(--color-mist)" strokeWidth="1.5" fill="none" strokeLinejoin="round" />
            <circle cx="47" cy="15" r="9" fill={accent} />
            <path d="M47 20v-9M43 14.5l4-4 4 4" stroke="var(--color-raise)" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </>
        );
      case "machine":
        return (
          <>
            <rect x="8" y="8" width="48" height="33" rx="4" fill="var(--color-abyss)" stroke="var(--color-line-strong)" />
            <path d="M14 18l5 4-5 4" stroke={accent} strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M22 27h9" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
            <path d="M14 34h22M14 14h14" stroke="var(--color-dim)" strokeWidth="1.4" strokeLinecap="round" />
          </>
        );
      case "os":
        return (
          <>
            <rect x="8" y="6" width="48" height="31" rx="3" {...paper} />
            <path d="M28 37l-2 6M36 37l2 6M22 43h20" {...ink} />
            <rect x="12" y="10" width="20" height="14" rx="1.5" fill={accent} opacity="0.85" />
            <rect x="27" y="17" width="24" height="15" rx="1.5" fill="var(--color-raise)" stroke="var(--color-line-strong)" />
            <path d="M27 20.5h24" stroke="var(--color-line-strong)" />
            <path d="M8 33h48" stroke="var(--color-line-strong)" />
          </>
        );
      case "card":
        return (
          <>
            <rect x="6" y="6" width="52" height="37" rx="4" fill="none" stroke="var(--color-dim)" strokeDasharray="3 3" />
            <rect x="16" y="13" width="32" height="23" rx="3" {...paper} />
            <rect x="19" y="16" width="12" height="9" rx="1.5" fill={accent} opacity="0.85" />
            <path d="M34 18h10M34 22h7M19 30h22" {...ink} />
          </>
        );
      case "neuron":
        return (
          <>
            <path d="M12 12L32 24M12 36L32 24M32 24L52 14M32 24L52 34" stroke="var(--color-dim)" strokeWidth="2" />
            <circle cx="12" cy="12" r="4" {...paper} />
            <circle cx="12" cy="36" r="4" {...paper} />
            <circle cx="52" cy="14" r="4" {...paper} />
            <circle cx="52" cy="34" r="4" {...paper} />
            <circle cx="32" cy="24" r="8" fill={accent} />
            <circle cx="32" cy="24" r="3" fill="var(--color-raise)" />
          </>
        );
    }
  })();
  return (
    <svg width="64" height="48" viewBox="0 0 64 48" aria-hidden>
      {inner}
    </svg>
  );
}
