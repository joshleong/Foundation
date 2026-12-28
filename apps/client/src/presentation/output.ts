/**
 * A display is a reader of one board. It has its own document, no IndexedDB
 * or editor store, and sends exactly one message, the empty state vector.
 * Losing this connection destroys its copy, even if a new one will be opened.
 */
import * as Y from "yjs";
import * as sync from "y-protocols/sync";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";

export function outputId(query: string): string | null {
  const params = new URLSearchParams(query);
  const ids = params.getAll("board");
  return params.getAll("output").length === 1 && params.get("output") === "1"
    && ids.length === 1 && /^[\w:-]{1,128}$/.test(ids[0]) ? ids[0] : null;
}

const SYNC = 0;

export function receiveBoard(socket: WebSocket, show: (doc: Y.Doc) => void, stop: (retry: boolean) => void) {
  const doc = new Y.Doc();
  let ready = false;
  let closed = false;
  function release() {
    if (closed) return;
    closed = true;
    socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
    socket.close();
    doc.destroy();
  }
  function end(retry: boolean) {
    if (closed) return;
    release();
    stop(retry);
  }
  socket.binaryType = "arraybuffer";
  socket.onerror = () => end(true);
  // Abnormal transport loss or server restart. Refusals, role changes and
  // board resets are deliberate closes and must never reopen the display.
  socket.onclose = (e) => end(e.code === 1006 || e.code === 1012);
  socket.onopen = () => {
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, SYNC);
    sync.writeSyncStep1(enc, doc);
    try { socket.send(encoding.toUint8Array(enc)); } catch { end(true); }
  };
  socket.onmessage = (event) => {
    try {
      const data = decoding.createDecoder(new Uint8Array(event.data));
      if (decoding.readVarUint(data) !== SYNC) return;
      const kind = decoding.readVarUint(data);
      // Never reply to the server's step 1. No client changes are published.
      if (kind !== sync.messageYjsSyncStep2 && kind !== sync.messageYjsUpdate) return;
      Y.applyUpdate(doc, decoding.readVarUint8Array(data));
      if (kind === sync.messageYjsSyncStep2) ready = true;
      if (ready) show(doc);
    } catch {
      end(false);
    }
  };
  return release;
}
