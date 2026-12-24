/**
 * The server selector's rules (src/server/servers.ts) and what it asks of a server it isn't on (src/server/look.ts).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { lookAt } from "../src/server/look";
import type { CompanyServer } from "../src/server/model";
import { computerName, nameFromAddress, placeOf, readGrids, readKnown, rowLine, serverRows, withKnown, withoutKnown, type RowsFrom } from "../src/server/servers";

test("where a server is, from its address", () => {
  assert.equal(placeOf("http://localhost:4410"), "here");
  assert.equal(placeOf("http://127.0.0.1:4410"), "here");
  for (const u of ["http://192.168.1.20:4410", "http://172.16.0.46:4410", "http://10.0.0.5:4410", "http://WORKSHOP.local:4410", "http://workshop:4410"]) assert.equal(placeOf(u), "network", u);
  // 172.32 is not private
  assert.equal(placeOf("http://172.32.0.1:4410"), "internet");
  assert.equal(placeOf("https://rack.example.ts.net"), "tailnet");
  assert.equal(placeOf("http://100.64.0.9:4410"), "tailnet");
  assert.equal(placeOf("http://100.128.0.9:4410"), "internet", "outside Tailscale's block");
  assert.equal(placeOf("https://foundation.example.com"), "internet");
  assert.equal(placeOf("https://ts.net.example.com"), "internet");
});

test("a server has a name before an address", () => {
  assert.equal(nameFromAddress("http://localhost:4410"), "This computer");
  assert.equal(nameFromAddress("http://workshop.local:4410"), "WORKSHOP");
  assert.equal(nameFromAddress("http://192.168.1.20:4410"), "A computer on your network");
  assert.equal(nameFromAddress("https://foundation.example.com"), "foundation.example.com");
  // what the server says to someone signed in (network.ts networkUrls)
  assert.equal(computerName({ network: { urls: [{ url: "http://192.168.1.20:4410" }, { url: "http://WORKSHOP.local:4410" }] } }), "WORKSHOP");
  assert.equal(computerName({ network: { urls: [] } }), null);
  assert.equal(computerName(null), null);
});

test("the kept list is read as untrusted, and keeps one name to an address", () => {
  assert.deepEqual(readKnown(null), []);
  assert.deepEqual(readKnown("nonsense"), []);
  assert.deepEqual(
    readKnown(JSON.stringify([{ url: "https://a.example.com/x", name: " A " }, { url: "javascript:alert(1)", name: "x" }, { url: "https://a.example.com", name: "again" }, { url: "http://localhost:4410", name: "me" }, 7])),
    [{ url: "https://a.example.com", name: "A" }],
  );
  let list = withKnown([], { url: "http://192.168.1.20:4410/", name: "" });
  list = withKnown(list, { url: "http://192.168.1.20:4410", name: "WORKSHOP" });
  assert.deepEqual(list, [{ url: "http://192.168.1.20:4410", name: "WORKSHOP" }]);
  assert.equal(withKnown(list, { url: "http://192.168.1.20:4410", name: "" }), list, "no name doesn't take one away");
  assert.equal(withKnown(list, { url: "http://localhost:4410", name: "me" }), list, "this computer is always on the list");
  assert.deepEqual(withoutKnown(list, "http://192.168.1.20:4410"), []);
});

const COMPANIES: CompanyServer[] = [
  { id: "team", name: "Team", url: "https://team.example.com", about: "", kind: "team" },
  { id: "rack", name: "Rack", url: "https://rack.example.ts.net", about: "" },
];
const from = (o: Partial<RowsFrom> = {}): RowsFrom => ({ current: "http://localhost:1430", reach: "up", currentGrids: { say: "list", grids: [{ id: "company", name: "Co" }] }, local: "running", listening: true, desktop: true, companies: COMPANIES, known: [], looks: {}, ...o });

test("the list: this computer first, then nearest first, each once, one in use", () => {
  const rows = serverRows(from({ known: [{ url: "http://192.168.1.20:4410", name: "WORKSHOP" }, { url: "https://team.example.com", name: "mine" }] }));
  assert.deepEqual(rows.map((r) => [r.name, r.place, r.inUse, r.added]), [
    ["This computer", "here", true, false],
    ["WORKSHOP", "network", false, true],
    ["Rack", "tailnet", false, false],
    ["Team", "internet", false, false],
  ]);
  assert.equal(rowLine(rows[0]), "1 grid");
  assert.equal(rowLine(rows[2]), "Checking…", "not asked yet");
});

test("the server in use is on the list however the app came to it", () => {
  const rows = serverRows(from({ current: "https://elsewhere.example.com", listening: false, local: "stopped" }));
  const used = rows.filter((r) => r.inUse);
  assert.deepEqual(used.map((r) => [r.name, r.added]), [["elsewhere.example.com", false]]);
  assert.equal(rows[0].state, "stopped");
  assert.equal(rowLine(rows[0]), "No server running");
  // in a browser there is none to start: it is only where you are
  assert.equal(rowLine(serverRows(from({ current: "https://elsewhere.example.com", listening: false, local: "stopped", desktop: false }))[0]), "You are here");
});

test("this computer's says how it runs; another's says how it answers, and never invents grids", () => {
  const line = (o: Partial<RowsFrom>, i = 0) => rowLine(serverRows(from(o))[i]);
  assert.equal(line({ local: "starting", reach: "down" }), "Starting…");
  assert.equal(line({ local: "failed", reach: "down" }), "Didn’t start");
  assert.equal(line({ local: "stopped", reach: "down" }), "No server running");
  const team = (look: RowsFrom["looks"][string]) => rowLine(serverRows(from({ looks: { "https://team.example.com": look } })).find((r) => r.name === "Team")!);
  assert.equal(team({ reach: "down", grids: { say: "sign-in" } }), "Can’t reach it");
  assert.equal(team({ reach: "nogrids", grids: { say: "sign-in" } }), "ChatForm only, no grids");
  assert.equal(team({ reach: "up", grids: { say: "sign-in" } }), "Sign in to see its grids");
  assert.equal(team({ reach: "up", grids: { say: "unsaid" } }), "Answers");
  assert.equal(team({ reach: "up", grids: { say: "list", grids: [] } }), "No grids yet");
});

test("a server's list of grids is read as untrusted; notes and Foundation's own aren't counted", () => {
  assert.equal(readGrids({}), null);
  assert.equal(readGrids(null), null);
  assert.deepEqual(readGrids({ boards: [{ id: "a", name: "A", kind: "grid", role: "viewer", extra: 1 }, { id: "n", name: "N", kind: "note" }, { id: "foundation-plan", name: "Plan" }, { id: 4, name: "x" }, null, { id: "b", name: "B", kind: "odd" }] }), [
    { id: "a", name: "A", kind: "grid", role: "viewer" },
    { id: "b", name: "B" },
  ]);
});

/** a stand-in network: what each address answers, and every request made */
function net(answer: (url: string, init: RequestInit) => Response | Error) {
  const asked: Array<{ url: string; init: RequestInit }> = [];
  const get = (async (url: string, init: RequestInit = {}) => {
    asked.push({ url: String(url), init });
    const r = answer(String(url), init);
    if (r instanceof Error) throw r;
    return r;
  }) as unknown as typeof fetch;
  return { asked, get };
}
const HEALTH = () => Response.json({ ok: true, name: "foundation" });

test("without a session there, no grids are asked for: it says to sign in", async () => {
  const n = net(HEALTH);
  assert.deepEqual(await lookAt("https://team.example.com", null, n.get), { reach: "up", grids: { say: "sign-in" } });
  assert.deepEqual(n.asked.map((a) => a.url), ["https://team.example.com/api/health"]);
  assert.equal(n.asked[0].init.credentials, "omit");
});

test("with one, the session goes to that server only, in a header, and a redirect is refused", async () => {
  const n = net((url) => (url.endsWith("/api/boards") ? Response.json({ boards: [{ id: "a", name: "A" }] }) : HEALTH()));
  assert.deepEqual(await lookAt("https://team.example.com/x", "s3cret", n.get), { reach: "up", grids: { say: "list", grids: [{ id: "a", name: "A" }] } });
  for (const a of n.asked) {
    assert.ok(a.url.startsWith("https://team.example.com/api/") && !a.url.includes("s3cret"));
    const sent = new Headers(a.init.headers).get("authorization");
    assert.equal(sent, a.url.endsWith("/api/boards") ? "Bearer s3cret" : null, "health is asked by no one in particular");
  }
  assert.equal(n.asked.at(-1)!.init.redirect, "error");
});

test("an ended session, a refusal to say, a server that isn't there, and one with no grids", async () => {
  const grids = (r: () => Response | Error) => lookAt("https://team.example.com", "s", net((url) => (url.endsWith("/api/boards") ? r() : HEALTH())).get);
  assert.deepEqual((await grids(() => new Response("", { status: 401 }))).grids, { say: "sign-in" });
  assert.deepEqual((await grids(() => new Response("", { status: 500 }))).grids, { say: "unsaid" });
  assert.deepEqual((await grids(() => new TypeError("redirected"))).grids, { say: "unsaid" });
  assert.equal((await lookAt("https://gone.example.com", "s", net(() => new TypeError("Failed to fetch")).get)).reach, "down");
  const chat = net(() => Response.json({ ok: true, server: "chatform-rust", serves: ["chat"] }));
  assert.equal((await lookAt("https://chat.example.com", "s", chat.get)).reach, "nogrids");
  assert.equal(chat.asked.length, 1, "one with no grids isn't asked for them");
  // it answers and won't let this page read it: there, but nothing is claimed about its grids
  const shut = net((_u, init) => (init.mode === "no-cors" ? new Response("") : new TypeError("CORS")));
  assert.deepEqual(await lookAt("https://shut.example.com", null, shut.get), { reach: "up", grids: { say: "sign-in" } });
});
