import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { useGrids } from "../lib/grids";
import { requestSnap } from "../state/store";
import { activeBoard } from "../sync/board";
import { MeetingGlyph } from "../panels/MeetingGlyph";
import { parseMeetingBrief, type MeetingBrief } from "./meetingBrief";
import "./meetingSetup.css";

function Details({ grid, brief }: { grid: string; brief: MeetingBrief }) {
  const { event, section, title, agenda, checks, source } = brief;
  return <div className="meeting-brief">
    <div className="meeting-brief-path"><MeetingGlyph name="calendar" /> {grid} <MeetingGlyph name="next" /> {section}</div>
    <strong>{title}</strong>
    {agenda && <p>{agenda}</p>}
    {event && <>
      <div>{new Date(event.start).toLocaleString(undefined, {dateStyle:"medium",timeStyle:"short"})} · {event.guests.length} invited</div>
      <div>Form Industries / Meetings</div>
      <p>{event.guests.map(g => g.email).join(", ")}</p>
      <p>Only you see this Calendar snapshot. The section is open to your Grid. No invitations will be sent.</p>
    </>}
    {checks && <><div>{source}</div><ul>{checks.map((c,i) => <li key={i}>{c}</li>)}</ul></>}
  </div>;
}

export function MeetingSetupSpecimen() {
  return <div className="meeting-setup specimen"><Details grid="Design" brief={{
    title: "Finish samples", section: "Materials", agenda: "Compare the two finishes before we choose a supplier.",
    source: "Studio / Sample review", checks: ["Bring both samples into daylight.", "Confirm lead times."],
  }} /></div>;
}

/** A meeting, its transcript and optionally a copy of selected action items.
 * All writes stay on the Grid chosen when the dialog opened. Keep request ids
 * stable on retry so a failure in the final step cannot duplicate the room. */
export function MeetingSetup({ board, close }: { board: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState("");
  const [section, setSection] = useState("Meetings");
  const [agenda, setAgenda] = useState("");
  const [imported, setImported] = useState<MeetingBrief>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<MeetingBrief>();
  const [request] = useState(() => ({ id: crypto.randomUUID(), start: new Date().toISOString() }));
  const grid = useGrids().find(g => g.id === board)?.name ?? board;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const preview = draft ?? imported;
  async function submit() {
    if (busy || activeBoard()?.boardId !== board) return;
    const brief = preview ?? { section:section.trim(), title:title.trim(), agenda:agenda.trim() };
    if (!brief.title || !brief.section) return setError("Enter a topic and section.");
    const { event, checks, source } = brief;
    const base = "/api/boards/" + encodeURIComponent(board);
    const post = <T,>(path: string, json: object) => api<T>(base + path, {method:"POST", json});
    const tool = (name: string, input: object) => post<{result:{id:string}}>("/tools/" + name,
      {...input, request_id: request.id + "-" + name});
    setBusy(true);
    setError("");
    setDraft(brief);
    try {
      const { result: place } = await tool("add_section", { name:brief.section });
      const { result: room } = await tool("schedule_meeting", {
        section:place.id, name:brief.title, agenda:brief.agenda,
        starts_at:event?.start ?? request.start,
        duration_minutes:event ? (Date.parse(event.end)-Date.parse(event.start))/60000 : 30,
        attendees:event?.guests.map(g=>g.email) ?? [],
      });
      if (event) {
        const path = "/meetings/" + encodeURIComponent(room.id);
        await post(path + "/receipt", {request_id:request.id, event});
        window.dispatchEvent(new CustomEvent("meeting-receipt", {detail:base + path}));
      }
      if (checks) await tool("add_checklist", {
        section:place.id, name:"Open items · " + brief.title, from:{label:source},
        items:checks.map(text=>({kind:"check",title:text,source:{label:source}})),
      });
      close();
      if (activeBoard()?.boardId === board) requestSnap({kind:"object", id:room.id});
    } catch (e) {
      setError((e as Error).message + " Retry here to finish the same meeting.");
      setBusy(false);
    }
  }
  return <dialog className="meeting-setup" ref={dialog} aria-labelledby="setup-heading"
    onCancel={e=>{e.preventDefault(); if (!busy) close();}} onKeyDown={e=>e.stopPropagation()}>
    <form onSubmit={e=>{e.preventDefault();void submit();}}>
      <header><MeetingGlyph name="calendar" /><h2 id="setup-heading">Set up a meeting</h2></header>
      {preview ? <Details grid={grid} brief={preview} /> : <>
        <label>Topic<input className="f-input" name="topic" value={title} maxLength={120} autoFocus
          placeholder="What are we discussing?" onChange={e=>setTitle(e.target.value)} /></label>
        <label>Section in {grid}<input className="f-input" name="section" value={section} maxLength={120}
          onChange={e=>setSection(e.target.value)} /></label>
        <label>Agenda<textarea className="f-input" rows={2} value={agenda} maxLength={500}
          placeholder="What should we decide?" onChange={e=>setAgenda(e.target.value)} /></label>
        <p>Open to this Grid. The meeting starts now with a transcript beside it. You can schedule a different time or change access from the meeting menu.</p>
        <details><summary>Import an invitation or checklist</summary>
          <p>Paste a Foundation meeting brief in JSON to preview a linked Calendar event or copy open items from another Grid.</p>
          <textarea className="f-input" aria-label="Meeting brief" maxLength={24000} rows={2}
            placeholder='{"title":"Design review","section":"Studio"}' onChange={e=>{
              const value=e.target.value.trim();
              setError("");
              if (!value) return;
              try { setImported(parseMeetingBrief(value)); }
              catch (err) { setError(err instanceof SyntaxError ? "Paste a complete meeting brief." : (err as Error).message); }
            }} />
        </details>
      </>}
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" className="f-pill" disabled={busy} onClick={close}>Cancel</button>
        <button type="submit" className="f-pill is-accent" disabled={busy || (!preview && (!title.trim() || !section.trim() || !!error))}>
          {busy ? "Adding…" : draft ? "Retry" : preview?.event ? "Link meeting" : "Add meeting"}</button>
      </footer>
    </form>
  </dialog>;
}
