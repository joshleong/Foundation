import { BoxIcon } from "./VoiceRegion";

/** The two grid starters open a local preview. Drawing always requires a separate gesture. */
export function VoiceStart({ preview, draw, disabled }: {
  preview(words: string): void;
  draw?: () => void;
  disabled: boolean;
}) {
  return <div className="voice-start" role="group" aria-label="Try a preview">
    <button type="button" className="voice-example" disabled={disabled} onClick={() => preview("Fit the grid")}>
      <svg viewBox="0 0 72 52" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M6 15V6h10m40 0h10v9M6 37v9h10m40 0h10v-9" />
        <g className="voice-map" stroke="var(--color-dim)" strokeWidth="1.6" fill="var(--color-abyss)">
          <path d="M15 16h42v26H15z" fill="var(--color-carrier-picked)" stroke="none"/>
          <rect x="14" y="12" width="16" height="27" rx="2.5" />
          <path d="M18 18h8m-8 5h5m-5 5h8" />
          <rect x="35" y="12" width="23" height="12" rx="2.5" fill="currentColor" stroke="currentColor" />
          <rect x="35" y="29" width="23" height="10" rx="2.5" />
        </g>
      </svg>
      <strong>Fit the grid</strong>
    </button>
    <button type="button" className="voice-example" disabled={disabled} onClick={() => preview("What can you tell me about the selection and the visible grid?")}>
      <svg viewBox="0 0 72 52" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <g transform="rotate(-8 27 30)" stroke="var(--color-dim)">
          <rect x="8" y="19" width="38" height="26" rx="4" fill="var(--color-carrier-picked)" stroke="none"/>
          <rect x="8" y="16" width="38" height="26" rx="4" fill="var(--color-abyss)" />
          <path d="M14 23h9m-9 6h23m-23 6h13" />
        </g>
        <g className="voice-bubble">
          <path fill="currentColor" d="M34 5h25q6 0 6 6v10q0 6-6 6H47l-9 8v-8h-4q-6 0-6-6V11q0-6 6-6Z"/>
          <path d="M38 16h.1m8 0h.1m8 0h.1" stroke="var(--color-on-fill)" strokeWidth="4" />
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
