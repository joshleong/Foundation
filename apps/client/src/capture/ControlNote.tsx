/** what Control says, as it comes up at the bottom left over the taskbar (controlWindow.tsx has the window) */
import { spoken, type Run } from "./controlRun";
import { Asks } from "./ControlPane";
import { AgentGlyph, CloseGlyph } from "../shell/glyphs";
import "./control.css";

export function ControlNote({ run, onOpen, onStop, onAway }: { run: Run; onOpen: () => void; onStop: () => void; onAway: () => void }) {
  const words = spoken(run);
  if (!words) return null;
  return (
    <div className={`ct-up f-room is-${words.tone}`} role="status" key={`${run.id}.${words.key}`}>
      <div className="ct-row">
        <AgentGlyph />
        <h3>Control</h3>
        <button type="button" className="cb-x" aria-label="Dismiss" onClick={onAway}>
          <CloseGlyph size={12} />
        </button>
      </div>
      {run.asks ? <Asks run={run} /> : <p>{words.text}</p>}
      <div className="ct-row">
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
