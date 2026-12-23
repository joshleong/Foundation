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

/** Two notes above a grid, or a cursor meeting the centre of a bounded target. */
function SetupArt({ decisions }: { decisions?: boolean }) {
  return (
    <svg className="setup-art" aria-hidden="true" viewBox="0 0 88 64" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {decisions ? (
        <>
          <rect x="6" y="12" width="68" height="44" rx="6" fill="var(--color-carrier)" stroke="none" />
          <rect x="6" y="8" width="68" height="44" rx="6" fill="var(--color-raise)" />
          <path d="M6 19h68m-60-5.5h.2m5 0h.2m5 0h.2" />
          <path d="M14 27h9m-9 7h6m-6 7h9" stroke="var(--color-dim)" />
          <g stroke="var(--color-pulse)">
            <rect x="30" y="24" width="36" height="22" rx="2" fill="var(--color-pulse-dim)" strokeDasharray="3 4" />
            <path d="M30 30v-6h6m24 22h6v-6" />
            <circle cx="48" cy="35" r="5" className="setup-aim" />
          </g>
          <g className="setup-tip">
            <path d="m56 44 23 7-10 4-5 8z" fill="var(--color-room-shade)" opacity=".22" stroke="none" />
            <path d="m56 41 23 7-10 4-5 9z" stroke="var(--color-raise)" strokeWidth="3" fill="var(--color-pulse)" />
          </g>
        </>
      ) : (
        <>
          <g transform="rotate(-7 36 36)">
            <rect x="7" y="20" width="54" height="36" rx="5" fill="var(--color-carrier)" stroke="none" />
            <rect x="7" y="17" width="54" height="36" rx="5" fill="var(--color-abyss)" stroke="var(--color-dim)" />
            <path d="M7 28h54M20 17v36M14 22.5h.2m12 0h9" stroke="var(--color-dim)" />
          </g>
          <g className="setup-reply">
            <rect x="35" y="11" width="46" height="26" rx="7" fill="var(--color-room-shade)" opacity=".16" stroke="none" />
            <path d="M42 7h32a7 7 0 0 1 7 7v12a7 7 0 0 1-7 7h-5v8l-10-8H42a7 7 0 0 1-7-7V14a7 7 0 0 1 7-7Z" fill="var(--color-agent)" stroke="var(--color-agent)" />
            <path d="M45 17h26m-26 6h17" stroke="var(--color-on-fill)" strokeWidth="2.5" />
          </g>
          <g className="setup-question">
            <path d="M23 31h25a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H35l-9 7v-7h-3a5 5 0 0 1-5-5V36a5 5 0 0 1 5-5Z" fill="var(--color-raise)" />
            <path d="M28 41h.3m7 0h.3m7 0h.3" strokeWidth="3.5" />
          </g>
        </>
      )}
    </svg>
  );
}

export function SetupArrow() {
  return (
    <svg aria-hidden="true" className="setup-arrow" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 7h10m-4-4 4 4-4 4" />
    </svg>
  );
}

export function SetupHeading({ decisions, children }: { decisions?: boolean; children: ReactNode }) {
  return (
    <header className="setup-heading">
      <SetupArt decisions={decisions} />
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
                {access && (access[id] ? <span className="f-dot is-ok" /> : (
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="10.75" cy="5.25" r="3.75" />
                    <path d="M8 8 2 14m1-1 2 2m0-4 1.5 1.5" />
                  </svg>
                ))}
                {!access ? "Checking…" : !access[id] ? "Set up" : id === "openai" && access.openaiOverride ? "Dedicated key" : source}
              </span>
              <SetupArrow />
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
