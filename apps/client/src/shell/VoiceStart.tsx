import { AreaArt, CouncilArt, FitArt } from "./VoiceArt";

/** The two grid starters open a local preview. Drawing always requires a separate gesture. */
export function VoiceStart({ preview, draw, disabled }: {
  preview(words: string): void;
  draw?: () => void;
  disabled: boolean;
}) {
  return <div className="voice-start" role="group" aria-label="Try a preview">
    <button type="button" className="voice-example" disabled={disabled} onClick={() => preview("Fit the grid")}>
      <FitArt />
      <strong>Fit the grid</strong>
    </button>
    <button type="button" className="voice-example" disabled={disabled} onClick={() => preview("What can you tell me about the selection and the visible grid?")}>
      <CouncilArt />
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
    <AreaArt /><span><strong>{title}</strong>{!compact && <small>Drag inside one app. Esc cancels.</small>}</span>
  </button>;
}

/** A question goes to a single reader. An action goes to the selected decision model. */
export function PictureTask({ asking, change, disabled }: {
  asking: boolean; change(asking: boolean): void; disabled: boolean;
}) {
  return <div className="voice-task" data-asking={asking} role="group" aria-label="Use this picture">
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
