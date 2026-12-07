/**
 * The Beta line's half of the client's one door (lib/api.ts), for a build made with
 * `VITE_BACKEND=flowform` (line.ts). The server is **flowform-server**, and every call goes through
 * the backend seam (index.ts): a route that maps (session, the grid list, sign-in, sign-out) is
 * answered by flowform-server from Rust; any other answers "To be implemented"
 * (`NotImplementedError`, status 501), which the UI draws grayed out. Nothing here talks to a server
 * itself: the page holds no session (it's in Rust and the OS keychain) and flowform-server sends no
 * CORS headers.
 *
 * `SERVER` is the flowform-server this device uses (the server switch, targets.ts). `serverUrl` and
 * `wsUrl` keep Foundation's paths on the page's own origin, where guard.ts answers them
 * "To be implemented" instead of letting them leave.
 *
 * lib/api.ts keeps the names its ~90 callers use and hands each to this module on the Beta line.
 */

import type { AgentEvent, UserInfo } from "@foundation/protocol";
import * as backend from "./index";
import { ApiError, NotImplementedError } from "./errors";
import { BUILT_SERVER as BUILT_FLOWFORM, chooseServer as chooseFlowformServer, currentServer } from "./targets";

/** the server this build was made for */
export const BUILT_SERVER = BUILT_FLOWFORM;

export const SERVER = currentServer();

/** point this device at another flowform-server; the page reloads */
export function chooseServer(url: string) {
  chooseFlowformServer(url || BUILT_SERVER);
}

/** a path of Foundation's own server, on the page's own origin (the guard answers it "To be implemented") */
export function serverUrl(path: string) {
  return path;
}

export function wsUrl(path: string) {
  return window.location.origin.replace(/^http/, "ws") + path;
}

/** no Foundation socket opens: the board's, a huddle's, a machine's are "To be implemented" */
export async function openSocket(path: string, _query = ""): Promise<WebSocket> {
  throw new NotImplementedError(path);
}

/** where the server is, as a person would say it */
export const SERVER_NAME = SERVER.replace(/^https?:\/\//, "");

/** fetch through the seam's guard (a Foundation path answers 501); status 0 when nothing answers */
export async function reach(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, `Can't reach ${SERVER_NAME}.`);
  }
}

/** a Foundation route, through the backend seam (index.ts) */
export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  return backend.request<T>(path, { method: init.method, json: init.json, signal: init.signal });
}

export const authConfig = () => backend.authConfig();
/** desktop sign-in: a loopback sign-in through flowform-server in the system browser; the page polls Rust */
export const flowformBegin = () => backend.signInBegin();
export const flowformPoll = (poll: string) => backend.signInPoll(poll);
/**
 * email sign-in, on a local flowform-server with dev sign-in on: the loopback sign-in naming the
 * account (`login_hint`). `name` is the server's to say (the account's own), so it isn't sent.
 */
export async function devLogin(email: string, _name: string) {
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  const user = await backend.signInAs(email, (url) => openUrl(url));
  return { user };
}
/** invitations are Foundation's own server's (network.ts): to be implemented on flowform-server */
export async function inviteSignIn(_body: { code: string } | { email: string; short: string }): Promise<{ user: UserInfo }> {
  throw new NotImplementedError("/auth/invite");
}

/** uploads are Foundation's own server's (`/api/files`): to be implemented on flowform-server (its presigned media flow) */
export function uploadFile<T>(_file: File, _board: string, _onProgress?: (f: number) => void): Promise<T> {
  return Promise.reject(new NotImplementedError("/api/files"));
}

/** agent runs are Foundation's own server's (`/api/agent`): to be implemented on flowform-server */
export function streamAgent(_body: unknown, _onEvent: (e: AgentEvent) => void, _signal: AbortSignal): Promise<void> {
  return Promise.reject(new NotImplementedError("/api/agent"));
}

/** Follow a run that's already going: to be implemented with agent runs */
export function followRun(id: string, _onEvent: (e: AgentEvent) => void, _signal: AbortSignal): Promise<void> {
  return Promise.reject(new NotImplementedError(`/api/agent/runs/${id}/events`));
}

/** a file of Foundation's own server's (`/files/…`): to be implemented (flowform-server's media proxy, M2); a 501 answer */
export function fetchFile(path: string, init: RequestInit = {}) {
  if (path.startsWith("/")) return Promise.resolve(new Response(JSON.stringify({ error: "To be implemented", notImplemented: true }), { status: 501, headers: { "content-type": "application/json" } }));
  return fetch(path, init);
}

/** server-sent events from Foundation's own server (`/api/events`, …): to be implemented; nothing is followed */
export function eventStream(_path: string, _onData: (data: string) => void): () => void {
  return () => {};
}
