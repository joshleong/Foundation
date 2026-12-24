/**
 * The Insta360 Link's own person tracking, "Follow me" (2026-12-22). It lives in the camera, not in the standard
 * controls a page can reach, so only the desktop app on Windows can read or switch it
 * (src-tauri/src/camera_follow.rs). Anywhere else, and for any other camera, the answer is null and no switch is
 * drawn. Foundation Beta's shell has no such command.
 */

import { FLOWFORM } from "../backend/line";

export const isLink = (label: string) => /insta360 link/i.test(label);

const reachable = (label: string) => !FLOWFORM && typeof window !== "undefined" && "__TAURI_INTERNALS__" in window && isLink(label);

async function call<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

/** whether it follows whoever it sees now; null when that can't be read from here */
export async function followOf(label: string): Promise<boolean | null> {
  if (!reachable(label)) return null;
  return call<boolean>("camera_follow", { label }).catch(() => null);
}

/** switch it; resolves to what the camera then says */
export const setFollow = (label: string, on: boolean) => call<boolean>("set_camera_follow", { label, on });
