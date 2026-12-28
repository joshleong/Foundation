import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import * as Y from "yjs";
import * as sync from "y-protocols/sync";
import * as encoding from "lib0/encoding";
import { boardMaps } from "@foundation/protocol";
import { ApiError } from "../src/backend/errors";
import { runOutput, type Frame } from "../src/presentation/outputSession";
import { commandOutput, outputFor, watchOutputs } from "../src/presentation/streamStatus";

async function until(condition: () => boolean) {
  for (let i = 0; i < 100 && !condition(); i++) await wait(5);
  assert.ok(condition());
}

async function fixture(t: TestContext) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  const events = new EventTarget();
  const timers = new Map<number, { fn: () => void; delay: number }>();
  let handle = 0;
  const schedule = (fn: () => void, delay: number) => {
    timers.set(++handle, { fn, delay });
    return handle;
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: Object.assign(events, {
    setTimeout: schedule, clearTimeout: (id: number) => timers.delete(id),
    setInterval, clearInterval, close() {},
  }) });
  const sockets: WebSocket[] = [];
  const frames: Frame[] = [];
  const reads: string[] = [];
  const source = {
    user: async (): Promise<string | undefined> => { reads.push("user"); return "operator"; },
    epoch: async () => { reads.push("epoch"); return "original"; },
    socket: async () => {
      reads.push("socket");
      const ws = { send() {}, close() {} } as unknown as WebSocket;
      sockets.push(ws);
      return ws;
    },
  };
  const unwatch = watchOutputs("operator", "local");
  const release = runOutput("north", "local", source, (frame) => frames.push(frame));
  t.after(() => {
    release();
    unwatch?.();
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  });
  function snapshot(epoch = "original") {
    const doc = new Y.Doc();
    boardMaps(doc).meta.set("epoch", epoch);
    const msg = encoding.createEncoder();
    encoding.writeVarUint(msg, 0);
    sync.writeSyncStep2(msg, doc);
    sockets.at(-1)!.onmessage!({ data: encoding.toUint8Array(msg).buffer } as MessageEvent);
    doc.destroy();
  }
  async function tick(delay: number) {
    const entry = [...timers].find(([, task]) => task.delay === delay);
    assert.ok(entry, "missing timer " + delay);
    timers.delete(entry[0]);
    entry[1].fn();
    await wait(0);
  }
  const drop = () => sockets.at(-1)!.onclose!({ code: 1006 } as CloseEvent);
  await until(() => !!sockets[0]?.onmessage);
  return { source, frames, sockets, reads, events, timers, snapshot, drop, tick };
}

test("loss blanks immediately, requires the same account, epoch and fresh copy, and clears manual streaming", async (t) => {
  const f = await fixture(t);
  f.snapshot();
  await until(() => !!outputFor("north"));
  commandOutput(outputFor("north")!, "mark");
  await until(() => !!outputFor("north")?.live);
  const first = f.frames[0];
  f.drop();
  assert.equal(f.frames.at(-1), "reconnecting");
  assert.equal(f.sockets[0].onmessage, null);
  await until(() => !!outputFor("north")?.reconnecting);
  assert.equal(outputFor("north")?.live, false);
  commandOutput(outputFor("north")!, "mark");
  await f.tick(500);
  assert.deepEqual(f.reads, ["user", "epoch", "socket", "user", "epoch", "socket"]);
  assert.equal(f.frames.at(-1), "reconnecting");
  f.snapshot();
  const second = f.frames.at(-1);
  assert.ok(typeof first === "object" && typeof second === "object");
  assert.notEqual(first.doc, second.doc);
  assert.equal(second.boardId, "north");
  await until(() => outputFor("north")?.reconnecting === false);
  assert.equal(outputFor("north")?.live, false);
});

for (const change of ["sign-out", "different user", "different epoch", "invalid epoch", "invalid copy", "refusal", "bad response"]) {
  test("no recovery after " + change, async (t) => {
    const f = await fixture(t);
    f.snapshot();
    f.drop();
    if (change === "sign-out") f.source.user = async () => undefined;
    if (change === "different user") f.source.user = async () => "other";
    if (change === "different epoch") f.source.epoch = async () => "reset";
    if (change === "invalid epoch") f.source.epoch = async () => "";
    if (change === "refusal") f.source.epoch = async () => { throw new ApiError(403, "refused"); };
    if (change === "bad response") f.source.user = async () => { throw new ApiError(502, "invalid"); };
    await f.tick(500);
    if (change === "invalid copy") f.snapshot("reset");
    assert.equal(f.sockets.length, change === "invalid copy" ? 2 : 1);
    assert.equal(f.frames.at(-1), "ended");
    assert.equal(f.timers.size, 0);
  });
}

test("a network failure during a live permission check retries only within a bounded budget", async (t) => {
  const f = await fixture(t);
  f.snapshot();
  f.source.user = async () => { throw new ApiError(0, "offline"); };
  await f.tick(10000);
  assert.equal(f.frames.at(-1), "reconnecting");
  for (const delay of [500, 1000, 2500, 5000, 10000]) await f.tick(delay);
  assert.equal(f.frames.at(-1), "ended");
  assert.equal(f.timers.size, 0);
  assert.equal(f.sockets.length, 1);
});

test("an explicit stop while disconnected cancels every retry", async (t) => {
  const f = await fixture(t);
  f.snapshot();
  f.drop();
  await until(() => !!outputFor("north")?.reconnecting);
  commandOutput(outputFor("north")!, "stop");
  await until(() => f.frames.at(-1) === "ended");
  assert.equal(f.timers.size, 0);
  assert.equal(f.sockets.length, 1);
});

test("sign-out wins even if the replacement socket opens later", async (t) => {
  const f = await fixture(t);
  f.snapshot();
  f.drop();
  let resolve!: (ws: WebSocket) => void;
  f.source.socket = () => new Promise<WebSocket>((done) => { resolve = done; });
  await f.tick(500);
  f.events.dispatchEvent(Object.assign(new Event("storage"), { key: "foundation-me", newValue: null }));
  let closed = false;
  resolve({ close() { closed = true; } } as unknown as WebSocket);
  await until(() => closed);
  assert.equal(f.frames.at(-1), "ended");
  assert.equal(f.timers.size, 0);
});

test("the original setup never starts a retry without a verified first snapshot", async (t) => {
  const f = await fixture(t);
  f.drop();
  assert.deepEqual(f.frames, ["ended"]);
  assert.equal(f.timers.size, 0);
});
