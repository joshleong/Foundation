/**
 * The tray's window (clipboard.html): Foundation folded down to its clipboard, down the whole right
 * side of the screen.
 *
 * It opens from the tray's icon, and after a capture. It holds the same board as the top bar's
 * tool, and the way into the whole of Foundation. Put away, it goes on recording: the strip over
 * the desktop holds Stop.
 */
import "@foundation/ui/tokens.css";
import "../shell/shell.css";
import "./capture.css";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { initNight } from "@foundation/ui";
import { SendAsks } from "../send/SendAsk";
import { ClipBoard, useCaptureShell } from "./ClipBoard";
import { RecorderHost } from "./RecorderHost";
import { openFoundation, showClipboardWindow, vaultDoor } from "./shell";
import { CloseGlyph, ExpandGlyph } from "../shell/glyphs";
import { Tip } from "../shell/Tip";

initNight();

function ClipboardWindow() {
  const carried = !!useCaptureShell()?.carried;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !(e.target as HTMLElement).closest("textarea, input") && void showClipboardWindow(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="cw">
      <ClipBoard
        area={false}
        vault={vaultDoor}
        head={
          <header className="cw-head" data-tauri-drag-region>
            <img src="/foundation.svg" alt="" />
            <b>Clipboard</b>
            {!carried && (
              <button type="button" className="cb-round" onClick={() => void openFoundation()} aria-label="Open Foundation" data-tip="Open Foundation">
                <ExpandGlyph />
              </button>
            )}
            <button type="button" className="cb-round" onClick={() => void showClipboardWindow(false)} aria-label="Close" data-tip="Close (Esc)">
              <CloseGlyph />
            </button>
          </header>
        }
      />
      <RecorderHost />
      {/* another device asking to send this one something, answered here too (send/SendAsk.tsx) */}
      <SendAsks />
      <Tip />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ClipboardWindow />
  </StrictMode>,
);
