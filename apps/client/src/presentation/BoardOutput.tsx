import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { inDesktopApp } from "../backend/native";
import { api, openSocket, SERVER } from "../lib/api";
import { BoardPaper } from "./BoardPaper";
import { outputId } from "./output";
import { runOutput, type Frame } from "./outputSession";
import type { DisplayMode } from "./streamStatus";

// A native window's title is independent of document.title. On a terminal
// failure close that window too, so Control cannot offer it as a live grid.
function closeNativeOutput() {
  if (!inDesktopApp()) return;
  void import("@tauri-apps/api/window").then(({ getCurrentWindow }) => {
    const win = getCurrentWindow();
    if (win.label.startsWith("board-output-")) return win.close();
  }).catch(() => {});
}

/** No shell, login page or fallback to the last open grid. */
export function BoardOutput() {
  const [frame, setFrame] = useState<Frame>("opening");
  // Keep the operator's view when a transport retry replaces the document.
  // Neither the old document nor any media URL survives that boundary.
  const [mode, setMode] = useState<DisplayMode>("width");
  useEffect(() => {
    document.title = "Foundation";
    const id = outputId(window.location.search);
    if (!id || window.top !== window.self) {
      setFrame("ended");
      closeNativeOutput();
      return;
    }
    const fresh = () => ({ cache: "no-store" as const, signal: AbortSignal.timeout(8000) });
    const board = encodeURIComponent(id);
    return runOutput(id, SERVER, {
      user: async () => (await api<{ user: { id: string } | null }>("/api/me", fresh())).user?.id,
      epoch: async () => (await api<{ epoch: string }>(`/api/boards/${board}/epoch`, fresh())).epoch,
      // No epoch parameter. syncAccess grants read-only transport even to editors.
      socket: () => openSocket(`/sync/${board}`),
    }, (next) => {
      if (typeof next === "object") {
        document.title = "Foundation output · " + id;
        setFrame(next);
      } else {
        document.title = "Foundation";
        flushSync(() => setFrame(next));
        if (next === "ended") closeNativeOutput();
      }
    });
  }, []);
  return (
    <main className="board-output">
      {typeof frame === "object" ? <BoardPaper doc={frame.doc} boardId={frame.boardId} mode={mode} onMode={setMode} /> :
        <span role="status">{frame === "opening" ? "Opening grid…" : frame === "reconnecting" ? "Reconnecting to this grid…" : "Output closed. Open the grid again from Foundation."}</span>}
    </main>
  );
}
