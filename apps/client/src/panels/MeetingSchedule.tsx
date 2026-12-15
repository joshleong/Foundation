import { useEffect, useState } from "react";
import { uid } from "@foundation/protocol";
import { api } from "../lib/api";
import { meetingCalendar } from "../lib/meetingCalendar";
import { IconEdit, IconLink } from "../chat/Icons";
import { CHAT_REMOTE } from "../chat/server";
import { MeetingGlyph } from "./MeetingGlyph";
import { MeetingShare } from "./MeetingShare";
import { InvitationSpecimen, MeetingInvite } from "./MeetingInvite";
import { RemoteCalendar, remoteCalendarLink } from "./remoteCalendar";
import "./meeting.css";

type Draft = { name: string; startsAt: number; durationMinutes: number; attendees: string[]; revision: string };
type Review = { draft: Draft | null; link: string; canSend: boolean; canConnect?: boolean; shareable: boolean; sentAt: number | null; sending: boolean };
type Props = { board: string; portal: string; name: string; sample?: Review };

export const meetingTime = (time: number) => new Date(time).toLocaleString(undefined, {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
});
const localTime = (time: number) => new Date(time - new Date(time).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function MeetingSchedule({ board, portal, name, sample }: Props) {
  const base = "/api/boards/" + encodeURIComponent(board);
  const path = base + "/meetings/" + encodeURIComponent(portal);
  const [review, setReview] = useState<Review | undefined>(sample);
  const [mode, setMode] = useState<"review" | "edit" | "confirm" | "ChatForm" | "Slack">("review");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (sample) return;
    let active = true;
    api<Review>(path).then((r) => active && setReview(r), (e) => active && setError(e.message));
    return () => { active = false; };
  }, [path, sample]);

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
  const { draft, sentAt, sending, shareable, link, canSend } = review;
  const needsGuestLink = CHAT_REMOTE && !sample && !shareable && !sentAt && !sending && !new URL(link).pathname.startsWith("/meet/");
  const guestLink = shareable && remoteCalendarLink(link);
  const remote = !sample && guestLink && !canSend && !sentAt && !sending;
  const confirm = mode === "confirm";
  const guests = draft?.attendees.length ?? 0;
  const share = sample ? <button className="f-pill meeting-share" disabled><IconLink />Copy link</button> :
    <MeetingShare portal={portal} onChange={() => void perform(async () => setReview(await api<Review>(path)))} />;
  if (draft && (mode === "ChatForm" || mode === "Slack"))
    return <MeetingInvite path={path} revision={draft.revision} service={mode} onBack={() => setMode("review")}
      createLink={needsGuestLink ? share : undefined} />;
  const save = (f: FormData) => perform(async () => {
    const starts = new Date(String(f.get("start")));
    if (starts.getTime() <= Date.now() || localTime(starts.getTime()) !== f.get("start")) throw new Error("Choose a valid time in the future.");
    const attendees = String(f.get("guests")).split(/[,;\s]+/).filter(Boolean);
    if (sample) return;
    await api(base + "/tools/schedule_meeting", { method: "POST", json: {
      huddle: portal, name: f.get("name"), starts_at: starts.toISOString(),
      duration_minutes: Number(f.get("duration")), attendees, request_id: uid("schedule"),
    } });
    setReview(await api<Review>(path));
    setMode("review");
  });
  const send = () => perform(async () => {
    if (!draft || sample || !confirm) return;
    const result = await api<{sentAt: number}>(path + "/send", { method: "POST", json: {
      revision: draft.revision, link, confirm: true, request_id: uid("invite"),
    } });
    setReview({ ...review, sentAt: result.sentAt });
    setMode("review");
  });
  return (
    <div className="meeting-sheet wheel-own">
      {error && <div className="meeting-error" role="alert">{error}</div>}
      {mode === "edit" || !draft ? (
        <form onSubmit={(e) => { e.preventDefault(); void save(new FormData(e.currentTarget)); }}>
          <div className="meeting-heading">
            <MeetingGlyph name="calendar" />
            <strong className="meeting-title">{draft ? "Edit meeting" : "Schedule a meeting"}</strong>
          </div>
          <label>Meeting name<input name="name" required maxLength={120} defaultValue={draft?.name ?? name} /></label>
          <div className="meeting-time">
            <label>Starts · {Intl.DateTimeFormat().resolvedOptions().timeZone}<input name="start" type="datetime-local" required defaultValue={localTime(draft?.startsAt ?? Math.ceil((Date.now() + 600000) / 900000) * 900000)} /></label>
            <label>Minutes<input name="duration" type="number" required min={5} max={720} defaultValue={draft?.durationMinutes ?? 30} /></label>
          </div>
          <label>Guest emails · optional<input name="guests" placeholder="Add email addresses, separated by commas" defaultValue={draft?.attendees.join(", ")} /></label>
          <p>Grid editors can see the guest list. Save to review before sending.</p>
          <div className="meeting-actions meeting-foot">
            {draft && <button type="button" className="f-pill" onClick={() => { setMode("review"); setError(""); }}>Cancel</button>}
            <button className="f-pill is-accent" disabled={busy || !!sample}>{busy ? "Saving…" : "Save meeting"}</button>
          </div>
        </form>
      ) : (
        <>
          <div className="meeting-heading">
            <div>
              <strong className="meeting-title">{draft.name}</strong>
              <p className="meeting-when"><MeetingGlyph name="clock" />{meetingTime(draft.startsAt)} · {draft.durationMinutes} min</p>
            </div>
            {!sentAt && !sending && !confirm && <button className="f-pill meeting-edit" disabled={busy} onClick={() => { setMode("edit"); setError(""); }}>
              <IconEdit />Edit meeting
            </button>}
          </div>
          <div className="meeting-link">
            {needsGuestLink ? <p>Choose Copy link to create a ChatForm link for guests.</p> :
              <input aria-label="Meeting link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />}
            {share}
          </div>
          {!confirm && <div className="meeting-destinations" role="group" aria-label="Invite via">
            {(["ChatForm", "Slack"] as const).map((service) =>
              <button key={service} className="meeting-option" aria-label={service} disabled={busy || !!sample} onClick={() => setMode(service)}>
                <MeetingGlyph name={service} />
                <span>{service}<small>Person or channel</small></span>
                <MeetingGlyph name="next" />
              </button>)}
          </div>}
          {remote ? <RemoteCalendar key={draft.revision} draft={draft} link={link} /> : <div className="meeting-calendar">
            <MeetingGlyph name="calendar" />
            <div>
              <strong>Google Calendar</strong>
              {guests > 0 && <div className="meeting-guests">{draft.attendees.join(", ")}</div>}
              <p role="status">{sentAt ? (guests ? "Invitations sent via Google Calendar." : "Event added to Google Calendar.") :
                sending ? "Creating calendar event…" :
                needsGuestLink ? "The calendar invitation will include your guest link." :
                !shareable ? "Use a shared HTTPS address to send calendar invitations." :
                !canSend ? (review.canConnect ? "Connect your calendar or download the event." : "Download the event to add it to your calendar.") :
                guests ? (guestLink ? "Calendar will email these guests. Admit them from ChatForm." : "Calendar will email these guests. They’ll need grid access.") :
                "Only your Google Calendar will get this event."}</p>
            </div>
          </div>}
          {!sentAt && !sending && shareable && <div className="meeting-actions meeting-foot">
            {confirm && <button className="f-pill" disabled={busy} onClick={() => { setMode("review"); setError(""); }}>Cancel</button>}
            {!confirm && <button className="f-pill" disabled={busy || !!sample} onClick={() => {
              const file = new Blob([meetingCalendar(draft, link)], { type: "text/calendar;charset=utf-8" });
              const a = document.createElement("a");
              a.download = "Foundation-meeting.ics";
              a.href = URL.createObjectURL(file);
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 30000);
            }}>Download .ics</button>}
            {!remote && !canSend && review.canConnect && <a className="f-pill is-accent" href="#/settings/general">Connect Google Calendar</a>}
            {canSend && <button disabled={busy || !!sample} className="f-pill is-accent" onClick={() => confirm ? void send() : setMode("confirm")}>
              {busy ? "Creating event…" : guests ? (confirm ? "Confirm send to " + guests : "Send invitations") : (confirm ? "Confirm add" : "Add to my calendar")}
            </button>}
          </div>}
        </>
      )}
    </div>
  );
}

export function MeetingSpecimen() {
  return <div className="meeting-example">
    <p className="chat-demo-cap">New meeting · draft</p>
    <MeetingSchedule board="demo" portal="sample" name="Airform design review" sample={{
      draft: null, link: "", canSend: false, shareable: false, sentAt: null, sending: false,
    }} />
    <p className="chat-demo-cap">Meeting draft · sample guests</p>
    <MeetingSchedule board="demo" portal="demo" name="Airform design review" sample={{
      draft: { name: "Airform design review", startsAt: Date.UTC(2027, 0, 15, 19), durationMinutes: 45, attendees: ["ada@example.test", "kai@example.test"], revision: "sample" },
      link: "https://foundation.example.test/?board=studio&focus=review", canSend: true, shareable: true, sentAt: null, sending: false,
    }} />
    <p className="chat-demo-cap">Invitation preview · sample message</p>
    <InvitationSpecimen />
  </div>;
}
