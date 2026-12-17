import { useEffect, useState, type ReactNode } from "react";
import type { VoiceAccess, VoiceProvider } from "@foundation/protocol";
import { api } from "../lib/api";
import { useClaude } from "../lib/claudeAgents";
import { isPageKind, useGrids } from "../lib/grids";
import { goGrid, placeOf } from "../lib/place";
import { useVendors } from "../lib/vendorAgents";
import { activeBoard } from "../sync/board";
import { setUi, toast, useUi } from "../state/ui";
import { useActiveBoard } from "./Presence";
import { ProviderMark, type Provider } from "../characters/providers";

export function Connection({ title, provider, status, ready, children }: {
  title: string; provider: Provider; status: string; ready: boolean; children: ReactNode;
}) {
  return (
    <details className="setup-connection">
      <summary>
        <ProviderMark provider={provider} size={20} />
        <span className="setup-service">{title}</span>
        <span className="setup-source">{ready && <span className="f-dot is-ok" />}{status}</span>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="m3 5 4 4 4-4" />
        </svg>
      </summary>
      <div className="set-row-text">{children}</div>
    </details>
  );
}

/** The same grid, with a conversation above it or a point inside a selected area. */
export function SetupHeading({ decisions, children }: { decisions?: boolean; children: ReactNode }) {
  return (
    <header className="setup-heading">
      <svg aria-hidden="true" viewBox="0 0 80 56" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <g stroke="var(--color-dim)" transform="rotate(-4 34 29)">
          <rect x="5" y="12" width="60" height="42" rx="4" fill="var(--color-room-shade)" opacity=".14" stroke="none" />
          <rect x="4" y="8" width="60" height="42" rx="4" fill="var(--color-abyss)" />
          <path d="M5 14V12a3 3 0 0 1 3-3h52a3 3 0 0 1 3 3v3" stroke="var(--color-highlight)" opacity=".5" />
          <path d="M4 17h60M10 12.5h.5m4 0h.5m4 0h.5M22 17v33" />
          <path d="M10 24h6m-6 6h4m-4 6h7m-7 6h3" />
        </g>
        {decisions ? (
          <>
            <path d="M29 30h23m-23 6h14" transform="rotate(-4 34 29)" opacity=".5" />
            <g stroke="var(--color-pulse)" transform="rotate(-4 34 29)">
              <rect x="26" y="23" width="31" height="18" rx="1" fill="var(--color-pulse)" fillOpacity=".08" strokeDasharray="3 3" />
              <path d="M22 23h8m-4-4v8m27 14h8m-4-4v8" />
            </g>
            <path d="m48 36 21 6-9 4-4 9z" fill="var(--color-room-shade)" opacity=".25" stroke="none" />
            <path d="m48 33 21 6-9 4-4 9z" fill="var(--color-raise)" strokeWidth="2" />
          </>
        ) : (
          <>
            <path d="M28 31h21a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H37l-6 5v-5h-3a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3Z" fill="var(--color-raise)" />
            <path d="M31 37.5h.5m6 0h.5m6 0h.5" strokeWidth="2.5" />
            <rect x="38" y="7" width="36" height="21" rx="4" fill="var(--color-room-shade)" opacity=".2" stroke="none" />
            <path d="M42 4h28a4 4 0 0 1 4 4v13a4 4 0 0 1-4 4h-5v6l-8-6H42a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4Z" fill="var(--color-pulse)" stroke="var(--color-pulse)" />
            <path d="M46 12h20m-20 5h13" stroke="var(--color-on-fill)" />
          </>
        )}
      </svg>
      <div>
        <h2>{decisions ? "Decision APIs" : "Council agents"}</h2>
        <p className={decisions ? undefined : "add-lede"}>{children}</p>
      </div>
    </header>
  );
}

type Paid = Exclude<VoiceProvider, "local">;
const choices: { id: Paid; name: string; source: string }[] = [
  { id: "jev", name: "Jev", source: "TypeSafe key" },
  { id: "openai", name: "OpenAI Decisions", source: "Shared key" },
  { id: "claude", name: "Claude", source: "Anthropic key" },
];

export function DecisionChoices({ access, message, onPick }: {
  access?: VoiceAccess;
  message?: string;
  onPick: (provider: Paid) => void;
}) {
  return (
    <section className="setup-decisions" data-decision-apis>
      <SetupHeading decisions>Preview one action on the grid or in a window. You approve each step.</SetupHeading>
      {message ? <p className="add-note" role="status">{message}</p> : (
        <div className="setup-options">
          {choices.map(({ id, name, source }) => (
            <button key={id} type="button" data-decision-provider={id} data-add-jev={id === "jev" || undefined}
              onClick={() => onPick(id)} disabled={!access}>
              <span>{name}</span>
              <span className="setup-source">
                {access?.[id] && <span className="f-dot is-ok" />}
                {!access ? "Checking…" : !access[id] ? "Set up" : id === "openai" && access.openaiOverride ? "Dedicated key" : source}
              </span>
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 7h10m-4-4 4 4-4 4" />
              </svg>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** Decisions need a local administrator's own editable grid. The voice sheet owns all paid steps. */
export function DecisionSetup({ settings = false }: { settings?: boolean }) {
  const board = useActiveBoard();
  const grid = useGrids().find((g) => g.id === board?.boardId);
  const { presenting, voice } = useUi();
  const claude = useClaude().status?.api.configured;
  const openai = useVendors().list.find(v => v.vendor === "openai")?.configured;
  const [access, setAccess] = useState<VoiceAccess>();
  const [error, setError] = useState("");
  const id = board?.user.role === "admin" && grid && !isPageKind(grid.kind) && grid.role !== "viewer" && !presenting
    && (settings || placeOf(window.location.hash).kind === "grid") ? board.boardId : null;
  useEffect(() => {
    if (!id || voice) return;
    const ctrl = new AbortController();
    setError("");
    api<VoiceAccess>("/api/boards/" + encodeURIComponent(id) + "/voice", { signal: ctrl.signal })
      .then(value => { if (!ctrl.signal.aborted) setAccess(value); })
      .catch(e => { if (!ctrl.signal.aborted) setError(e.message); });
    return () => ctrl.abort();
  }, [id, !!voice, claude, openai]);

  if (board?.user.role !== "admin" || (!settings && !id)) return null;
  const choose = (provider: Paid) => {
    if (!id || activeBoard() !== board) return toast("Open an editable grid to choose a decision API.", "warn");
    if (settings) goGrid();
    setUi({ voice: { board: id, words: "", provider } });
  };
  return <DecisionChoices access={access} onPick={choose} message={id ? error : "Open a grid you can edit to set up decision APIs."} />;
}
