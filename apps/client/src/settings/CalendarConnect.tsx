import { useEffect, useRef, useState } from "react";
import { uid } from "@foundation/protocol";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api } from "../lib/api";
import { useCapabilities } from "../lib/capabilities";
import "./calendar-connect.css";

type Calendar = { available: boolean; connected: boolean; managed: boolean; email: string; revision: string | null };
type Phase = "ready" | "waiting" | "confirm" | "disconnecting";
const path = "/auth/calendar";

function CalendarControls({ status, offer, phase, error, connect, dismiss, disconnect, confirm }: {
  status: Calendar; offer?: boolean; phase: Phase; error?: string;
  connect?: () => void; dismiss?: () => void; disconnect?: () => void; confirm?: (show: boolean) => void;
}) {
  const { connected, available, managed, email } = status;
  const removing = phase === "confirm" || phase === "disconnecting";
  const waiting = phase === "waiting";
  return <div className="calendar-controls">
    <h2>{offer && !connected ? "Connect Google Calendar?" : "Google Calendar"}</h2>
    <p role="status">
      {removing ? "Foundation will forget this connection. Existing events and invitations will stay in Google Calendar." :
        connected ? <>Connected as <b>{email}</b>. Create events and invite guests from Schedule in a grid meeting.</> :
        managed ? <>This server already has a calendar for <b>{email}</b>.</> :
        !available ? "This server needs a shared HTTPS address and Google Calendar credentials to connect." :
        waiting ? <>Approve access for <b>{email}</b> in your browser, then return here.</> :
        <>Google asks for access to view and edit events on calendars you own. Foundation only creates meetings and invites guests when you confirm. Use <b>{email}</b>.</>}
    </p>
    {error && <div role="alert">{error}</div>}
    {offer && !connected && !waiting && <p>You can connect later in Settings → Services.</p>}
    <div className="calendar-actions">
      {available && !connected && !managed && <button className="f-pill is-accent" onClick={connect} disabled={!connect || waiting}>
        {waiting ? "Waiting for Google…" : "Connect Google Calendar"}
      </button>}
      {offer ? <button className="f-pill" onClick={dismiss} disabled={!dismiss}>{connected ? "Done" : waiting ? "Close" : "Not now"}</button> :
        connected && <>
          <button className="f-pill" disabled={phase === "disconnecting"} onClick={() => removing ? disconnect?.() : confirm?.(true)}>
            {removing ? "Confirm disconnect" : "Disconnect"}
          </button>
          {phase === "confirm" && <button className="f-pill" onClick={() => confirm?.(false)}>Cancel</button>}
        </>}
    </div>
  </div>;
}

function SharedCalendar() {
  return <section className="calendar-controls set-block" aria-label="Google Calendar">
    <h2>Google Calendar</h2>
    <p role="status">In a Huddle, Grid editors can choose <b>Meeting actions → Share and schedule</b>.
      {" "}Review and save the draft in Google Calendar or download an .ics file. Foundation doesn’t store calendar access on this server.</p>
  </section>;
}

export function CalendarSpecimen() {
  return <div className="meeting-example">
    <p className="chat-demo-cap">After sign-in · sample account</p>
    <div className="calendar-sheet"><CalendarControls offer phase="ready" status={{
      available: true, managed: false, connected: false, email: "ada@example.test", revision: null,
    }} /></div>
    <p className="chat-demo-cap">Settings · shared Grid</p>
    <div className="calendar-sheet"><SharedCalendar /></div>
  </div>;
}

export function CalendarConnect({ onDismiss }: { onDismiss?: () => void }) {
  const caps = useCapabilities();
  if (!caps.loaded) return null;
  if (caps.grids === "sync") {
    return !onDismiss && caps.gridHuddles === "live" && caps.gridHuddleLinks ? <SharedCalendar /> : null;
  }
  return <CalendarAccount onDismiss={onDismiss} />;
}

function CalendarAccount({ onDismiss }: { onDismiss?: () => void }) {
  const [status, setStatus] = useState<Calendar>();
  const [phase, setPhase] = useState<Phase>("ready");
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef(false);
  const offer = !!onDismiss;
  useEffect(() => {
    active.current = true;
    const ac = new AbortController();
    api<Calendar>(path, { signal: ac.signal }).then((s) => {
      if (!ac.signal.aborted && (!offer || (s.available && !s.connected && !s.managed))) setStatus(s);
    }, () => { if (!offer && !ac.signal.aborted) setError("Couldn’t check Google Calendar. Reopen Settings to try again."); });
    return () => { active.current = false; ac.abort(); };
  }, [offer]);
  const show = offer && !!status;
  useEffect(() => {
    if (show) dialog.current?.showModal();
  }, [show]);

  const connect = async () => {
    setError("");
    setPhase("waiting");
    const desktop = "__TAURI_INTERNALS__" in window;
    const tab = desktop ? null : window.open("", "_blank");
    try {
      if (!desktop && !tab) throw new Error("Allow pop-ups for Foundation and try again.");
      if (tab) tab.opener = null;
      const json = { request_id: uid("calendar") };
      const { url } = await api<{ url: string }>(path + "/begin", { method: "POST", json });
      if (!active.current) return;
      if (tab) tab.location.replace(url);
      else await openUrl(url);
      const until = Date.now() + 10 * 60_000;
      while (active.current && Date.now() < until) {
        await new Promise((ok) => setTimeout(ok, 1500));
        if (!active.current) return;
        const result = await api<Calendar | { pending: true }>(path + "/complete", { method: "POST", json });
        if (!("pending" in result)) {
          setStatus(result);
          return;
        }
        if (tab?.closed) throw new Error("Google Calendar closed before you connected. Try again.");
      }
      throw new Error("Calendar access timed out. Try connecting again.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      tab?.close();
      setPhase("ready");
    }
  };
  const disconnect = async () => {
    setError("");
    setPhase("disconnecting");
    try {
      setStatus(await api<Calendar>(path + "/disconnect", {
        method: "POST", json: { confirm: true, revision: status?.revision, request_id: uid("calendar") },
      }));
    } catch (e) { setError((e as Error).message); }
    finally { setPhase("ready"); }
  };
  if (!status) return error ? <div role="alert">{error}</div> : null;
  const controls = <CalendarControls status={status} offer={offer} phase={phase} error={error}
    connect={connect} dismiss={onDismiss} disconnect={disconnect} confirm={(ask) => setPhase(ask ? "confirm" : "ready")} />;
  if (!offer) return <section className="set-block" aria-label="Google Calendar">{controls}</section>;
  return <dialog ref={dialog} className="calendar-sheet f-paper" aria-label="Google Calendar" onCancel={onDismiss}
    onKeyDown={(e) => e.stopPropagation()}>{controls}</dialog>;
}
