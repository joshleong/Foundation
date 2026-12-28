/**
 * A grid in a window of its own, to share in a casting app or a call (docs/screens.md, "A window to stream").
 * The other way to a display, a paired screen, needs that display to open Foundation; this one needs only a window
 * someone can share. Both are chosen in the same place, the grid's menu, and both are listed under Screens.
 */
import { FLOWFORM } from "../backend/line";
import { inDesktopApp } from "../backend/native";
import { openContextMenu, type MenuItem } from "../components/ContextMenu";
import { isPageKind, isSystemGrid, type BoardRow } from "../lib/grids";
import { askForScreen } from "../screens/ask";
import { CloseGlyph } from "../shell/glyphs";
import { toast } from "../state/ui";
import { commandOutput, outputFor, useOutput, type Output } from "./streamStatus";

/** the fixed window: never the shell, and nothing in its address but the grid's name */
export async function openOutput(row: Pick<BoardRow, "id" | "name">) {
  const url = new URL("/", location.origin);
  url.searchParams.set("output", "1");
  url.searchParams.set("board", row.id);
  url.hash = "/board";
  if (!inDesktopApp()) {
    const tab = window.open(url.href, "_blank");
    if (!tab) return toast("Your browser blocked the new tab. Allow it for Foundation, then try again.", "warn");
    tab.opener = null;
    return;
  }
  const failed = () => toast(`Couldn't open a window for ${row.name}. Try again from its menu.`, "bad");
  try {
    const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
    // Size once, before creation. Never resize synchronously from WebView2's navigation callback.
    const width = Math.max(1920 / window.devicePixelRatio, Math.min(1920, screen.width, screen.height * 16 / 9));
    const win = new WebviewWindow("board-output-" + row.id, {
      url: url.href, title: "Foundation output · " + row.name, width, height: width * 9 / 16,
      center: true, focus: true, decorations: false, shadow: false, resizable: false, maximizable: false,
    });
    await win.once("tauri://error", failed);
  } catch {
    failed();
  }
}

export const canStream = (b: Pick<BoardRow, "id" | "kind">) => !FLOWFORM && !isPageKind(b.kind) && !isSystemGrid(b.id) && typeof BroadcastChannel !== "undefined";

const viewItems = (output: Output): MenuItem[] => [
  { icon: "↔", label: "Fill the width", hint: "Scroll in the window for the rows below", action: () => commandOutput(output, "width") },
  { icon: "⊞", label: "Fit the whole grid", hint: "Every section at once", action: () => commandOutput(output, "fit") },
  { icon: "▶", label: "Play its media", hint: "Photos and muted clips, one at a time", action: () => commandOutput(output, "media") },
];

/** the grid's menu: the two ways to put it on a display, or the window that is already open for it */
export function displayItems(row: BoardRow, viewer: boolean, output = outputFor(row.id)): MenuItem[] {
  if (!canStream(row)) return [];
  const screens: MenuItem[] = viewer ? [] : [{ icon: "▭", label: "On a screen in the room…", hint: "A paired display, live", action: () => askForScreen(row.id) }];
  if (!output) return [
    { heading: "Show it on a display" },
    ...screens,
    { icon: "▣", label: "In a window to stream…", hint: "Share it in Vibe One, Control or a call", action: () => void openOutput(row) },
  ];
  return [
    { heading: "Its window to stream" },
    ...(output.reconnecting ? [] : [
      output.live
        ? { icon: "○", label: "Clear the streaming mark", hint: "The cast ended; the window stays open", action: () => commandOutput(output, "unmark") }
        : { icon: "●", label: "Mark as streaming", hint: "Once you see it on the display", action: () => commandOutput(output, "mark") },
      ...viewItems(output),
    ]),
    { icon: "■", label: "Close the window", hint: "End the cast in your sharing app too", action: () => commandOutput(output, "stop") },
    ...(screens.length ? [{ divider: true as const }, ...screens] : []),
  ];
}

const word = (o: Pick<Output, "live" | "reconnecting">) => (o.reconnecting ? "Reconnecting" : o.live ? "Streaming" : "Ready");

export function StreamMark({ live, reconnecting }: Pick<Output, "live" | "reconnecting">) {
  return <span className={`grid-stream-mark${live ? " is-live" : ""}`} data-tip={live ? "Streaming, as you marked it" : "Its window is open. Share it, then mark it as streaming"}>{word({ live, reconnecting })}</span>;
}

/** beside a grid's name, only while it has a window open */
export function GridStreamMark({ id }: { id: string }) {
  const output = useOutput(id);
  return output ? <StreamMark live={output.live} reconnecting={output.reconnecting} /> : null;
}

/** an open window among the room's screens (screens/ScreensPane.tsx) */
export function StreamRow({ name, output }: { name: string; output: Output }) {
  return (
    <div role="listitem" className={`scr-row${output.reconnecting ? "" : " is-online"}`} data-stream-row={output.boardId}>
      <span className="scr-glyph">
        <WindowGlyph />
      </span>
      <span className="scr-words">
        <b>{name}</b>
        <span>
          <i className="scr-dot" aria-hidden />
          {output.reconnecting ? "Reconnecting" : output.live ? "Streaming, as you marked it" : "Ready to share"}
        </span>
      </span>
      <span className="scr-acts">
        {!output.reconnecting && (
          <>
            <button type="button" className="cb-act" aria-haspopup="menu" onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              openContextMenu(r.left, r.bottom + 4, viewItems(output), { kind: "Window", name, el: e.currentTarget });
            }}>
              View
            </button>
            <button type="button" className={`cb-act${output.live ? "" : " is-main"}`} onClick={() => commandOutput(output, output.live ? "unmark" : "mark")} data-tip={output.live ? "The cast ended; the window stays open" : "Once you see it on the display: Foundation can't"}>
              {output.live ? "Clear mark" : "Mark streaming"}
            </button>
          </>
        )}
        <button type="button" className="cb-x" aria-label={`Close the window of ${name}`} data-tip="Close the window" onClick={() => commandOutput(output, "stop")}>
          <CloseGlyph size={12} />
        </button>
      </span>
    </div>
  );
}

const WindowGlyph = () => (
  <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round">
    <rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1.4" />
    <path d="M1.8 5.8h12.4M4 4.3h.01M6 4.3h.01" />
  </svg>
);
