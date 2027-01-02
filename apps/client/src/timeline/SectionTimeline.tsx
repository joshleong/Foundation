/**
 * A section's timeline (docs/timeline.md §3): opened from the clock in its header, a slim bar that unfolds from under
 * the header, over the top of its body (it never pushes the cards: a section fits its cards to its body). Its own range and
 * playhead, the lanes condensed to one or two rows. Scrubbing it takes only this section into the past; while the
 * grid's band is open that detaches it (*Follow the grid* joins them again) and its playhead shows on the band.
 * Closing it returns the section to now. A section that stands for a grid opens that grid's own timeline.
 *
 * At 260 px the bar is the time, the track and close; from 400 the range; from 560 the play button and the nearest
 * thing said (container queries, timeline.css).
 */

import { RibbonFace } from "../components/RibbonFace";
import { TimeGlyph } from "../shell/glyphs";
import { FLOWFORM } from "../backend/line";
import { MeetingReplay } from "../panels/MeetingReplay";
import { Lanes } from "./Lanes";
import { Transport, useTimelineFilter } from "./TimelineBar";
import { GRID, childGridOf, closeTimeline, followGrid, getTimeline, openMeetingTimeline, sectionKey, seekSection, toggleSectionTimeline, usePlayhead, useTimeline, useTimelines, type Timeline } from "./model";
import "./timeline.css";

export function SectionTimeline({ sectionId }: { sectionId: string }) {
  const tl = useTimeline(sectionKey(sectionId));
  if (!tl) return null;
  return <SectionTimelineBar tl={tl} />;
}

export function SectionTimelineBar({ tl, still = false }: { tl: Timeline; still?: boolean }) {
  useTimelines();
  const selection = useTimelineFilter(tl);
  const sectionId = tl.sectionId!;
  const seek = (t: number | null) => (still ? tl.head.seek(t) : seekSection(sectionId, t));
  // on the design page a detached fixture stands for a bar beside an open band
  const gridOpen = still ? tl.detached : !!getTimeline(GRID);
  const title = tl.childName ? `${tl.childName}'s own timeline` : "This section";
  return (
    <div
      className={`tl-section${tl.head.t !== null ? " is-past" : ""}${tl.detached ? " is-detached" : ""}`}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      role="region"
      aria-label={`${title}: timeline`}
      data-tl-section={sectionId}
    >
      <Transport tl={selection.view} selection={selection} seek={seek} onClose={() => closeTimeline(tl.key)} title={title} compact follow={tl.detached && gridOpen ? () => followGrid(sectionId) : undefined} />
      {tl.sliceState === "loading" && !tl.slice && <p className="tl-state">Reading its past…</p>}
      {(tl.sliceState === "missing" || tl.sliceState === "error") && (
        <p className={`tl-state is-${tl.sliceState}`} data-tl-why>
          {tl.sliceWhy}
        </p>
      )}
      {tl.huddlesOnly && !tl.slice?.events.length && tl.slice && <p className="tl-state">No saved Huddles in this range.</p>}
      {tl.slice && (!tl.huddlesOnly || !!tl.slice.events.length) && <Lanes tl={selection.view} rows={2} names={false} axis={false} seek={seek} label={`Time in ${title}`} />}
      {!FLOWFORM && tl.slice && <SectionMeeting tl={selection.view} still={still} />}
      {tl.childName && tl.head.t !== null && <p className="tl-state is-quiet">Its cards stay as they are here: open the grid to see it as it was.</p>}
    </div>
  );
}

function SectionMeeting({ tl, still }: { tl: Timeline; still: boolean }) {
  usePlayhead(tl.head);
  const t = tl.head.t ?? tl.to;
  const meetings = tl.slice?.events.filter(e => e.kind === "huddle" && e.end && e.ref?.type === "huddle") ?? [];
  const event = meetings.filter(e => e.at <= t).at(-1) ?? meetings[0];
  if (event?.ref?.type !== "huddle") return null;
  const id = event.ref.id;
  return <div className="tl-section-meeting">
    {tl.saved ? <button type="button" className="f-pill" data-meeting-replay={id} disabled={still} onClick={() => {
      tl.head.pause();
      openMeetingTimeline(tl.board, id, t >= event.at && t < event.end! ? t : event.at, false);
    }}>{tl.saved.get(id)?.deviceId ? "Replay Huddle" : "Replay notes"}</button> : <MeetingReplay session={id} sample={still} fromTimeline={() => {
      tl.head.pause();
      const at = tl.head.t;
      return at && event.end && at >= event.at && at < event.end ? at : null;
    }} />}
    <time>{new Date(event.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time>
    <span>{event.text}</span>
  </div>;
}

/**
 * The section's clock: at rest beside its council chip, and among its tools (with the council: the place's meta
 * layer). `is-on` while its timeline is open.
 */
export function SectionClock({ sectionId, variant, word }: { sectionId: string; variant: "rest" | "tool"; /** its name, on the ribbon */ word?: string }) {
  const on = !!useTimeline(sectionKey(sectionId));
  const grid = childGridOf(sectionId);
  const tip = on ? "Close this section's timeline" : grid ? `${grid.name}'s own timeline` : "This section's timeline";
  return (
    <button
      type="button"
      className={`${variant === "rest" ? "sec-time-head" : "sec-tool"} sec-time${on ? " is-on" : ""}`}
      data-tip={tip}
      aria-label={tip}
      aria-pressed={on}
      onClick={() => toggleSectionTimeline(sectionId, grid)}
      data-sec-time={sectionId}
    >
      {word ? <RibbonFace glyph={<TimeGlyph size={14} />} word={word} /> : <TimeGlyph size={variant === "rest" ? 13 : 14} />}
    </button>
  );
}
