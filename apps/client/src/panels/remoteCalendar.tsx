import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { chatApi, CHAT_SERVER } from "../chat/server";
import { toast } from "../state/ui";
import { meetingCalendar, meetingDescription, type MeetingDraft } from "../lib/meetingCalendar";
import { IconDownload } from "../chat/Icons";
import { MeetingGlyph } from "./MeetingGlyph";

export function remoteCalendarLink(link: string) {
  try {
    const url = new URL(link);
    return url.origin === CHAT_SERVER && url.protocol === "https:" && /^\/meet\/u_[a-f0-9]{16}\/[a-f0-9-]{36}$/.test(url.pathname);
  } catch { return false; }
}

export function CalendarDownload({ draft, link, disabled }: { draft: MeetingDraft; link: string; disabled?: boolean }) {
  function download() {
    const file = new Blob([meetingCalendar(draft, link)], { type: "text/calendar;charset=utf-8" });
    const a = document.createElement("a");
    a.download = "Foundation-meeting.ics";
    a.href = URL.createObjectURL(file);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  return <button type="button" className="f-pill" aria-label="Download .ics" disabled={disabled} onClick={download}>
    <IconDownload /><span><span className="meeting-file-label">Download </span>.ics</span>
  </button>;
}

export function GoogleDraft({ draft, link, disabled }: { draft: MeetingDraft; link: string; disabled?: boolean }) {
  function open() {
    const date = (t: number) => new Date(t).toISOString().replace(/[-:]/g, "").replace(".000", "");
    const dates = date(draft.startsAt) + "/" + date(draft.startsAt + draft.durationMinutes * 60_000);
    const url = new URL("https://calendar.google.com/calendar/render");
    url.search = new URLSearchParams({ action: "TEMPLATE", text: draft.name, dates, location: link,
      details: meetingDescription(draft, link),
      ...(draft.attendees.length ? { add: draft.attendees.join(",") } : {}),
    }).toString();
    if ("__TAURI_INTERNALS__" in window) void openUrl(url.href).catch(() => toast("Couldn’t open Google Calendar."));
    else window.open(url.href, "_blank", "noopener,noreferrer");
  }
  return <button className="f-pill" type="button" onClick={open} disabled={disabled} aria-label="Open in Google Calendar">
    <span><span className="meeting-file-label">Open in </span>Google Calendar</span>
  </button>;
}
export function RemoteCalendar(props: { draft: MeetingDraft; link: string }) {
  const [state, set] = useState("ready");
  const [attempt, setAttempt] = useState("");
  const { draft, link } = props;
  const waiting = state === "pending";
  useEffect(() => {
    if (!waiting || !attempt) return;
    let active = true;
    const end = Date.now() + 600_000;
    let timer = 0;
    async function check() {
      const { result } = await chatApi<{ result: string }>("/api/meet/calendar/status", {
        method: "POST", json: { request_id: attempt },
      }).catch(() => ({ result: "pending" }));
      if (!active) return;
      if (!["working", "pending"].includes(result)) set(result);
      else if (Date.now() >= end) set("uncertain");
      else timer = window.setTimeout(check, 3000);
    }
    timer = window.setTimeout(check, 2000);
    return () => { active = false; clearTimeout(timer); };
  }, [waiting, attempt]);
  async function authorize() {
    const desktop = "__TAURI_INTERNALS__" in window;
    const tab = desktop ? null : window.open("", "_blank");
    if (!desktop && !tab) return toast("Allow a new tab for Google Calendar.");
    if (tab) tab.opener = null;
    set("pending");
    const request_id = crypto.randomUUID();
    setAttempt(request_id);
    try {
      const { name, startsAt, durationMinutes, attendees, agenda, revision } = draft;
      const { url } = await chatApi<{ url: string }>("/api/meet/calendar", { method: "POST",
        json: { name, startsAt, durationMinutes, attendees, agenda, revision, link, confirm: true, request_id } });
      const redirect = new URL(url);
      if (redirect.origin !== "https://accounts.google.com") throw new Error();
      if (tab) tab.location.replace(url);
      else await openUrl(url);
    } catch {
      tab?.close();
      set("failed");
    }
  }
  const hint: Record<string, string> = {
    ready: "Review the event with your ChatForm Google account.",
    confirm: draft.attendees.length ? "Approving in Google sends these guests a calendar invitation." : "Only your calendar will receive the event.",
    pending: "Finish approval in Google. This window will update.",
    wrong: "Use the Google account you use for ChatForm.",
    declined: "Calendar access declined. Nothing sent.",
    expired: "Approval expired. Check Calendar before retrying.",
    uncertain: "Check Google Calendar for the event before sending again.",
    failed: "Couldn’t create the event. Open a draft in Google Calendar to save it there.",
    sent: draft.attendees.length ? "Google Calendar saved the event and sent invitations." : "Added to Google Calendar.",
  };
  return <>
    <div className="meeting-calendar">
      <MeetingGlyph name="calendar" />
      <div>
        <strong>Google Calendar</strong>
        <div className="meeting-guests">{draft.attendees.join(", ") || "Only you"}</div>
        {state === "sent" ? <div className="meeting-success" role="status"><MeetingGlyph name="check" />{hint.sent}</div> :
          <p role="status">{hint[state]}</p>}
      </div>
    </div>
    {!waiting && state !== "sent" && <div className="meeting-actions meeting-foot">
      {state === "confirm" ? <>
        <button className="f-pill" type="button" onClick={() => set("ready")}>Cancel</button>
        <button className="f-pill is-accent" type="button" onClick={authorize}>Continue to Google</button>
      </> : <>
        <CalendarDownload {...props} />
        <GoogleDraft {...props} />
        {state !== "uncertain" && <button className="f-pill is-accent" type="button" onClick={() => set("confirm")}>Review event</button>}
      </>}
    </div>}
  </>;
}
