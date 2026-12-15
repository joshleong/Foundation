// Start a disposable local ChatForm with dev login and @normal.dev on its allowlist.
// Run with node apps/chatserver/tests/section.mjs. All requests stay on loopback.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";

const base = "http://127.0.0.1:" + Number(process.env.CHATFORM_PORT || 26555);
const root = "/api/sections/" + randomUUID();
async function request(who, path, body) {
  return fetch(base + path, {
    redirect: "error",
    method: body ? "POST" : "GET",
    headers: { ...(body && { "content-type": "application/json" }), ...(who && { authorization: "Bearer " + who.session }) },
    body: body && JSON.stringify(body),
  });
}
async function ok(who, path = root, body) {
  const response = await request(who, path, body);
  assert.equal(response.status, 200, path + " returned " + response.status);
  const data = await response.json();
  if (path.startsWith("/api/sections/")) {
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.deepEqual(data.me, { id: who.user.id, name: who.user.name });
    assert.doesNotMatch(JSON.stringify(data), /@normal\.dev|session|token|email/i);
  }
  return data;
}
const config = await ok(null, "/auth/config");
assert.ok(config.devLogin && !config.hosted && config.server === "chatform-rust");
const people = await Promise.all(Array.from({ length: 7 }, async (_, index) => ({
  ...await ok(null, "/auth/dev", { name: "Test " + index, email: "section" + index + "@normal.dev", bearer: true }),
  clientId: randomUUID(),
})));
const [first, second] = people;
const invite = { request_id: randomUUID(), text: "Review the layout", clientId: first.clientId };
assert.equal((await request(first, root+"/profiles",["unrelated@example.test"])).status,400);
assert.equal((await request(null,root+"/profiles",[])).status,401);
const presence = root + "/presence";
const notes = root + "/notes";
const joined = (who) => ({ clientId: who.clientId, state: "joined", cam: true, mic: false });
assert.equal((await request(null, root)).status, 401);
assert.equal((await request(first, "/api/sections/invalid")).status, 400);
assert.equal((await request(first, presence, { ...joined(first), clientId: "invalid" })).status, 400);
assert.equal((await request(first, presence, { ...joined(first), name: "Someone else" })).status, 422);
assert.deepEqual((await ok(first, presence, { ...joined(first), state: "watch" })).peers, []);
assert.equal((await request(first, notes, invite)).status, 403);
const seat = await ok(first, presence, { ...joined(first), portal: { x: -3, y: 2 } });
assert.deepEqual(seat.peers, [{ ...seat.me, cam: true, mic: false, clientId: first.clientId, portal: { x: 0, y: 1 } }]);
assert.deepEqual((await ok(second)).peers, seat.peers);
assert.equal((await request(second, presence, joined(first))).status, 409);
assert.equal((await request(first, presence, { ...joined(first), clientId: randomUUID() })).status, 409);
assert.equal((await request(first, notes, { ...invite, text: "   " })).status, 400);
assert.equal((await request(first, notes, { ...invite, text: "x".repeat(2001) })).status, 400);
assert.equal((await request(first, notes, { ...invite, email: "forged" })).status, 422);
assert.equal((await request(first, notes, {...invite, clientId:second.clientId})).status,403);
await Promise.all([ok(first, notes, invite), ok(first, notes, invite)]);
const { lines } = await ok(second);
assert.equal(lines.length, 1);
assert.equal(lines[0].text, invite.text);
assert.equal(lines[0].name, seat.me.name);
assert.deepEqual((await ok(second, "/api/sections/" + randomUUID())).lines, []);
const joins = await Promise.all(people.slice(1).map(person => request(person, presence, joined(person))));
assert.deepEqual(joins.map(r => r.status).sort(), [200, 200, 200, 200, 200, 409]);
const full = await ok(first, presence, { ...joined(first), cam: false, mic: true, portal: null });
assert.equal(full.peers.length, 6);
assert.deepEqual(full.peers.find(p => p.id === first.user.id), { ...seat.me, cam: false, mic: true, clientId: first.clientId });
const leave = { clientId: first.clientId, state: "leave" };
assert.equal((await ok(second, presence, leave)).peers.length, 6);
assert.equal((await ok(first, presence, leave)).peers.length, 5);
assert.equal((await request(first, notes, invite)).status, 403);
await ok(first, presence, joined(first));
await pause(14200);
assert.equal((await request(first, notes, invite)).status, 403);
const ended = await ok(first);
assert.deepEqual(ended.peers, []);
assert.deepEqual(ended.lines, lines);
console.log("Section access, presence, concurrent capacity, note retries, expiry and history passed.");
