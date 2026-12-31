/** Signing in with Google leaves the page: what an email or a notification named is still there after (login/meetingReturn.ts). */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { rememberMeeting, restoreMeeting } from "../src/login/meetingReturn";
import { chatHref } from "../src/chat/window";
import { tapGrow } from "../src/lib/tapSize";

const kept = new Map<string, string>();
const at = (search: string, hash = "") => {
  Object.assign(globalThis, {
    window: { location: { search, hash } },
    sessionStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) },
  });
};
beforeEach(() => kept.clear());
const through = (search: string, hash = "", openChat = false) => {
  at(search, hash);
  rememberMeeting(openChat);
  return restoreMeeting();
};

test("a huddle, and a message in a conversation or a thread, come back; once", () => {
  assert.equal(through("?board=b_1&focus=o-2"), "?board=b_1&focus=o-2");
  assert.equal(through("", "#/chat/chat/ch_1a/at/42"), "#/chat/chat/ch_1a/at/42");
  assert.equal(through("", "#/chat/chat/ch_1a/thread/m_9/at/42"), "#/chat/chat/ch_1a/thread/m_9/at/42");
  assert.equal(through("", "", true), "#/chat");
  assert.equal(restoreMeeting(), "", "kept for one return only");
});

test("nothing else does: another page, another site, or words that aren't an address", () => {
  for (const hash of ["", "#/settings/general", "#/chatter", "#/chat/https://evil.example", "#/chat/a?b=c", "#/chat/%2e%2e", `#/chat/${"a".repeat(81)}`]) assert.equal(through("", hash), "", hash);
  assert.equal(through("?board=b_1"), "");
  assert.equal(through("?board=https://evil.example&focus=x"), "");
});

test("the installed app returns once to a conversation on its own page", () => {
  at("");
  const path = "#/chat/chat/ch_1/thread/m_9/at/42";
  const save = (target: string, until: number) => kept.set("foundation-meeting-return", JSON.stringify({ target, chatWindow: true, until }));
  save(path, Date.now() + 60_000);
  assert.equal(restoreMeeting(), "/chatform/index.html" + path);
  assert.equal(restoreMeeting(), "");
  assert.equal(chatHref(path), "/chatform/index.html" + path);
  for (const target of ["#/chat/a?b=c", "https://other.test", "#/settings"]) {
    save(target, Date.now() + 60_000);
    assert.equal(restoreMeeting(), "");
    assert.equal(chatHref(target), "/chatform/index.html#/chat");
  }
  save(path, Date.now() - 1);
  assert.equal(restoreMeeting(), "");
});

test("a button on a grid drawn small is laid out larger, never smaller, and within reason", () => {
  assert.equal(tapGrow(0.5), 2);
  assert.equal(tapGrow(1.6), 1);
  assert.equal(tapGrow(0.1), 2.5);
  assert.equal(tapGrow(0), 1);
});
