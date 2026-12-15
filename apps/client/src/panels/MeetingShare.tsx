import { useState } from "react";
import { IconLink } from "../chat/Icons";
import { chatApi, CHAT_REMOTE, CHAT_SERVER } from "../chat/server";
import { api } from "../lib/api";
import { activeBoard } from "../sync/board";
import { toast } from "../state/ui";

export const meetingAddress = (board: string, portal: string) =>
  "/api/boards/" + encodeURIComponent(board) + "/meetings/" + encodeURIComponent(portal);

type Link = { link: string; shareable: boolean; linked?: boolean; receipt?: { location: string }; draft?: { private?: boolean } | null };

/** A linked calendar event already has a destination. Copying never creates another room. */
export function CopyMeetingLink({ link, sample }: { link: string; sample?: boolean }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast("Shared meeting link copied.");
    } catch {
      toast("Select the meeting address to copy it.", "bad");
    }
  }
  return <button type="button" className="f-pill" aria-label="Copy shared meeting link" data-tip="Copy link"
    disabled={sample} onClick={() => void copy()}><IconLink /></button>;
}

export function MeetingShare({ portal, onChange }: { portal: string; onChange?: () => void }) {
  const [busy, setBusy] = useState(false);
  async function copy() {
    const board = activeBoard()?.boardId;
    if (busy || !board) return;
    setBusy(true);
    try {
      const path = meetingAddress(board, portal);
      let data = await api<Link>(path);
      if (data.linked) {
        if (!data.receipt) throw new Error("Ask the organizer for the shared meeting link.");
        await navigator.clipboard.writeText(data.receipt.location);
        toast("Shared meeting link copied.");
        return;
      }
      if (data.draft?.private && !data.shareable)
        throw new Error("To share a private meeting, open this Grid on a shared Foundation server.");
      if (!data.shareable && CHAT_REMOTE) {
        const me = await chatApi<{ id: string }>("/api/meet").catch(() => {
          throw new Error("Sign in to a ChatForm server that supports meeting links, then try again.");
        });
        data = await api<Link>(path + "/link", { method: "POST", json: {
          origin: CHAT_SERVER, host: me.id, request_id: crypto.randomUUID(),
        } });
        window.dispatchEvent(new CustomEvent("meeting-link", { detail: path }));
        onChange?.();
      }
      await navigator.clipboard.writeText(data.link);
      toast(new URL(data.link).pathname.startsWith("/meet/") ? "Link copied. Start the call to admit guests from ChatForm." :
        data.draft?.private ? "Link copied. Only invited Grid members can join." :
        data.shareable ? "Link copied. It opens the meeting in its Grid section." : "Local link copied. It opens on this computer only.");
    } catch (e) {
      toast((e as Error).message || "Couldn’t copy the meeting link.");
    } finally { setBusy(false); }
  }
  return <button type="button" className="f-pill meeting-share" disabled={busy} onClick={copy}><IconLink />{busy ? "Copying…" : "Copy link"}</button>;
}
