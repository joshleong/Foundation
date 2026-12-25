import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { FORM_CHAT_SERVER } from "../src/chat/serverLogic";

// Stand in for Vite's defines and the toast surface, as huddle-link.test.ts does; the rest is the app's own.
register("data:text/javascript," + encodeURIComponent(`
  export async function load(url, ctx, next) {
    if (url.endsWith("/src/state/ui.ts")) return { format: "module", shortCircuit: true,
      source: "export const toast = text => window.notices.push(text)" };
    const r = await next(url, ctx);
    if (!r.source || !/[/]src[/](lib[/]api|chat[/]server|backend[/][a-z]+)[.]ts$/.test(url)) return r;
    return { ...r, source: String(r.source).replaceAll("import.meta.env", "({ MODE: 'desktop' })") };
  }`), import.meta.url);

test("a link to a message opens ChatForm there, in its thread when it is a reply, and does nothing else", async (t) => {
  const origin = FORM_CHAT_SERVER.origin;
  const data = new Map([["foundation-server", origin], [`foundation-bearer:${origin}`, "fixture"], [`chatform-bearer:${origin}`, "fixture"]]);
  const notices: string[] = [], reads: string[] = [];
  const location = { origin: "http://localhost:31440", hash: "" };
  let deliver: unknown = false;
  let wake!: (event?: unknown) => Promise<void>;
  const ready = Promise.withResolvers<void>();
  const g = globalThis as Record<string, unknown>;
  g.window = {
    location, notices,
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener() {} },
    __TAURI_INTERNALS__: {
      transformCallback(fn: typeof wake) { wake = fn; return 1; },
      async invoke(cmd: string) {
        if (cmd !== "take_team_link") return 1;
        const value = deliver;
        deliver = false;
        ready.resolve();
        return value;
      },
    },
  };
  Object.defineProperty(g, "localStorage", { configurable: true, value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) } });
  let answer = async () => Response.json({ messages: [{ seq: 12, root: null }] });
  t.mock.method(globalThis, "fetch", async (url: string | URL, init: RequestInit = {}) => {
    reads.push(`${init.method ?? "GET"} ${url}`);
    return answer();
  });
  const { listenTeamLink } = await import("../src/shell/teamLink.ts");
  const others: string[] = [];
  const stop = listenTeamLink(() => others.push("meetings"), () => others.push("huddle"));
  await ready.promise;
  const press = async (value: unknown) => {
    location.hash = "";
    deliver = value;
    await wake();
    return location.hash;
  };

  for (const no of [{ channel: "../x", seq: 1 }, { channel: "a", seq: 0 }, { channel: "a", seq: "1" }, { channel: "a", seq: 1.5 }, { channel: "a", seq: -1 }, { channel: "a" }, { channel: "a", seq: 1, text: "hi" }, { channel: "a/b", seq: 1 }, { channel: "x".repeat(81), seq: 1 }]) assert.equal(await press(no), "", JSON.stringify(no));
  assert.deepEqual(reads, []);

  assert.equal(await press({ channel: "general", seq: 12 }), "#/chat/chat/general/at/12");
  assert.deepEqual(reads, [`GET ${origin}/api/chat/channels/general/messages?seq=12`], "one read, and nothing written");
  answer = async () => Response.json({ messages: [{ seq: 12, root: "m_1" }] });
  assert.equal(await press({ channel: "general", seq: 12 }), "#/chat/chat/general/thread/m_1/at/12");
  // a server that doesn't know the question, or no answer: at the message all the same
  answer = async () => Response.json({ messages: [{ seq: 90, root: "m_2" }] });
  assert.equal(await press({ channel: "general", seq: 12 }), "#/chat/chat/general/at/12");
  answer = async () => Response.json({ error: "no" }, { status: 403 });
  assert.equal(await press({ channel: "general", seq: 12 }), "#/chat/chat/general/at/12");

  // a newer link wins over one still being read
  const held = Promise.withResolvers<Response>(), started = Promise.withResolvers<void>();
  answer = () => (started.resolve(), held.promise);
  const first = press({ channel: "old", seq: 1 });
  await started.promise;
  answer = async () => Response.json({ messages: [] });
  assert.equal(await press({ channel: "new", seq: 2 }), "#/chat/chat/new/at/2");
  held.resolve(Response.json({ messages: [] }));
  await first;
  assert.equal(location.hash, "#/chat/chat/new/at/2");

  FORM_CHAT_SERVER.origin = "https://unrelated.invalid";
  const before = reads.length;
  assert.equal(await press({ channel: "general", seq: 12 }), "");
  FORM_CHAT_SERVER.origin = origin;
  assert.match(notices.at(-1)!, /Switch ChatForm/);
  assert.equal(reads.length, before);
  assert.deepEqual(others, []);
  stop();
});
