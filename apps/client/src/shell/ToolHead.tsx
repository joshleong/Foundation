/**
 * What every tool in the right-hand pane says on its own first row (2026-12-05, Josh: "doesn't need the extra row of
 * menu selectors, try to put the name into the next row down as well as the close or collapse button"): its mark and
 * its name at the row's start, and the press that folds the pane away at its end. Which tool shows is the top bar's
 * to choose (Tools.tsx, ToolButtons), right above it.
 */

import type { ReactNode } from "react";
import { setUi } from "../state/ui";

export function ToolName({ glyph, name }: { glyph: ReactNode; name: string }) {
  return (
    <span className="tool-name" data-tool-name>
      {glyph}
      <b>{name}</b>
    </span>
  );
}

/** fold the pane away: a panel with its right side going */
export function ToolClose({ className = "top-btn" }: { className?: string }) {
  return (
    <button type="button" className={`${className} tool-close`} onClick={() => setUi({ tool: null })} aria-label="Close tools pane" data-tip="Close this pane">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="2" y="3" width="12" height="10" rx="2" />
        <path d="M10.4 3v10" />
        <path d="M5.6 6.2 7.4 8l-1.8 1.8" />
      </svg>
    </button>
  );
}

/** a first row for a tool that has nothing else to put on one: its name, anything it adds, and the fold */
export function ToolHead({ glyph, name, children }: { glyph: ReactNode; name: string; children?: ReactNode }) {
  return (
    <div className="tool-head">
      <ToolName glyph={glyph} name={name} />
      <span className="tool-head-rest">{children}</span>
      <ToolClose />
    </div>
  );
}
