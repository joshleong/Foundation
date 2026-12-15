/**
 * Looking an address up for a map (geocode.ts, `POST /api/geocode`), against a stand-in upstream (nothing leaves the
 * test):
 *
 * - Only a person who can change the grid: an agent's bearer and the service token are refused ("needs a person"),
 *   and so is a viewer of that grid; a person's own cookie is answered.
 * - The host is the server's: words that look like an address, a host or a path in the request only ever travel in
 *   the `q` parameter of the one configured host; a redirect is refused; `FOUNDATION_GEOCODER=off` turns it off, and
 *   an admin's own host is used as set.
 * - One request a second to the upstream: lookups wait their turn, and past a short queue they are refused; the same
 *   words again come from the cache without a request.
 * - An upstream that answers with something that is not a list of places, an error or nothing at all is a clean
 *   error, and an answer is trimmed to name, address, lat and lng.
 */
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-geocode-"));
process.env.FOUNDATION_SERVICE_TOKEN = "s".repeat(40);
delete process.env.FOUNDATION_GEOCODER;

const { geocodeRoute, lookup, standIn, upstream, trimHits } = await import("../src/geocode.ts");
const { upsertUser, createSession } = await import("../src/auth.ts");
const { setBoardRole } = await import("../src/roles.ts");
const { db } = await import("../src/db.ts");
const { closeBoards } = await import("../src/boards.ts");

after(() => {
  closeBoards();
  standIn();
});

const ada = upsertUser("ada@example.test", "Ada");
const boss = upsertUser("boss@example.test", "Boss");
db.prepare("update users set role = 'admin' where id = ?").run(boss.id);
const vic = upsertUser("vic@example.test", "Vic");
setBoardRole({ ...boss, role: "admin" }, "company", vic.id, "viewer");

const FERRY = [
  { place_id: 1, lat: "37.7955", lon: "-122.3937", name: "Ferry Building", display_name: "Ferry Building, 1 Ferry Building, San Francisco, California, United States", extratags: { secret: "x" }, osm_id: 99 },
  { place_id: 2, lat: "91", lon: "0", display_name: "not on Earth" },
  { place_id: 3, lat: "37.80", lon: "-122.41", display_name: "Pier 39, San Francisco" },
];

/** a stand-in upstream: records every address it was asked for, answers with `body` */
function upstreamSaying(body: unknown, status = 200) {
  const asked: Array<{ url: string; init: RequestInit }> = [];
  let now = 1_000_000;
  const slept: number[] = [];
  standIn({
    fetch: async (url, init) => {
      asked.push({ url, init });
      return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    },
    now: () => now,
    sleep: async (ms) => {
      slept.push(ms);
      now += ms;
    },
  });
  return { asked, slept, advance: (ms: number) => (now += ms) };
}

/** the route as index.ts calls it: the board in the address, the words in the body */
const ask = (q: string, headers: Record<string, string>, board = "company") =>
  geocodeRoute({ headers, method: "POST", url: `/api/geocode?board=${board}`, query: new URLSearchParams({ board }) } as never, async () => ({ q }));
const cookie = (userId: string) => ({ cookie: `foundation_session=${createSession(userId)}` });

beforeEach(() => {
  delete process.env.FOUNDATION_GEOCODER;
});

test("only a person who can change the grid looks an address up: an agent, the service token and a viewer are refused", async () => {
  const up = upstreamSaying(FERRY);
  const agentToken = createSession(ada.id, 3600_000, "agent");
  await assert.rejects(() => ask("Ferry Building", { authorization: `Bearer ${agentToken}` }), /needs a person/);
  await assert.rejects(() => ask("Ferry Building", { authorization: `Bearer ${"s".repeat(40)}` }), /needs a person/);
  await assert.rejects(() => ask("Ferry Building", cookie(vic.id)), /View only/);
  await assert.rejects(() => ask("Ferry Building", {}), /sign in/);
  assert.equal(up.asked.length, 0, "nothing refused reached the upstream");

  const answer = await ask("Ferry Building", cookie(ada.id));
  assert.equal(answer.source, "OpenStreetMap");
  assert.equal(up.asked.length, 1);
  // the viewer is a member wherever no one made them a viewer
  await ask("Pier 39", cookie(vic.id), "elsewhere");
});

test("the answer is trimmed to name, address, lat and lng; a place off the Earth is dropped", async () => {
  upstreamSaying(FERRY);
  const { hits } = await lookup("Ferry Building");
  assert.deepEqual(hits, [
    { name: "Ferry Building", address: FERRY[0].display_name, lat: 37.7955, lng: -122.3937 },
    { name: "Pier 39", address: "Pier 39, San Francisco", lat: 37.8, lng: -122.41 },
  ]);
  assert.ok(!JSON.stringify(hits).includes("secret"));
});

test("the request cannot steer the host: its words only ever travel as q to the configured host, and redirects are refused", async () => {
  const up = upstreamSaying([]);
  for (const words of ["http://127.0.0.1:4410/api/admin", "//169.254.169.254/latest/meta-data", "../../etc/passwd", "evil.example@10.0.0.1", "a b&format=xml&host=x"]) {
    await lookup(words);
    up.advance(2000);
  }
  for (const { url, init } of up.asked) {
    const u = new URL(url);
    assert.equal(u.origin, "https://nominatim.openstreetmap.org");
    assert.equal(u.pathname, "/search");
    assert.deepEqual([...u.searchParams.keys()].sort(), ["addressdetails", "format", "limit", "q"]);
    assert.equal(u.searchParams.get("format"), "jsonv2");
    assert.equal(init.redirect, "error");
    const ua = (init.headers as Record<string, string>)["user-agent"];
    assert.match(ua, /^Foundation-maps\//);
    assert.ok(!/@|ada|boss|example\.test/i.test(ua), "no one's details in the User-Agent");
  }
  assert.equal(new URL(up.asked[0].url).searchParams.get("q"), "http://127.0.0.1:4410/api/admin", "the words, as words");

  // an admin's own host is used as set; off is off; a setting that is not an address is off rather than a guess
  process.env.FOUNDATION_GEOCODER = "https://geo.office.example/nominatim/";
  assert.equal(upstream()!.source, "geo.office.example");
  await lookup("Harbour Street");
  assert.equal(up.asked.at(-1)!.url.split("?")[0], "https://geo.office.example/nominatim/search");
  process.env.FOUNDATION_GEOCODER = "off";
  assert.equal(upstream(), null);
  await assert.rejects(() => lookup("Harbour Street 2"), /off on this server/);
  process.env.FOUNDATION_GEOCODER = "file:///etc/passwd";
  assert.equal(upstream(), null);
  process.env.FOUNDATION_GEOCODER = "https://user:pw@geo.example";
  assert.equal(upstream(), null);
});

test("one request a second: lookups wait their turn, past the queue they are refused, and the same words come from the cache", async () => {
  // a sleep that never ends, so lookups pile up in the queue
  const asked: string[] = [];
  standIn({
    fetch: async (url) => (asked.push(url), new Response("[]")),
    now: () => 5_000_000,
    sleep: () => new Promise<void>(() => {}),
  });
  const first = await lookup("one"); // the first goes at once
  assert.deepEqual(first.hits, []);
  const pending = ["two", "three", "four", "five"].map((w) => lookup(w)); // each waits its second
  await assert.rejects(() => lookup("six"), /Too many address lookups/);
  assert.equal(asked.length, 1, "only the first went out in this second");
  void pending;

  // with a clock that moves, the waits are a second apart, and a repeat is the cache's
  const up = upstreamSaying(FERRY);
  await lookup("Ferry Building");
  await lookup("Pier 39");
  await lookup("Coit Tower");
  assert.deepEqual(up.slept, [1000, 1000]);
  await lookup("  ferry   BUILDING ");
  assert.equal(up.asked.length, 3, "the same words, asked again, come from the cache");
});

test("a bad upstream answer is a clean error", async () => {
  upstreamSaying({ error: "Unable to geocode" });
  await assert.rejects(() => lookup("nowhere"), (e: { status: number; message: string }) => e.status === 502 && /unexpected/.test(e.message));
  upstreamSaying("<html>busy</html>");
  await assert.rejects(() => lookup("nowhere"), (e: { status: number }) => e.status === 502);
  upstreamSaying([], 503);
  await assert.rejects(() => lookup("nowhere"), /answered 503/);
  upstreamSaying([], 429);
  await assert.rejects(() => lookup("nowhere"), /slow down/);
  standIn({ fetch: async () => Promise.reject(new Error("redirect")), sleep: async () => {} });
  await assert.rejects(() => lookup("nowhere"), /didn't answer/);
  upstreamSaying(FERRY);
  await assert.rejects(() => lookup(" "), /Type an address/);
  await assert.rejects(() => lookup("x".repeat(201)), /too long/);
  assert.throws(() => trimHits("nope"), /unexpected/);
});
