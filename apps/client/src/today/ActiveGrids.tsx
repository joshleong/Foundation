import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { plainPress } from "../lib/goPlace";
import { placeHref } from "./noticesLogic";

/** One aggregate per readable Grid. Devices are joined seats, including two on one account. */
type ActiveGrid = { board: string; name: string; portal: string; huddles: number; devices: number; agents: number };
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

export function ActiveGridsPanel({ grids, onOpen }: { grids: Snapshot; onOpen?(board: string, portal: string): void }) {
  return (
    <section className="today-group today-active" aria-label="Active Grids">
      <h2 className="f-eyebrow">
        Active Grids
        {Array.isArray(grids) && grids.length > 0 && <span className="today-count">{grids.length}</span>}
      </h2>
      {grids === "loading" ? <p className="today-empty">Looking for live Huddles…</p>
        : grids === "unavailable" ? <p className="today-empty" role="status">Couldn’t check live Huddles. Trying again shortly.</p>
        : !grids.length ? <p className="today-empty">No live Huddles right now.</p>
        : grids.map(({ board, name, portal, huddles, devices, agents }) => (
          <a
            key={board}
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
        ))}
    </section>
  );
}
