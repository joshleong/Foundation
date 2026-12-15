import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { chatApi, CHAT_SERVER } from "../chat/server";
import { toast } from "../state/ui";
import { MeetingGlyph } from "./MeetingGlyph";

type Appointment = { name: string; startsAt: number; durationMinutes: number; attendees: string[]; revision: string };
export function remoteCalendarLink(link: string) {
  try {
    const url = new URL(link);
    return url.origin === CHAT_SERVER && url.protocol === "https:" && /^\/meet\/u_[a-f0-9]{16}\/[a-f0-9-]{36}$/.test(url.pathname);
  } catch { return false; }
}

export function GoogleDraft({ draft, link }: { draft: Appointment; link: string }) {
  function open() {
    const date = (t: number) => new Date(t).toISOString().replace(/[-:]/g, "").replace(".000", "");
    const dates = date(draft.startsAt) + "/" + date(draft.startsAt + draft.durationMinutes * 60_000);
    const url = new URL("https://calendar.google.com/calendar/render");
    url.search = new URLSearchParams({ action: "TEMPLATE", text: draft.name, dates, location: link,
      details: "Sign in to ChatForm and wait for the host to admit you.\n" + link,
      ...(draft.attendees.length ? { add: draft.attendees.join(",") } : {}),
    }).toString();
    if ("__TAURI_INTERNALS__" in window) void openUrl(url.href).catch(() => toast("Couldn’t open Google Calendar."));
    else window.open(url.href, "_blank", "noopener,noreferrer");
  }
  return <button className="f-pill" type="button" onClick={open}>Open in Google Calendar</button>;
}
export function RemoteCalendar(props: { draft: Appointment; link: string }) {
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
      const { url } = await chatApi<{ url: string }>("/api/meet/calendar", { method: "POST",
        json: { ...draft, link, confirm: true, request_id } });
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
    ready: "Approve one event with the Google account you use for ChatForm.",
    confirm: draft.attendees.length ? "Approving in Google sends these guests a calendar invitation." : "Only your calendar will receive the event.",
    pending: "Finish approval in Google. This window will update.",
    wrong: "Use the Google account you use for ChatForm.",
    declined: "Calendar access declined. Nothing sent.",
    expired: "Approval expired. Check Calendar before retrying.",
    uncertain: "Check Google Calendar for the event before sending again.",
    failed: "Couldn’t create the event. Open a draft in Google Calendar to save it there.",
    sent: draft.attendees.length ? "Google Calendar saved the event and sent invitations." : "Added to Google Calendar.",
  };
  return <div className="meeting-calendar"><MeetingGlyph name="calendar" /><div>
    <strong>Google Calendar</strong>
    <div className="meeting-guests">{draft.attendees.join(", ")}</div>
    <p role="status">{hint[state]}</p>
    {!waiting && state !== "sent" && <div className="meeting-actions">
      {state === "confirm" ? <>
        <button className="f-pill is-accent" type="button" onClick={authorize}>Continue to Google</button>
        <button className="f-pill" type="button" onClick={() => set("ready")}>Cancel</button>
      </> : <>
        {state !== "uncertain" && <button className="f-pill is-accent" type="button" onClick={() => set("confirm")}>Review event</button>}
        <GoogleDraft {...props} />
      </>}
    </div>}
  </div></div>;
}
