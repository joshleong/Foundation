/**
 * Which browser profile a sign-in opens in. The desktop app reads the list the browsers on this computer keep of
 * their own profiles (src-tauri/src/browsers.rs) and opens the page in the one a person presses; the list stays in
 * this window. A web page can't see profiles at all, so there the sign-in's link is copied to the other one instead
 * (Login.tsx).
 */
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { FLOWFORM } from "../backend/line";

export interface BrowserProfile {
  browser: string;
  browserName: string;
  dir: string;
  name: string;
  /** the account it is signed in to, or "" */
  email: string;
  /** when it was last used, in seconds */
  active: number;
}

const KEY = "foundation-sign-in-profile";
export const profileId = (p: Pick<BrowserProfile, "browser" | "dir">) => `${p.browser}/${p.dir}`;

export function lastProfile(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

/** the one last signed in with, then the ones with an account, the most recently used first */
export function orderProfiles(all: BrowserProfile[], last: string): BrowserProfile[] {
  const rank = (p: BrowserProfile) => (profileId(p) === last ? 2 : p.email ? 1 : 0);
  return [...all].sort((a, b) => rank(b) - rank(a) || b.active - a.active);
}

/** the profiles to choose between: none in a browser, on Beta, in an older app, or when there is no choice to make */
export async function browserProfiles(): Promise<BrowserProfile[]> {
  if (FLOWFORM || !("__TAURI_INTERNALS__" in window)) return [];
  const all = await invoke<BrowserProfile[]>("browser_profiles").catch(() => []);
  return all.length > 1 ? orderProfiles(all, lastProfile()) : [];
}

/** open a sign-in's page: in the profile that was pressed, or wherever this computer opens links */
export async function openSignIn(url: string, profile?: BrowserProfile): Promise<void> {
  if (!profile) return openUrl(url);
  await invoke("open_in_profile", { browser: profile.browser, dir: profile.dir, url });
  try {
    localStorage.setItem(KEY, profileId(profile));
  } catch {
    /* private mode: it just isn't first next time */
  }
}
