import "./flowform-line.ts";
import { test } from "node:test";
import assert from "node:assert/strict";

test("Foundation Beta on Windows keeps its own chat and notifications", async () => {
  Object.assign(globalThis, {
    window: { location: new URL("http://localhost:31440/chatform/index.html#/chat"), __TAURI_INTERNALS__: { invoke: assert.fail } },
  });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { userAgent: "Windows NT 10.0", locks: { request: assert.fail } } });
  const app = await import("../src/chat/window.ts");
  assert.equal(app.chatWindow, false);
  assert.equal(app.nativeChat, false);
  assert.equal(app.listenChatWindow(assert.fail), undefined);
  await app.openChatWindow({ kind: "show" });
  let heard = false;
  app.alertOnce("beta", "me", "m", () => { heard = true; });
  assert.ok(heard);
});
