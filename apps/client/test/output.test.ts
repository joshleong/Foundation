import { test } from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import * as sync from "y-protocols/sync";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import { boardMaps } from "@foundation/protocol";
import { outputId, receiveBoard } from "../src/presentation/output";

test("an output names exactly one board", () => {
  assert.equal(outputId("?output=1&board=office-1"), "office-1");
  for (const query of ["?output=1", "?board=company", "?output=0&board=a", "?output=1&board=a&board=b",
    "?output=1&board=..", "?output=1&board=a%2Fb", "?output=1&output=1&board=a"]) {
    assert.equal(outputId(query), null);
  }
});

test("the output can distinguish broken transport from malformed data, a reset or lost access", () => {
  function reason(event: "error" | "invalid" | number) {
    const socket = { close() {} } as unknown as WebSocket;
    const reasons: boolean[] = [];
    receiveBoard(socket, () => assert.fail("no complete frame"), (retry) => reasons.push(retry));
    if (event === "error") socket.onerror!({} as Event);
    else if (event === "invalid") socket.onmessage!({ data: Uint8Array.of(0, 1).buffer } as MessageEvent);
    else socket.onclose!({ code: event } as CloseEvent);
    return reasons;
  }
  for (const transient of ["error", 1006, 1012] as const) assert.deepEqual(reason(transient), [true]);
  for (const terminal of ["invalid", 1000, 1008, 4001, 4002, 4426] as const) assert.deepEqual(reason(terminal), [false]);
});

test("live display receives edits but never returns edits, presence or its answer to a server vector", () => {
  const sent: Uint8Array[] = [];
  let stopped = false;
  const socket = { send: (v: Uint8Array) => sent.push(v), close() {} } as unknown as WebSocket;
  const source = new Y.Doc();
  const shown: unknown[] = [];
  const release = receiveBoard(socket, (doc) => {
    shown.push(boardMaps(doc).meta.get("phase"));
    boardMaps(doc).meta.set("local", 1);
  }, () => { stopped = true; });
  socket.onopen!({} as Event);
  const input = decoding.createDecoder(sent[0]);
  assert.equal(decoding.readVarUint(input), 0);
  assert.equal(decoding.readVarUint(input), sync.messageYjsSyncStep1);
  assert.equal(Y.decodeStateVector(decoding.readVarUint8Array(input)).size, 0);
  function send(write: (msg: encoding.Encoder) => void) {
    const msg = encoding.createEncoder();
    encoding.writeVarUint(msg, 0);
    write(msg);
    socket.onmessage!({ data: encoding.toUint8Array(msg).buffer } as MessageEvent);
  }
  send((msg) => sync.writeSyncStep1(msg, source));
  assert.deepEqual(shown, []);
  boardMaps(source).meta.set("phase", 1);
  send((msg) => sync.writeSyncStep2(msg, source));
  const before = Y.encodeStateVector(source);
  boardMaps(source).meta.set("phase", 2);
  send((msg) => sync.writeUpdate(msg, Y.encodeStateAsUpdate(source, before)));
  send((msg) => sync.writeSyncStep1(msg, source));
  assert.deepEqual(shown, [1, 2]);
  assert.equal(sent.length, 1);
  socket.onclose!({} as CloseEvent);
  assert.equal(stopped, true);
  assert.equal(socket.onmessage, null);
  release();
  source.destroy();
});
