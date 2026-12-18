/**
 * Does Google sign-in go through the system browser with a code on both screens and a press ("This is me"), the
 * window polling with a secret only it holds (lib/api.ts flowformBegin / flowformPoll)?
 *
 * It must whenever the page cannot use the server's cookie: the desktop app, and any page on another site than the
 * server (the bearer transport). A plain link to the server's Google start signs the BROWSER in, with a cookie on
 * the server's own site; the app, somewhere else, never receives a session and waits for good.
 *
 * A server says it has that flow in one of two ways: Foundation's own server by `flowform` (apps/server), the
 * shared server by `app: true` (apps/chatserver auth.rs, which answers the same two routes). The login screen read
 * only the first, so the desktop app could not finish a Google sign-in on the shared server.
 */
export function codeSignIn(apart: boolean, cfg: { flowform?: unknown; app?: boolean } | null | undefined): boolean {
  return apart && Boolean(cfg?.flowform || cfg?.app === true);
}
