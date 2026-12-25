/** The pure part of what reaches a person elsewhere (chat/reach.ts keeps it, chat/ReachSetting.tsx draws it). */

import type { ReachQuiet } from "@foundation/protocol";

/**
 * Can this browser be woken while Foundation is closed: yes · install: an iPhone or iPad tells only what is on its
 * Home Screen · blocked: its person said no · no: it has no push service, or isn't on a secure address
 */
export type PushHere = "yes" | "install" | "blocked" | "no";

const isApplePhone = (agent: string, touch: number) => /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touch > 1);

export function pushHere(b: { secure: boolean; worker: boolean; push: boolean; permission: string; agent: string; touch: number; installed: boolean }): PushHere {
  if (!b.secure) return "no";
  if (isApplePhone(b.agent, b.touch) && !b.installed) return "install";
  if (!b.worker || !b.push || b.permission === "unsupported") return "no";
  return b.permission === "denied" ? "blocked" : "yes";
}

/** what this device calls itself in its person's list */
export function deviceLabel(agent: string, touch = 0): string {
  const on = /iPad/.test(agent) || (/Macintosh/.test(agent) && touch > 1) ? "iPad" : /iPhone/.test(agent) ? "iPhone" : /Android/.test(agent) ? "Android" : /Windows/.test(agent) ? "Windows" : /Macintosh/.test(agent) ? "Mac" : /Linux/.test(agent) ? "Linux" : "this device";
  const what = /Edg\//.test(agent) ? "Edge" : /Firefox\/|FxiOS/.test(agent) ? "Firefox" : /Chrome\/|CriOS/.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : "Browser";
  return `${what} on ${on}`;
}

export function hereDetail(can: PushHere, on: boolean): string {
  if (on) return "On. This device tells you even while Foundation is closed. Signing out here turns it off.";
  if (can === "install") return "On an iPhone or iPad, put Foundation on your Home Screen first: press Share, then Add to Home Screen. Open it from there and turn this on.";
  if (can === "blocked") return "Notifications are blocked for Foundation in this device's settings. Allow them there, then turn this on.";
  if (can === "no") return "This window can't be told while it's closed. Open Foundation in your phone's or your computer's browser, at its https address, and turn this on there.";
  return "Off. Turned on, this device tells you about mentions, direct messages and huddles even while Foundation is closed.";
}

const two = (n: number) => String(n).padStart(2, "0");
/** minutes of the day as a time field has them, and back */
export const timeOf = (minutes: number) => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
export function minutesOf(time: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(time);
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export const NIGHT = { from: 22 * 60, to: 7 * 60 };
/** quiet hours on this device's own clock */
export const quietHere = (from: number, to: number, at = new Date()): ReachQuiet => ({ from, to, offset: -at.getTimezoneOffset() });

/** when each pause ends */
export function pauseUntil(how: "hour" | "evening" | "tomorrow", at = new Date()): number {
  if (how === "hour") return at.getTime() + 3600_000;
  const d = new Date(at);
  if (how === "evening" && at.getHours() < 18) return d.setHours(18, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  return d.setHours(9, 0, 0, 0);
}
