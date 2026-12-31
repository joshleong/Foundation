/**
 * The tray's window (clipboard.html): Foundation folded down to its clipboard, down the whole right
 * side of the screen until a person carries it off or pulls it to a size of their own; a double press
 * on its bar puts it back. Where the system has dark glass to stand it on, the desktop shows through.
 *
 * It opens from the tray's icon, and after a capture. It holds the same board as the top bar's
 * tool, and the way into the whole of Foundation. Put away, it goes on recording: the strip over
 * the desktop holds Stop.
 */
import "@foundation/ui/tokens.css";
import "../shell/shell.css";
import "./capture.css";
import { StrictMode, useEffect, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { initNight } from "@foundation/ui";
import { SendAsks } from "../send/SendAsk";
import { ClipBoard, useCaptureShell } from "./ClipBoard";
import { RecorderHost } from "./RecorderHost";
import { getAreaAsk } from "./session";
import { clipboardRoom, openFoundation, showClipboardWindow, vaultDoor } from "./shell";
import { CloseGlyph, ExpandGlyph } from "../shell/glyphs";
import { Tip } from "../shell/Tip";

initNight();

function ClipboardWindow() {
  const shell = useCaptureShell();
  const carried = !!shell?.carried;
  const glass = !!shell?.glass;
  // the page's own ground goes only where the shell put glass behind it (src-tauri/src/clipboard.rs)
  useLayoutEffect(() => void document.documentElement.classList.toggle("is-glass", glass), [glass]);
  // a page loaded again in a window that was still grown for the last one
  useEffect(() => void clipboardRoom(null, false).catch(() => {}), []);
  useEffect(() => {
    // while an area is pulled Esc calls that off, and the window stays
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !getAreaAsk() && !(e.target as HTMLElement).closest("textarea, input") && void showClipboardWindow(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="cw">
      <ClipBoard
        // an older shell can't make the room to pull one in
        area={!!shell?.room}
        alone
        vault={vaultDoor}
        head={
          <header className="cw-head" data-tauri-drag-region onMouseDown={(e) => e.detail === 2 && !(e.target as HTMLElement).closest("button") && void showClipboardWindow(true, undefined, true)}>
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
