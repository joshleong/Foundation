import { FLOWFORM } from "../backend/line";
import { FORM_CHAT_SERVER } from "../chat/serverLogic";
import { api, ApiError, authHeaders, SERVER } from "../lib/api";
import { toast } from "../state/ui";

type HuddleLink = { board: string; portal: string };
const id = (value: unknown) => typeof value === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(value);

function huddleLink(value: unknown): value is HuddleLink {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 2) return false;
  const { board, portal } = value as Partial<HuddleLink>;
  return id(board) && id(portal);
}

// A link identifies a card, never a session. Check the current Foundation server
// (ChatForm can be pointed elsewhere) and the signed-in person's Grid access.
async function verify({ board, portal }: HuddleLink, signal: AbortSignal) {
  if (SERVER !== FORM_CHAT_SERVER.origin) {
    toast("Switch Foundation to " + new URL(FORM_CHAT_SERVER.origin).hostname + " and reopen this Huddle link.", "warn");
    return false;
  }
  const headers = authHeaders();
  const signIn = "Sign in to Foundation and reopen this Huddle link.";
  if (!headers.authorization) {
    toast(signIn, "warn");
    return false;
  }
  try {
    const result = await api<{ huddle: { id: string } }>(`/api/huddles/${portal}?board=${board}`, {
      headers, cache: "no-store", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    });
    if (signal.aborted) return false;
    if (headers.authorization !== authHeaders().authorization) toast("Your account changed. Reopen this Huddle link.", "warn");
    else if (result.huddle?.id === portal) return true;
    else toast("This Huddle is no longer available.", "warn");
  } catch (error) {
    if (!signal.aborted) {
      const status = error instanceof ApiError ? error.status : 0;
      toast(status === 401 ? signIn : status === 403 || status === 404
        ? "This Huddle is unavailable. Check your Grid access with the organizer."
        : "Couldn’t check this Huddle. Try opening the link again.", "warn");
    }
  }
  return false;
}

/** Mounted by the signed-in shell. Native events only wake the listener.
 * Rust keeps the validated destination until the page asks for it. */
export function listenTeamLink(handler: () => void, huddle: (board: string, portal: string) => void): () => void {
  if (FLOWFORM || typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return () => {};

  let active = true;
  let pending: AbortController | undefined;
  let unlisten: (() => void) | undefined;
  void (async () => {
    const [{ listen }, { invoke }] = await Promise.all([
      import("@tauri-apps/api/event"),
      import("@tauri-apps/api/core"),
    ]);
    if (!active) return;
    const check = async () => {
      if (!active) return;
      const requested = await invoke<unknown>("take_team_link").catch(() => false);
      if (!active || !requested) return;
      pending?.abort();
      if (requested === true) return handler();
      if (!huddleLink(requested)) return;
      const request = new AbortController();
      pending = request;
      if (await verify(requested, request.signal) && active && !request.signal.aborted) {
        huddle(requested.board, requested.portal);
      }
    };
    // Subscribe first. A second launch during setup can wake the listener or
    // be picked up by the initial check. Rust consumes the same request either way.
    unlisten = await listen("foundation-team-link", check, { target: "main" });
    if (active) await check();
    else unlisten();
  })().catch(() => { /* A shell without desktop links can still open normally. */ });
  return () => {
    active = false;
    pending?.abort();
    unlisten?.();
  };
}
