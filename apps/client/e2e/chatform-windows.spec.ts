import { test, expect, type Page } from "@playwright/test";
import { waitLive } from "./helpers";

// Two real pages and one session. Stand in only for Windows IPC, including
// the event which the Rust host routes specifically to the main window.
type Host = { routes: Record<string, string>[]; deliver: (target: unknown) => void };
const last = (page: Page) => page.evaluate(() => (window as unknown as Host).routes.at(-1));

test("ChatForm signs into both windows, keeps the room and returns a card to the existing grid", async ({ context, page: main }) => {
  test.setTimeout(150_000);
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { value: navigator.userAgent + " Windows NT 10.0" });
    const label = location.pathname === "/chatform/index.html" ? "chatform" : "main";
    const callbacks = new Map<number, (event: unknown) => void>();
    const listeners = new Map<string, number>();
    const routes: unknown[] = [];
    let id = 0;
    Object.assign(window, {
      routes,
      deliver: (payload: unknown) => callbacks.get(listeners.get("chatform-open")!)?.({ payload }),
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label }, currentWebview: { label, windowLabel: label } },
        transformCallback: (f: (event: unknown) => void) => (callbacks.set(++id, f), id),
        unregisterCallback: (key: number) => callbacks.delete(key),
        invoke: async (cmd: string, args: Record<string, unknown> = {}) => {
          if (cmd === "plugin:event|listen") {
            listeners.set(String(args.event), Number(args.handler));
            return args.handler;
          }
          if (cmd === "browser_profiles") return [];
          if (cmd === "chat_window") routes.push(args.target);
          return null;
        },
      },
    });
  });
  await main.goto("/#/chat");
  await expect(main.locator(".login")).toBeVisible({ timeout: 30_000 });
  const chat = await context.newPage();
  await chat.goto("/chatform/index.html#/chat");
  await chat.getByRole("button", { name: "Use your email" }).click();
  await chat.locator(".login input[name=name]").fill("Ember Soto");
  await chat.locator(".login input[name=email]").fill("ember.windows@normal.dev");
  await chat.locator(".login form button[type=submit]").click();
  await chat.locator("[data-gather-skip]").click();
  const field = chat.locator('[data-chat-composer="channel"] textarea');
  await expect(field).toBeVisible();
  await expect(chat.locator("[data-install-chat]")).toHaveCount(0);
  await field.focus();
  await chat.keyboard.press("Control+f");
  await expect(chat.locator("input[data-chat-search]")).toBeFocused();
  await chat.keyboard.press("Escape");
  await expect(main.locator(".login")).toHaveCount(0, { timeout: 25_000 });
  const open = main.getByRole("button", { name: "Open ChatForm in its own window" });
  await open.click();
  await expect.poll(() => last(main)).toEqual({ kind: "chat", hash: new URL(main.url()).hash });
  await chat.getByRole("button", { name: "Open Foundation", exact: true }).click();
  await expect.poll(() => last(chat)).toEqual({ kind: "show" });
  const hash = new URL(chat.url()).hash;
  const deliver = async () => main.evaluate(payload => (window as unknown as Host).deliver(payload), await last(chat));
  await chat.getByRole("button", { name: "ChatForm team and account" }).click();
  await chat.getByRole("button", { name: "Foundation settings" }).click();
  await expect.poll(() => last(chat)).toEqual({ kind: "settings" });
  await deliver();
  await expect(main).toHaveURL(/#\/settings\/general$/);
  await expect(chat).toHaveURL(url => url.hash === hash);
  await main.goto("/?board=company#/board");
  await waitLive(main);
  for (const [tool, args] of [
    ["add_section", { name: "The test desk" }],
    ["add_note", { section: "The test desk", title: "Panel order", markdown: "Try a shorter run." }],
  ] as const) {
    const res = await main.request.post("/api/boards/company/tools/" + tool, { data: { ...args, request_id: "win-" + tool } });
    expect(res.ok(), await res.text()).toBeTruthy();
  }
  const note = await main.waitForFunction(() => {
    const w = window as unknown as { __foundation: { getState(): { notes: Record<string, { name: string; id: string }> } } };
    return Object.values(w.__foundation.getState().notes).find(n => n.name === "Panel order")?.id;
  });
  const object = await note.jsonValue();
  await field.fill("See /?board=company&focus=" + object);
  await field.press("Enter");
  const ref = chat.locator('[data-grid-reference="' + object + '"]').first();
  await ref.locator("[data-grid-preview]").click();
  await expect(ref).toContainText("Try a shorter run.");
  await ref.locator("[data-card-copy-open]").click();
  await expect.poll(() => last(chat)).toEqual({ kind: "grid", board: "company", object });
  await deliver();
  await expect(main.locator('[data-obj-id="' + object + '"] .frame-card').first()).toBeInViewport();
  await expect(ref).toBeVisible();
  expect(context.pages()).toHaveLength(2);
});
