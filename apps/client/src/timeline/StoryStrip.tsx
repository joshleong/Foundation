/**
 * The tall timeline's story (docs/timeline.md §3; 2026-12-28, Josh: "expand larger, have icons and small previews of the
 * images or things that happened, people that joined or huddled"): under the lanes, what happened as a strip in time
 * order. Each stop has its icon on the line and its time, a small preview, and who did it in one line. The stop at the
 * playhead is the filled one, and comes into view as it moves; what hasn't happened yet by then rests faint.
 *
 * Previews only read: the reader's own slice, what is on their grid now, and their own copy of its history for a card
 * that has gone (story.ts lastLooks). A card whose data is junk shows its kind's drawing.
 */

import { useContext, useEffect, useMemo, useRef, useState } from "react";
import type { TimelineEvent } from "@foundation/protocol";
import { workbook } from "../engine/workbook";
import { useFileSrc } from "../lib/fileSrc";
import { LockGlyph, PlayGlyph } from "../shell/glyphs";
import { getState } from "../state/store";
import { EventIcon } from "./EventIcon";
import { frameEvent } from "./Lanes";
import { madeGlyph, whenWords } from "./logic";
import { usePlayhead, type Timeline } from "./model";
import { lastLooks, plainWords, storyAt, storyLook, storyOf, storyWindow, type LastLook, type StoryItem } from "./story";
import { MadeDrawing, TimelineFaces, TimelineSamples, TlFace } from "./Who";

const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
const day = (t: number) => new Date(t).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
const length = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
const NONE = new Map<string, LastLook>();

export function Story({ tl, seek, onPick }: { tl: Timeline; seek: (t: number | null) => void; onPick?: (e: TimelineEvent) => void }) {
  usePlayhead(tl.head, Math.max(250, (tl.to - tl.from) / 480));
  const t = tl.head.t;
  const items = useMemo(() => storyOf(tl.slice?.events ?? [], tl.from), [tl.slice, tl.from]);
  const at = storyAt(items, t);
  const [from, to] = storyWindow(items.length, at);
  const looks = useLastLooks(tl, items);
  const strip = useRef<HTMLOListElement>(null);
  const focus = useRef(false);
  const current = items[Math.max(0, at)]?.id;
  // the stop at the playhead comes into view: at once the first time, then with the eye
  const placed = useRef(false);
  useEffect(() => {
    const box = strip.current;
    const el = box?.querySelector<HTMLElement>('[data-tl-stop-now="true"]') ?? box?.querySelector<HTMLElement>("[data-tl-stop]");
    if (!box || !el) return;
    // now is the end of the line; a moment in the past stands in the middle
    const left = t === null ? box.scrollWidth : el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2;
    const calm = !placed.current || matchMedia("(prefers-reduced-motion: reduce)").matches || tl.head.playing;
    box.scrollTo({ left, behavior: calm ? "auto" : "smooth" });
    placed.current = true;
    if (focus.current) el.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    focus.current = false;
  }, [current, items.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (s: StoryItem) => {
    tl.head.pause();
    seek(s.lead.at);
    frameEvent(s.lead);
    onPick?.(s.lead);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const next = step ? items[at + step] : undefined;
    if (!next) return;
    e.preventDefault();
    e.stopPropagation();
    focus.current = true;
    tl.head.pause();
    seek(next.at);
  };
  if (!items.length) return <p className="tl-quiet tl-story-none">Nothing has happened in this range yet.</p>;
  return (
    <ol ref={strip} className="tl-story wheel-own" aria-label="What happened, in order" onKeyDown={onKey} data-tl-story={items.length}
      onWheel={(e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY;
      }}>
      {items.slice(from, to).map((s, k) => {
        const i = from + k;
        const before = items[i - 1];
        return <Stop key={s.id} s={s} now={i === at} tab={i === Math.max(0, at)} later={t !== null && s.at > t} day={!before || day(before.at) !== day(s.at) ? day(s.at) : undefined} looks={looks} onGo={() => go(s)} />;
      })}
    </ol>
  );
}

function Stop({ s, now, tab, later, day, looks, onGo }: { s: StoryItem; now: boolean; tab: boolean; later: boolean; day?: string; looks: ReadonlyMap<string, LastLook>; onGo: () => void }) {
  const e = s.lead;
  const agent = e.actor.kind === "agent";
  return (
    <li className={`tl-stop${now ? " is-now" : ""}${later ? " is-later" : ""}${agent ? " is-agent" : ""}`} data-tl-stop={e.kind} data-tl-stop-now={now || undefined}>
      <button type="button" tabIndex={tab ? 0 : -1} onClick={onGo} aria-current={now || undefined} aria-label={`${e.kind === "huddle" ? "" : `${e.actor.name} `}${s.text}, ${whenWords(s.at)}`}>
        <span className="tl-stop-line">
          <span className="tl-stop-icon"><EventIcon icon={s.icon} /></span>
          <time>{clock(s.at)}</time>
          {day && <span className="tl-stop-day">{day}</span>}
        </span>
        <span className="tl-look"><Look s={s} looks={looks} /></span>
        <span className="tl-stop-who">
          {e.actor.kind !== "system" && <TlFace actor={e.actor} size={20} />}
          <span className="tl-stop-words">{e.kind === "huddle" ? `${s.text.charAt(0).toUpperCase()}${s.text.slice(1)}` : <><b className={agent ? "is-agent" : undefined}>{e.actor.name}</b> {s.text}</>}</span>
        </span>
      </button>
    </li>
  );
}

function Look({ s, looks }: { s: StoryItem; looks: ReadonlyMap<string, LastLook> }) {
  const look = useMemo(() => storyLook(s), [s, s.events.length]); // eslint-disable-line react-hooks/exhaustive-deps
  switch (look.is) {
    case "withheld":
      return <span className="tl-look-kept"><LockGlyph size={14} />{look.words}</span>;
    case "cards":
      return (
        <span className={`tl-look-cards is-${look.cards.length}${s.icon === "remove" ? " is-gone" : ""}`}>
          {look.cards.map((c) => <CardLook key={c.id} e={c.e} name={c.name} last={looks.get(c.id)} small={look.cards.length > 1} />)}
          {look.more > 0 && <span className="tl-look-more">+{look.more}</span>}
        </span>
      );
    case "pile":
      return (
        <span className={`tl-look-pile${look.open ? " is-open" : ""}`}>
          {Array.from({ length: look.count - 1 }, (_, i) => <i key={i} />)}
          <span className="tl-look-paper">{wordsOf(look.id, looks) || look.name}</span>
        </span>
      );
    case "section":
      return (
        <span className={`tl-look-section is-${look.mode}${look.state ? ` is-${look.state}` : ""}`}>
          <span className="tl-look-title">{look.name}</span>
          <span className="tl-look-body"><i /><i /><i /><i /></span>
        </span>
      );
    case "track":
      return <span className={`tl-look-track is-${look.track}`}><i /><i /><i className={look.track === "room" ? undefined : "is-new"} /></span>;
    case "wire":
      return (
        <span className={`tl-look-wire${look.cut ? " is-cut" : ""}`}>
          <span>{look.from || "a card"}</span>
          <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden><path d="M14 0C14 16 86 8 86 24" /></svg>
          <span>{look.to || "a card"}</span>
        </span>
      );
    case "words":
      return <span className="tl-look-words">{look.of && <span className="tl-channel">{look.of}</span>}{plainWords(look.words)}</span>;
    case "command":
      return <code className="tl-look-command">{look.words}</code>;
    case "wave":
      return (
        <span className="tl-look-wave">
          <span className="tl-look-bars" aria-hidden>{(look.peaks.length ? look.peaks : [0.3, 0.6, 0.4, 0.8, 0.5, 0.3]).map((p, i) => <i key={i} style={{ height: `${Math.round(12 + p * 88)}%` }} />)}</span>
          {look.ms > 0 && <span className="tl-look-ms">{length(look.ms)}</span>}
        </span>
      );
    case "clip":
      return <span className="tl-look-clip"><PlayGlyph size={20} />{look.ms > 0 && <span className="tl-look-ms">{length(look.ms)}</span>}</span>;
    case "people":
      return <span className="tl-look-people"><TimelineFaces names={look.names} known={s.lead.actor} size={look.names.length > 3 ? 36 : 44} /></span>;
    case "drawing":
      return <span className="tl-look-drawing"><EventIcon icon={s.icon} size={32} /></span>;
  }
}

/** a note's words: as they are now, else as they were before it went */
function wordsOf(id: string, looks: ReadonlyMap<string, LastLook>) {
  const n = getState().notes[id];
  return n ? plainWords(n.text) : (looks.get(id)?.words ?? "");
}

/** a card in small: its picture, a note's words, a table's first cells; else its kind's drawing and its name */
function CardLook({ e, name, last, small }: { e: TimelineEvent; name: string; last?: LastLook; small: boolean }) {
  const sample = useContext(TimelineSamples);
  const glyph = madeGlyph(e.data?.card, e.data?.name);
  const id = e.object ?? "";
  const st = getState();
  const media = st.media[id];
  const pic = sample ? null : media ? (media.media === "image" ? media.src : null) : (last?.src ?? null);
  const file = useFileSrc(pic, !!pic, { width: 320 });
  const [broken, setBroken] = useState<string>();
  const src = sample && glyph === "picture" ? sample.picture : file;
  if (src && src !== broken) return <span className="tl-look-pic"><img src={src} alt="" draggable={false} loading="lazy" decoding="async" onError={() => setBroken(src)} /></span>;
  const words = glyph === "note" ? (sample?.words?.[id] ?? (st.notes[id] ? plainWords(st.notes[id].text) : last?.words)) : undefined;
  if (words) return <span className="tl-look-paper">{words}</span>;
  const table = glyph === "table" ? (sample?.cells ?? cellsOf(id)) : null;
  if (table) return <span className="tl-look-table">{table.map((row, r) => <span key={r}>{row.map((c, i) => <i key={i}>{c}</i>)}</span>)}</span>;
  return (
    <span className="tl-look-card">
      <MadeDrawing glyph={glyph} size={small ? 20 : 28} />
      {name && <span className="tl-look-name">{name}</span>}
    </span>
  );
}

/** a table's first cells, as words; null when it isn't here or has none */
function cellsOf(id: string): string[][] | null {
  const t = getState().tables[id];
  if (!t) return null;
  const rows = Array.from({ length: Math.min(4, t.rows) }, (_, r) => Array.from({ length: Math.min(3, t.cols) }, (_, c) => {
    const cell = workbook.getCell(id, c, r);
    const v = cell?.value ?? cell?.raw;
    return v === null || v === undefined || typeof v === "object" ? "" : String(v).slice(0, 24);
  }));
  return rows.some((r) => r.some(Boolean)) ? rows : null;
}

/** how the cards that have gone last looked, worked out once per history, when the page has a moment */
function useLastLooks(tl: Timeline, items: StoryItem[]): ReadonlyMap<string, LastLook> {
  const [looks, setLooks] = useState<ReadonlyMap<string, LastLook>>(NONE);
  const frames = tl.player?.frames;
  useEffect(() => {
    if (!frames) return;
    const st = getState();
    const gone = new Set<string>();
    for (const s of items) for (const e of s.events) if (gone.size < 80 && e.object && e.kind.startsWith("card.") && !st.notes[e.object] && !st.media[e.object]) gone.add(e.object);
    if (!gone.size) return setLooks(NONE);
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 60));
    const cancel = window.cancelIdleCallback ?? window.clearTimeout;
    const job = idle(() => setLooks(lastLooks(frames, gone)));
    return () => cancel(job);
  }, [frames, items]);
  return looks;
}
