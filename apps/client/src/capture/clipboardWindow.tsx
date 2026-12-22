/**
 * The tray's small window (clipboard.html): Foundation folded down to its visual clipboard.
 *
 * It opens from the tray's icon, in the corner above the taskbar, and after a capture. It holds
 * the same board as the top bar's tool, and the way into the whole of Foundation. It puts itself
 * away when another window is pressed, unless a clip is being dragged out of it.
 */
import "@foundation/ui/tokens.css";
import "../shell/shell.css";
import "./capture.css";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { initNight } from "@foundation/ui";
import { ClipBoard } from "./ClipBoard";
import { openFoundation, showClipboardWindow } from "./shell";
import { CloseGlyph, ExpandGlyph } from "../shell/glyphs";
import { Tip } from "../shell/Tip";

initNight();

function ClipboardWindow() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !(e.target as HTMLElement).closest("textarea, input") && void showClipboardWindow(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="cw">
      <header className="cw-head" data-tauri-drag-region>
        <img src="/foundation.svg" alt="" />
        <b>Clipboard</b>
        <button type="button" className="top-btn" onClick={() => void openFoundation()} aria-label="Open Foundation" data-tip="Open Foundation">
          <ExpandGlyph />
        </button>
        <button type="button" className="top-btn" onClick={() => void showClipboardWindow(false)} aria-label="Close" data-tip="Close (Esc)">
          <CloseGlyph />
        </button>
      </header>
      <ClipBoard />
      <Tip />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ClipboardWindow />
  </StrictMode>,
);
