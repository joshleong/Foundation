/** The sign-in page with nothing behind it: the server's few answers, and the desktop app's two commands, are stood in. */
import type { Page } from "@playwright/test";

export const PROFILES = [
  ["Default", "Ada", "ada.lovelace@example.com", 90],
  ["Profile 1", "Guest", "", 99],
  ["Profile 2", "Ada at work", "ada@example.co", 80],
  ["Profile 4", "Workshop", "workshop@example.co", 70],
  ["Profile 5", "Lab", "lab@example.org", 60],
  ["Profile 6", "Club", "club@example.net", 50],
].map(([dir, name, email, active]) => ({ browser: "chrome", browserName: "Chrome", dir, name, email, active }));

export const CODE = "HM7Q-4KXT";
export const LINK = "https://accounts.example.com/o/oauth2/v2/auth?state=made-up";

export async function stage(page: Page, opts: { desktop?: boolean; night?: boolean; devLogin?: boolean; fail?: string } = {}) {
  await page.addInitScript(({ desktop, night, profiles, fail }) => {
    localStorage.setItem("foundation-night", night ? "1" : "0");
    if (!desktop) return;
    const calls: unknown[] = [];
    Object.assign(window, {
      __calls: calls,
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
        transformCallback: () => 0,
        invoke: async (cmd: string, args: unknown) => {
          if (cmd === "browser_profiles") return profiles;
          if (cmd === "open_in_profile" || cmd.startsWith("plugin:opener")) {
            calls.push([cmd, args]);
            if (fail) throw fail;
          }
          return null;
        },
      },
    });
  }, { desktop: !!opts.desktop, night: !!opts.night, profiles: PROFILES, fail: opts.fail ?? "" });
  const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
  const polls = { answer: { status: "pending" } as unknown };
  await page.route(/\/api\//, (r) => r.fulfill(json({ error: "signed out" }, 401)));
  await page.route(/\/auth\//, (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === "/auth/config") return r.fulfill(json({ google: false, devLogin: !!opts.devLogin, flowform: { url: "https://server.example.com" } }));
    if (path === "/auth/flowform/begin") return r.fulfill(json({ url: LINK, poll: "made-up", code: CODE, expiresIn: 300 }));
    if (path === "/auth/flowform/poll") return r.fulfill(json(polls.answer));
    return r.fulfill(json({ error: "not here" }, 404));
  });
  return polls;
}
