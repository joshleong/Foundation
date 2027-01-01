import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { IconEdit, IconLink, IconLock, IconMore } from "../chat/Icons";
import { getState, requestSnap } from "../state/store";
import { CamGlyph, MicGlyph } from "./callGlyphs";
import type { HuddleRoom, RoomView } from "../lib/huddle";
import { api } from "../lib/api";
import { toast } from "../state/ui";
import { HelperFace } from "./MeetingAgents";
import { DeviceChip } from "./DeviceChip";
import { Standing } from "./Standing";
import { MeetingGlyph } from "./MeetingGlyph";
import { TranscriptionControl } from "./MeetingTranscription";
import { MeetingShare } from "./MeetingShare";
import { MeetingReview } from "./MeetingReview";
import { useRollOut } from "./useRollOut";
import "./meetingStack.css";

export type MeetingPage = "room" | "notes" | "archive" | "schedule" | "review";

type DockProps = {
  portal?: string;
  name: string;
  page: MeetingPage;
  open: (page: MeetingPage) => void;
  status: ReactNode;
  when?: string;
  privateRoom?: boolean;
  liveOnly?: boolean;
  sharedSchedule?: boolean;
  savedArchive?: boolean;
  save?: {room: HuddleRoom; view: RoomView};
  canEdit: boolean;
  canReview?: boolean;
  said: number;
  children?: ReactNode;
};

/** The design book can exercise the disclosure without opening a connection or copying a real address. */
export function MeetingStackSpecimen() {
  const [page, open] = useState<MeetingPage>("room");
  const [mode, change] = useState<RoomView["transcription"]>("whisper");
  return <div className="meeting-stack-sample">
    <div className="huddle-body meeting-room meeting-stack">
      {page === "room" ? <div className="huddle-stage n-2">
        <div className="huddle-tile is-cam-off">
          <Standing name="Ada Lovelace" />
          <span className="huddle-name" data-far-rest>Ada Lovelace</span>
        </div>
        <div className="huddle-tile is-agent is-talking">
          <div className="huddle-agent-figure"><HelperFace name="Sage" talking /></div>
          <span className="huddle-name" data-far-rest>Sage</span>
        </div>
      </div> : page === "review" ? <MeetingReview sample board="demo" portal="demo" live={false} started={() => {}} /> :
        <div className="huddle-portal">{{ notes: "Sage · We decided on the blue finish.", archive: "No past sessions.", schedule: "Design review" }[page]}</div>}
      <MeetingDock name="Design review" page={page} open={open} canEdit canReview said={1}
        status={<span className="huddle-status is-live"><span className="f-dot is-ok" />Live · 2</span>}>
        <button className="huddle-ctl" disabled aria-label="Mute"><MicGlyph /></button>
        <button className="huddle-ctl" disabled aria-label="Camera off"><CamGlyph /></button>
        <TranscriptionControl mode={mode} muted={false} whisper liveOnly change={change} />
        <DeviceChip sample />
        <button className="f-pill huddle-leave" disabled>Leave</button>
      </MeetingDock>
    </div>
  </div>;
}

/** Keep people and their immediate call controls on the grid. The rest opens from the pill. */
export function MeetingDock({ portal, name, page, open, status, when, privateRoom, liveOnly, sharedSchedule, savedArchive, save, canEdit, canReview, said, children }: DockProps) {
  const [expanded, expand] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  // the lobby's people stand behind the bar, on the card's edge: they are raised by as much as it covers
  useLayoutEffect(() => {
    const el = bar.current;
    const stack = el?.parentElement;
    if (!el || !stack) return;
    const tell = () => stack.style.setProperty("--meeting-bar-h", `${el.offsetHeight}px`);
    tell();
    const ro = new ResizeObserver(tell);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!expanded) return;
    const away = (e: Event) => {
      const target = e.target as Node;
      if (!sheet.current?.contains(target) && !trigger.current?.contains(target)) expand(false);
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("focusin", away, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("focusin", away, true);
    };
  }, [expanded]);
  // (rolling onto the rest of the bar is not rolling out: the sheet hangs from it)
  useRollOut(expanded, () => expand(false), bar);

  function close() {
    expand(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function select(next: MeetingPage) {
    close();
    open(next);
  }

  // Resolve when the menu opens. There is no board-wide subscription for each quiet room.
  const transcript = expanded && portal && Object.values(getState().panels).find((p) => p.transcriptOf === portal);
  // its words are drawn by the page: the bar stands in front of where a card's letters are drawn (ink/surface.ts)
  return <>
  {/* what the huddle is now, on the card's top line; its controls are the pill on the card's bottom edge */}
  <div className="meeting-state" data-far-rest data-ink-kept>
    {status}
    {privateRoom && <span className="meeting-restricted"><IconLock />Invite only</span>}
    {when && <span className="meeting-date">{when}</span>}
  </div>
  <div ref={bar} className="meeting-footbar" data-far-rest data-ink-kept onKeyDown={(e) => {
    if (expanded && e.key === "Escape") { e.stopPropagation(); e.preventDefault(); close(); }
  }}>
    <div className="meeting-pill" role="group" aria-label="Meeting controls">
      {children}
      {page !== "room" ? <button type="button" className="meeting-return" onClick={() => open("room")}>
        <MeetingGlyph name="back" />Back to room
      </button> : <button type="button" ref={trigger} className="meeting-more" aria-label="Meeting actions"
        aria-expanded={expanded} aria-controls={expanded ? id : undefined} data-tip="Transcript and meeting actions"
        onClick={() => expand(!expanded)}>
        <IconMore />
      </button>}
      {expanded && <div className="meeting-actions-sheet wheel-own" id={id} ref={sheet} role="group" aria-label="Meeting actions">
        <div className="meeting-info">
          <strong>{name}</strong>
          {when && <span>{when}</span>}
          <span>{privateRoom ? "Invite only" : "Open to this grid"}</span>
          {liveOnly && <span>{save ? "Save your notes and agent replies for Grid members. Device recordings stay private." :
            savedArchive ? "Joining saves section changes and your notes on this device." : "Notes are live during this call."}</span>}
        </div>
        {transcript && <button type="button" onClick={() => {
          close();
          requestSnap({ kind: "object", id: transcript.id });
        }}><MeetingGlyph name="transcript" />Transcript<MeetingGlyph name="next" /></button>}
        <button type="button" onClick={() => select("notes")}>
          <IconEdit />{transcript ? "Notes" : "Notes and transcript"}{said > 0 && <span>{said}</span>}
        </button>
        {save && <SaveReview {...save} close={close} />}
        {liveOnly && canEdit && sharedSchedule && <button type="button" onClick={() => select("schedule")}>
          <IconLink />Share and schedule<MeetingGlyph name="next" />
        </button>}
        {(!liveOnly || savedArchive) && <button type="button" onClick={() => select("archive")}><MeetingGlyph name="clock" />Archive</button>}
        {canEdit && !liveOnly && <>
          {canReview && <button type="button" onClick={() => select("review")}><MeetingGlyph name="review" />Agent review</button>}
          <button type="button" onClick={() => select("schedule")}><MeetingGlyph name="calendar" />Schedule</button>
          {portal ? <MeetingShare portal={portal} /> : <button type="button" disabled><IconLink />Copy link</button>}
        </>}
      </div>}
    </div>
  </div>
  </>;
}

function SaveReview({ room, view, close }: { room: HuddleRoom; view: RoomView; close: () => void }) {
  const [busy, setBusy] = useState(false);
  const eligible = view.lines.filter(l => l.source === "agent" || (view.you && l.peerId === view.you));
  const last = eligible.at(-1)?.id;
  const board = room.board;
  async function save() {
    if (!last || !view.you || busy) return;
    setBusy(true);
    try {
      const result = await api<{ id: string }>("/api/grids/" + encodeURIComponent(board) + "/huddle-history", {
        method: "POST", json: { portal: room.huddleId, peer: view.you, last, request_id: view.you + "_" + last },
      });
      room.linkReview(result.id);
      window.dispatchEvent(new CustomEvent("foundation:huddle-saved", {detail: {board}}));
      toast("Saved to the Grid timeline. Press H to replay.");
      close();
    } catch (e) { toast(e instanceof Error ? e.message : "Couldn’t save this review.", "bad"); }
    finally { setBusy(false); }
  }
  return <button type="button" data-tip="Share your notes and agent replies with the Grid" disabled={busy || !last || view.status !== "live"} onClick={save}>
    <MeetingGlyph name="clock" />{busy ? "Saving…" : "Save to timeline"}
  </button>;
}
