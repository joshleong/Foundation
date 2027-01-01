/**
 * Search, on the floor at the right (⌘F). Look things up the way flowform
 * did — board cards, files (images show), apps, Slack, GitHub, and the files
 * your Flowform link can see — and pull a result out onto the grid: it comes
 * out as a card in the hand (lib/pickup.ts) and lands where it's let go,
 * floating in the section under it. A click does what ⌘K does (frame it, or
 * open it). ＋ keeps a result on the clipboard at the foot of the pane, to
 * carry several at once (Clipboard.tsx). Before you type, it shows this
 * board's recent files and the known apps.
 *
 * Over the grid, Foundation's search is SearchStage.tsx; the window above the bar here is Beta's.
 */

import { PinGlyph, SearchGlyph } from "./glyphs";
import { keys } from "../lib/keys";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { SearchHit } from "@foundation/protocol";
import { api, search } from "../lib/api";
import { WIDTHS, pinSearch, setUi, toast, useUi } from "../state/ui";
import { addNote, getState } from "../state/store";
import { activeBoard } from "../sync/board";
import { snippetHtml } from "../lib/snippet";
import { glyphOf, pictureOf } from "../lib/hits";
import { flyToClipboard } from "../lib/pickup";
import { clip, unclip, useClips } from "../state/clipboard";
import { openHit } from "./CommandBar";
import { Clipboard, HitPicture, usePull } from "./Clipboard";
import { FloorEdge } from "./FloorEdge";
import { PlacesBrowser } from "./PlacesBrowser";
import { FlowformBrowser } from "./FlowformBrowser";

export type Filter = "all" | "place" | "flowform" | SearchHit["source"];
export const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "All" },
  { id: "board", label: "Board" },
  { id: "file", label: "Files" },
  { id: "app", label: "Apps" },
  { id: "slack", label: "Slack" },
  { id: "github", label: "GitHub" },
  // not a kind of result: the folders on this computer an admin approved, to browse and drag from (PlacesBrowser)
  { id: "place", label: "This computer" },
  // your Flowform rooms (bring one in as a board) and files (drag out), through your link: FlowformBrowser
  { id: "flowform", label: "Flowform" },
];

const KEPT = "foundation-searches";
/** the last few searches that found something a person opened, on this computer, the newest first */
export function keptSearches(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEPT) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim() && x.length < 80).slice(0, 6) : [];
  } catch {
    return [];
  }
}
function keepSearch(words: string) {
  try {
    localStorage.setItem(KEPT, JSON.stringify([words, ...keptSearches().filter((w) => w.toLowerCase() !== words.toLowerCase())].slice(0, 6)));
  } catch {
    /* private mode: not kept */
  }
}

/** nothing matched: make the thing that was looked for, a grid of that name, opened */
export async function newGridNamed(name: string) {
  try {
    const { id } = await api<{ id: string }>("/api/boards", { method: "POST", json: { name, kind: "grid" } });
    window.dispatchEvent(new Event("foundation:boards"));
    window.dispatchEvent(new CustomEvent("foundation:board", { detail: id }));
  } catch (e) {
    toast((e as Error).message, "bad");
  }
}

/** search pinned on the right: a floor pane */
export function SearchPane() {
  const ui = useUi();
  if (!ui.search || ui.presenting) return null;
  return <Pane mode="pinned" />;
}

/**
 * Search as a window right above the bottom bar's search pill (2026-11-17, Josh: "search should pop up a window
 * right above it but be able to be pinned to the right"). The bar mounts it inside the pill's slot.
 */
export function SearchPop() {
  const ui = useUi();
  if (!ui.searchPop || ui.presenting) return null;
  return <Pane mode="pop" />;
}

/**
 * What both faces of Search share (the pinned pane here, and the large one over the grid, SearchStage.tsx): the words,
 * the results as they come (this server's first, then everything), the one Enter opens, and the keys of the field.
 * `faced` says which results are drawn as pictures: they come first, and the arrows go along them in that order.
 */
export function useSearch({ close, leave, faced, steer, first, tidy }: {
  close(): void;
  /** opening a result puts Search away */
  leave: boolean;
  faced(h: SearchHit): boolean;
  /** where an arrow goes from the picked result, when they don't stand in one column */
  steer?(key: string, at: number, ids: string[]): number | null;
  /** what stands before the recent files and apps until something is typed */
  first?: SearchHit[];
  /** the same thing found twice, told once */
  tidy?(hits: SearchHit[]): SearchHit[];
}) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  /** the results, and the words they answer (the ones on screen while the next are on their way) */
  const [{ hits: found, term: answered }, setFound] = useState<{ hits: SearchHit[]; term: string }>({ hits: [], term: "" });
  /** the result Enter opens, once the arrows chose one: until then it is the first */
  const [picked, setPicked] = useState<string | null>(null);
  /** Enter pressed before the results came: the first of them opens as they do */
  const eager = useRef(false);
  const list = useId();
  const [files, setRecent] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => (tidy ? tidy(found) : found), [found, tidy]);
  const recent = useMemo(() => (tidy ? tidy([...(first ?? []), ...files]) : [...(first ?? []), ...files]), [first, files, tidy]);
  const board = activeBoard()?.boardId ?? "company";

  useEffect(() => {
    requestAnimationFrame(() => input.current?.focus());
    // before typing: recent files on this board, and the apps Foundation knows
    void Promise.allSettled([
      api<{ files: Array<{ id: string; name: string; mime: string; url: string }> }>(`/api/files?board=${encodeURIComponent(board)}`),
      api<{ apps: Array<{ id: string; name: string; url?: string; description?: string }> }>("/api/apps"),
    ]).then(([f, a]) => {
      const files: SearchHit[] = f.status === "fulfilled" ? f.value.files.slice(0, 24).map((x) => ({ source: "file", id: `file:${x.id}`, title: x.name, snippet: x.mime, url: x.url, score: 1 })) : [];
      const apps: SearchHit[] = a.status === "fulfilled" ? a.value.apps.slice(0, 12).map((x) => ({ source: "app", id: `app:${x.id}`, title: x.name, snippet: x.description ?? x.url ?? "", url: x.url, score: 1 })) : [];
      setRecent([...files, ...apps]);
    });
  }, [board]);

  // local first (a few ms), then everything
  useEffect(() => {
    const term = q.trim();
    if (!term) {
      // a search cut short by clearing the box leaves no dots behind
      setFound({ hits: [], term: "" });
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        setFound({ hits: (await search(term, board, false, ctrl.signal)).hits, term });
        setFound({ hits: (await search(term, board, true, ctrl.signal)).hits, term });
      } catch {
        /* aborted */
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 90);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, board]);

  const shown = useMemo(() => {
    const list = q.trim() ? hits : recent;
    return filter === "all" ? list : list.filter((h) => h.source === filter);
  }, [q, hits, recent, filter]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const h of q.trim() ? hits : recent) c[h.source] = (c[h.source] ?? 0) + 1;
    return c;
  }, [q, hits, recent]);

  const images = shown.filter(faced);
  const rest = shown.filter((h) => !images.includes(h));

  // the field keeps the caret; the arrows move along the results and Enter opens one, as in ⌘K and Find in grids
  const order = [...images, ...rest];
  const listed = filter !== "place" && filter !== "flowform";
  const at = !listed ? -1 : picked === null ? (q.trim() && order.length ? 0 : -1) : order.findIndex((h) => h.id === picked);
  const open = (h: SearchHit) => {
    if (q.trim()) keepSearch(q.trim());
    if (leave) close();
    openHit(h);
  };
  useLayoutEffect(() => {
    if (picked !== null) document.getElementById(`${list}-${at}`)?.scrollIntoView({ block: "nearest" });
  }, [list, at, picked]);
  useEffect(() => {
    if (!eager.current || answered !== q.trim() || !order.length) return;
    eager.current = false;
    open(order[0]);
  }, [answered, hits]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      if (q) write("");
      else close();
    } else if (e.key === "Enter" && listed) {
      e.preventDefault();
      if (answered !== q.trim()) eager.current = true;
      else if (at >= 0) open(order[at]);
    } else if (steer && e.key.startsWith("Arrow") && listed && order.length && (picked !== null || e.key === "ArrowDown" || e.key === "ArrowUp")) {
      const to = steer(e.key, at, order.map((h) => `${list}-${order.indexOf(h)}`));
      if (to === null) return;
      e.preventDefault();
      setPicked(order[to].id);
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && listed && order.length) {
      e.preventDefault();
      const next = e.key === "ArrowDown" ? (at + 1) % order.length : (at <= 0 ? order.length : at) - 1;
      setPicked(order[next].id);
    }
  };
  const write = (words: string) => {
    eager.current = false;
    setPicked(null);
    setQ(words);
  };
  const spot = (h: SearchHit) => ({ id: `${list}-${order.indexOf(h)}`, next: order[at] === h });
  return { q, write, filter, setFilter, loading, shown, counts, images, rest, at, list, input, onKey, spot, open, board, answered };
}

function Pane({ mode }: { mode: "pinned" | "pop" }) {
  const pop = mode === "pop";
  const ui = useUi();
  const close = () => setUi(pop ? { searchPop: false } : { search: false });
  const box = useRef<HTMLElement>(null);
  // anything with a picture is a tile: an image file here, or a Flowform file Flowform has a small picture of
  const { q, write, filter, setFilter, loading, shown, counts, images, rest, at, list, input, onKey, spot, board } = useSearch({ close, leave: pop, faced: (h) => !!pictureOf(h) });

  // the window over the bar goes away on a press anywhere else (not the pill that toggles it, nor a pull in progress)
  useEffect(() => {
    if (!pop) return;
    const off = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (box.current?.contains(t) || t?.closest?.("[data-hud-search], .held-card")) return;
      setUi({ searchPop: false });
    };
    window.addEventListener("pointerdown", off, true);
    return () => window.removeEventListener("pointerdown", off, true);
  }, [pop]);

  return (
    <aside
      ref={box}
      className={pop ? "search-pane search-pop" : "search-pane floor-pane"}
      style={pop ? undefined : { width: ui.searchW }}
      role={pop ? "dialog" : undefined}
      aria-label="Search"
      data-search-mode={mode}
      // from a result, a chip or a button; in the field Esc clears the words first (a drag under way takes Esc itself)
      onKeyDown={(e) => e.key === "Escape" && e.target !== input.current && close()}
    >
      {!pop && <FloorEdge side="left" value={ui.searchW} {...WIDTHS.search} onChange={(w) => setUi({ searchW: w })} label="Search" />}
      <header className="search-head">
        <span className="search-glyph" aria-hidden>
          <SearchGlyph />
        </span>
        <input
          ref={input}
          className="search-field"
          aria-label="Search grids, files, apps, Slack, and GitHub"
          value={q}
          placeholder="Try “stator”, a file's name, an app, a channel…"
          aria-controls={list}
          aria-activedescendant={at < 0 ? undefined : `${list}-${at}`}
          onChange={(e) => write(e.target.value)}
          onKeyDown={onKey}
        />
        {loading && <span className="thinking-dots" aria-hidden><i /><i /><i /></span>}
        <button type="button" className={`top-btn${pop ? "" : " is-on"}`} onClick={() => pinSearch(pop)} data-tip={pop ? "Pin to the right" : "Unpin: back over the bar"} aria-label={pop ? "Pin search to the right" : "Unpin search"} aria-pressed={!pop} data-search-pin>
          <PinGlyph on={!pop} />
        </button>
        <button type="button" className="top-btn" onClick={() => close()} title={`Close (${keys("mod+F")})`} aria-label="Close search">
          ✕
        </button>
      </header>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {loading ? "Searching…" : q.trim() ? `${shown.length} ${shown.length === 1 ? "result" : "results"} for ${q.trim()}` : ""}
      </div>
      <div className="search-filters" role="group" aria-label="Filter results">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" className={`search-chip${filter === f.id ? " is-on" : ""}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
            {f.id !== "all" && counts[f.id] ? <span className="search-chip-n">{counts[f.id]}</span> : null}
          </button>
        ))}
      </div>
      {filter === "place" && <PlacesBrowser board={board} filter={q.trim()} />}
      {filter === "flowform" && <FlowformBrowser filter={q} />}
      <div id={list} className="search-results" hidden={filter === "place" || filter === "flowform"}>
        {!q.trim() && shown.length > 0 && <div className="pane-eyebrow">Recent on this grid</div>}
        {q.trim() && !loading && shown.length === 0 && (
          <div className="pane-empty is-create" data-search-empty>
            <span>
              Nothing for “{q.trim()}”{filter !== "all" ? ` in ${FILTERS.find((f) => f.id === filter)?.label}` : ""}.
            </span>
            {ui.role !== "viewer" && (
              <span className="pane-empty-acts">
                <button type="button" className="f-pill is-accent" onClick={() => void newGridNamed(q.trim())}>
                  New grid “{q.trim().slice(0, 24)}”
                </button>
                <button type="button" className="f-pill" onClick={() => void addNote(getState().activeSectionId)}>
                  New note here
                </button>
              </span>
            )}
          </div>
        )}
        {images.length > 0 && (
          <div className="search-tiles">
            {images.map((h) => (
              <Draggable key={h.id} hit={h} className="search-tile" {...spot(h)}>
                <HitPicture hit={h} width={256} />
                <span className="search-tile-name" title={h.title}>{h.title}</span>
              </Draggable>
            ))}
          </div>
        )}
        {rest.map((h) => (
          <Draggable key={h.id} hit={h} className="search-row" {...spot(h)}>
            <span className="search-row-glyph" aria-hidden>{glyphOf(h)}</span>
            <span className="search-row-main">
              <span className="search-row-title" title={h.title}>{h.title}</span>
              {h.snippet && <span className="search-row-snip" dangerouslySetInnerHTML={{ __html: snippetHtml(h.snippet) }} />}
            </span>
            <span className="search-row-src">{h.source === "flowform" ? (h.flowform?.origin ?? "flowform") : h.source}</span>
          </Draggable>
        ))}
      </div>
      <Clipboard />
    </aside>
  );
}


// ---------- a result you can press, clip, or pick up ----------

/**
 * A result: press it (open, as ⌘K does), pull it out onto the grid (lib/pickup.ts: it comes out as a card in
 * the hand), or clip it for later (its ＋, or ⌘/Ctrl-click: state/clipboard.ts).
 */
export function Draggable({
  hit,
  className,
  children,
  onPress,
  id,
  next = false,
}: {
  hit: SearchHit;
  className: string;
  children: React.ReactNode;
  /** a press that isn't a drag (default: open the hit, as ⌘K does) */
  onPress?: () => void;
  id?: string;
  /** the one Enter in the search field opens */
  next?: boolean;
}) {
  const clips = useClips();
  const clipped = clips.some((c) => c.id === hit.id);
  const toggle = (el: HTMLElement) => {
    if (clipped) return unclip(hit.id);
    clip(hit);
    flyToClipboard(hit, el);
  };
  const pull = usePull(() => [hit], {
    onPress: (e) => (e.metaKey || e.ctrlKey ? toggle(e.currentTarget as HTMLElement) : onPress ? onPress() : openHit(hit)),
  });
  return (
    <button type="button" id={id} className={`${className}${clipped ? " is-clipped" : ""}${next ? " is-next" : ""}`} data-tip={hit.title} data-hit-id={hit.id} {...pull}>
      {children}
      <span
        className="clip-btn"
        role="button"
        tabIndex={0}
        aria-label={clipped ? `Remove ${hit.title} from clipboard` : `Keep ${hit.title} on clipboard`}
        data-tip={clipped ? "On the clipboard" : "Keep on the clipboard"}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => (e.stopPropagation(), toggle((e.currentTarget as HTMLElement).closest<HTMLElement>("[data-hit-id]")!))}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            toggle((e.currentTarget as HTMLElement).closest<HTMLElement>("[data-hit-id]")!);
          }
        }}
      >
        {clipped ? "✓" : "＋"}
      </span>
    </button>
  );
}
