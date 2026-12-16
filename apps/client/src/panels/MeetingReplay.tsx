import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FLOWFORM } from "../backend/line";
import { CloseGlyph } from "../shell/glyphs";
import type { Playhead } from "../timeline/model";
import { Clock, GridPlayback, ReplayTranscript, SessionReplay, Stage, TakeView, Transport, clockText, durationOf, useReplay, type ReplayData } from "./ReplayView";
import "./meeting.css";

export function MeetingReplay({ session, sample = false, review = false, fromTimeline }: {
  session: string; sample?: boolean; review?: boolean; fromTimeline?: () => number | null;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open) return;
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, [open]);
  return <>
    <button type="button" className="f-pill" disabled={sample} onClick={() => {
      setStart(fromTimeline?.() ?? null);
      setOpen(true);
    }} data-meeting-replay={session}>{review ? "Play review" : "Replay meeting"}</button>
    {open && createPortal(
      <dialog ref={dialog} aria-label="Meeting replay" className="meeting-replay f-paper wheel-own"
        onClose={() => setOpen(false)} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <header>
          <strong>Meeting replay</strong>
          <button type="button" className="f-pill" onClick={() => dialog.current?.close()}>Close</button>
        </header>
        <SessionReplay sessionId={session} readOnly autoPlay={review} startAt={start} />
      </dialog>, document.body)}
  </>;
}

interface InlineProps {
  session: string;
  sample?: ReplayData;
  autoPlay?: boolean;
  head: Playhead;
  close: () => void;
}

/** The Grid keeps its own history visible. Only the "around then" column becomes a player. */
export function TimelineMeeting({ session, sample, head, autoPlay, close }: InlineProps) {
  const { data, why, locked } = useReplay(sample ? undefined : session, true);
  const recording = sample ?? data;
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus({ preventScroll: true });
    // Back to now also cancels a replay that's still loading.
    return head.onMove(() => {
      if (head.t === null) close();
    });
  }, [head, close]);
  return (
    <section
      className="tl-meeting-player wheel-own"
      aria-label="Meeting replay"
      data-tl-meeting-player={session}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
    >
      <header>
        <button ref={button} type="button" className="tl-icon" data-tl-meeting-close aria-label="Close meeting replay" data-tip="Back to timeline" data-kbd="Esc" onClick={close}>
          <CloseGlyph />
        </button>
        <strong title={recording?.timeline.session.name}>{recording?.timeline.session.name || "Meeting replay"}</strong>
        {recording && <time>{clockText(durationOf(recording.timeline))}</time>}
      </header>
      {recording ? (
        <Recording data={recording} head={head} autoPlay={autoPlay} close={close} />
      ) : (
        <p role="status" className="tl-quiet">{locked ? "This meeting isn't available to replay." : why || "Opening the recording…"}</p>
      )}
    </section>
  );
}

function Recording({ data, head, autoPlay, close }: Pick<InlineProps, "head" | "autoPlay" | "close"> & { data: ReplayData }) {
  const { timeline, players } = data;
  const clock = useMemo(() => new Clock(durationOf(timeline)), [timeline]);
  useLayoutEffect(() => {
    const detach = head.followRecording(clock, timeline, close);
    if (autoPlay && timeline.session.endedAt !== null) clock.play();
    return () => {
      detach();
      clock.destroy();
    };
  }, [clock, head, close, timeline, autoPlay]);
  const [sound, setSound] = useState(true);
  const [grid, setGrid] = useState(false);
  const takes = timeline.takes.filter((t) => t.section && players.has(t.id));
  const playGrid = grid && !FLOWFORM && timeline.session.home === "board" && takes.length > 0;
  const hasAudio = timeline.media.length > 0 || timeline.lines.some((l) => l.audio);
  return (
    <>
      <div className="tl-meeting-tools">
        {takes.length > 0 && (
          <button type="button" className="tl-link" onClick={() => setGrid(!grid)} data-tl-meeting-grid>
            {grid ? "Transcript" : "Recorded Grid"}
          </button>
        )}
        {hasAudio && (
          <label className="rp-check">
            <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> Sound
          </label>
        )}
      </div>
      <div className="tl-meeting-content">
        {!playGrid && <Stage clock={clock} timeline={timeline} sound={sound} small />}
        {grid ? (
          <div className="tl-meeting-takes wheel-own" style={playGrid ? { gridColumn: "1 / -1" } : undefined}>
            {timeline.gridHidden && <p className="tl-quiet">{timeline.gridHidden}</p>}
            {playGrid ? <GridPlayback data={data} clock={clock} sound={sound} small />
              : takes.map((t) => <TakeView key={t.id} clock={clock} timeline={timeline} takeId={t.id} player={players.get(t.id)!} />)}
          </div>
        ) : <ReplayTranscript clock={clock} timeline={timeline} />}
      </div>
      <Transport clock={clock} timeline={timeline} compact />
    </>
  );
}
