import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { commandOutput, outputFor, registerOutput, watchOutputs } from "../src/presentation/streamStatus";

test("a fresh output is ready, marking and stopping affect only its own user, server and output", async () => {
  const events = new EventTarget();
  let closed = 0;
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable:true, value: Object.assign(events, {
    setInterval, clearInterval, close() { closed++; },
  }) });
  const server = "http://localhost:9999";
  const userId = "operator";
  const boardId = "north";
  const target = { boardId, server, userId };
  const end = watchOutputs(userId, server);
  const reports: boolean[] = [];
  let stopped = 0;
  const outputs = [
    registerOutput({ ...target, onStreaming: (on) => reports.push(on), onStop: () => stopped++ }),
    registerOutput({ ...target, boardId: "south" }),
    registerOutput({ ...target, boardId: "other-user", userId: "guest" }),
    registerOutput({ ...target, boardId: "other-server", server: "http://localhost:9988" }),
  ];
  async function until(condition: () => boolean) {
    for (let i = 0; i < 100 && !condition(); i++) await wait(10);
    assert.ok(condition());
  }
  try {
    await until(() => !!outputFor(boardId) && !!outputFor("south"));
    const row = outputFor(boardId)!;
    assert.equal(row.live, false);
    assert.equal(outputFor("other-server"), undefined);
    assert.equal(outputFor("other-user"), undefined);
    commandOutput(row, "mark");
    await until(() => !!outputFor(boardId)?.live);
    assert.equal(outputFor("south")?.live, false);
    commandOutput(row, "unmark");
    await until(() => outputFor(boardId)?.live === false);
    assert.deepEqual(reports, [true, false]);
    commandOutput(row, "stop");
    await until(() => outputFor(boardId) === undefined);
    assert.equal(stopped, 1);
    assert.equal(closed, 1);
    assert.equal(outputFor("south")?.live, false);
    events.dispatchEvent(new Event("pagehide"));
    await until(() => outputFor("south") === undefined);
  } finally {
    outputs.forEach((release) => release?.());
    end?.();
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("Control receives only the fixed capture label while the output is open", () => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const calls: unknown[] = [];
  const mediaDevices = { setCaptureHandleConfig: (config: unknown) => calls.push(config) };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { mediaDevices } });
  Object.defineProperty(globalThis, "window", { configurable: true, value: Object.assign(new EventTarget(), { setInterval, clearInterval }) });
  try {
    const release = registerOutput({ boardId: "north", server: "local", userId: "operator" });
    release?.();
    release?.();
    assert.deepEqual(calls, [
      { handle: "foundation-output", permittedOrigins: ["http://127.0.0.1:7717"], exposeOrigin: false },
      { handle: "", permittedOrigins: [], exposeOrigin: false },
    ]);
  } finally {
    for (const [key, descriptor] of [["window", oldWindow], ["navigator", oldNavigator]] as const) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
