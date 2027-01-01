/**
 * The first row of the tray's window: its name, the way into the whole of Foundation, and its two ways out. The arrow
 * puts the window away and Foundation stays in the tray; the cross closes it for good, tray and all (2026-12-31, Josh:
 * "a dismissal arrow, the close button should actually exit out of it").
 */
import { AwayGlyph } from "./glyphs";
import { SureButton } from "./LiveTake";
import { CloseGlyph, ExpandGlyph } from "../shell/glyphs";

export interface ClipboardHeadProps {
  /** into the whole of Foundation; not where it is carried on a drive, as its clipboard alone */
  onOpen?: () => void;
  onAway: () => void;
  /** close it for good; answers with what to ask first, if more would go with it */
  onQuit: (sure: boolean) => Promise<string | null>;
  /** a double press on the row docks the window again */
  onDock: () => void;
}

export function ClipboardHead({ onOpen, onAway, onQuit, onDock }: ClipboardHeadProps) {
  return (
    <header className="cw-head" data-tauri-drag-region onMouseDown={(e) => e.detail === 2 && !(e.target as HTMLElement).closest("button") && onDock()}>
      <img src="/foundation.svg" alt="" />
      <b>Clipboard</b>
      {onOpen && (
        <button type="button" className="cb-round" onClick={onOpen} aria-label="Open Foundation" data-tip="Open Foundation">
          <ExpandGlyph />
        </button>
      )}
      <button type="button" className="cb-round" onClick={onAway} aria-label="Put the clipboard away" data-tip="Put away, and keep it in the tray" data-kbd="Esc">
        <AwayGlyph />
      </button>
      <SureButton label="Quit Foundation" sure={() => onQuit(false)} glyph={<CloseGlyph />} onSure={() => void onQuit(true)} />
    </header>
  );
}
