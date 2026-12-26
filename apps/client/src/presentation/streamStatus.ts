/**
 * One heartbeat per dedicated output, local to this browser profile, server and account.
 * A browser doesn't tell a page when another site starts or stops capturing it. Only the
 * operator can mark an output as streaming. Ending the output also ends that mark.
 */
import { useSyncExternalStore } from "react";
import { inDesktopApp } from "../backend/native";
import { FLOWFORM } from "../backend/line";

export type Output = { id: string; boardId: string; live: boolean; reconnecting?: boolean };
export type DisplayMode = "width" | "fit" | "media";
type Command = { type: "stop" | "mark" | "unmark" | DisplayMode; id: string };
type Status = Output & { type: "status" | "ended" };
const channelName = (userId: string, server: string) => JSON.stringify(["foundation-output-v1", server, userId]);
const subs = new Set<() => void>();
const subscribe = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn); }; };
const sessions = new Map<string, Output>();
let all: Output[] = [];
const changed = () => {
  all = [...sessions.values()];
  subs.forEach((fn) => fn());
};
const deadlines = new Map<string, number>();
let operator: BroadcastChannel | null = null;

function read(output: Status) {
  if (!output || typeof output.id !== "string" || typeof output.boardId !== "string" || typeof output.live !== "boolean") return;
  const last = sessions.get(output.id);
  if (output.type === "ended") {
    deadlines.delete(output.id);
    if (sessions.delete(output.id)) changed();
    return;
  }
  if (output.type !== "status" || (last && last.boardId !== output.boardId)) return;
  // Background tabs may be limited to one timer wakeup per minute.
  deadlines.set(output.id, Date.now() + 75000);
  if (last?.live === output.live && last.reconnecting === output.reconnecting) return;
  sessions.set(output.id, output);
  changed();
}

/** Lives on the signed-in shell so folding the pane or switching grids cannot end a feed. */
export function watchOutputs(userId: string, server: string) {
  if (FLOWFORM || typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(channelName(userId, server));
  operator = channel;
  channel.onmessage = (e) => read(e.data);
  channel.postMessage({ type: "list" });
  const timer = window.setInterval(() => {
    for (const [id, deadline] of deadlines) {
      if (Date.now() > deadline) {
        deadlines.delete(id);
        if (sessions.delete(id)) changed();
      }
    }
  }, 5000);
  return () => {
    window.clearInterval(timer);
    channel.close();
    operator = null;
    sessions.clear();
    deadlines.clear();
    changed();
  };
}

export function outputFor(boardId: string) {
  let ready: Output | undefined;
  for (const row of sessions.values()) if (row.boardId === boardId) {
    if (row.live) return row;
    ready = row;
  }
  return ready;
}

export function useOutput(boardId: string) {
  const snapshot = () => outputFor(boardId);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** every output open from this browser, for the Clipboard's Screens */
export const useOutputs = () => useSyncExternalStore(subscribe, () => all, () => all);

export function commandOutput(output: Output, type: Command["type"]) {
  operator?.postMessage({ type, id: output.id } satisfies Command);
}

interface Viewer {
  boardId: string;
  userId: string;
  server: string;
  onStop?: () => void;
  onStreaming?: (live: boolean) => void;
}

type CaptureConfig = { handle: string; permittedOrigins: string[]; exposeOrigin: boolean };
function captureLabel(active: boolean) {
  // No grid names, IDs, URLs or credentials go into the capture handle.
  const media = globalThis.navigator?.mediaDevices as MediaDevices & { setCaptureHandleConfig?(config: CaptureConfig): void };
  try {
    media?.setCaptureHandleConfig?.({
      handle: active ? "foundation-output" : "",
      permittedOrigins: active ? ["http://127.0.0.1:7717"] : [],
      exposeOrigin: false,
    });
  } catch { /* not supported outside a top-level Chrome tab */ }
}

export function registerOutput({ boardId, userId, server, onStop, onStreaming }: Viewer) {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(channelName(userId, server));
  const id = crypto.randomUUID();
  let live = false, closed = false, reconnecting = false;
  const send = (type: Status["type"]) => channel.postMessage({ type, boardId, id, live, reconnecting } satisfies Status);
  const notify = () => send("status");
  const timer = window.setInterval(notify, 2500);
  captureLabel(true);
  function end() {
    if (closed) return;
    closed = true;
    captureLabel(false);
    window.clearInterval(timer);
    window.removeEventListener("pagehide", end);
    send("ended");
    channel.close();
  }
  channel.onmessage = (e) => {
    if (e.data?.type === "list") return notify();
    if (e.data?.id !== id) return;
    if (e.data.type === "stop") {
      end();
      onStop?.();
      // Native output windows also close on terminal failures in BoardOutput.
      if (!inDesktopApp()) window.close();
    } else if (!reconnecting && ["width","fit","media"].includes(e.data.type)) {
      window.dispatchEvent(new CustomEvent("foundation-output-view", { detail: e.data.type }));
    } else if (!reconnecting && (e.data.type === "mark" || e.data.type === "unmark")) {
      live = e.data.type === "mark";
      onStreaming?.(live);
      notify();
    }
  };
  window.addEventListener("pagehide", end);
  notify();
  // Keep the operator's Stop command reachable while waiting for a new copy.
  return Object.assign(end, {
    setReconnecting(value: boolean) {
      if (closed || reconnecting === value) return;
      reconnecting = value;
      if (live) onStreaming?.(false);
      live = false;
      captureLabel(!value);
      notify();
    },
  });
}
