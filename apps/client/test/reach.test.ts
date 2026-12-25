/** What reaches a person elsewhere, this window's side (chat/reachLogic.ts), and what wakes a device (public/sw.js). */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { deviceLabel, hereDetail, minutesOf, pauseUntil, pushHere, quietHere, timeOf } from "../src/chat/reachLogic.ts";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const PIXEL = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0";

test("which browsers can be woken, and what an iPhone needs first", () => {
  const b = { secure: true, worker: true, push: true, permission: "default", agent: PIXEL, touch: 5, installed: false };
  assert.equal(pushHere(b), "yes");
  assert.equal(pushHere({ ...b, permission: "denied" }), "blocked");
  assert.equal(pushHere({ ...b, secure: false }), "no");
  assert.equal(pushHere({ ...b, push: false }), "no");
  assert.equal(pushHere({ ...b, agent: IPHONE, push: false }), "install", "Safari has no push until it is on the Home Screen");
  assert.equal(pushHere({ ...b, agent: IPAD }), "install", "an iPad calls itself a Mac");
  assert.equal(pushHere({ ...b, agent: IPAD, touch: 0 }), "yes", "a Mac is a Mac");
  assert.equal(pushHere({ ...b, agent: IPHONE, installed: true }), "yes");
  assert.match(hereDetail("install", false), /Home Screen/);
});

test("a device names itself", () => {
  assert.equal(deviceLabel(IPHONE, 5), "Safari on iPhone");
  assert.equal(deviceLabel(IPAD, 5), "Safari on iPad");
  assert.equal(deviceLabel(PIXEL, 5), "Chrome on Android");
  assert.equal(deviceLabel(EDGE), "Edge on Windows");
});

test("hours and pauses", () => {
  assert.equal(timeOf(1320), "22:00");
  assert.equal(minutesOf("07:05"), 425);
  assert.equal(minutesOf("25:00"), null);
  assert.equal(quietHere(1320, 420).to, 420);
  const noon = new Date(2026, 11, 24, 12, 30);
  assert.equal(pauseUntil("hour", noon), noon.getTime() + 3600_000);
  assert.equal(new Date(pauseUntil("evening", noon)).getHours(), 18);
  assert.equal(new Date(pauseUntil("evening", new Date(2026, 11, 24, 20))).getDate(), 25);
  assert.equal(new Date(pauseUntil("tomorrow", noon)).getHours(), 9);
});

/** the worker run as a browser runs it, with what it was given and what it showed */
async function woken(answer: () => Promise<unknown>, up: string[] = []) {
  const on: Record<string, (e: unknown) => void> = {};
  const shown: Array<{ title: string; tag: string; body: string; url: string }> = [];
  const asked: string[] = [];
  const self = {
    addEventListener: (k: string, f: (e: unknown) => void) => (on[k] = f),
    location: { origin: "https://f.example" },
    registration: {
      showNotification: async (title: string, o: { tag: string; body: string; data: { url: string } }) => void shown.push({ title, tag: o.tag, body: o.body, url: o.data.url }),
      getNotifications: async () => up.map((tag) => ({ tag })),
    },
    clients: {},
  };
  vm.runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), { self, URL, Set, Array, fetch: (u: string) => (asked.push(u), answer()) });
  let done: Promise<unknown> = Promise.resolve();
  on.push({ waitUntil: (p: Promise<unknown>) => (done = p) });
  await done;
  return { shown, asked };
}
const says = (notes: unknown, trying = false) => async () => ({ ok: true, json: async () => ({ notes, trying }) });
const note = (id: string, at: number, why = "direct") => ({ id, title: `t ${id}`, body: "", url: `https://f.example/#/chat/${id}`, why, at });

test("woken, a device shows what its server says, newest on top, and never the same one twice", async () => {
  const { shown, asked } = await woken(says([note("b", 2), note("a", 1)]));
  assert.deepEqual(asked, ["/api/chat/reach/waiting"]);
  assert.deepEqual(shown.map((n) => n.tag), ["chatform:a", "chatform:b"]);
  assert.deepEqual((await woken(says([note("b", 2), note("a", 1)]), ["chatform:a"])).shown.map((n) => n.tag), ["chatform:b"]);
});

test("woken, a device always shows something: signed out, out of reach, tried, or already read", async () => {
  assert.match((await woken(async () => ({ ok: false }))).shown[0].body, /Someone is trying to reach you/);
  assert.equal((await woken(async () => Promise.reject(new Error("offline")))).shown.length, 1);
  assert.match((await woken(says([], true))).shown[0].title, /can reach you here/);
  // read somewhere else between the push and the asking: never taken for a trial
  assert.match((await woken(says([]))).shown[0].body, /seen everything/);
  assert.equal((await woken(says([note("a", 1)]), ["chatform:a"])).shown.length, 1);
});
