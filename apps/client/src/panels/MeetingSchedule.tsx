import { useEffect, useState } from "react";
import { uid } from "@foundation/protocol";
import { api } from "../lib/api";
import type { MeetingDraft } from "../lib/meetingCalendar";
import { IconEdit, IconLink, IconLock, IconPin } from "../chat/Icons";
import { CHAT_REMOTE } from "../chat/server";
import { MeetingGlyph } from "./MeetingGlyph";
import { getState } from "../state/store";
import { useGrids } from "../lib/grids";
import { localTime, sharedEvent } from "../lib/sharedMeeting";
import { CopyMeetingLink, MeetingShare } from "./MeetingShare";
import { InvitationSpecimen, MeetingInvite, type MeetingService } from "./MeetingInvite";
import { CalendarDownload, GoogleDraft, RemoteCalendar, remoteCalendarLink } from "./remoteCalendar";
import { MeetingReceipt, RoomThumbnail, useReceiptVersion, type Invitation, type InvitationProfile } from "./MeetingReceipt";
import "./meeting.css";

type Review = {
  linked?: boolean; receipt?: Invitation; receiptProfiles?: InvitationProfile[];
  draft: MeetingDraft | null; gridName?: string; sectionName?: string; link: string;
  canSend: boolean; canConnect?: boolean; shareable: boolean; sentAt: number | null; sending: boolean;
};


export const meetingTime = (time: number) => new Date(time).toLocaleString(undefined, {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
});

type Props = { board: string; portal: string; name: string; sample?: Review };

function MeetingEditor({ review, name, busy, sample, save, cancel, shared, error }: {
  error?: string; shared?: boolean; review: Pick<Review, "draft" | "gridName" | "sectionName">; name: string; busy: boolean; sample: boolean; save(f: FormData): void; cancel(): void;
}) {
  const { draft, gridName, sectionName } = review;
  const [restricted, setRestricted] = useState(!!draft?.private);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return <form onSubmit={(e) => { e.preventDefault(); save(new FormData(e.currentTarget)); }}>
    <div className="meeting-heading">
      <MeetingGlyph name="calendar" />
      <strong className="meeting-title">{shared ? "Calendar draft" : draft ? "Edit meeting" : "Schedule a meeting"}</strong>
      <span className="meeting-place">{[gridName, sectionName].filter(Boolean).join(" / ")}</span>
    </div>
    <div className="meeting-fields">
      <label>Meeting name<input name="name" required maxLength={120} defaultValue={draft?.name ?? name} /></label>
      <div className="meeting-time">
        <label>Starts · {zone}<input name="start" type="datetime-local" required
          defaultValue={localTime(draft?.startsAt ?? Math.ceil((Date.now() + 600000) / 900000) * 900000)} /></label>
        <label>Minutes<input name="duration" type="number" required min={5} max={720} defaultValue={draft?.durationMinutes ?? 30} /></label>
      </div>
    </div>
    <div className="meeting-fields">
      <label>Agenda · optional<textarea name="agenda" rows={2} maxLength={500} defaultValue={draft?.agenda}
        placeholder="What should we cover?" /></label>
      <label>{restricted ? "Invited grid accounts" : "Guest emails · optional"}<textarea name="guests" rows={2}
        placeholder="Add emails separated by commas" defaultValue={draft?.attendees.join(", ")} /></label>
    </div>
    {shared ? <p>Guests need edit access to join. Invitations leave Grid permissions unchanged.</p> : <label className="meeting-privacy">
      <IconLock size={16} />
      <span><strong>Private meeting</strong>
        <small>{restricted ? "Only you and invited grid accounts can join." : "Anyone on the grid can join. Editors can see guest emails."}</small>
      </span>
      <input className="meeting-switch" type="checkbox" role="switch" name="private" aria-label="Private meeting" checked={restricted}
        onChange={(e) => setRestricted(e.target.checked)} />
    </label>}
    {error && <div role="alert" className="meeting-error">{error}</div>}
    <div className="meeting-actions meeting-foot">
      {!shared && <p>Save to review before sending.</p>}
      {(draft || shared) && <button type="button" className="f-pill" disabled={busy} onClick={cancel}>Cancel</button>}
      <button className="f-pill is-accent" disabled={busy || sample}>{shared ? "Review event" : busy ? "Saving…" : "Save meeting"}</button>
    </div>
  </form>;
}

function MeetingSummary({ draft, edit }: { draft: MeetingDraft; edit?: () => void }) {
  const day = new Date(draft.startsAt);
  return <>
    <div className="meeting-heading">
      <time className="meeting-stamp" dateTime={day.toISOString()}>
        {day.toLocaleDateString(undefined, { month: "short" })}
        <b>{day.getDate()}</b>
      </time>
      <div>
        <strong className="meeting-title">{draft.name}</strong>
        <p className="meeting-when">{day.toLocaleString(undefined, {
          weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
        })} · {draft.durationMinutes} min</p>
      </div>
      {edit && <button className="f-pill meeting-edit" aria-label="Edit meeting" onClick={edit}><IconEdit /><span>Edit meeting</span></button>}
    </div>
    {draft.agenda && <p className="meeting-agenda">{draft.agenda}</p>}
  </>;
}

type SharedProps = { link: string; name: string; gridName?: string; sectionName?: string; sample?: MeetingDraft };

function SharedInvite({ link, name, gridName, sectionName, sample }: SharedProps) {
  const [draft, setDraft] = useState<MeetingDraft | null>(sample ?? null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const place = [gridName, sectionName].filter(Boolean).join(" / ") || "This Grid";
  const finish = () => { setEditing(false); setError(""); };
  const save = (form: FormData) => {
    try { setDraft(sharedEvent(form)); finish(); }
    catch (e) { setError((e as Error).message); }
  };
  return <div className="meeting-sheet wheel-own meeting-shared" aria-label="Share and schedule">
    {editing ? <MeetingEditor shared error={error} review={{ gridName, sectionName, draft }} name={name}
      busy={false} sample={false} save={save} cancel={finish} /> : <>
      {draft ? <MeetingSummary draft={draft} edit={sample ? undefined : () => setEditing(true)} /> :
        <div className="meeting-heading"><RoomThumbnail /><div>
          <strong className="meeting-title" dir="auto">{name}</strong>
          <p>Open this Huddle in Foundation on another device.</p>
        </div></div>}
      <div className="meeting-route">
        <IconPin />
        <div>
          <strong dir="auto">{place}</strong>
          <p>Grid members can watch. Editors can join.</p>
          <input aria-label="Huddle link" readOnly value={link} onFocus={e => e.currentTarget.select()} />
        </div>
        <CopyMeetingLink link={link} sample={!!sample} />
      </div>
      {draft ? <>
        <div className="meeting-calendar">
          <MeetingGlyph name="calendar" /><div>
            <strong>Calendar draft</strong>
            <div className="meeting-guests">{draft.attendees.join(", ") || "Only you"}</div>
            <p>Save in Google Calendar to send invitations. Closing this panel discards the draft here.</p>
          </div>
        </div>
        <div className="meeting-actions meeting-foot">
          <CalendarDownload draft={draft} link={link} disabled={!!sample} />
          <GoogleDraft draft={draft} link={link} disabled={!!sample} />
        </div>
      </> : <button type="button" className="meeting-option" onClick={() => setEditing(true)}>
        <MeetingGlyph name="calendar" /><span>Add to calendar<small>Choose a time, agenda and guests</small></span><MeetingGlyph name="next" />
      </button>}
    </>}
  </div>;
}

/** Shared Grid scheduling never falls through to local-only invitation tools. */
export function SharedSchedule({ board, section, portal, name, link }: {
  board: string; section: string; portal: string; name: string; link?: string;
}) {
  const gridName = useGrids().find(g => g.id === board)?.name;
  const sectionName = getState().allSections[section]?.name;
  const [state, set] = useState<"checking" | "ready" | "failed">("checking");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!link) return;
    const controller = new AbortController();
    set("checking");
    api<{ huddle: { id: string } }>("/api/huddles/" + encodeURIComponent(portal) + "?board=" + encodeURIComponent(board),
      { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) })
      .then(r => { if (!controller.signal.aborted) set(r.huddle.id === portal ? "ready" : "failed"); })
      .catch(() => { if (!controller.signal.aborted) set("failed"); });
    return () => controller.abort();
  }, [attempt, link, board, portal]);
  if (state !== "ready" || !link) return <div className="meeting-sheet" role="status">
    {!link ? "Sharing is unavailable for this Huddle." : state === "checking" ? "Checking the Huddle link…" : <>
      Couldn’t confirm this Huddle on the shared server.
      <button className="f-pill" onClick={() => retry(attempt + 1)}>Check again</button>
    </>}
  </div>;
  return <SharedInvite {...{ link, name, gridName, sectionName }} />;
}

export function MeetingSchedule({ board, portal, name, sample }: Props) {
  const base = "/api/boards/" + encodeURIComponent(board);
  const path = base + "/meetings/" + encodeURIComponent(portal);
  const version = useReceiptVersion(path);
  const [review, setReview] = useState<Review | undefined>(sample);
  const [mode, setMode] = useState<"review" | "edit" | "confirm" | MeetingService>("review");
  const [sentTo, setSentTo] = useState<Partial<Record<MeetingService, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (sample) return;
    let active = true;
    setReview(undefined);
    setError("");
    api<Review>(path).then((r) => active && setReview(r), (e) => active && setError(e.message));
    return () => { active = false; };
  }, [path, sample, version]);

  const perform = async (work: () => Promise<void>) => {
    setError("");
    setBusy(true);
    try { await work(); }
    catch (e) {
      setError((e as Error).message);
      if (mode === "ChatForm" || mode === "Slack") setMode("review");
    }
    finally { setBusy(false); }
  };
  if (!review) return <div className="meeting-sheet" role="status">{error || "Opening schedule…"}</div>;
  if (review.linked) return <MeetingReceipt event={review.receipt} agenda={review.draft?.agenda} profiles={review.receiptProfiles} sample={!!sample} />;
  const { draft, sentAt, sending, shareable, link, canSend } = review;
  const guestLink = !!link && new URL(link).pathname.startsWith("/meet/");
  const restricted = !!draft?.private;
  const needsHost = restricted && (!shareable || guestLink);
  const needsGuestLink = !restricted && CHAT_REMOTE && !sample && !shareable && !sentAt && !sending && !guestLink;
  const remote = !sample && !restricted && shareable && remoteCalendarLink(link) && !canSend && !sentAt && !sending;
  const location = [review.gridName, review.sectionName].filter(Boolean).join(" / ") || "This grid";
  const confirm = mode === "confirm";
  const guests = draft?.attendees.length ?? 0;
  const share = sample ? <button className="f-pill meeting-share" disabled><IconLink />Copy link</button> :
    <MeetingShare portal={portal} onChange={() => void perform(async () => setReview(await api<Review>(path)))} />;
  const service = !restricted && (mode === "ChatForm" || mode === "Slack") ? mode : null;
  const save = (f: FormData) => perform(async () => {
    const starts = new Date(String(f.get("start")));
    if (starts.getTime() <= Date.now() || localTime(starts.getTime()) !== f.get("start")) throw new Error("Choose a valid time in the future.");
    const attendees = String(f.get("guests")).split(/[,;\s]+/).filter(Boolean);
    if (sample) return;
    await api(base + "/tools/schedule_meeting", { method: "POST", json: {
      huddle: portal, name: f.get("name"), starts_at: starts.toISOString(),
      agenda: String(f.get("agenda")).trim(), private: f.has("private"),
      duration_minutes: Number(f.get("duration")), attendees, request_id: uid("schedule"),
    } });
    setReview(await api<Review>(path));
    setSentTo({});
    setMode("review");
  });
  const send = () => perform(async () => {
    if (!draft || sample || !confirm || needsHost || !canSend) return;
    const result = await api<{sentAt: number}>(path + "/send", { method: "POST", json: {
      revision: draft.revision, link, confirm: true, request_id: uid("invite"),
    } });
    setReview({ ...review, sentAt: result.sentAt });
    setMode("review");
  });
  const linkNote = needsHost ? "Private links require a shared Foundation server." :
    restricted ? "Private · Only you and invited grid accounts can join." :
    needsGuestLink ? "Copy a guest link to invite people to the meeting only." :
    guestLink ? "Guests sign in to ChatForm. Admit them to this call only." :
    shareable ? "The link opens this section for anyone with grid access." :
    "Local link · Opens only on this computer.";
  return <>
    {service && draft && <MeetingInvite path={path} revision={draft.revision} service={service}
      onBack={() => setMode("review")} onSent={(label) => setSentTo({ ...sentTo, [service]: label })}
      createLink={needsGuestLink ? share : undefined} />}
    <div className="meeting-sheet wheel-own" hidden={!!service}>
      {error && <div className="meeting-error" role="alert">{error}</div>}
      {mode === "edit" || !draft ? (
        <MeetingEditor review={review} name={name} busy={busy} sample={!!sample} save={save}
          cancel={() => { setMode("review"); setError(""); }} />
      ) : (
        <>
          <MeetingSummary draft={draft} edit={sentAt || sending || confirm || busy ? undefined :
            () => { setMode("edit"); setError(""); }} />
          <div className="meeting-route">
            {restricted ? <IconLock size={16} /> : <RoomThumbnail />}
            <div>
              <strong>{location}</strong>
              <p>{linkNote}</p>
              {!needsHost && !needsGuestLink && <input aria-label="Meeting link" readOnly value={link}
                onFocus={(e) => e.currentTarget.select()} />}
            </div>
            {!needsHost && !confirm && share}
          </div>
          {!confirm && !restricted && <div className="meeting-destinations" role="group" aria-label="Invite via">
            {(["ChatForm", "Slack"] as const).map((destination) =>
              <button key={destination} className="meeting-option" aria-label={destination}
                disabled={busy || !!sample} onClick={() => setMode(destination)}>
                <MeetingGlyph name={destination} />
                <span>{destination}<small>{sentTo[destination] ? "Sent to " + sentTo[destination] : "Person or channel"}</small></span>
                <MeetingGlyph name={sentTo[destination] ? "check" : "next"} />
              </button>)}
          </div>}
          {remote ? <RemoteCalendar key={draft.revision} draft={draft} link={link} /> : <div className="meeting-calendar">
            <MeetingGlyph name="calendar" />
            <div>
              <strong>{confirm ? "Review Google Calendar event" : "Google Calendar"}</strong>
              <div className="meeting-guests">{draft.attendees.join(", ") || "Only you"}</div>
              {sentAt ? <div className="meeting-success" role="status">
                <MeetingGlyph name="check" />{guests ? "Invitations sent via Google Calendar." : "Event added to Google Calendar."}
              </div> : <p role="status">{sending ? "Creating calendar event…" :
                needsHost ? "Calendar invitations are unavailable until the grid is hosted." :
                needsGuestLink ? "Create your guest link before sending the event." :
                !shareable ? "Use a shared HTTPS address to send calendar invitations." :
                !canSend ? (review.canConnect ? "Connect your calendar or download the event." : "Download the event to add it to your calendar.") :
                guests ? "Google Calendar will email " + (guests === 1 ? "this guest." : "these guests.") :
                "This event goes on your calendar only."}</p>}
            </div>
          </div>}
          {!remote && !needsHost && !sentAt && !sending && shareable && <div className="meeting-actions meeting-foot">
            {confirm && <button className="f-pill" disabled={busy} onClick={() => { setMode("review"); setError(""); }}>Cancel</button>}
            {!confirm && <CalendarDownload draft={draft} link={link} disabled={busy || !!sample} />}
            {!canSend && review.canConnect && <a className="f-pill is-accent" href="#/settings/services">Connect Google Calendar</a>}
            {canSend && <button disabled={busy || !!sample} className="f-pill is-accent" onClick={() => confirm ? void send() : setMode("confirm")}>
              {busy ? "Creating event…" : guests ? (confirm ? "Confirm send to " + guests : "Send invitations") : (confirm ? "Confirm add" : "Add to my calendar")}
            </button>}
          </div>}
        </>
      )}
    </div>
  </>;
}

export function MeetingSpecimen() {
  const room = { gridName: "Studio", sectionName: "Airform", link: "https://foundation.example.test/?board=studio&focus=review" };
  const draft = {
    name: "Airform design review", agenda: "Choose a finish for the prototype and agree on the next test.",
    startsAt: Date.UTC(2027, 0, 15, 19), durationMinutes: 45, attendees: ["ada@example.test", "kai@example.test"], revision: "sample",
  };
  const review = { ...room, draft, canSend: true, shareable: true, sentAt: null, sending: false };
  return <div className="meeting-example">
    <p className="chat-demo-cap">Shared Huddle · link and calendar draft</p>
    <SharedInvite link="https://foundation.example.test/grid/huddle/studio/airform" name={draft.name}
      gridName="Studio" sectionName="Airform" sample={draft} />
    <p className="chat-demo-cap">Schedule · open to the grid</p>
    <MeetingSchedule board="demo" portal="sample" name={draft.name} sample={{ ...review, draft: null }} />
    <p className="chat-demo-cap">Invitation · review</p>
    <MeetingSchedule board="demo" portal="demo" name={draft.name} sample={review} />
    <p className="chat-demo-cap">Linked calendar event · organizer’s view</p>
    <MeetingReceipt sample agenda={draft.agenda} profiles={[
      { id: "demo-mira", email: "mira@example.test", name: "Mira Stone" },
      { id: "demo-ada", email: "ada@example.test", name: "Ada Lovelace" },
      { id: "demo-kai", email: "kai@example.test", name: "Kai Moreno" },
    ]} event={{
      title: draft.name, organizer: "mira@example.test", start: new Date(draft.startsAt).toISOString(),
      end: new Date(draft.startsAt + draft.durationMinutes * 60000).toISOString(), notified: true,
      location: "https://chat.example.test/grid/company/meetings", url: "https://calendar.example.test/event",
      guests: [{ email: "ada@example.test", response: "accepted" }, { email: "kai@example.test", response: "needsAction" },
        { email: "sam@example.test", response: "tentative" }],
    }} />
    <p className="chat-demo-cap">Direct invitation · section link</p>
    <InvitationSpecimen service="ChatForm" />
    <p className="chat-demo-cap">Channel invitation · guest link</p>
    <InvitationSpecimen service="Slack" />
    <p className="chat-demo-cap">Private meeting · event sent</p>
    <MeetingSchedule board="demo" portal="private" name={draft.name} sample={{
      ...review, draft: { ...draft, private: true }, sentAt: Date.UTC(2027, 0, 11, 19),
    }} />
  </div>;
}
