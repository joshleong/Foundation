/**
 * The grid's bottom bar, in three places (2026-12-10, Josh: "the bottom bar that floats can be contextually relevant to
 * the grid … the search function can be in the bottom left as an icon, and the main bar or pill in the middle should
 * be the primitives that you can add, and some of the tools that you can use … the agent council button can be in the
 * bottom right … put some of the present features into a larger menu on the right"):
 *
 *   bottom left   search, an icon (its window opens over it)
 *   the middle    the tool pill: [ what fits the place | the bar: what you add | your favourites | the view ] (gridTools.ts)
 *   bottom right  talk, the menu of the rest (commands, voice control, all agents, the bar's own settings) and, last, the
 *                 council, which the Ask line folded into: its "speak to all" is the line now
 *
 * The view (the whole grid, 100 %, present) is a run of its own on the pill since 2026-12-31 (Josh: "if it's presentation
 * or views, add that to the middle bar and make it a different section"), and hand control left the bar for ⌘K the same
 * day. Beta keeps both as they were.
 */

import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useActiveBoard } from "./Presence";
import { VoiceDesk } from "./VoiceDesk";
import { CouncilGlyph } from "../characters/CouncilGlyph";
import { useCouncilSeats } from "../characters/Council";
import { useCapabilities } from "../lib/capabilities";
import { FLOWFORM } from "../backend/line";
import { openContextMenu } from "../components/ContextMenu";
import type { MenuItem } from "../components/menuLayout";
import { toggleCouncil, useCouncilOpen } from "../lib/councilOpen";
import { COMMANDS_GLYPH, keys } from "../lib/keys";
import { useOnLocalGrid } from "../panels/LocalView";
import { useStoreSlice } from "../state/slices";
import { leafSection, modeOf, type AppState } from "../state/store";
import { getUi, setUi, toggleSearch, useUi } from "../state/ui";
import { ComputerGlyph, PlusGlyph, SearchGlyph } from "./glyphs";
import { GRID_TOOLS, TOOL_IDS, contextTools, viewTools, getToolbar, resetToolbar, toggleFav, toggleOnBar, useToolbar, type PlaceTool, type ToolId, type ToolPlace, type ToolbarPrefs } from "./gridTools";
import { SearchPop } from "./SearchPane";
import { TalkButton, askGrid, cancelTalk, syncGridSeats } from "./Talk";
import type { CouncilScope } from "../lib/councilOpen";
import { ToolArt, isPlaceArt, type PlaceArtId } from "../components/ToolArt";
import { MediaTray } from "./MediaTray";

/** what hand control shows while it is on (hands/), started from ⌘K; the Beta line has none */
const HandsLayer = FLOWFORM ? null : lazy(() => import("../hands/Hands").then((m) => ({ default: m.HandsLayer })));

const GRID: CouncilScope = { kind: "board" };

/** search, bottom left: an icon, its window over it */
export function HudSearch() {
  const ui = useUi();
  const on = ui.searchPop || ui.search;
  return (
    <div className="hud-search-slot" data-hud-search>
      <button className={`hud-round hud-search f-glass${on ? " is-on" : ""}`} onClick={toggleSearch} aria-pressed={on} aria-label="Search" data-tip={`Search everything and drag it onto the grid`} data-kbd={keys("mod+F")}>
        <SearchGlyph size={16} />
      </button>
      {/* Foundation's opens out of the middle of the bar instead (SearchStage.tsx) */}
      {FLOWFORM && <SearchPop />}
    </div>
  );
}

/** the bar's own settings: which tools are on it, which are favourites, and back to the default */
export function customiseItems(): MenuItem[] {
  const { bar, favs } = getToolbar();
  return [
    { heading: "On the bar" },
    ...TOOL_IDS.map((id): MenuItem => ({ tiles: "bar", icon: GRID_TOOLS[id].glyph, label: GRID_TOOLS[id].label, on: bar.includes(id), action: () => toggleOnBar(id) })),
    { heading: "Favourites, at its right" },
    ...TOOL_IDS.map((id): MenuItem => ({ tiles: "favs", icon: GRID_TOOLS[id].glyph, label: GRID_TOOLS[id].label, on: favs.includes(id), action: () => toggleFav(id) })),
    { divider: true },
    { icon: "↺", label: "Back to the default bar", action: resetToolbar },
  ];
}

const placeOf = (st: AppState) => {
  const sec = st.sections[leafSection(st.activeSectionId)];
  return { level: st.focusLevel, sectionId: st.activeSectionId, objectId: st.activeObjectId, mode: modeOf(sec), hosted: !!sec?.host };
};

/**
 * One place's tools, coming or going. The ones going leave the row by a class of their own: Motion's popLayout does it
 * with a stylesheet put into the page and taken out again, and WebKit restyles the whole document for each (a 90-118 ms
 * frame in the middle of a zoom, 2026-12-21).
 */
function PlaceRun({ children }: { children: ReactNode }) {
  const here = useIsPresent();
  return (
    <motion.div className={`tool-run-in${here ? "" : " is-leaving"}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  );
}

/** the tool pill, bottom centre */
export function ToolPill({ far, zoomTo100 }: { far: boolean; zoomTo100(): void }) {
  const ui = useUi();
  const viewer = ui.role === "viewer";
  const { bar, favs } = useToolbar();
  const at = useStoreSlice(placeOf);
  const place: ToolPlace = { ...at, far, viewer };
  const here = contextTools(place);
  // the run on the left changes as the place does: a new set slides in, the old one out
  const placeKey = `${far ? "far" : at.level}:${at.level === "object" ? at.objectId : at.level === "section" ? at.sectionId : ""}`;
  // the media tool opens its tray, over the section that was in use when it was pressed (Beta's goes to the file picker)
  const [tray, setTray] = useState<{ el: HTMLElement; sectionId: string } | null>(null);
  const add = (id: ToolId, from?: HTMLElement) => {
    if (id !== "media" || FLOWFORM || !from) return GRID_TOOLS[id].run(at.sectionId);
    setTray((t) => (t ? null : { el: from, sectionId: at.sectionId }));
  };
  const strip = <ToolStrip place={far ? "far" : at.level} placeKey={placeKey} here={here} view={FLOWFORM ? [] : viewTools(zoomTo100)} bar={viewer ? [] : bar} favs={viewer ? [] : favs} viewer={viewer} add={add} trayOpen={!!tray} />;
  if (FLOWFORM) return strip;
  return (
    <>
      {strip}
      <MediaTray anchor={tray?.el ?? null} sectionId={tray?.sectionId ?? at.sectionId} close={() => setTray(null)} />
    </>
  );
}

/** a place tool's icon: its own by its id, a layout's by the mode it sets */
const placeArt = (id: string): PlaceArtId | null => {
  const art = id.replace(/^lay-/, "");
  return isPlaceArt(art) ? art : null;
};
/** a tool's name without its explanation: what the narrow menu and the tag over the bar say */
const shortName = (label: string) => label.split(/[:,]/, 1)[0]!;
/** the tag that floats over a tool (shell/Tip.tsx); Beta keeps the plain roll-over label */
const tag = (words: string, short = shortName(words)) => (FLOWFORM ? { "data-tip": words } : { "data-tip": short, "data-tip-tag": "" });

interface StripProps extends ToolbarPrefs {
  here: PlaceTool[];
  /** how the grid is looked at, at the right: the same wherever you are */
  view?: PlaceTool[];
  place: string;
  placeKey?: string;
  viewer?: boolean;
  add?: (id: ToolId, from?: HTMLElement) => void;
  trayOpen?: boolean;
}

export function ToolStrip({ here, view = [], place, placeKey = place, bar, favs, viewer, add, trayOpen = false }: StripProps) {
  const strip = useRef<HTMLDivElement>(null);
  const [slots, setSlots] = useState(1);
  const hasView = view.length > 0;
  useLayoutEffect(() => {
    const pill = strip.current!;
    const hud = pill.closest<HTMLElement>(".hud")!;
    const left = hud.querySelector<HTMLElement>(".hud-left")!;
    const right = hud.querySelector<HTMLElement>(".hud-right")!;
    const dock = pill.closest<HTMLElement>(".tool-dock");
    const measure = () => {
      const gap = parseFloat(getComputedStyle(hud).columnGap);
      const available = hud.clientWidth - left.offsetWidth - right.offsetWidth - 2 * gap;
      // Width of the extension only. Folding tools cannot change its allocation.
      if (dock) dock.style.setProperty("--tool-room", Math.max(0, available) + "px");
      const room = available - (dock ? dock.offsetWidth - pill.offsetWidth : 0);
      const style = getComputedStyle(pill);
      const step = pill.querySelector<HTMLElement>(".tool-btn")!.offsetWidth + parseFloat(style.columnGap);
      // Allow the tray, both dividers and the pill's own padding. The count is independent of which tools folded.
      const chrome = parseFloat(style.getPropertyValue("--tool-chrome")) + (hasView ? parseFloat(style.getPropertyValue("--space-5")) : 0); // the view's run brings a divider of its own
      setSlots(Math.max(1, Math.floor((room - chrome) / step)));
    };
    const ro = new ResizeObserver(measure);
    for (const el of [hud, left, right, dock, pill]) if (el) ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [hasView]);
  // When the runs won't fit, reclaim duplicate favourites before folding any unique action.
  const unique = here.length + bar.length + favs.length + view.length > slots ? favs.filter((id) => !bar.includes(id)) : favs;
  const count = here.length + bar.length + unique.length + view.length;
  const limit = count > slots ? slots - 1 : slots;
  const visible = here.slice(0, limit);
  const onBar = bar.slice(0, Math.max(0, limit - here.length));
  const favourites = unique.slice(0, Math.max(0, limit - here.length - bar.length));
  const looks = view.slice(0, Math.max(0, limit - here.length - bar.length - unique.length));
  const showStar = !viewer && !favs.length && count < slots;
  const more = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const remaining = [...bar.slice(onBar.length), ...unique.slice(favourites.length)];
    openContextMenu(r.left, r.top - 8, [
      // Tooltips explain the action after its name. The narrow menu only needs the name.
      ...here.slice(visible.length).map((t) => ({ label: shortName(t.label), icon: t.glyph, on: t.on, action: t.run })),
      ...remaining.map((id) => ({ label: GRID_TOOLS[id].label, icon: GRID_TOOLS[id].glyph, action: () => add?.(id) })),
      ...view.slice(looks.length).map((t) => ({ label: shortName(t.label), icon: t.glyph, action: t.run })),
    ]);
  };
  const toolMenu = (e: React.MouseEvent, id: ToolId) => {
    e.preventDefault();
    const { bar: b, favs: f } = getToolbar();
    openContextMenu(e.clientX, e.clientY, [
      { heading: GRID_TOOLS[id].label },
      { icon: "★", label: f.includes(id) ? "Take out of favourites" : "Add to favourites", action: () => toggleFav(id) },
      ...(b.includes(id) ? [{ icon: "−", label: "Take off the bar", action: () => toggleOnBar(id) }] : []),
      { divider: true },
      { icon: "⚙", label: "Customise the bar…", action: () => openContextMenu(e.clientX, e.clientY, customiseItems()) },
    ]);
  };
  const tool = (id: ToolId, where: "bar" | "fav") => (
    <button key={`${where}-${id}`} type="button" className="tool-btn" aria-label={GRID_TOOLS[id].label} {...(id === "media" && trayOpen ? {} : tag(GRID_TOOLS[id].tip, GRID_TOOLS[id].tag))} data-tool-id={id} data-tool-where={where} {...(id === "media" && !FLOWFORM && { "aria-haspopup": "dialog", "aria-expanded": trayOpen })} onClick={(e) => add?.(id, e.currentTarget)} onContextMenu={add ? (e) => toolMenu(e, id) : undefined}>
      {FLOWFORM ? (
        <span className="tool-glyph" aria-hidden>
          {GRID_TOOLS[id].glyph}
        </span>
      ) : (
        <ToolArt tool={id} />
      )}
    </button>
  );
  const placeTool = (t: PlaceTool) => (
    <button key={t.id} type="button" className={"tool-btn" + (t.on ? " is-on" : "")} aria-label={t.label} aria-pressed={t.on} {...tag(t.label)} data-place-tool={t.id} onClick={t.run}>
      {!FLOWFORM && placeArt(t.id) ? (
        <ToolArt tool={placeArt(t.id)!} />
      ) : (
        <span className="tool-glyph" aria-hidden>
          {t.glyph}
        </span>
      )}
    </button>
  );
  return (
    <div ref={strip} className="tool-pill f-glass" role="toolbar" aria-label="Tools" data-tool-pill data-place={place}>
      {visible.length > 0 && (
        <div className="tool-run is-place" aria-label="For where you are" data-tool-run="place">
          <AnimatePresence initial={false}>
            <PlaceRun key={placeKey}>
              {visible.map(placeTool)}
            </PlaceRun>
          </AnimatePresence>
        </div>
      )}
      {onBar.length > 0 && (
        <>
          <span className="tool-sep" aria-hidden />
          <div className="tool-run is-bar" data-tool-run="bar">
            {onBar.map((id) => tool(id, "bar"))}
          </div>
        </>
      )}
      {(favourites.length > 0 || showStar) && (
        <>
          <span className="tool-sep" aria-hidden />
          <div className="tool-run is-favs" data-tool-run="favs" aria-label="Favourites">
            {favourites.length ? (
              favourites.map((id) => tool(id, "fav"))
            ) : (
              <button type="button" className="tool-btn is-empty" aria-label="Favourites: pick the tools you use most" {...tag("Your favourite tools go here: pick them", "Pick your favourites")} onClick={(e) => {
                  if (add) {
                    const r = e.currentTarget.getBoundingClientRect();
                    openContextMenu(r.left, r.top - 8, customiseItems());
                  }
                }}>
                {FLOWFORM ? (
                  <span className="tool-glyph" aria-hidden>
                    ☆
                  </span>
                ) : (
                  <ToolArt tool="star" />
                )}
              </button>
            )}
          </div>
        </>
      )}
      {looks.length > 0 && (
        <>
          <span className="tool-sep" aria-hidden />
          <div className="tool-run is-view" data-tool-run="view" aria-label="View">
            {looks.map(placeTool)}
          </div>
        </>
      )}
      {count > slots && (
        <button type="button" className="tool-btn" aria-label="More tools" {...tag("More tools")} aria-haspopup="menu" data-tool-overflow onClick={more}>
          <PlusGlyph size={16} />
        </button>
      )}
    </div>
  );
}

/** bottom right: talk, the menu of the rest, and the council */
export function HudRight({ zoomNow, zoomTo100, onLocalIcon = true }: { zoomNow(): number; zoomTo100(): void; onLocalIcon?: boolean }) {
  const ui = useUi();
  const caps = useCapabilities();
  const shared = !FLOWFORM && caps.grids === "sync";
  const voice = ui.voice;
  const board = useActiveBoard();
  const openVoice = !FLOWFORM && caps.loaded && !shared && board && board.user.role !== "viewer" && ui.role !== "viewer" ? (words = "") => {
    cancelTalk();
    setUi({ voice: { board: board.boardId, words } });
  } : undefined;
  useEffect(() => {
    if (!voice) return;
    cancelTalk();
    if (!openVoice || voice.board !== board?.boardId) setUi({ voice: undefined });
  }, [voice, board?.boardId, board?.user.role, ui.role, caps.loaded, shared]);
  useEffect(() => () => {
    if (getUi().voice) setUi({ voice: undefined });
  }, []);
  const councilBoard = useCouncilOpen()?.kind === "board";
  const onLocal = useOnLocalGrid() && onLocalIcon;
  const { seats } = useCouncilSeats(GRID);
  // what Talk says goes to this grid's agents (Talk.tsx askGrid): the seats it reaches
  useEffect(() => syncGridSeats(shared ? null : seats), [seats, shared]);
  const more = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    openContextMenu(r.right - 240, r.top - 8, [
      ...(FLOWFORM ? [{ icon: "▷", label: "Present", hint: "P", action: () => setUi({ presenting: true }) }] : []),
      { icon: COMMANDS_GLYPH, label: `Commands, open an app  ${keys("mod+K")}`, action: () => setUi({ command: true }) },
      { divider: true },
      ...(FLOWFORM ? [{ icon: "⊙", label: `Zoom to 100%  (now ${Math.round(zoomNow() * 100)}%)`, hint: "1", action: zoomTo100 }, { divider: true } as const] : []),
      ...(openVoice ? [{ icon: "◎", label: "Voice control", action: () => openVoice() }] : []),
      { icon: "◨", label: ui.agents ? "Close the agents panel" : "All agents: the panel on the right", action: () => setUi({ agents: !ui.agents }) },
      { divider: true },
      { icon: "⚙", label: "Customise the tool bar…", action: () => openContextMenu(r.right - 240, r.top - 8, customiseItems()) },
    ]);
  };
  return (
    <div className="hud-right" data-hud-right>
      {!shared && <TalkButton openVoice={openVoice} />}
      {HandsLayer && <Suspense fallback={null}><HandsLayer /></Suspense>}
      {voice && voice.board === board?.boardId && openVoice && <VoiceDesk key={voice.board} board={voice.board} seats={seats} initial={voice.words} initialProvider={voice.provider} close={() => setUi({ voice: undefined })} ask={words => askGrid(words, seats)} />}
      <button type="button" className="hud-round f-glass" aria-label={`More: ${FLOWFORM ? "present, commands, zoom" : "commands"}, agents${openVoice ? ", Voice control" : ""}`}
        aria-haspopup="menu" data-tip={`${FLOWFORM ? "Present, commands, zoom" : "Commands"}, ${openVoice ? "Voice control, " : ""}all agents, the tool bar`} data-hud-more onClick={more}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden fill="currentColor">
          <circle cx="3.5" cy="8" r="1.3" />
          <circle cx="8" cy="8" r="1.3" />
          <circle cx="12.5" cy="8" r="1.3" />
        </svg>
      </button>
      {/* open, the council stands in this corner itself, its own button at its foot: this one steps out of its way */}
      {!councilBoard && (
        <button type="button" className={`hud-round hud-council f-glass${councilBoard ? " is-on" : ""}`} onClick={() => toggleCouncil({ kind: "board" })} aria-pressed={councilBoard} aria-label="Council" data-tip={shared ? "View this grid’s shared council" : onLocal ? "Council: this grid's agents. The grid is read from this computer, where its sessions run" : "Council: this grid's agents. Talk to them, ask all of them at once, add more"} data-council-open>
          <CouncilGlyph />
          {seats.length > 0 && (
            <span className="hud-council-n" aria-hidden>
              {seats.length}
            </span>
          )}
          {onLocal && (
            <span className="council-local-badge" aria-hidden>
              <ComputerGlyph size={10} />
            </span>
          )}
        </button>
      )}
    </div>
  );
}
