import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FLOWFORM } from "../backend/line";
import { CloseGlyph } from "../shell/glyphs";
import type { Playhead } from "../timeline/model";
import type { ReplayTimeline } from "@foundation/protocol";
import { playSharedVoice, useSharedVoice } from "../lib/sharedVoice";
import { savedPauses, savedVoice } from "../timeline/savedVoice";
import { exportGridTake, openDeviceReplay } from "../timeline/deviceHistory";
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
  saved?: (ReplayTimeline & { deviceId?: string }) | null;
  autoPlay?: boolean;
  head: Playhead;
  close: () => void;
}

/** The Grid keeps its own history visible. Only the "around then" column becomes a player. */
export function TimelineMeeting({ session, sample, saved, head, autoPlay, close }: InlineProps) {
  const { data, why, locked } = useReplay(sample || saved !== undefined ? undefined : session, true);
  const [take, setTake] = useState<Awaited<ReturnType<typeof openDeviceReplay>> | null>();
  useEffect(() => {
    setTake(undefined);
    if (!saved?.deviceId || !saved.session.board) return;
    let active = true;
    let release: (() => void) | undefined;
    void openDeviceReplay(saved.session.board, saved.deviceId, saved).then(local => {
      if (!active) return local.dispose();
      release = local.dispose;
      setTake(local);
    }, () => { if (active) setTake(null); });
    return () => { active = false; release?.(); };
  }, [saved]);
  const recording = saved?.deviceId ? take : saved ? { timeline: saved, players: new Map() } : sample ?? data;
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
        <Recording data={recording} notesOnly={!!saved && !saved.deviceId} head={head} autoPlay={autoPlay} close={close} />
      ) : (
        <p role="status" className="tl-quiet">{locked || saved === null || take === null ? "This meeting isn't available to replay." : why || "Opening the recording…"}</p>
      )}
    </section>
  );
}

/** Render voices from text on this device, never present them as captured meeting audio. */
function SavedVoices({ clock, timeline }: { clock: Clock; timeline: ReplayTimeline }) {
  const [on, setOn] = useState(true);
  const voice = useSharedVoice(timeline.agents.length > 0);
  const ready = voice.current !== "text";
  const enabled = on && (ready || voice.pending);
  useLayoutEffect(() => {
    if (!enabled || !timeline.agents.length) return;
    const cues = savedVoice(timeline, clock.duration, ready ? playSharedVoice : undefined);
    cues.reset(clock.t);
    clock.cues = cues;
    return () => {
      clock.cues = undefined;
      cues.reset(0);
    };
  }, [clock, timeline, enabled, ready]);
  if (!timeline.agents.length) return timeline.takes.length ? null : <span className="tl-quiet">Saved notes only</span>;
  if (!ready) return <span className="tl-quiet">{voice.pending ? "Checking local voices…" : timeline.takes.length ? "Agent text only" : "Text only"}</span>;
  return <label className="rp-check" data-tip={voice.current === "kokoro" ? "Kokoro on this device" : "Natural voice on this device"}>
    <input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} /> {timeline.takes.length ? "Generated voices" : "Re-synthesized agent voices"}
  </label>;
}

function SkipPauses({ active, onChange }: { active: boolean; onChange: (value: boolean) => void }) {
  return <label className="rp-check" data-tip="Skip silences longer than 15 seconds. Keep the original timestamps.">
    <input type="checkbox" checked={active} onChange={e => onChange(e.target.checked)} /> Skip pauses
  </label>;
}

function Recording({ data, head, autoPlay, close, notesOnly }: Pick<InlineProps, "head" | "autoPlay" | "close"> & { data: ReplayData; notesOnly: boolean }) {
  const { timeline, players } = data;
  const clock = useMemo(() => new Clock(durationOf(timeline), 0, notesOnly), [timeline, notesOnly]);
  // A range refresh can replace this session's clock. Preserve the listener's
  // last choice instead of treating the original Play press as a new request.
  const resume = useRef(autoPlay);
  useLayoutEffect(() => {
    const detach = head.followRecording(clock, timeline, close);
    if (resume.current && timeline.session.endedAt !== null) clock.play();
    return () => {
      resume.current = clock.playing;
      detach();
      clock.destroy();
    };
  }, [clock, head, close, timeline]);
  const skipPause = useMemo(() => notesOnly ? savedPauses(timeline) : undefined, [timeline, notesOnly]);
  const [skip, setSkip] = useState(true);
  useLayoutEffect(() => {
    clock.skipPause = skip ? skipPause : undefined;
    return () => { clock.skipPause = undefined; };
  }, [clock, skip, skipPause]);
  const [sound, setSound] = useState(true);
  const device = timeline.takes.find(t => t.id.startsWith("device_") && players.has(t.id));
  const [grid, setGrid] = useState(!!device);
  const [exporting, setExporting] = useState(false);
  const takes = timeline.takes.filter((t) => t.section && players.has(t.id));
  const playGrid = grid && !FLOWFORM && timeline.session.home === "board" && takes.length > 0;
  const hasAudio = timeline.media.length > 0 || timeline.lines.some((l) => l.audio);
  return (
    <>
      <div className="tl-meeting-tools">
        {(notesOnly || device) && <SavedVoices clock={clock} timeline={timeline} />}
        {device && (exporting ? <>
          <span data-export-take>Includes the entire Grid, edits and notes. No audio or video.</span>
          <button type="button" className="tl-link" onClick={() => {
            exportGridTake(players.get(device.id)!, timeline);
            setExporting(false);
          }}>Download .frt</button>
          <button type="button" className="tl-link" onClick={() => setExporting(false)}>Cancel</button>
        </> : <button type="button" className="tl-link" onClick={() => setExporting(true)}>Export Grid history</button>)}
        {skipPause && <SkipPauses active={skip} onChange={setSkip} />}
        {takes.length > 0 && (
          <button type="button" className="tl-link" onClick={() => setGrid(!grid)} data-tl-meeting-grid>
            {playGrid && timeline.lines.length > 0 ? <>
              <span className="tl-just-lines">Transcript</span>
              <span className="tl-just-faces">Speakers</span>
            </> : grid ? "Transcript" : "Recorded Grid"}
          </button>
        )}
        {hasAudio && (
          <label className="rp-check">
            <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> Sound
          </label>
        )}
      </div>
      <div className="tl-meeting-content">
        {!notesOnly && !playGrid && <Stage clock={clock} timeline={timeline} sound={sound} small />}
        {grid ? (
          <div className="tl-meeting-takes wheel-own" data-room={playGrid || undefined}>
            {timeline.gridHidden && <p className="tl-quiet">{timeline.gridHidden}</p>}
            {playGrid ? <GridPlayback data={data} clock={clock} sound={sound} small />
              : takes.map((t) => <TakeView key={t.id} clock={clock} timeline={timeline} takeId={t.id} player={players.get(t.id)!} />)}
          </div>
        ) : <ReplayTranscript clock={clock} timeline={timeline} />}
        {playGrid && timeline.lines.length > 0 && <ReplayTranscript clock={clock} timeline={timeline} />}
      </div>
      <Transport clock={clock} timeline={timeline} compact />
    </>
  );
}
