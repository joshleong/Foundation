import { useEffect, useState } from "react";
import { Face } from "../components/Face";
import { initials } from "../shell/Presence";
import { TeamSectionLive, useTeamProfiles } from "./TeamSectionLive";
import { FORM_CHAT_SERVER } from "../chat/serverLogic";
import { activeBoard } from "../sync/board";
import { api } from "../lib/api";
import { openExternal } from "../utils/media";
import { MeetingGlyph } from "./MeetingGlyph";
import { CopyMeetingLink, meetingAddress } from "./MeetingShare";
import "./meetingReview.css";

const replies = { accepted: "Accepted", declined: "Declined", tentative: "Maybe", needsAction: "Awaiting reply" };
export type Invitation = {
  title: string; start: string; end: string; organizer: string; url: string; location: string; notified: boolean;
  guests: { email: string; response: keyof typeof replies }[];
};
export type InvitationProfile = { email: string; id: string; name: string; picture?: string };
type Summary = {
  linked?: boolean; receipt?: Invitation; receiptProfiles?: InvitationProfile[];
  sentAt: number | null; draft: { attendees: string[]; agenda?: string } | null;
};
const teamLink = FORM_CHAT_SERVER.origin + "/grid/company/meetings";

function invitationCount(count: number, notified: boolean) {
  if (!count) return "Calendar event";
  return count + (notified ? " invited" : count === 1 ? " guest" : " guests");
}

/** A linked event opens its actual room. Starting another local call here
 * would strand the organizer in a different meeting from their guests. */
export function TeamSectionCard({ portal, title, transcript }: { portal: string; title: string; transcript?: boolean }) {
  const board = activeBoard();
  const path = board && !board.isReadOnly && !transcript ? meetingAddress(board.boardId, portal) : "";
  const [saved, setSaved] = useState<{ path: string; event: Invitation; agenda?: string; profiles?: InvitationProfile[] }>();
  const version = useReceiptVersion(path);
  useEffect(() => {
    if (!path) return;
    let active = true;
    api<Summary>(path).then(({ receipt, draft, receiptProfiles }) => {
      if (active) setSaved(receipt ? { path, event: receipt, agenda: draft?.agenda, profiles: receiptProfiles } : undefined);
    }).catch(() => { if (active) setSaved(undefined); });
    return () => { active = false; };
  }, [path, version]);
  const linked = saved?.path === path ? saved : undefined;
  return <div className="huddle-body meeting-room meeting-stack">
    <TeamSectionLive portal={portal} transcript={!!transcript} receipt={linked?.event}>
      {linked ? <MeetingReceipt event={linked.event} profiles={linked.profiles}
        agenda={linked.agenda?.trim() || "Check the shared section link, video portals, sound and a saved note."} /> :
        <div className="meeting-sheet meeting-team-empty wheel-own">
          <div className="meeting-heading">
            <MeetingGlyph name={transcript ? "transcript" : "calendar"} />Form Industries / Meetings
          </div>
          <strong className="meeting-title">{transcript ? "Team transcript" : title}</strong>
          <p>{transcript ? "Read the notes and captions saved in the shared section." :
            "Join the team in ChatForm with your Form Industries account."}</p>
          <div className="meeting-actions">
            <button type="button" className="f-pill" onClick={() => void openExternal(teamLink)}>
              {transcript ? "Open transcript" : "Open shared meeting"}<MeetingGlyph name="next" />
            </button>
          </div>
        </div>}
    </TeamSectionLive>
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
  return label ? <button type="button" className="meeting-invited" data-far-rest onClick={open}>
    <MeetingGlyph name="calendar" />{label}<MeetingGlyph name="next" />
  </button> : null;
}

function Attendee({ email, local, hosted, sample }: {
  email: string; local?: InvitationProfile; hosted?: InvitationProfile; sample?: boolean;
}) {
  const [failed, setFailed] = useState("");
  const name = hosted?.name || local?.name;
  const picture = hosted?.picture || local?.picture;
  const account = name && name.toLowerCase() !== email.toLowerCase() ? name : "";
  const token = account || email.split("@")[0];
  return <>
    {picture && picture !== failed && picture.startsWith("https://") ?
      <img className="meeting-guest-face" alt="" draggable={false} src={picture} referrerPolicy="no-referrer"
        onError={() => setFailed(picture)} /> :
      local?.id && !sample ? <Face who={{ kind: "person", id: local.id, name: local.name }} size={26} tip={false} /> :
      <span aria-hidden className="meeting-guest-face">{initials(token) || "?"}</span>}
    <span className="meeting-guest-name" title={email}>
      {account && <bdi>{account}</bdi>}
      <bdi>{email}</bdi>
    </span>
  </>;
}

/** Miniature section in the same proportions as the video and transcript. */
export function RoomThumbnail() {
  return <svg viewBox="0 0 64 42" className="meeting-thumbnail" aria-label="Video room and transcript" role="img">
    <rect width="64" height="42" rx="5" fill="var(--color-carrier-grab)"/>
    <path d="M5 5h18" stroke="var(--color-mist)" strokeWidth="2" strokeLinecap="round"/>
    <rect x="3" y="9" width="37" height="30" rx="3" fill="var(--color-raise)"/>
    <rect x="5" y="11" width="15" height="21" rx="2" fill="var(--color-pulse-dim)"/>
    <rect x="22" y="11" width="16" height="21" rx="2" fill="var(--color-carrier)"/>
    <circle cx="12.5" cy="21" r="4" fill="var(--color-pulse)" opacity=".65"/>
    <circle cx="30" cy="21" r="4" fill="var(--color-mist)" opacity=".65"/>
    <rect x="15" y="34" width="13" height="3" rx="1.5" fill="var(--color-frost)"/>
    <rect x="42" y="9" width="19" height="30" rx="3" fill="var(--color-raise)"/>
    <path d="M46 14h9m-9 4h11m-11 3h8m-8 6h11m-11 3h6" stroke="var(--color-line-strong)" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>;
}

export function MeetingReceipt({ event, agenda, profiles, sample }: {
  event?: Invitation; agenda?: string; profiles?: InvitationProfile[]; sample?: boolean;
}) {
  const team = useTeamProfiles(sample || !event ? undefined : [{email:event.organizer},...event.guests]);
  if (!event) return <div className="meeting-sheet">
    <div className="meeting-heading"><MeetingGlyph name="calendar" /><strong className="meeting-title">Calendar event linked</strong></div>
    <p>Only the organizer can see the invitation and guest replies.</p>
  </div>;
  const start = new Date(event.start);
  const end = new Date(event.end);
  const accepted = event.guests.filter((g) => g.response === "accepted").length;
  const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  const profile = (email: string) => {
    const matches = (person: InvitationProfile) => person.email.toLowerCase() === email.toLowerCase();
    return <Attendee email={email} local={profiles?.find(matches)} hosted={team.find(matches)} sample={sample} />;
  };
  return <div className="meeting-sheet meeting-receipt" aria-label="Calendar invitation" role="region">
    <div className="meeting-receipt-details wheel-own">
      <header>
        <time className="meeting-stamp" dateTime={event.start}>
          {start.toLocaleDateString(undefined, { month: "short" })}<b>{start.getDate()}</b>
        </time>
        <div>
          <strong className="meeting-title">{event.title}</strong>
          <p className="meeting-when">{start.toLocaleDateString(undefined, { weekday: "long" })} · {time.format(start)} – {end.toLocaleString(undefined, {
            ...(start.toDateString() === end.toDateString() ? {} : { month: "short", day: "numeric" }),
            hour: "numeric", minute: "2-digit", timeZoneName: "short",
          })}</p>
        </div>
        <button type="button" className="f-pill" aria-label="Open event" data-tip="Open in Google Calendar"
          disabled={sample || !event.url.startsWith("https://")} onClick={() => void openExternal(event.url)}>
          <MeetingGlyph name="calendar" /><span>Open event</span>
        </button>
      </header>
      {agenda && <p className="meeting-receipt-agenda"><strong>Agenda</strong>{agenda}</p>}
      <div className="meeting-receipt-summary">
        <strong>{invitationCount(event.guests.length, event.notified)}{event.guests.length > 0 && " · " + accepted + " accepted"}</strong>
        <span>{event.notified && event.guests.length ? "Sent via Google Calendar" : "Google Calendar event"}</span>
      </div>
      <ul aria-label="Guest replies">
        <li>{profile(event.organizer)}<span>Organizer</span></li>
        {event.guests.map(({ email, response }) => <li key={email}>
          {profile(email)}
          <span className={response === "accepted" ? "meeting-success" : ""}>
            {response === "accepted" && <MeetingGlyph name="check" />}{replies[response]}
          </span>
        </li>)}
      </ul>
      {!!event.guests.length && <p className="meeting-replies-at">Replies as of import</p>}
    </div>
    <div className="meeting-receipt-target">
      <RoomThumbnail />
      <div>
        <strong>Form Industries / Meetings</strong>
        <input aria-label="Shared meeting link" readOnly value={event.location} onFocus={(e) => e.currentTarget.select()} />
      </div>
      <CopyMeetingLink link={event.location} sample={sample} />
      <button className="f-pill" type="button" disabled={sample || !event.location.startsWith("https://")}
        onClick={() => void openExternal(event.location)}>Open shared link<MeetingGlyph name="next" /></button>
    </div>
  </div>;
}
