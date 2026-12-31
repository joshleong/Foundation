import { test } from "node:test";
import assert from "node:assert/strict";

// Use Tauri's event and invoke wrappers. Only the Windows host is a stand-in.
const commands: unknown[] = [];
const listening = Promise.withResolvers<unknown>();
let receive: (event: { payload: unknown }) => void;
const host = {
  transformCallback(fn: typeof receive) { receive = fn; return 1; },
  async invoke(name: string, args: unknown) {
    if (name === "plugin:event|listen") listening.resolve(args);
    else if (name !== "plugin:event|unlisten") commands.push([name, JSON.parse(JSON.stringify(args))]);
    return 1;
  },
};

async function page(name: string, chat = false, desktop = true, system = "Windows NT 10.0") {
  const location = new URL(chat ? "http://localhost:31440/chatform/index.html#/chat" : "http://localhost:31440/");
  const window = Object.assign(new EventTarget(), { location, __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener() {} } },
    desktop ? { __TAURI_INTERNALS__: host } : {});
  Object.assign(globalThis, { window });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { userAgent: system } });
  const file = new URL("../src/chat/window.ts", import.meta.url);
  file.search = name;
  return await import(file.href) as typeof import("../src/chat/window.ts");
}

test("only Foundation's Windows app uses the two-window command", async () => {
  for (const app of [await page("web", true, false), await page("mac", false, true, "Macintosh"), await page("linux", false, true, "Linux")]) {
    assert.equal(app.nativeChat, false);
    assert.equal(app.listenChatWindow(assert.fail), undefined);
    await app.openChatWindow({ kind: "show" });
  }
  assert.deepEqual(commands, []);
});

test("open as app passes the conversation, never a URL or query", async () => {
  const main = await page("main");
  assert.ok(main.nativeChat && !main.nativeChatWindow);
  const hash = "#/chat/chat/ch_1/thread/m_9/at/42";
  await main.openChatWindow({ kind: "chat", hash });
  await main.openChatWindow({ kind: "chat", hash: "#/chat?token=private" });
  assert.deepEqual(commands.splice(0), [
    ["chat_window", { target: { kind: "chat", hash } }],
    ["chat_window", { target: { kind: "chat", hash: "#/chat" } }],
  ]);
});

test("the main window accepts only grid addresses and settings, and stops on unmount", async () => {
  const main = await page("listener");
  const opened: unknown[] = [];
  const stop = main.listenChatWindow((target) => opened.push(target));
  assert.deepEqual(await listening.promise, { event: "chatform-open", target: { kind: "AnyLabel", label: "main" }, handler: 1 });
  for (const payload of [null, { kind: "show" }, { kind: "chat" }, { kind: "grid", board: "a/b" },
    { kind: "grid", board: "b", object: "x".repeat(201) }, { kind: "grid", board: "b", section: 3 }]) receive({ payload });
  const grid = { kind: "grid", board: "b_1", section: "s-a", object: "o-2" };
  receive({ payload: grid });
  receive({ payload: { kind: "settings" } });
  stop!();
  receive({ payload: grid });
  assert.deepEqual(opened, [grid, { kind: "settings" }]);
});

test("ChatForm sends only grid IDs, keeps the current conversation and leaves listening to main", async () => {
  const app = await page("chat", true);
  assert.ok(app.nativeChatWindow);
  assert.equal(app.listenChatWindow(assert.fail), undefined);
  const grid = { kind: "grid" as const, board: "studio", section: "s-2", object: "n-5" };
  const place = { ...grid, label: "private", card: { text: "do not send" } };
  await app.openChatWindow(place);
  await app.openChatWindow({ kind: "settings" });
  await app.openChatWindow({ kind: "show" });
  assert.deepEqual(commands.splice(0), [
    ["chat_window", { target: grid }],
    ["chat_window", { target: { kind: "settings" } }],
    ["chat_window", { target: { kind: "show" } }],
  ]);
  assert.equal(window.location.hash, "#/chat");
});

test("one native window announces a message, including its sound, scoped to each account and server", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const main = await page("alerts-main");
  const chat = await page("alerts-chat", true);
  const held = new Set<string>();
  const locks = {
    async request(name: string, options: LockOptions, take: (lock: unknown) => Promise<void>) {
      assert.equal(options.ifAvailable, true);
      if (held.has(name)) return take(null);
      held.add(name);
      await take({ name });
      held.delete(name);
    },
  };
  Object.assign(navigator, { locks });
  let focused = false;
  Object.assign(globalThis, { document: { hasFocus: () => focused } });
  const alerts: string[] = [];
  main.alertOnce("server", "me", "m", () => alerts.push("background"));
  focused = true;
  chat.alertOnce("server", "me", "m", () => alerts.push("chat"));
  t.mock.timers.tick(150);
  main.alertOnce("other", "me", "m", () => alerts.push("another server"));
  main.alertOnce("server", "other", "m", () => alerts.push("another person"));
  main.alertOnce("server", "me", "next", () => alerts.push("main alone"));
  assert.deepEqual(alerts, ["chat", "another server", "another person", "main alone"]);
  t.mock.timers.tick(5000);
  await Promise.resolve();
  assert.equal(held.size, 0);
});

test("web notifications are independent and a missing Web Locks API keeps the existing alert", async () => {
  const alerts: string[] = [];
  const main = await page("no-locks");
  main.alertOnce("server", "me", "m", () => alerts.push("native"));
  const web = await page("ordinary-tab", true, false);
  Object.assign(navigator, { locks: { request: assert.fail } });
  web.alertOnce("server", "me", "m", () => alerts.push("web"));
  assert.deepEqual(alerts, ["native", "web"]);
});
