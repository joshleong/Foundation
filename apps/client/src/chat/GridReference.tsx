import { useEffect, useRef, useState } from "react";
import type { ChatCardShare, ChatPlace } from "@foundation/protocol";
import { api, ApiError } from "../lib/api";
import { useConfirmedGrids } from "../lib/grids";
import { CHAT_SERVER } from "./server";
import { CardFace } from "./CardCopy";
import { IconToGrid } from "./PutOnGrid";

interface Props {
  place: ChatPlace;
  onOpen(place: ChatPlace): void;
  sample?: ChatCardShare;
}

type Preview = { place: ChatPlace; outline?: string[] };
type View = { state: "closed" | "loading" | "opening" } | { state: "failed"; why: string } | { state: "ready"; preview: Preview };

/** The current card stays with this reader. Sharing, forwarding and dragging still use only the original message. */
export function GridReference({ place, onOpen, sample }: Props) {
  const [view, setView] = useState<View>({ state: "closed" });
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const preview = view.state === "ready" ? view.preview : undefined;
  const shown = preview?.place ?? place;
  const focus = place.object ?? place.section;
  const grids = useConfirmedGrids();
  const grid = shown.boardName || grids?.find(g => g.id === shown.board)?.name;
  const linkOnly = !preview && shown.label === (focus ?? shown.board);
  const kind = !focus ? "Grid" : /^note_/.test(focus) ? "Note" : /^(table|tbl)_/.test(focus) ? "Table" : /^sec_/.test(focus) ? "Section" : "Item";
  const busy = view.state === "loading" || view.state === "opening";

  const read = async (open: boolean) => {
    if (busy) return;
    if (open && (preview || sample)) return onOpen(shown);
    if (sample) return setView({ state: "ready", preview: { place: { ...place, card: sample } } });
    const controller = new AbortController();
    pending.current = controller;
    setView({ state: open ? "opening" : "loading" });
    try {
      const query = new URLSearchParams({ board: place.board, ...(focus ? { focus } : {}) });
      const result = await api<Preview>(`/api/chat/grid-preview?${query}`, {
        cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]),
      });
      if (controller.signal.aborted) return;
      if (open) {
        setView({ state: "closed" });
        onOpen(result.place);
      } else setView({ state: "ready", preview: result });
    } catch (error) {
      if (controller.signal.aborted) return;
      const why = error instanceof ApiError && error.status === 404
        ? "This item is missing or you don’t have access to it."
        : "Couldn’t reach this grid. Try again in a moment.";
      setView({ state: "failed", why });
    }
  };
  return (
    <div className="chat-card-copy" data-card-copy={shown.card?.kind} data-grid-reference={focus ?? place.board} data-grid-preview-state={view.state} aria-busy={busy}>
      {shown.card ? (
        <CardFace card={shown.card} place={shown} fromGrid={!!preview} />
      ) : (
        <>
          <div className="chat-card-copy-eyebrow">
            {shown.section ? "Section" : focus ? "Grid link" : "Grid"}
            {focus && grid && <span className="chat-card-copy-where">{grid}</span>}
          </div>
          <div className="chat-card-copy-name">{linkOnly ? (!focus && grid ? grid : kind + " in Foundation") : shown.label}</div>
          {linkOnly && CHAT_SERVER && <span className="chat-grid-note">Looks on your Foundation server.</span>}
          {!!preview?.outline?.length && <div className="chat-grid-outline">{preview.outline.join(" · ")}</div>}
        </>
      )}
      <div className="chat-grid-actions">
        <button type="button" data-grid-preview aria-expanded={!!preview} aria-disabled={busy}
          onClick={() => preview ? setView({ state: "closed" }) : void read(false)}>
          {view.state === "loading" ? "Loading…" : preview ? (place.card ? "Show shared copy" : "Hide preview") : place.card ? "See latest" : "Preview here"}
        </button>
        <button type="button" data-card-copy-open aria-disabled={busy} onClick={() => void read(true)}>
          <IconToGrid />{view.state === "opening" ? "Opening…" : "Open in Foundation"}
        </button>
      </div>
      {view.state === "failed" && <span className="chat-grid-note" role="alert">{view.why}</span>}
      {preview && <span className="chat-grid-note" role="status">Only you see this preview.</span>}
    </div>
  );
}
