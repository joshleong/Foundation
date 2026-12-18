import { BoxIcon } from "./VoiceRegion";

/** The two grid starters open a local preview. Drawing always requires a separate gesture. */
export function VoiceStart({ preview, draw, disabled }: {
  preview(words: string): void;
  draw?: () => void;
  disabled: boolean;
}) {
  return <div className="voice-start" role="group" aria-label="Try a preview">
    <button type="button" className="voice-example" disabled={disabled} onClick={() => preview("Fit the grid")}>
      <svg viewBox="0 0 52 40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3 12V5h8m30 0h8v7M3 28v7h8m30 0h8v-7"/>
        <g className="voice-map" stroke="var(--color-dim)">
          <rect x="10" y="11" width="13" height="18" rx="2" fill="var(--color-panel)" />
          <rect x="27" y="11" width="15" height="7" rx="2" fill="currentColor" stroke="currentColor" />
          <rect x="27" y="22" width="15" height="7" rx="2" />
        </g>
      </svg>
      <strong>Fit the grid</strong>
    </button>
    <button type="button" className="voice-example" disabled={disabled} onClick={() => preview("What can you tell me about the selection and the visible grid?")}>
      <svg viewBox="0 0 52 40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <g transform="rotate(-5 20 24)" stroke="var(--color-dim)">
          <rect x="5" y="11" width="29" height="23" rx="3" fill="var(--color-panel)" />
          <path d="M10 17h7m-7 6h17m-17 5h9" />
        </g>
        <g className="voice-bubble"><path fill="var(--color-pulse)" d="M23 4h21q4 0 4 4v10q0 4-4 4h-9l-6 6v-6h-6q-4 0-4-4V8q0-4 4-4Z"/>
          <path d="M26 13h.5m6.5 0h.5m6.5 0h.5" stroke="var(--color-on-fill)" strokeWidth="3" />
        </g>
      </svg>
      <strong>Ask about this grid</strong>
    </button>
    {draw && <DrawButton onClick={draw} disabled={disabled} compact />}
  </div>;
}

export function DrawButton({ onClick, disabled, compact, again }: {
  onClick(): void; disabled: boolean; compact?: boolean; again?: boolean;
}) {
  const title = again ? "Redraw area" : "Draw on desktop";
  return <button type="button" className="voice-pick" aria-label={title} aria-description="Drag inside one app. Esc cancels." disabled={disabled} onClick={onClick}>
    <BoxIcon /><span><strong>{title}</strong>{!compact && <small>Drag inside one app. Esc cancels.</small>}</span>
  </button>;
}

/** A question goes to a single reader. An action goes to the selected decision model. */
export function PictureTask({ asking, change, disabled }: {
  asking: boolean; change(asking: boolean): void; disabled: boolean;
}) {
  return <div className="voice-task" role="group" aria-label="Use this picture">
    <button type="button" aria-pressed={!asking} disabled={disabled} onClick={() => change(false)}>
      <svg viewBox="0 0 20 20" aria-hidden><path d="m5 4 12 5-5 2-2 5Z" /><path d="M2 9H1m9-7 1-1M3 2 2 1" /></svg>
      Preview action
    </button>
    <button type="button" aria-pressed={asking} disabled={disabled} onClick={() => change(true)}>
      <svg viewBox="0 0 20 20" aria-hidden><path d="M4 3h12q2 0 2 2v7q0 2-2 2H9l-4 4v-4H4q-2 0-2-2V5q0-2 2-2Z" /><path d="M6 8.5h.1M10 8.5h.1M14 8.5h.1" /></svg>
      Ask about picture
    </button>
  </div>;
}
