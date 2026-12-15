/**
 * Which tailnet computers can be opened yet (2026-12-06, Josh: "see if we can connect to remote desktop on all of my
 * machines, or at least prompt them to set it up when we get the chance"). The server knocks on each one's screen
 * port and reads the greeting (GET /api/tailnet/screens, server tailnet.ts checkScreens); this is what the client
 * makes of it: a word and a dot per state, and when to ask the person at this computer to set it up.
 */
export type ScreenState = "ready" | "off" | "rdp" | "offline" | "phone";
export interface ScreenCheck { state: ScreenState; note: string }
export interface ScreenChecks { available: boolean; note: string; self?: ScreenCheck; peers: Record<string, ScreenCheck> }

export const SCREEN_LABEL: Record<ScreenState, string> = {
  ready: "Ready",
  off: "Sharing off",
  rdp: "Needs VNC",
  offline: "Offline",
  phone: "Can't share",
};
export const SCREEN_DOT: Record<ScreenState, string> = { ready: "is-ok", off: "is-warn", rdp: "is-warn", offline: "", phone: "" };

/** loaded when asked, so the words and the timing above load anywhere (tests included) */
export const readScreens = async () => (await import("../lib/api")).api<ScreenChecks>("/api/tailnet/screens");

/**
 * This computer's own sharing (GET /api/tailnet/share, server screenshare.ts): on Windows, Foundation sets it up
 * on an admin's press (POST /api/tailnet/share/setup), and Windows asks that person again before anything changes.
 */
export type ShareState = "unsupported" | "no-tailnet" | "missing" | "stopped" | "exposed" | "blocked" | "ready";
export interface ShareSetup { state: "idle" | "fetching" | "asking" | "done" | "cancelled" | "failed"; detail?: string; password?: "set" | "missing"; at?: number }
export interface ScreenShare { state: ShareState; note: string; name?: string; setup: ShareSetup }

export const SHARE_LABEL: Record<ShareState, string> = {
  unsupported: "By hand",
  "no-tailnet": "No tailnet",
  missing: "Not installed",
  stopped: "Stopped",
  exposed: "Open too wide",
  blocked: "Firewall closed",
  ready: "Ready",
};
export const SHARE_DOT: Record<ShareState, string> = { unsupported: "", "no-tailnet": "is-warn", missing: "is-warn", stopped: "is-warn", exposed: "is-warn", blocked: "is-warn", ready: "is-ok" };
/** Windows is being asked, or the installer fetched: nothing else starts meanwhile */
export const shareBusy = (s?: ScreenShare) => s?.setup.state === "fetching" || s?.setup.state === "asking";

export const readShare = async () => (await import("../lib/api")).api<ScreenShare>("/api/tailnet/share");
export const setUpShare = async (step: "setup" | "password") =>
  (await import("../lib/api")).api<ScreenShare>("/api/tailnet/share/setup", { method: "POST", json: { request_id: crypto.randomUUID(), step } });

/** this computer could be opened, once its screen is shared */
export const needsSetup = (c?: ScreenCheck) => c?.state === "off" || c?.state === "rdp";

/** the tailnet doors answer only at the server's computer (network.ts) */
export const atServer = () => typeof window !== "undefined" && /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(window.location.hostname);

const SNOOZE_KEY = "foundation.remoteSetup.snoozedUntil";
/** "Not now" asks again in a week; set up, it never asks */
export function snoozed(now = Date.now()): boolean {
  try {
    return Number(localStorage.getItem(SNOOZE_KEY) ?? 0) > now;
  } catch {
    return false;
  }
}
export function snooze(days = 7, now = Date.now()) {
  try {
    localStorage.setItem(SNOOZE_KEY, String(now + days * 86_400_000));
  } catch {
    /* a browser without storage asks again next time */
  }
}
