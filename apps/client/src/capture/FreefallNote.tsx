/** what Freefall says, as it comes up at the bottom left over the taskbar (freefallWindow.tsx has the window) */
import { spoken, type Run } from "./freefallRun";
import { AgentGlyph, CloseGlyph } from "../shell/glyphs";
import "./freefall.css";

export function FreefallNote({ run, onOpen, onStop, onAway }: { run: Run; onOpen: () => void; onStop: () => void; onAway: () => void }) {
  const words = spoken(run);
  if (!words) return null;
  return (
    <div className={`ff-up f-room is-${words.tone}`} role="status" key={`${run.id}.${words.count}`}>
      <div className="ff-row">
        <AgentGlyph />
        <h3>Freefall</h3>
        <button type="button" className="cb-x" aria-label="Dismiss" onClick={onAway}>
          <CloseGlyph size={12} />
        </button>
      </div>
      <p>{words.text}</p>
      <div className="ff-row">
        <button type="button" className="cb-act" onClick={onOpen}>
          Show steps
        </button>
        {run.state === "running" && (
          <button type="button" className="cb-act" onClick={onStop}>
            Stop
          </button>
        )}
      </div>
    </div>
  );
}
