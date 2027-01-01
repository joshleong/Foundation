/**
 * The capture clipboard's line to the desktop shell (src-tauri/src/capture.rs).
 *
 * Everything here asks whether the shell has the command before it uses it, by asking
 * `capture_shell` once: a browser tab, the Beta shell and an older Foundation all answer "no", and
 * the clipboard then works with what a page can do by itself (the system's own screen picker, a
 * download, the browser's drag). Nothing is gated on "in the desktop app".
 */
import { shellDoor, type VaultDoor } from "@foundation/vault";
import type { FrameInfo } from "./clip";
import type { ControlWho } from "./controlRun";

export interface ShellInfo {
  /** the shell grabs the screen itself and lays the stage over it */
  native: boolean;
  /** a clip leaves this window as files, by the system's own drag */
  drag?: boolean;
  /** this window stands on the system's dark glass: the page may let the desktop through */
  glass?: boolean;
  /** Win+Shift+S is Foundation's */
  hotkey: boolean;
  screenshots: string;
  /** the clipboard's own window grows for a picker or an area, and comes back (`clipboardRoom`) */
  room?: boolean;
  /** who can plan for Control here (control.ts); none where it isn't offered, or this window may not start it */
  control?: ControlWho[];
  /** the shell keeps a vault (docs/vault.md), in the clipboard's own window */
  vault?: boolean;
  /** Foundation is running from a drive, as its clipboard alone */
  carried?: boolean;
}

const inShell = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function invoke<T>(cmd: string, args?: Record<string, unknown> | Uint8Array, headers?: Record<string, string>): Promise<T> {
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
export const startCapture = () => invoke<void>("capture_start");
export const captureInfo = () => invoke<FrameInfo | null>("capture_info");
/** the grabbed screen, a BMP */
export const captureFrame = async () => new Blob([await invoke<ArrayBuffer>("capture_frame")], { type: "image/bmp" });
export const captureReady = () => invoke<void>("capture_ready");
/** while a recording runs: a strip over the desktop that says so and holds Stop, kept out of what is recorded */
export const captureStrip = async (show: boolean, /** put away, a strip leaves its recording running */ recording = show) => (inShell ? invoke<void>("capture_strip", { show, recording }) : undefined);
export const captureEnd = (showClipboard: boolean) => invoke<void>("capture_end", { showClipboard });
export const setHotkey = (on: boolean) => invoke<void>("capture_set_hotkey", { on });
/** `tab`: the one it opens on. `dock`: back down the screen's right side, as wide as it first was */
export const showClipboardWindow = (show: boolean, tab?: string, dock = false) => invoke<void>("clipboard_window", { show, tab: tab ?? null, dock });
/**
 * Close the clipboard for good: Foundation leaves the tray and ends. Where a window or a server of Foundation's would go
 * with it, nothing ends and the answer is what to ask; `sure` is the person's yes to that.
 */
export const quitClipboard = (sure: boolean) => invoke<string | null>("clipboard_quit", { sure });
/**
 * The clipboard's own window grows for what is about to be shown in it, and goes back to where it stood with null.
 * `unseen` keeps it out of recordings. In any other window, and in a page with no shell, it does nothing.
 */
export const clipboardRoom = async (need: "picker" | "area" | null, unseen: boolean) =>
  (await captureShell())?.room ? invoke<void>("clipboard_room", { need, unseen, still: matchMedia("(prefers-reduced-motion: reduce)").matches }) : undefined;
export const openFoundation = () => invoke<void>("open_foundation");

/** as much of a clip as goes over in one write; the shell takes no more than twice this */
const SLICE = 16 * 1024 * 1024;

/** a whole file, a slice at a time: an hour's recording is never in memory twice */
async function save(blob: Blob, headers: Record<string, string>): Promise<string> {
  let at = 0;
  let path = "";
  do {
    const end = Math.min(blob.size, at + SLICE);
    path = await invoke<string>("clip_save", new Uint8Array(await blob.slice(at, end).arrayBuffer()), { ...headers, "x-clip-at": String(at), "x-clip-more": end < blob.size ? "1" : "0" });
    at = end;
  } while (at < blob.size);
  return path;
}

/** write a capture into the Screenshots folder; answers with where it is */
export const saveToScreenshots = (name: string, blob: Blob) => save(blob, { "x-clip-part": "file", "x-clip-name": name });

/** keep a clip's voice note, notes or small picture where a drag can pick it up */
export const saveClipPart = (id: string, part: "voice" | "notes" | "thumb", blob: Blob) => save(blob, { "x-clip-part": part, "x-clip-id": id });

/** the system's own drag of a clip's files out of this window; true if it was dropped somewhere */
export const dragClipOut = (id: string, name: string, notes: boolean) => invoke<boolean>("clip_drag", { id, name, notes });
export const forgetClipFiles = (id: string) => invoke<void>("clip_forget", { id });

/** the vault, for the one window it is granted to (capabilities/vault.json) */
export const vaultDoor: VaultDoor | undefined = inShell
  ? shellDoor(invoke, (event, fn) => {
      let off = () => {};
      let gone = false;
      void onShell(event, fn).then((stop) => (gone ? stop() : (off = stop)));
      return () => {
        gone = true;
        off();
      };
    })
  : undefined;

/** listen for something the shell says to this window; the returned function stops listening */
export async function onShell<T>(event: string, fn: (payload: T) => void): Promise<() => void> {
  if (!inShell) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen<T>(event, (e) => fn(e.payload));
}
