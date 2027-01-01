/**
 * The grid's timeline (docs/timeline.md §3): a band along the foot of the grid, on the floor. A hairline above it,
 * the grid's paper under it; it takes its height from the grid the way a pane takes its width (state/ui.ts
 * `timelineH` → floorInsets().bottom), so the cards stop above it, framing fits over it, and the bottom bar rises
 * to sit on it.
 *
 * The transport (replay from the start, the change before, play, the change after, speed, the moment in words, Back
 * to now, the range, close), then the lanes with one playhead through all of them (faces where people and agents
 * came in, small drawings of what was made), and the moment at the right. Under 900 px the lane names and the moment fold away (the
 * nearest thing said rides the transport instead); on a short window the lanes fold to two rows.
 *
 * TimelineLayer (mounted by the shell) holds the band, the banner that says you are looking at the past, Esc, and
 * the keys that would write while you look (Delete, ⌘Z/⌘Y, ⌘X, ⌘V stand down: nothing is edited in the past).
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { TIMELINE_LANE_NAMES, type TimelineEvent } from "@foundation/protocol";
import type { ReplayData } from "../panels/ReplayView";
import { TimelineMeeting } from "../panels/MeetingReplay";
import { floorInsets, setUi, toast, useUi } from "../state/ui";
import { CloseGlyph, ExpandGlyph, TimeGlyph } from "../shell/glyphs";
import { RANGE_NAMES, RANGES, SPEEDS, matchingEvents, messageSource, momentAround, rangeClipped, spanWords, stepEvent, timelineOptions, whenWords, type TimelineFilter } from "./logic";
import { NextIcon, PauseIcon, PlayIcon, PrevIcon, ReplayIcon, TimelineCrew } from "./Who";
import { Lanes } from "./Lanes";
import { Moment, replayable } from "./Moment";
import { Story } from "./StoryStrip";
import { setTimelineSize, useTimelineSize, type TimelineSize } from "./size";
import { GRID, allBackToNow, anyPast, closeTimeline, openTimelines, setRange, subscribeAllHeads, takeMeetingRequest, useTimeline, useTimelines, usePlayhead, type Timeline } from "./model";
import { FLOWFORM } from "../backend/line";
import { BuildWatch } from "./BuildWatch";
import { getWatch, startWatch, useWatch } from "./watch";
import "./timeline.css";
import "./story.css";

export function TimelineLayer({ onGrid }: { onGrid: boolean }) {
  const ui = useUi();
  const tl = useTimeline(GRID);
  const watch = useWatch();
  usePastGuard();
  // a watched build keeps the band folded until its strip asks for the lanes
  const show = onGrid && !!tl && (!ui.presenting || (ui.watching && !!watch?.lanes));
  useEffect(() => {
    if (!show) setUi({ timelineH: 0 });
  }, [show]);
  return (
    <>
      {onGrid && <BuildWatch />}
      {show && <TimelineBand tl={tl!} />}
      {show && !watch && !tl?.huddlesOnly && <PastBanner tl={tl!} />}
    </>
  );
}

/** while anything is shown as it was: Esc comes back, and the keys that would change the board do nothing */
function usePastGuard() {
  const past = useSyncExternalStore(subscribeAllHeads, anyPast);
  useEffect(() => {
    document.body.classList.toggle("is-looking-back", past);
    if (!past) return;
    // a note being written when the moment left now stops being written
    const a = document.activeElement as HTMLElement | null;
    if (a?.closest?.(".section-content .obj-slot")) a.blur();
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false']), .cm-editor, .xterm, .chat-compose");
    };
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector(".meeting-replay[open]")) return;
      if (typing(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (e.key === "Escape") {
        if (getWatch()) return; // the watched build has it (BuildWatch.tsx)
        e.preventDefault();
        e.stopPropagation();
        const close = document.querySelector<HTMLButtonElement>(".tl-band:not(.is-still) [data-tl-meeting-close]");
        if (close) close.click();
        else allBackToNow();
        return;
      }
      const writes = (!mod && (e.key === "Delete" || e.key === "Backspace")) || (mod && !e.altKey && (k === "z" || k === "y" || k === "x" || k === "v"));
      if (!writes) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) sayLookingBack(`You're looking at the past: nothing changes there · Esc comes back`);
    };
    // a file dropped on a section shown as it was would land in the present: not while looking back
    const onDrop = (e: DragEvent) => {
      const sec = (e.target as HTMLElement | null)?.closest?.("[data-section-id]");
      if (!sec || !sec.querySelector("[data-tl-past]")) return;
      e.preventDefault();
      e.stopPropagation();
      sayLookingBack("This section is shown as it was. Back to now to add to it.");
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("drop", onDrop, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("drop", onDrop, true);
    };
  }, [past]);
  useEffect(() => () => document.body.classList.remove("is-looking-back"), []);
}

/**
 * A key or a drop that would write, while looking back: the banner, which already says so, pulses; without one
 * (a section's own past) a toast says it, lifted clear of the band (timeline.css).
 */
const onResize = (f: () => void) => {
  window.addEventListener("resize", f);
  return () => window.removeEventListener("resize", f);
};

function sayLookingBack(words: string) {
  const banner = document.querySelector<HTMLElement>("[data-tl-banner]");
  if (!banner) return toast(words, "warn");
  banner.classList.remove("is-pulse");
  void banner.offsetWidth;
  banner.classList.add("is-pulse");
}

/** Filter the marks and navigation together. History, the playhead and the underlying slice stay intact. */
export function useTimelineFilter(tl: Timeline) {
  const [selection, setSelection] = useState<{ head: Timeline["head"]; value: TimelineFilter }>();
  const picked = selection?.head === tl.head ? selection.value : "";
  const options = useMemo(() => timelineOptions(tl.slice?.events ?? []), [tl.slice]);
  const channel = options.channels.find(([id]) => picked === `channel:${id}`);
  const lane = options.lanes.find(l => l === picked);
  const filter = channel || lane ? picked : "";
  const slice = useMemo(() => tl.slice && filter
    ? { ...tl.slice, events: matchingEvents(tl.slice.events, filter), density: [] }
    : tl.slice, [tl.slice, filter]);
  useEffect(() => {
    if (selection && !filter && tl.sliceState === "ok") setSelection(undefined);
  }, [selection, filter, tl.sliceState]);
  const choose = (value: TimelineFilter) => setSelection(value && value !== filter ? { head: tl.head, value } : undefined);
  return { view: slice === tl.slice ? tl : { ...tl, slice }, options, filter, choose, label: channel?.[1] ?? (lane ? TIMELINE_LANE_NAMES[lane] : undefined) };
}

export function TimelineBand({ tl, still = false, sampleReplay, sampleSize }: { tl: Timeline; still?: boolean; sampleReplay?: ReplayData; sampleSize?: TimelineSize }) {
  const ui = useUi();
  const selection = useTimelineFilter(tl);
  const { view, filter, choose } = selection;
  const band = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<{ head: Timeline["head"]; session: string; autoPlay: boolean }>();
  const session = selected?.head === tl.head ? selected.session : undefined;
  useEffect(() => {
    const request = takeMeetingRequest(tl);
    if (request) setSelected({ head: tl.head, session: request.session, autoPlay: request.autoPlay });
  }, [tl]);
  const closeMeeting = useCallback(() => setSelected(undefined), []);
  const openMeeting = (e: TimelineEvent, action?: "play" | "restart") => {
    if (!replayable(e)) return;
    const id = e.ref!.id;
    tl.head.pause();
    if (action === "restart" || tl.head.t === null || tl.head.t < e.at || tl.head.t >= e.end!) tl.head.seek(e.at);
    // Restart an attached player in place. A new selection starts its own clock once mounted.
    if (action && session === id && tl.head.inMeeting) return tl.head.play();
    setSelected({ head: tl.head, session: id, autoPlay: !!action });
  };
  // In the Huddles archive the Grid stays live. Play the selected
  // moment or the next saved call instead of running an empty Grid clock.
  const calls = view.huddlesOnly && !tl.requestedMeeting
    ? view.slice?.events.filter(e => replayable(e) && view.saved?.has(e.ref!.id)) : undefined;
  const replaySaved = calls?.length ? () => openMeeting(calls[0], "restart") : undefined;
  const toggle = () => {
    if (!tl.huddlesOnly || tl.head.inMeeting || tl.head.playing) return tl.head.toggle();
    if (!calls?.length) return;
    const t = tl.head.t;
    const call = t === null ? calls[0] : calls.find(e => e.end! >= t) ?? calls[calls.length - 1];
    openMeeting(call, "play");
  };
  const allowReplay = !still || !!sampleReplay || !!tl.saved;
  const previous = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (!session && previous.current) {
      const toggle = band.current?.querySelector<HTMLButtonElement>(`[data-meeting-replay="${CSS.escape(previous.current)}"]`);
      toggle?.focus({ preventScroll: true });
    }
    previous.current = session;
  }, [session]);
  const v = useTimelines();
  // tall: the story of what happened under the lanes. Saved Huddles is a list of its own, and Beta has no tall state
  const kept = useTimelineSize();
  const [sampled, setSampled] = useState(sampleSize);
  const size = still ? (sampled ?? "lanes") : kept;
  const canGrow = !FLOWFORM && !tl.huddlesOnly && (!still || !!sampleSize);
  const tall = canGrow && size === "tall";
  usePlayhead(tl.head, 30_000);
  // a short window: the lanes fold to two rows, so the grid keeps its paper (followed as the window changes)
  const short = useSyncExternalStore(onResize, () => typeof window !== "undefined" && window.innerHeight < 760);
  // the band's height is the floor's, at the foot: the grid frames above it and the bottom bar sits on it
  useLayoutEffect(() => {
    if (still) return;
    const el = band.current;
    if (!el) return;
    const put = () => {
      setUi({ timelineH: Math.round(el.offsetHeight) });
      // what floats at the window's foot (toasts) rises clear of the band and the bottom bar on it
      document.body.style.setProperty("--tl-foot", `${Math.round(el.offsetHeight)}px`);
    };
    const ro = new ResizeObserver(put);
    ro.observe(el);
    put();
    document.body.classList.add("has-timeline-band");
    return () => {
      ro.disconnect();
      setUi({ timelineH: 0 });
      document.body.classList.remove("has-timeline-band");
      document.body.style.removeProperty("--tl-foot");
    };
  }, [still]);
  // a section scrubbed on its own: its playhead on the band, named
  const markers = useMemo(
    () =>
      openTimelines()
        .filter((s) => s.scope === "section" && s.detached && !s.childName)
        .map((s) => ({ id: s.sectionId!, name: s.sectionId ? (sectionName(s.sectionId) ?? "Section") : "Section", head: s.head })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [v],
  );
  const seek = (t: number | null) => tl.head.seek(t);
  const f = floorInsets(ui);
  const style = still ? undefined : { left: f.left, right: f.right };
  return (
    <div ref={band} className={`tl-band${still ? " is-still" : ""}${short ? " is-short" : ""}${tall ? " is-tall" : ""}`} style={style} role="region" aria-label="This grid's timeline" data-tl-band data-saved-huddles={tl.huddlesOnly ? true : undefined} data-tl-state={tl.sliceState}>
      <Transport tl={view} selection={selection} seek={seek} onClose={() => closeTimeline(tl.key)}
        size={canGrow ? size : undefined} onSize={still ? setSampled : setTimelineSize} replaySaved={replaySaved} onToggle={toggle} title={tl.huddlesOnly ? "Saved Huddles" : tl.childName ? `${tl.childName}'s own timeline` : "Timeline"} />
      <TimelineCrew events={tl.slice?.events}>
        <div className={`tl-body${filter ? " is-filtered" : ""}`}>
          <div className="tl-main">
            {tl.sliceState === "loading" && !tl.slice && <p className="tl-state">Reading this grid's past…</p>}
            {(tl.sliceState === "missing" || tl.sliceState === "error") && (
              <p className={`tl-state is-${tl.sliceState}`} data-tl-why>
                {tl.sliceWhy}
              </p>
            )}
            {tl.huddlesOnly && !view.slice?.events.length && tl.slice && <p className="tl-state">No saved Huddles in this range.</p>}
            {tl.slice && (!tl.huddlesOnly || !!view.slice?.events.length) && <Lanes tl={view} rows={short ? 2 : 0} names={!short} seek={seek} markers={markers} label="Time on this grid" onToggle={toggle} onPick={allowReplay ? openMeeting : undefined} filter={filter} onLane={choose} />}
            {tall && tl.slice && <Story tl={view} seek={seek} onPick={allowReplay ? openMeeting : undefined} />}
          </div>
          {session ? <TimelineMeeting key={session} session={session} sample={sampleReplay} saved={tl.saved ? tl.saved.get(session) ?? null : undefined} head={tl.head} autoPlay={selected?.autoPlay} close={closeMeeting} /> : tl.requestedMeeting ? <p role="status" className="tl-quiet">Finding the meeting in history…</p> : tl.slice && <Moment tl={view} filter={filter} seek={seek} onReplay={allowReplay ? openMeeting : undefined} />}
        </div>
      </TimelineCrew>
    </div>
  );
}

function sectionName(id: string): string | null {
  const el = document.querySelector<HTMLElement>(`[data-section-id="${CSS.escape(id)}"] .section-name`);
  return el?.textContent?.trim() || null;
}

/** play, speed, the moment in words, the range, Back to now and close */
export function Transport({ tl, selection, seek, onClose, title, compact = false, follow, replaySaved, onToggle, size, onSize }: { size?: TimelineSize; onSize?: (size: TimelineSize) => void; tl: Timeline; selection: ReturnType<typeof useTimelineFilter>; seek: (t: number | null) => void; onClose: () => void; title: string; compact?: boolean; follow?: () => void; replaySaved?: () => void; onToggle?: () => void }) {
  const head = usePlayhead(tl.head, 1000)!;
  const watch = useWatch();
  const words = useRef<HTMLSpanElement>(null);
  // the time in words follows a scrub on every move, without React
  useLayoutEffect(() => {
    const put = () => {
      if (words.current) words.current.textContent = whenWords(tl.head.t, Date.now() + tl.skew);
    };
    put();
    return tl.head.onMove(put);
  }, [tl.head, tl.skew]);
  const past = head.t !== null;
  const nearest = useNearest(tl);
  const first = Math.max(tl.from, tl.slice?.start ?? tl.from);
  // from the start of the range: the past board redraws as the head crosses each change (TimelinePast)
  const replay = () => {
    head.pause();
    seek(first);
    head.play();
  };
  const step = (dir: -1 | 1) => {
    const next = stepEvent(tl.slice?.events ?? [], head.t, dir, first, tl.to);
    if (next === undefined) return;
    head.pause();
    seek(next);
  };
  return (
    <div className={`tl-transport${compact ? " is-compact" : ""}`} data-tl-transport={tl.key}>
      <span className={`tl-title${selection.filter ? " is-filtered" : ""}`} data-tip={selection.label ?? "Filter by activity or channel"}>
        <TimeGlyph size={14} />
        <span className="tl-title-words">{selection.label ?? title}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden><path d="m2 4 3 3 3-3" stroke="currentColor" strokeWidth="1.3" fill="none" /></svg>
        <select data-tl-filter aria-label="Filter timeline" value={selection.filter} disabled={!tl.slice}
          onChange={e => selection.choose(e.target.value as TimelineFilter)}>
          <option value="">All activity</option>
          <optgroup label="Activity">
            {selection.options.lanes.map(l => <option key={l} value={l}>{TIMELINE_LANE_NAMES[l]}</option>)}
          </optgroup>
          {!!selection.options.channels.length && <optgroup label="Channels">
            {selection.options.channels.map(([id, name]) => <option key={id} value={`channel:${id}`}>{name}</option>)}
          </optgroup>}
        </select>
      </span>
      <span className="tl-deck" role="group" aria-label="Play">
        {!compact && (
          <button type="button" className="tl-icon" onClick={replaySaved ?? replay} disabled={tl.huddlesOnly ? !replaySaved : !tl.slice} aria-label="Replay from the start" data-tip={tl.huddlesOnly ? "Replay from the first saved Huddle" : "Replay from the start: the grid built again, card by card"} data-tl-replay>
            <ReplayIcon />
          </button>
        )}
        {!compact && tl.key === GRID && !FLOWFORM && !tl.huddlesOnly && !tl.saved && !watch && (
          <button type="button" className="tl-now tl-watch" onClick={() => startWatch()} disabled={!tl.slice || !tl.player} data-tip="The whole grid built again, at a pace to watch, with the view following the work" data-tl-watch-open>
            Watch the build
          </button>
        )}
        {!compact && (
          <button type="button" className="tl-icon" onClick={() => step(-1)} disabled={!tl.slice} aria-label="The change before" data-tip="The change before" data-kbd="[" data-tl-step="back">
            <PrevIcon />
          </button>
        )}
        <button type="button" className={`tl-play${head.playing ? " is-playing" : ""}`} onClick={onToggle ?? (() => head.toggle())} disabled={!tl.slice || (!compact && tl.huddlesOnly && !replaySaved)} aria-label={head.playing ? "Pause" : "Play"} data-tip={head.playing ? "Pause (Space)" : past ? "Play on from here (Space)" : "Play this range from its start (Space)"} data-tl-play>
          {head.playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        {!compact && (
          <button type="button" className="tl-icon" onClick={() => step(1)} disabled={!tl.slice || !past} aria-label="The change after" data-tip="The change after" data-kbd="]" data-tl-step="next">
            <NextIcon />
          </button>
        )}
      </span>
      {!compact && (
        <span className="tl-speeds" role="radiogroup" aria-label="Speed">
          {SPEEDS.map((s) => (
            <button key={s} type="button" role="radio" className={`tl-speed${head.speed === s ? " is-on" : ""}`} aria-checked={head.speed === s} onClick={() => head.setSpeed(s)} data-tip={head.inMeeting ? `Play the meeting at ${s}×` : s === 1 ? "Plays this range in a minute" : `Plays this range in ${60 / s} seconds`}>
              {s}×
            </button>
          ))}
        </span>
      )}
      <span ref={words} className={`tl-when${past ? " is-past" : ""}`} data-tl-when>
        {whenWords(head.t)}
      </span>
      {past && (
        <button type="button" className="tl-now" onClick={() => (head.pause(), seek(null))} data-tl-now>
          Back to now
        </button>
      )}
      {follow && (
        <button type="button" className="tl-follow" onClick={follow} data-tl-follow data-tip="Join the grid's playhead again">
          Follow the grid
        </button>
      )}
      {nearest && (
        <span className="tl-nearest" data-tl-nearest>
          <b className={nearest.agent ? "is-agent" : undefined}>{nearest.who}</b> {messageSource(nearest.event)?.name} {nearest.body ?? nearest.text}
        </span>
      )}
      <span className="tl-gap" />
      {tl.savedWhy && <span className="tl-warn" data-tip={tl.savedWhy} role="status">Saved Huddles unavailable</span>}
      {tl.historyState === "missing" || tl.historyState === "error" ? (
        <span className="tl-warn" data-tip={tl.historyWhy ?? undefined} data-tl-history-why>
          {compact ? "Can't draw the past" : (tl.historyWhy ?? "The past can't be drawn")}
        </span>
      ) : null}
      {tl.slice && (tl.range === "all" || rangeClipped(tl.range, tl.from, tl.to)) && (
        <span className="tl-span" data-tl-span data-tip={tl.huddlesOnly ? "The latest 30 saved Huddles on this Grid" : "What this grid's history holds: the band shows that, not empty time before it"}>
          {tl.huddlesOnly ? "Huddles · Grid stays live" : <>{spanWords(tl.to - Math.max(tl.from, tl.slice.start ?? tl.from))} of history</>}
        </span>
      )}
      <span className="tl-ranges" role="radiogroup" aria-label="Range">
        {RANGES.map((r) => (
          <button key={r} type="button" role="radio" aria-checked={tl.range === r} className={`tl-range${tl.range === r ? " is-on" : ""}`} onClick={() => setRange(tl.key, r)} data-tl-range={r}>
            {RANGE_NAMES[r]}
          </button>
        ))}
      </span>
      {size && onSize && (
        <button type="button" className="tl-icon" onClick={() => onSize(size === "tall" ? "lanes" : "tall")} aria-pressed={size === "tall"} aria-label="Show what happened" data-tip={size === "tall" ? "Fold to the lanes" : "Expand: what happened, with previews"} data-tl-size={size}>
          <ExpandGlyph size={14} inward={size === "tall"} />
        </button>
      )}
      <button type="button" className="tl-close" onClick={onClose} aria-label="Close the timeline" data-tip="Close: back to now" data-kbd={tl.scope === "grid" ? "H" : undefined} data-tl-close>
        <CloseGlyph size={14} />
      </button>
    </div>
  );
}

/** the nearest thing said, for a band or bar too narrow for the moment's column */
function useNearest(tl: Timeline) {
  usePlayhead(tl.head, Math.max(1000, (tl.to - tl.from) / 240));
  const events = tl.slice?.events;
  const t = tl.head.t;
  return useMemo(() => {
    if (!events || t === null) return null;
    const m = momentAround(events, t, Math.max(5 * 60_000, (tl.to - tl.from) / 24), false, 12);
    return m.said.find((s) => s.id === m.nearest && !s.withheld) ?? null;
  }, [events, t, tl.from, tl.to]);
}

/** while the grid is shown as it was: when, for whom, and the way back */
function PastBanner({ tl }: { tl: Timeline }) {
  const head = usePlayhead(tl.head, 1000)!;
  if (head.t === null) return null;
  return (
    <div className="tl-banner" role="status" data-tl-banner>
      <span className="tl-banner-dot" aria-hidden />
      <span className="tl-banner-text">
        Looking at <b>{whenWords(head.t, Date.now() + tl.skew)}</b>
      </span>
      <span className="tl-banner-note">the grid as it was · only you see this</span>
      <button type="button" className="tl-banner-now" onClick={() => (head.pause(), head.seek(null))} data-tl-back>
        Back to now <kbd>Esc</kbd>
      </button>
    </div>
  );
}
