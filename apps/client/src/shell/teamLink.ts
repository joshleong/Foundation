import { FLOWFORM } from "../backend/line";

/** Rust validates the one supported destination. Treat native events as
 * wake-ups only, never as URLs or navigation instructions from another page.
 * The app owns waiting for sign-in before opening Company meetings. */
export function listenTeamLink(handler: () => void): () => void {
  if (FLOWFORM || typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return () => {};

  let active = true;
  let unlisten: (() => void) | undefined;
  void (async () => {
    const [{ listen }, { invoke }] = await Promise.all([
      import("@tauri-apps/api/event"),
      import("@tauri-apps/api/core"),
    ]);
    if (!active) return;
    const check = async () => {
      if (!active) return;
      const requested = await invoke<boolean>("take_team_link").catch(() => false);
      if (active && requested === true) handler();
    };
    // Subscribe first. A second launch during setup can wake the listener or
    // be picked up by the initial check. Rust consumes the same flag either way.
    unlisten = await listen("foundation-team-link", check, { target: "main" });
    if (active) await check();
    else unlisten();
  })().catch(() => { /* A shell without desktop links can still open normally. */ });
  return () => {
    active = false;
    unlisten?.();
  };
}
