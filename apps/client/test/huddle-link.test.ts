import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { FORM_CHAT_SERVER } from "../src/chat/serverLogic";

// Stand in for the Vite define and the toast surface. Keep the actual bearer API
// and Tauri event listener, with no server, window or media devices.
register("data:text/javascript," + encodeURIComponent(`
  export async function load(url, ctx, next) {
    if (url.endsWith("/src/state/ui.ts")) return { format: "module", shortCircuit: true,
      source: "export const toast = text => window.notices.push(text)" };
    const r = await next(url, ctx);
    if (!url.endsWith("/src/lib/api.ts") || !r.source) return r;
    return { ...r, source: String(r.source).replace("import.meta.env.VITE_FOUNDATION_SERVER", "undefined") };
  }`), import.meta.url);

test("a desktop link verifies the exact shared card before navigating and never joins", async t => {
  const origin = FORM_CHAT_SERVER.origin, key = "foundation-bearer:" + origin;
  const data = new Map([["foundation-server", origin], [key, "fixture"]]);
  const requested = { board: "test-grid", portal: "pnl_1" };
  const notices: string[] = [], opened: string[] = [], reads: string[] = [];
  let deliver: unknown = true;
  let wake: (event?: unknown) => Promise<void>;
  const ready = Promise.withResolvers<void>();
  const g = globalThis as Record<string, unknown>;
  g.window = {
    location: { origin: "http://localhost:31440" }, notices,
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener() {} },
    __TAURI_INTERNALS__: {
      transformCallback(fn: typeof wake) { wake = fn; return 1; },
      async invoke(cmd: string) {
        if (cmd !== "take_team_link") return 1;
        const value = deliver;
        deliver = false;
        return value;
      },
    },
  };
  Object.defineProperty(g, "localStorage", { configurable: true, value: { getItem: (k: string) => data.get(k) ?? null } });
  let answer = async () => Response.json({ huddle: { id: requested.portal } });
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    reads.push(url);
    assert.equal(init.method ?? "GET", "GET");
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer fixture");
    return answer();
  });
  const { listenTeamLink } = await import("../src/shell/teamLink.ts");
  const stop = listenTeamLink(() => ready.resolve(), (board, portal) => opened.push(board + "/" + portal));
  await ready.promise;
  const press = async (value: unknown) => { deliver = value; await wake({ payload: requested }); };
  for (const link of [false, { ...requested, board: "../test" }, { ...requested, portal: "x?token=test" },
    { ...requested, portal: "x".repeat(81) }, { ...requested, extra: true }]) await press(link);
  data.delete(key);
  await press(requested);
  assert.match(notices.at(-1)!, /Sign in/);
  data.set(key, "fixture");
  FORM_CHAT_SERVER.origin = "https://unrelated.invalid";
  await press(requested);
  FORM_CHAT_SERVER.origin = origin;
  assert.match(notices.at(-1)!, /Switch Foundation/);
  assert.deepEqual(reads, []);
  await press(requested);
  assert.deepEqual(reads, [origin + "/api/huddles/pnl_1?board=test-grid"]);
  assert.deepEqual(opened, ["test-grid/pnl_1"]);

  // A newer Team link wins even when an older read eventually succeeds.
  const held = Promise.withResolvers<Response>();
  const started = Promise.withResolvers<void>();
  answer = () => { started.resolve(); return held.promise; };
  const previous = press(requested);
  await started.promise;
  await press(true);
  held.resolve(Response.json({ huddle: { id: requested.portal } }));
  await previous;
  assert.deepEqual(opened, ["test-grid/pnl_1"]);

  answer = async () => Response.json({}, { status: 403 });
  await press(requested);
  assert.match(notices.at(-1)!, /Grid access/);
  answer = async () => Response.json({ huddle: { id: "other" } });
  await press(requested);
  answer = async () => {
    data.set(key, "other");
    return Response.json({ huddle: { id: requested.portal } });
  };
  await press(requested);
  assert.match(notices.at(-1)!, /account changed/);
  data.set(key, "fixture");
  answer = async () => {
    stop();
    return Response.json({ huddle: { id: requested.portal } });
  };
  await press(requested);
  assert.deepEqual(opened, ["test-grid/pnl_1"]);
});
