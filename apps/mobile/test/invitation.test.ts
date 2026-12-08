import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MALFORMED, joinLink, parseInvitation, type Invitation } from "../src/invitation.ts";

const ORIGIN = "http://192.168.1.20:4410";
const CODE = "q3Vx0dQ3Vx0dq3Vx0dQ3Vx0dq3Vx0dQ3Vx0dq3Vx0d_-"; // 43 characters, as 32 random bytes in base64url are

test("an invitation link gives its code, and only for the server this phone is connecting to", () => {
  assert.deepEqual(parseInvitation({ link: `${ORIGIN}/#/join/${CODE}`, email: "", short: "" }, ORIGIN), { ok: true, invitation: { code: CODE } });
  assert.deepEqual(parseInvitation({ link: `  ${CODE} `, email: "", short: "" }, ORIGIN), { ok: true, invitation: { code: CODE } });
  const other = parseInvitation({ link: `http://192.168.1.99:4410/#/join/${CODE}`, email: "", short: "" }, ORIGIN);
  assert.ok(!other.ok);
  assert.match(other.says, /192\.168\.1\.99:4410.*192\.168\.1\.20:4410/);
  assert.equal(parseInvitation({ link: `${ORIGIN}/#/join/short`, email: "", short: "" }, ORIGIN).ok, false);
  assert.equal(parseInvitation({ link: "hello", email: "", short: "" }, ORIGIN).ok, false);
  assert.deepEqual(joinLink(`${ORIGIN}/#/join/${CODE}`), { origin: ORIGIN, code: CODE });
  assert.equal(joinLink(ORIGIN), null);
});

test("an email and a short code give exactly the body the server takes", () => {
  assert.deepEqual(parseInvitation({ link: "", email: " Lin@Example.com ", short: " hq7rt-m4kwa " }, ORIGIN), { ok: true, invitation: { email: "lin@example.com", short: "hq7rt-m4kwa" } });
  assert.deepEqual(parseInvitation({ link: "", email: "", short: "" }, ORIGIN), { ok: false, says: MALFORMED });
  assert.equal(parseInvitation({ link: "", email: "lin", short: "HQ7RT-M4KWA" }, ORIGIN).ok, false);
  assert.equal(parseInvitation({ link: "", email: "lin@example.com", short: "HQ7RT" }, ORIGIN).ok, false);
});

// ---- the call itself: the script the native side runs inside the server's page (src-tauri/src/redeem.js) ----

const redeem = (0, eval)(readFileSync(new URL("../src-tauri/src/redeem.js", import.meta.url), "utf8")) as (invitation: Invitation, page: unknown) => Promise<void>;

function page(answer: { ok: boolean; status: number; json(): Promise<unknown> } | Error) {
  const calls: { url: string; init: RequestInit }[] = [];
  const went: string[] = [];
  return {
    calls,
    went,
    document: { body: { textContent: "", style: { cssText: "" } } },
    location: { replace: (to: string) => void went.push(to) },
    fetch: async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}

test("the invitation is exchanged once by POST /auth/invite, same-origin, as JSON in the body, and never in a URL", async () => {
  for (const invitation of [{ code: CODE }, { email: "lin@example.com", short: "HQ7RT-M4KWA" }] satisfies Invitation[]) {
    const p = page({ ok: true, status: 200, json: async () => ({ user: { id: "u_1" } }) });
    await redeem(invitation, p);
    assert.equal(p.calls.length, 1);
    const { url, init } = p.calls[0];
    assert.equal(url, "/auth/invite", "a path on the page's own origin");
    assert.equal(init.method, "POST");
    assert.equal(init.credentials, "same-origin");
    assert.deepEqual(init.headers, { "content-type": "application/json" });
    // exactly the server's body: no bearer, so the session comes back as the server's HttpOnly cookie and nowhere else
    assert.deepEqual(JSON.parse(String(init.body)), invitation);
    assert.deepEqual(p.went, ["/"], "then Foundation's page, with nothing of the invitation in its address");
    for (const secret of Object.values(invitation)) assert.ok(!url.includes(secret) && !p.went.join().includes(secret));
  }
});

test("a refused invitation goes back to the app with the server's own words, and without the invitation", async () => {
  const says = "That invitation has expired or was already used. Ask for a new one.";
  const p = page({ ok: false, status: 400, json: async () => ({ error: says }) });
  await redeem({ code: CODE }, p);
  assert.equal(p.went.length, 1);
  const back = new URL(p.went[0]);
  assert.equal(back.host, "connect.foundation-phone.invalid");
  assert.equal(back.searchParams.get("says"), says);
  assert.ok(!p.went[0].includes(CODE));
});

test("a server that does not answer the invitation goes back to the app with a plain sentence", async () => {
  const p = page(new TypeError("Load failed"));
  await redeem({ code: CODE }, p);
  assert.equal(new URL(p.went[0]).searchParams.get("says"), "The server did not answer the invitation.");
  const q = page({ ok: false, status: 502, json: async () => { throw new SyntaxError("not json"); } });
  await redeem({ code: CODE }, q);
  assert.equal(new URL(q.went[0]).searchParams.get("says"), "The server refused the invitation (502).");
});
