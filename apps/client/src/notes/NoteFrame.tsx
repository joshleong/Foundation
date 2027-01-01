/**
 * A note full size, its frame (2026-12-31, Josh: "the same level of effort to notes as we are doing on tables in terms of
 * design and functionality"): the same for a note page and for a grid's own note. One slim line with the way back or
 * where it is, its counts and what can be done to the whole of it; one ribbon that changes the words; the page; and a
 * panel (what is in it) that is closed until asked for. The words themselves are RichNote's.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { openContextMenu, type MenuItem } from "../components/ContextMenu";
import { MenuGlyph } from "../components/menuGlyphs";
import { keys } from "../lib/keys";
import { toast } from "../state/ui";
import { NoteFind } from "./NoteFind";
import { NotePanel } from "./NotePanel";
import { STARTS, countsOf } from "./noteText";
import "../components/menu-glyphs.css";
import "./notepage.css";

const PANEL_KEY = "foundation.note-panel";
const WIDE_KEY = "foundation.note-wide";
const kept = (k: string) => {
  try {
    return localStorage.getItem(k) === "1";
  } catch {
    return false;
  }
};
const keep = (k: string, on: boolean) => {
  try {
    if (on) localStorage.setItem(k, "1");
    else localStorage.removeItem(k);
  } catch {
    // a private window keeps nothing: it opens as it first did
  }
};

export function NoteFrame({ place, hook, lead, path, name, text, canWrite, write, acts, more, heading, side, open = false, children }: {
  place: React.CSSProperties;
  /** `data-note-page` or `data-grid-note`, for the checks and for what looks for an open note */
  hook: Record<`data-${string}`, string>;
  /** the way back, for a note over its grid */
  lead?: ReactNode;
  path: ReactNode;
  name: string;
  /** the note's markdown; null while it is still opening */
  text: string | null;
  canWrite: boolean;
  /** writes the whole note (a start picked for an empty one, markdown brought in) */
  write(md: string): void;
  /** icon buttons of its own, before More */
  acts?: ReactNode;
  /** lines of its own under More, after the ones every note has */
  more?: MenuItem[];
  heading: ReactNode;
  /** parts of its own in the panel: the grids it is on, the pages inside it */
  side?: ReactNode;
  /** the panel out from the start, whatever this device remembers (the design page) */
  open?: boolean;
  children(ribbon: HTMLDivElement | null): ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const titleBox = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [ribbon, setRibbon] = useState<HTMLDivElement | null>(null);
  const [panel, setPanelState] = useState(() => open || kept(PANEL_KEY));
  const [wide, setWide] = useState(() => kept(WIDE_KEY));
  const [finding, setFinding] = useState(false);
  /** the title has gone up under the ribbon: the line at the top says it instead */
  const [past, setPast] = useState(false);
  const counts = useMemo(() => countsOf(text ?? ""), [text]);
  const setPanel = (on: boolean) => (setPanelState(on), keep(PANEL_KEY, on));

  useEffect(() => {
    if (!titleBox.current || !scroller.current) return;
    const seen = new IntersectionObserver(([e]) => setPast(!e.isIntersecting), { root: scroller.current });
    seen.observe(titleBox.current);
    return () => seen.disconnect();
  }, []);

  // ⌘F is this note's while it is the page: from its words, or from nowhere in particular
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "f") return;
      const at = e.target as HTMLElement;
      if (at !== document.body && !root.current?.contains(at)) return;
      e.preventDefault();
      e.stopPropagation();
      setFinding(true);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const openMore = (at: HTMLElement) => {
    const r = at.getBoundingClientRect();
    const md = `# ${name}\n\n${text ?? ""}\n`;
    openContextMenu(r.right - 240, r.bottom + 4, [
      {
        label: "Copy as markdown",
        disabled: text === null,
        action: () => void navigator.clipboard.writeText(md).then(() => toast(`${name} copied as markdown`), () => toast("The clipboard isn't available here", "bad")),
      },
      {
        label: "Download as markdown",
        disabled: text === null,
        action: () => {
          const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
          const a = document.createElement("a");
          a.href = url;
          a.download = `${name.replace(/[\\/:*?"<>|]/g, " ").trim() || "note"}.md`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 10_000);
        },
      },
      { label: "Bring in markdown…", hint: "After what is here", disabled: !canWrite || text === null, action: () => file.current?.click() },
      { label: wide ? "Narrow page" : "Wide page", hint: "On this device", action: () => (setWide(!wide), keep(WIDE_KEY, !wide)) },
      ...(more?.length ? [{ divider: true } as MenuItem, ...more] : []),
    ]);
  };

  const n = (k: number, one: string) => `${k.toLocaleString()} ${one}${k === 1 ? "" : "s"}`;
  return (
    <div ref={root} className={`note-page${lead ? " is-grid-note" : ""}${wide ? " is-wide" : ""}`} style={place} {...hook}>
      <header className="note-page-head">
        {lead}
        <nav className="note-page-path" aria-label="Where it is">
          {path}
          {past && <span className="note-page-crumb is-here">{name}</span>}
        </nav>
        {text !== null && counts.words > 0 && (
          <span className="note-page-counts" data-tip={`About ${n(counts.minutes, "minute")} to read`}>
            {n(counts.words, "word")}
            {counts.todos > 0 && ` · ${counts.done} of ${counts.todos} done`}
          </span>
        )}
        <span className="note-page-acts">
          <button type="button" className={`rich-btn${finding ? " is-on" : ""}`} aria-label="Find and replace" aria-pressed={finding} data-tip="Find and replace" data-kbd={keys("mod+F")} onClick={() => setFinding(!finding)} data-note-find-open>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden>
              <path d="M7 11.6a4.6 4.6 0 1 0 0-9.2 4.6 4.6 0 0 0 0 9.2zM10.4 10.4l3.2 3.2" />
            </svg>
          </button>
          <button type="button" className={`rich-btn${panel ? " is-on" : ""}`} aria-label="Contents" aria-pressed={panel} data-tip="Contents: its headings, and where it is" onClick={() => setPanel(!panel)} data-note-panel-open>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden>
              <path d="M2.5 3.5h11M5 8h8.5M5 12.5h8.5M2.5 8h.01M2.5 12.5h.01" />
            </svg>
          </button>
          {acts}
          <button type="button" className="rich-btn" aria-label="More" aria-haspopup="menu" data-tip="More: markdown in and out, width" onClick={(e) => openMore(e.currentTarget)} data-note-more>
            <MenuGlyph mark="dots" />
          </button>
        </span>
      </header>
      {canWrite && <div className="note-ribbon" ref={setRibbon} />}
      <div className="note-page-main">
        <div className="note-page-view">
          <div className="note-page-scroll" ref={scroller}>
            <div className="note-page-col">
              <div ref={titleBox}>{heading}</div>
              {children(ribbon)}
              {canWrite && text !== null && !text.trim() && (
                <div className="note-starts" role="group" aria-label="Start with">
                  <span>Start with</span>
                  {STARTS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="f-pill"
                      // the caret stays in the words
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => write(s.md)}
                      data-note-start={s.id}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          {finding && <NoteFind scroller={scroller} canWrite={canWrite} onClose={() => setFinding(false)} />}
        </div>
        {panel && <NotePanel text={text ?? ""} counts={counts} scroller={scroller} onClose={() => setPanel(false)}>{side}</NotePanel>}
      </div>
      <input
        ref={file}
        type="file"
        accept=".md,.markdown,.txt,text/markdown,text/plain"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (f.size > 2_000_000) return toast("That file is too long for a note: 2 MB at most", "bad");
          void f.text().then((t) => write([text?.trim() ? text.replace(/\s+$/, "") : "", t.replace(/^\ufeff/, "").trim()].filter(Boolean).join("\n\n")));
        }}
      />
    </div>
  );
}
