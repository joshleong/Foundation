/**
 * The capture clipboard's line to the desktop shell (src-tauri/src/capture.rs).
 *
 * Everything here asks whether the shell has the command before it uses it, by asking
 * `capture_shell` once: a browser tab, the Beta shell and an older Foundation all answer "no", and
 * the clipboard then works with what a page can do by itself (the system's own screen picker, a
 * download, the browser's drag). Nothing is gated on "in the desktop app".
 */
import type { ClipKind, FrameInfo } from "./clip";

export interface ShellInfo {
  /** the shell grabs the screen itself and lays the stage over it */
  native: boolean;
  /** Win+Shift+S is Foundation's */
  hotkey: boolean;
  screenshots: string;
}

const inShell = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function invoke<T>(cmd: string, args?: Record<string, unknown> | Uint8Array, headers?: Record<string, string>): Promise<T> {
  const core = await import("@tauri-apps/api/core");
  return core.invoke<T>(cmd, args, headers ? { headers } : undefined);
}

let asked: Promise<ShellInfo | null> | null = null;

/** what this shell can do for captures; null in a page with no such shell */
export function captureShell(fresh = false): Promise<ShellInfo | null> {
  if (!inShell) return Promise.resolve(null);
  if (!asked || fresh) asked = invoke<ShellInfo>("capture_shell").catch(() => null);
  return asked;
}

/** grab the screen under the pointer and open the stage on it */
export const startCapture = (kind: ClipKind) => invoke<void>("capture_start", { kind });
export const captureInfo = () => invoke<FrameInfo | null>("capture_info");
/** the grabbed screen, a BMP */
export const captureFrame = async () => new Blob([await invoke<ArrayBuffer>("capture_frame")], { type: "image/bmp" });
export const captureReady = () => invoke<void>("capture_ready");
export const capturePill = () => invoke<void>("capture_pill");
export const captureEnd = (showClipboard: boolean) => invoke<void>("capture_end", { showClipboard });
export const setHotkey = (on: boolean) => invoke<void>("capture_set_hotkey", { on });
export const showClipboardWindow = (show: boolean) => invoke<void>("clipboard_window", { show });
export const openFoundation = () => invoke<void>("open_foundation");

/** write a capture into the Screenshots folder; answers with where it is */
export async function saveToScreenshots(name: string, blob: Blob): Promise<string> {
  return invoke<string>("clip_save", new Uint8Array(await blob.arrayBuffer()), { "x-clip-part": "file", "x-clip-name": name });
}

/** keep a clip's voice note, notes or small picture where a drag can pick it up */
export async function saveClipPart(id: string, part: "voice" | "notes" | "thumb", blob: Blob): Promise<string> {
  return invoke<string>("clip_save", new Uint8Array(await blob.arrayBuffer()), { "x-clip-part": part, "x-clip-id": id });
}

/** the system's own drag of a clip's files out of this window; true if it was dropped somewhere */
export const dragClipOut = (id: string, name: string) => invoke<boolean>("clip_drag", { id, name });
export const forgetClipFiles = (id: string) => invoke<void>("clip_forget", { id });

/** listen for something the shell says to this window; the returned function stops listening */
export async function onShell<T>(event: string, fn: (payload: T) => void): Promise<() => void> {
  if (!inShell) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen<T>(event, (e) => fn(e.payload));
}
