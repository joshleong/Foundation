import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SessionReplay } from "./ReplayView";
import "./meeting.css";

export function MeetingReplay({ session, sample = false, review = false, fromTimeline }: {
  session: string; sample?: boolean; review?: boolean; fromTimeline?: () => number | null;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open) return;
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, [open]);
  return <>
    <button type="button" className="f-pill" disabled={sample} onClick={() => {
      setStart(fromTimeline?.() ?? null);
      setOpen(true);
    }} data-meeting-replay={session}>{review ? "Play review" : "Replay meeting"}</button>
    {open && createPortal(
      <dialog ref={dialog} aria-label="Meeting replay" className="meeting-replay f-paper wheel-own"
        onClose={() => setOpen(false)} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <header>
          <strong>Meeting replay</strong>
          <button type="button" className="f-pill" onClick={() => dialog.current?.close()}>Close</button>
        </header>
        <SessionReplay sessionId={session} readOnly autoPlay={review} startAt={start} />
      </dialog>, document.body)}
  </>;
}
