import { useEffect, useState } from "react";
import { IconLink } from "../chat/Icons";
import { FORM_CHAT_SERVER } from "../chat/serverLogic";
import { activeBoard } from "../sync/board";
import { api } from "../lib/api";
import { openExternal } from "../utils/media";
import { MeetingGlyph } from "./MeetingGlyph";
import { meetingAddress } from "./MeetingShare";
import "./meetingReview.css";

const replies = { accepted: "Accepted", declined: "Declined", tentative: "Maybe", needsAction: "Awaiting reply" };
export type Invitation = {
  title: string; start: string; end: string; organizer: string; url: string; location: string; notified: boolean;
  guests: { email: string; response: keyof typeof replies }[];
};
type Summary = { linked?: boolean; receipt?: Invitation; sentAt: number | null; draft: { attendees: string[] } | null };

function invitationCount(count: number, notified: boolean) {
  if (!count) return "Calendar event";
  return count + (notified ? " invited" : count === 1 ? " guest" : " guests");
}

/** A linked event opens its actual room. Starting another local call here
 * would strand the organizer in a different meeting from their guests. */
export function TeamSectionCard({ portal, title, transcript }: { portal: string; title: string; transcript?: boolean }) {
  const board = activeBoard();
  const path = board && !board.isReadOnly && !transcript ? meetingAddress(board.boardId, portal) : "";
  const [saved, setSaved] = useState<{ path: string; event: Invitation }>();
  const version = useReceiptVersion(path);
  useEffect(() => {
    if (!path) return;
    let active = true;
    api<Summary>(path).then(({ receipt }) => {
      if (active && receipt) setSaved({ path, event: receipt });
    }).catch(() => {});
    return () => { active = false; };
  }, [path, version]);
  const url = FORM_CHAT_SERVER.origin + "/grid/company/meetings";
  return <div className="huddle-body meeting-room meeting-stack">
    {saved?.path === path && saved ? <MeetingReceipt event={saved.event} /> : <div className="meeting-sheet wheel-own">
      <div className="meeting-heading"><MeetingGlyph name={transcript ? "transcript" : "calendar"} />
        <strong className="meeting-title">{transcript ? "Team transcript" : title}</strong>
      </div>
      <p>Form Industries / Meetings</p>
      <p>{transcript ? "Open the shared section to read notes and optional captions saved by the team." :
        "Sign in with your Form Industries account to join the team in ChatForm."}</p>
      <div className="meeting-actions meeting-foot">
        <button className="f-pill is-accent" onClick={() => void openExternal(url)}>
          {transcript ? "Open transcript" : "Open shared meeting"}<MeetingGlyph name="next" />
        </button>
      </div>
    </div>}
  </div>;
}

// A meeting card can mount before Setup finishes linking its calendar event.
export function useReceiptVersion(path: string) {
  const [version, bump] = useState(0);
  useEffect(() => {
    const refresh = (event: Event) => {
      if ((event as CustomEvent).detail === path) bump((v) => v + 1);
    };
    window.addEventListener("meeting-receipt", refresh);
    return () => window.removeEventListener("meeting-receipt", refresh);
  }, [path]);
  return version;
}

// The meeting object shared with the grid never holds the organizer’s receipt.
export function InvitationStatus({ board, portal, open }: { board: string; portal: string; open: () => void }) {
  const [label, setLabel] = useState("");
  const path = meetingAddress(board, portal);
  const version = useReceiptVersion(path);
  useEffect(() => {
    let active = true;
    setLabel("");
    api<Summary>(path).then(({ linked, receipt, sentAt, draft }) => {
      if (!active) return;
      if (receipt) setLabel(invitationCount(receipt.guests.length, receipt.notified));
      else if (linked) setLabel("Calendar event linked");
      else if (sentAt) setLabel(invitationCount(draft?.attendees.length ?? 0, true));
    }).catch(() => {}); // Private invitations are visible to the organizer only.
    return () => { active = false; };
  }, [path, version]);
  return label ? <button type="button" className="meeting-invited" onClick={open}>
    <MeetingGlyph name="calendar" />{label}<MeetingGlyph name="next" />
  </button> : null;
}

export function MeetingReceipt({ event, sample }: { event?: Invitation; sample?: boolean }) {
  if (!event) return <div className="meeting-sheet">
    <div className="meeting-heading"><MeetingGlyph name="calendar" /><strong className="meeting-title">Calendar event linked</strong></div>
    <p>Only the organizer can see the invitation and guest replies.</p>
  </div>;
  const start = new Date(event.start);
  const end = new Date(event.end);
  const accepted = event.guests.filter((g) => g.response === "accepted").length;
  const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  return <div className="meeting-sheet meeting-receipt wheel-own" aria-label="Calendar invitation" role="region">
    <div className="meeting-heading">
      <time className="meeting-stamp" dateTime={event.start}>
        {start.toLocaleDateString(undefined, { month: "short" })}<b>{start.getDate()}</b>
      </time>
      <div>
        <strong className="meeting-title">{event.title}</strong>
        <p className="meeting-when">{start.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })} · {time.format(start)} – {end.toLocaleString(undefined, {
          ...(start.toDateString() === end.toDateString() ? {} : { month: "short", day: "numeric" }),
          hour: "numeric", minute: "2-digit", timeZoneName: "short",
        })}</p>
      </div>
    </div>
    <div className="meeting-receipt-summary">
      <strong>{invitationCount(event.guests.length, event.notified)}{event.guests.length > 0 && " · " + accepted + " accepted"}</strong>
      <p>{event.notified && event.guests.length ? "Invitations sent via Google Calendar" : "Google Calendar event"} · <bdi>{event.organizer}</bdi></p>
    </div>
    {!!event.guests.length && <>
      <ul aria-label="Guest replies">
        {event.guests.map(({ email, response }) => <li key={email}>
          <bdi>{email}</bdi>
          <span className={response === "accepted" ? "meeting-success" : ""}>
            {response === "accepted" && <MeetingGlyph name="check" />}{replies[response]}
          </span>
        </li>)}
      </ul>
      <p>Replies reflect the event when it was linked.</p>
    </>}
    <div className="meeting-receipt-target">
      <IconLink />
      <input aria-label="Shared meeting link" readOnly value={event.location} onFocus={(e) => e.currentTarget.select()} />
    </div>
    <div className="meeting-actions meeting-foot">
      <button className="f-pill" disabled={sample || !event.url.startsWith("https://")} onClick={() => void openExternal(event.url)}>
        <MeetingGlyph name="calendar" />Open event
      </button>
      <button className="f-pill is-accent" disabled={sample || !event.location.startsWith("https://")} onClick={() => void openExternal(event.location)}>
        Open shared link<MeetingGlyph name="next" />
      </button>
    </div>
  </div>;
}
