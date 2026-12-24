import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { plainPress } from "../lib/goPlace";
import { placeHref } from "./noticesLogic";

/** A single explicit save from the featured Huddle. Its contents stay in the timeline. */
type Review = { id: string; at: number; savedAt: number; replies: number; cards: number };
type Replay = (board: string, portal: string, review: Review) => void;

/** One aggregate per readable Grid. Devices are joined seats, including two on one account. */
export type ActiveGrid = {
  board: string; name: string; portal: string; huddles: number; devices: number; agents: number;
  /** who is in the Huddle it opens at, where the server says (the full server; the shared one gives counts) */
  people?: string[];
  review?: Review; previousReview?: Review;
  restore?: { id: string; pending: boolean };
};
type Snapshot = ActiveGrid[] | "loading" | "unavailable";

export function useActiveGrids(enabled: boolean) {
  const [grids, setGrids] = useState<Snapshot>("loading");
  useEffect(() => {
    if (!enabled) return;
    let request: AbortController | undefined;
    let timer: number | undefined;
    const refresh = async () => {
      clearTimeout(timer);
      request?.abort();
      if (document.hidden) {
        setGrids("loading");
        return;
      }
      const current = new AbortController();
      request = current;
      try {
        const result = await api<{ grids: ActiveGrid[] }>("/api/grids/active", {
          signal: AbortSignal.any([current.signal, AbortSignal.timeout(10_000)]),
          cache: "no-store",
        });
        if (!current.signal.aborted) setGrids(Array.isArray(result.grids) ? result.grids : "unavailable");
      } catch {
        // Don't leave a stale meeting advertised when the server or a membership changes.
        if (!current.signal.aborted) setGrids("unavailable");
      } finally {
        if (!current.signal.aborted) timer = window.setTimeout(refresh, 15_000);
      }
    };
    void refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      clearTimeout(timer);
      request?.abort();
    };
  }, [enabled]);
  return grids;
}

const count = (n: number, noun: string) => n === 1 ? "1 " + noun : n + " " + noun + "s";

function ReviewButton({ grid, replay }: { grid: ActiveGrid; replay?: Replay }) {
  const review = grid.review ?? grid.previousReview;
  if (!review) return null;
  const earlier = !grid.review;
  const { replies, cards, savedAt } = review;
  const when = new Date(savedAt);
  if (!Number.isFinite(when.getTime()) || !Number.isFinite(review.at) || !review.id) return null;
  const today = when.toDateString() === new Date().toDateString();
  const label = today ? when.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : when.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const work = [replies === 1 ? "1 reply" : replies > 1 && replies + " replies", cards > 0 && count(cards, "card")].filter(Boolean).join(" · ");
  const action = earlier ? "Replay earlier call" : "Replay";
  const description = (earlier ? action : "Replay the latest exchange") + " in " + grid.name + " on the timeline";
  return <button type="button" className="today-replay" disabled={!replay}
    aria-label={description + ". Saved " + when.toLocaleString() + (work ? ". " + work : "")}
    data-tip={(earlier ? "Earlier call · " : "") + "Last saved exchange · " + when.toLocaleString()}
    onClick={() => replay?.(grid.board, grid.portal, review)}>
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.25" />
      <path d="M6.5 5.25 11 8l-4.5 2.75z" fill="currentColor" />
    </svg>
    <span className="today-replay-work"><strong>{action}</strong> <span>{work || "Saved notes"}</span></span>
    <time dateTime={when.toISOString()}>{label}</time>
  </button>;
}

type Restore = (board: string, portal: string, id: string) => Promise<void>;

export const restoreReview: Restore = async (board, portal, id) => {
  const result = await api<{ pending: boolean }>("/api/grids/" + encodeURIComponent(board) + "/restore-review", {
    method: "POST", json: { portal, request_id: id }, signal: AbortSignal.timeout(10_000),
  });
  if (!result.pending) throw new Error("The review changed.");
};

function RestoreCouncil({ board, portal, name, offer, restore }: {
  board: string; portal: string; name: string; offer: NonNullable<ActiveGrid["restore"]>; restore: Restore;
}) {
  const [phase, setPhase] = useState<"idle" | "confirm" | "sending" | "failed">("idle");
  const [accepted, setAccepted] = useState<typeof offer>();
  const button = useRef<HTMLButtonElement>(null);
  const pending = offer.pending || accepted === offer;
  const sending = phase === "sending";
  const open = !pending && phase !== "idle";
  function cancel() {
    setPhase("idle");
    button.current?.focus();
  }
  async function confirm() {
    if (sending || pending) return;
    setPhase("sending");
    try {
      await restore(board, portal, offer.id);
      // The next poll owns the status. A participant joining can cancel the request.
      setAccepted(offer);
      setPhase("idle");
    } catch {
      setPhase("failed");
    }
  }
  const action = pending ? "Waiting for host" : "Restore Council";
  return <div onKeyDown={event => {
    if (open && !sending && event.key === "Escape") {
      event.stopPropagation();
      cancel();
    }
  }}>
    <button ref={button} type="button" className="today-replay today-restore" disabled={pending || sending}
      aria-expanded={open} aria-label={action + " in " + name} onClick={() => open ? cancel() : setPhase("confirm")}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
        strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M2.25 7a5.8 5.8 0 1 1 1 4.5M2.25 3v4h4" />
      </svg>
      <span className="today-replay-work" role="status">
        <strong>{action}</strong>{pending && <span>Next connection</span>}
      </span>
    </button>
    {open && <div className="today-restore-confirm" role="group" aria-label={"Restore Council in " + name}>
      <p>The host will retry missing invitations within four minutes. If anyone joins first, the request is canceled.</p>
      {phase === "failed" && <p role="alert">Couldn’t confirm. Check the live list before trying again.</p>}
      <div>
        <button type="button" className="f-pill" disabled={sending} onClick={cancel}>Cancel</button>
        <button type="button" className="f-pill is-primary" disabled={sending} onClick={() => void confirm()}>
          {sending ? "Requesting…" : "Invite again"}
        </button>
      </div>
    </div>}
  </div>;
}

export function ActiveGridsPanel({ grids, onOpen, onReplay, onRestore }: {
  grids: Snapshot; onOpen?(board: string, portal: string): void; onReplay?: Replay; onRestore?: Restore;
}) {
  return (
    <section className="today-group today-active" aria-label="Active Grids">
      <h2 className="f-eyebrow">
        Active Grids
        {Array.isArray(grids) && grids.length > 0 && <span className="today-count">{grids.length}</span>}
      </h2>
      {grids === "loading" ? <p className="today-empty">Looking for live Huddles…</p>
        : grids === "unavailable" ? <p className="today-empty" role="status">Couldn’t check live Huddles. Trying again shortly.</p>
        : !grids.length ? <p className="today-empty">No live Huddles right now.</p>
        : grids.map(grid => {
          const { board, name, portal, huddles, devices, agents } = grid;
          return <div className="today-active-grid" key={board}>
            <a
              className="today-row"
              href={onOpen ? placeHref(board, portal) : undefined}
              onClick={(event) => {
                if (!onOpen || !plainPress(event)) return;
                event.preventDefault();
                onOpen(board, portal);
              }}
              data-tip={huddles > 1 ? "Open the busiest Huddle" : "Open Huddle"}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden>
                <rect x="1.5" y="3.5" width="9" height="9" rx="2" />
                <path d="m10.5 7 4-2.5v7l-4-2.5" />
              </svg>
              <span className="today-row-text">
                <span className="today-row-title" dir="auto">{name}</span>
                <span className="today-row-why">
                  {[agents && count(agents, "agent"), count(devices, "device"), count(huddles, "Huddle")].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="today-card-more" aria-hidden>›</span>
            </a>
            <ReviewButton grid={grid} replay={onReplay} />
            {grid.restore?.id && onRestore && <RestoreCouncil key={grid.restore.id} board={board} portal={portal}
              name={name} offer={grid.restore} restore={onRestore} />}
          </div>;
        })}
    </section>
  );
}
