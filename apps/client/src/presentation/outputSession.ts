import type * as Y from "yjs";
import { boardMaps } from "@foundation/protocol";
import { ApiError } from "../backend/errors";
import { receiveBoard } from "./output";
import { registerOutput } from "./streamStatus";

export type Frame = { doc: Y.Doc; boardId: string } | "opening" | "reconnecting" | "ended";
type Source = {
  user(): Promise<string | undefined>;
  epoch(): Promise<string>;
  socket(): Promise<WebSocket>;
};

const delays = [500, 1000, 2500, 5000, 10000];

/** One authorized output, with a fresh read-only document per connection.
 * A lost socket invalidates any permission check still in flight on it. */
export function runOutput(boardId: string, server: string, source: Source, display: (frame: Frame) => void) {
  let userId: string | undefined;
  let epoch: string | undefined;
  let output: ReturnType<typeof registerOutput>;
  let connectedOnce = false;
  let closed = false;
  let generation = 0;
  let retries = 0;
  let socket: (() => void) | undefined;
  let next: number | undefined;
  let deadline: number | undefined = window.setTimeout(stop, 25000);

  function disconnect() {
    generation++;
    window.clearTimeout(next);
    socket?.();
    socket = undefined;
  }
  function release() {
    if (closed) return;
    closed = true;
    disconnect();
    window.clearTimeout(deadline);
    window.removeEventListener("storage", storage);
    window.removeEventListener("pagehide", stop);
    output?.();
  }
  function stop() {
    if (closed) return;
    release();
    display("ended");
  }
  function storage(e: StorageEvent) {
    if (!e.key || e.key === "foundation-server" || e.key.startsWith("foundation-bearer:")) return stop();
    if (e.key === "foundation-me") {
      try {
        // A second editor can refresh the same account's cache.
        if (!e.newValue || !userId || JSON.parse(e.newValue).id !== userId) stop();
      } catch { stop(); }
    }
  }

  async function connect() {
    const attempt = generation;
    function lost(retry: boolean) {
      if (attempt !== generation) return;
      if (!retry || !connectedOnce || retries >= delays.length) return stop();
      disconnect();
      output?.setReconnecting(true);
      display("reconnecting");
      deadline ??= window.setTimeout(stop, 25000);
      next = window.setTimeout(connect, delays[retries++]);
    }
    function failed(e: unknown) {
      // A refusal or a malformed response must never authorize a retry.
      lost(e instanceof ApiError && e.status === 0);
    }
    async function authorized() {
      const id = await source.user();
      if (attempt !== generation) return false;
      if (typeof id !== "string" || !id || (userId && id !== userId)) return stop();
      userId = id;
      const value = await source.epoch();
      if (attempt !== generation) return false;
      if (typeof value !== "string" || !value || (epoch && value !== epoch)) return stop();
      epoch = value;
      return true;
    }
    async function renew() {
      try {
        if (!await authorized()) return;
        retries = 0;
        next = window.setTimeout(renew, 10000);
      } catch (e) { failed(e); }
    }
    try {
      if (!await authorized()) return;
      const ws = await source.socket();
      if (attempt !== generation) return ws.close();
      let joined = false;
      socket = receiveBoard(ws, (doc) => {
        if (attempt !== generation) return;
        if (!userId || boardMaps(doc).meta.get("epoch") !== epoch) return stop();
        if (!joined) {
          joined = connectedOnce = true;
          window.clearTimeout(deadline);
          deadline = undefined;
          output ??= registerOutput({ boardId, userId, server, onStop: stop });
          output?.setReconnecting(false);
          next = window.setTimeout(renew, 10000);
        }
        display({ doc, boardId });
      }, lost);
    } catch (e) { failed(e); }
  }

  window.addEventListener("storage", storage);
  window.addEventListener("pagehide", stop);
  void connect();
  return release;
}
