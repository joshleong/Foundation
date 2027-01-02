/**
 * Search over the grid (2026-12-31, Josh: "make it a great search experience that the search box becomes large up into
 * the middle menu, and when you search things it fades the background out a little more, or offers search suggestions on
 * top of that, and really is able to render and bring up the primitives as visual as they are in the grid").
 *
 * The bar's tool pill swells into it. The field stands where the pill stood, large; over it what could be meant (searches
 * made before, sections and grids of that name), and over those what was found, each card of this grid drawn as itself
 * (FindFace.tsx), the best one largest. The grid fades behind it, and further once there are words. Carrying a result
 * out, Search stands aside so the whole grid can be dropped on, and it is gone once the card is down.
 *
 * The words, the results and the keys are SearchPane.tsx's `useSearch`; pinned to the right, Search is the pane there.
 * Foundation only: Beta keeps the window over its search button.
 */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { SearchHit } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { matchGridTitles } from "../lib/gridSearch";
import { isListedGrid, openGrid, useConfirmedGrids } from "../lib/grids";
import { glyphOf } from "../lib/hits";
import { keys } from "../lib/keys";
import { snippetHtml } from "../lib/snippet";
import { addNote, getState, requestSnap } from "../state/store";
import { useClips } from "../state/clipboard";
import { pinSearch, setUi, useUi } from "../state/ui";
import { Clipboard } from "./Clipboard";
import { FindFace, cardOf, fillsRoom, hasFace, kindWord } from "./FindFace";
import { FlowformBrowser } from "./FlowformBrowser";
import { PinGlyph, SearchGlyph } from "./glyphs";
import { PlacesBrowser } from "./PlacesBrowser";
import { Draggable, FILTERS, keptSearches, newGridNamed, useSearch } from "./SearchPane";
import "./searchStage.css";

const close = () => setUi({ searchPop: false });
const isOpen = (ui: ReturnType<typeof useUi>) => !FLOWFORM && ui.searchPop && !ui.presenting;

/** the grid, faded while Search stands over it; a press on it puts Search away and does nothing else */
export function SearchShade() {
  const on = isOpen(useUi());
  return <AnimatePresence>{on && <motion.div className="search-shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onPointerDown={close} data-search-shade />}</AnimatePresence>;
}

export function SearchStage() {
  return isOpen(useUi()) ? <Stage /> : null;
}

/** the newest cards of this grid, before anything is typed */
function newest(): SearchHit[] {
  const st = getState();
  return [st.notes, st.tables, st.media, st.maps, st.panels]
    .flatMap((of) => Object.values(of))
    .filter((o) => !("about" in o && o.about))
    .sort((a, b) => b.bornAt - a.bornAt)
    .slice(0, 9)
    .map((o) => ({ source: "board", id: `board:${o.id}`, objectId: o.id, title: o.name, snippet: "", score: 1 }));
}

/** a picture on this grid is found as its card and again as its file: the card is the one to show */
function tidy(hits: SearchHit[]): SearchHit[] {
  const drawn = new Set(hits.flatMap((h) => {
    const o = cardOf(h);
    return !o ? [] : "media" in o ? [o.src] : "fileId" in o && o.fileId ? [`/files/${o.fileId}`] : [];
  }));
  return hits.filter((h) => h.source !== "file" || !h.url || !drawn.has(h.url));
}

/** from result to result by where they stand: along a row, and to the nearest in the row above or below */
export function steer(key: string, at: number, ids: string[]): number | null {
  const n = ids.length;
  const step = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
  const beside = at < 0 ? (step > 0 ? 0 : n - 1) : (at + step + n) % n;
  if (at < 0 || key === "ArrowLeft" || key === "ArrowRight") return beside;
  const box = (id: string) => document.getElementById(id)?.getBoundingClientRect();
  const from = box(ids[at]);
  if (!from) return beside;
  let best = beside;
  let least = Infinity;
  ids.forEach((id, i) => {
    const r = box(id);
    if (!r) return;
    const down = step > 0 ? r.top - from.bottom : from.top - r.bottom;
    if (down < -1) return;
    const far = down * 4 + Math.abs(r.left - from.left);
    if (far < least) [best, least] = [i, far];
  });
  return best;
}

const MARKUP = /[*_`~]{1,3}|(^|\s)(?:#{1,6}|[-+>])(?=\s)/g;
/** a snippet with a note's own marks (##, **, -) taken out: the words, not how they were typed */
export const plainSnippet = (s: string) => s.replace(MARKUP, "$1").replace(/\s+/g, " ").trim();

/** the letters of a name that were typed, marked */
function Named({ name, q }: { name: string; q: string }) {
  const words = q.split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length) return <>{name}</>;
  return <>{name.split(new RegExp(`(${words.join("|")})`, "gi")).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>;
}

function Stage() {
  const ui = useUi();
  const box = useRef<HTMLElement>(null);
  const first = useMemo(newest, []);
  const kept = useMemo(keptSearches, []);
  const clips = useClips();
  const { q, write, filter, setFilter, loading, shown, counts, images, rest, at, list, input, onKey, spot, open, board, answered } = useSearch({ close, leave: true, faced: hasFace, steer, first, tidy });
  const term = q.trim();
  // it grows out of the tool pill: as wide as the pill is now
  const [from] = useState(() => document.querySelector<HTMLElement>("[data-tool-pill]")?.offsetWidth ?? 0);

  // the shade takes a press on the grid; anywhere else (a pane, the top bar) closes it too, and the press goes through
  useEffect(() => {
    const off = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (!box.current?.contains(t) && !t?.closest?.("[data-hud-search], .held")) close();
    };
    window.addEventListener("pointerdown", off, true);
    return () => window.removeEventListener("pointerdown", off, true);
  }, []);
  // the shade is deeper once there are words
  useEffect(() => {
    document.querySelector("[data-search-shade]")?.toggleAttribute("data-deep", !!term);
  }, [term]);

  const grids = useConfirmedGrids();
  const meant = useMemo(() => {
    const t = term.toLowerCase();
    const sections = Object.values(getState().sections).filter((s) => !s.archived && s.name.toLowerCase().includes(t)).slice(0, term ? 4 : 6)
      .map((s) => ({ id: s.id, glyph: "▥", name: s.name, tip: "Go to this section", run: () => (close(), requestSnap({ kind: "section", id: s.id })) }));
    const again = (words: string[]) => words.map((w) => ({ id: `kept:${w}`, glyph: "", name: w, tip: "Search for it again", run: () => write(w) }));
    // before a word: what was looked for lately, then the places on this grid
    if (!term) return [...again(kept), ...sections];
    return [
      ...sections,
      ...matchGridTitles((grids ?? []).filter((g) => isListedGrid(g) && g.id !== board), term).slice(0, 4)
        .map((g) => ({ id: g.id, glyph: "▦", name: g.name, tip: "Open this grid", run: () => (close(), openGrid(g.id)) })),
      ...again(kept.filter((w) => w.toLowerCase().startsWith(t) && w.toLowerCase() !== t).slice(0, 3)),
    ];
  }, [term, kept, grids, board]); // eslint-disable-line react-hooks/exhaustive-deps
  const again = (run: () => void) => () => {
    run();
    input.current?.focus();
  };

  const listed = filter !== "place" && filter !== "flowform";
  // a kind is offered once something of it was found; the two that browse are always there
  const kinds = FILTERS.filter((f) => f.id === "all" || f.id === "place" || f.id === "flowform" || f.id === filter || counts[f.id]);
  const nothing = !!term && !loading && answered === term && !shown.length;
  const tile = (h: SearchHit, i: number) => {
    const card = cardOf(h);
    const where = card && getState().sections[card.sectionId]?.name;
    return (
      <Draggable key={h.id} hit={h} className={`find-tile${term && i === 0 && fillsRoom(h) ? " is-best" : ""}`} onPress={() => open(h)} {...spot(h)}>
        <FindFace hit={h} />
        <span className="find-words">
          <span className="find-name"><Named name={h.title || "Untitled"} q={term} /></span>
          <span className="find-kind">{kindWord(h)}{where ? ` · ${where}` : ""}</span>
        </span>
      </Draggable>
    );
  };

  return (
    <section
      ref={box}
      className="search-pop search-stage"
      style={{ "--from-w": `${from}px` } as CSSProperties}
      role="dialog"
      aria-label="Search"
      data-search-mode="pop"
      onKeyDown={(e) => e.key === "Escape" && e.target !== input.current && close()}
    >
      <div className="search-filters" role="group" aria-label="Filter results">
        {kinds.map((f) => (
          <button key={f.id} type="button" className={`search-chip${filter === f.id ? " is-on" : ""}`} aria-pressed={filter === f.id} onClick={again(() => setFilter(f.id))}>
            {f.id === "board" ? "On this grid" : f.label}
            {f.id !== "all" && counts[f.id] ? <span className="search-chip-n">{counts[f.id]}</span> : null}
          </button>
        ))}
      </div>
      {filter === "place" && <PlacesBrowser board={board} filter={term} />}
      {filter === "flowform" && <FlowformBrowser filter={q} />}
      <div id={list} className="find-results" hidden={!listed} data-found={term ? "" : undefined}>
        {!term && !shown.length && <p className="find-none">Nothing on this grid yet. Search finds its cards, files and apps, and your Slack and GitHub.</p>}
        {nothing && (
          <div className="find-none" data-search-empty>
            <p>Nothing for “{term}”{filter !== "all" ? ` in ${FILTERS.find((f) => f.id === filter)?.label}` : ""}.</p>
            {ui.role !== "viewer" && (
              <span className="pane-empty-acts">
                <button type="button" className="f-pill is-accent" onClick={() => (close(), void newGridNamed(term))}>New grid “{term.slice(0, 24)}”</button>
                <button type="button" className="f-pill" onClick={() => (close(), void addNote(getState().activeSectionId))}>New note here</button>
              </span>
            )}
          </div>
        )}
        {images.length > 0 && <div className="find-tiles">{images.map(tile)}</div>}
        {rest.length > 0 && (
          <div className="find-rows">
            {rest.map((h) => (
              <Draggable key={h.id} hit={h} className="search-row" onPress={() => open(h)} {...spot(h)}>
                <span className="search-row-glyph" aria-hidden>{glyphOf(h)}</span>
                <span className="search-row-main">
                  <span className="search-row-title"><Named name={h.title} q={term} /></span>
                  {h.snippet && <span className="search-row-snip" dangerouslySetInnerHTML={{ __html: snippetHtml(plainSnippet(h.snippet)) }} />}
                </span>
                <span className="find-kind">{h.source === "flowform" ? (h.flowform?.origin ?? "Flowform") : kindWord(h)}</span>
              </Draggable>
            ))}
          </div>
        )}
      </div>
      {clips.length > 0 && <Clipboard />}
      {meant.length > 0 && (
        <div className="find-meant" role="group" aria-label="Suggestions" data-search-suggestions>
          {meant.map((m) => (
            <button key={m.id} type="button" className="find-chip" data-tip={m.tip} onClick={m.id.startsWith("kept:") ? again(m.run) : m.run}>
              <span aria-hidden>{m.glyph || <SearchGlyph size={12} />}</span>
              {m.name}
            </button>
          ))}
        </div>
      )}
      <div className="find-line">
        <SearchGlyph size={20} />
        <input
          ref={input}
          className="search-field"
          aria-label="Search grids, files, apps, Slack, and GitHub"
          value={q}
          placeholder="Search this grid, files, apps…"
          autoComplete="off"
          spellCheck={false}
          aria-controls={list}
          aria-activedescendant={at < 0 ? undefined : `${list}-${at}`}
          onChange={(e) => write(e.target.value)}
          onKeyDown={onKey}
        />
        {loading && <span className="thinking-dots" aria-hidden><i /><i /><i /></span>}
        <button type="button" className="top-btn" onClick={() => pinSearch(true)} data-tip="Pin to the right" aria-label="Pin search to the right" data-search-pin><PinGlyph on={false} /></button>
        <button type="button" className="top-btn" onClick={close} data-tip="Close" data-kbd={keys("mod+F")} aria-label="Close search">✕</button>
      </div>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {loading ? "Searching…" : term ? `${shown.length} ${shown.length === 1 ? "result" : "results"} for ${term}` : ""}
      </div>
    </section>
  );
}
