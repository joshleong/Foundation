import { useEffect, useState } from "react";
import { uid } from "@foundation/protocol";
import { api } from "../lib/api";
import { meetingCalendar } from "../lib/meetingCalendar";
import { InvitationSpecimen, MeetingInvite } from "./MeetingInvite";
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
  const [copied, setCopied] = useState(false);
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
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  if (!review) return <div className="meeting-sheet" role="status">{error || "Opening schedule…"}</div>;
  const { draft, sentAt, sending, shareable, link, canSend } = review;
  const confirm = mode === "confirm";
  const guests = draft?.attendees.length ?? 0;
  if (draft && (mode === "ChatForm" || mode === "Slack"))
    return <MeetingInvite path={path} revision={draft.revision} service={mode} onBack={() => setMode("review")} />;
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
          <label>Meeting name<input name="name" required maxLength={120} defaultValue={draft?.name ?? name} /></label>
          <div className="meeting-time">
            <label>Starts · {Intl.DateTimeFormat().resolvedOptions().timeZone}<input name="start" type="datetime-local" required defaultValue={localTime(draft?.startsAt ?? Math.ceil((Date.now() + 600000) / 900000) * 900000)} /></label>
            <label>Minutes<input name="duration" type="number" required min={5} max={720} defaultValue={draft?.durationMinutes ?? 30} /></label>
          </div>
          <label>Guest emails<input name="guests" placeholder="Separate addresses with commas" defaultValue={draft?.attendees.join(", ")} /></label>
          <p>Grid editors can review guests. Saving adds a transcript card and keeps invitations as a draft.</p>
          <div className="meeting-actions">
            <button className="f-pill is-accent" disabled={busy || !!sample}>Save meeting</button>
            {draft && <button type="button" className="f-pill" onClick={() => { setMode("review"); setError(""); }}>Cancel</button>}
          </div>
        </form>
      ) : (
        <>
          <div className="meeting-title">{draft.name}</div>
          <div className="meeting-when">{meetingTime(draft.startsAt)} · {draft.durationMinutes} min</div>
          <div className="meeting-link">
            <input aria-label="Meeting link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
            <button className="f-pill" disabled={!!sample} onClick={() => void perform(async () => {
              await navigator.clipboard.writeText(link);
              setCopied(true);
            })}>{copied ? "Copied" : "Copy link"}</button>
          </div>
          {!confirm && <div className="meeting-actions">
            <span>Invite via</span>
            {(["ChatForm", "Slack"] as const).map((service) =>
              <button key={service} className="f-pill" disabled={busy || !!sample} onClick={() => setMode(service)}>{service}</button>)}
          </div>}
          {guests > 0 && <div>Calendar guests · {draft.attendees.join(", ")}</div>}
          <p role="status">{sentAt ? (guests ? "Invitations sent via Google Calendar." : "Event added to Google Calendar.") :
            sending ? "Creating calendar event…" :
            !shareable ? "Calendar invitations need a shared HTTPS client address." :
            !canSend ? "Download the draft to add it to a calendar." :
            guests ? "Google Calendar will email everyone listed. Guests need grid access." :
            "Only your Google Calendar will get this event."}</p>
          {!sentAt && !sending && <div className="meeting-actions">
            {shareable && !canSend && review.canConnect && <a className="f-pill" href="#/settings/general">Connect Google Calendar</a>}
            {canSend && <button disabled={busy || !!sample} className="f-pill is-accent" onClick={() => confirm ? void send() : setMode("confirm")}>
              {guests ? (confirm ? "Confirm send to " + guests : "Send invitations") : (confirm ? "Confirm add" : "Add to my calendar")}
            </button>}
            {!confirm && shareable && <button className="f-pill" disabled={busy || !!sample} onClick={() => {
              const file = new Blob([meetingCalendar(draft, link)], { type: "text/calendar;charset=utf-8" });
              const a = document.createElement("a");
              a.download = "Foundation-meeting.ics";
              a.href = URL.createObjectURL(file);
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 30000);
            }}>Download .ics</button>}
            <button className="f-pill" disabled={busy} onClick={() => { setMode(confirm ? "review" : "edit"); setError(""); }}>{confirm ? "Cancel" : "Edit meeting"}</button>
          </div>}
        </>
      )}
    </div>
  );
}

export function MeetingSpecimen() {
  return <div className="meeting-example">
    <p className="chat-demo-cap">Meeting draft · sample guests</p>
    <MeetingSchedule board="demo" portal="demo" name="Airform design review" sample={{
      draft: { name: "Airform design review", startsAt: Date.UTC(2027, 0, 15, 19), durationMinutes: 45, attendees: ["ada@example.test", "kai@example.test"], revision: "sample" },
      link: "https://foundation.example.test/?board=studio&focus=review", canSend: true, shareable: true, sentAt: null, sending: false,
    }} />
    <p className="chat-demo-cap">Invitation preview · sample message</p>
    <InvitationSpecimen />
  </div>;
}
