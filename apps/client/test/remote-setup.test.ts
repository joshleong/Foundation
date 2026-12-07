/**
 * Settings → Remote (2026-12-05): the steps for setting up the computer you're on, picked by what its browser says.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { REMOTE_OSES, SETUP, thisOs } from "../src/settings/remoteSetup.ts";

test("the computer is told from its browser", () => {
  assert.equal(thisOs("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", "MacIntel"), "mac");
  assert.equal(thisOs("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36", "Win32"), "windows");
  assert.equal(thisOs("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36", "Linux x86_64"), "linux");
  assert.equal(thisOs("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36", "Linux armv8l"), "mac", "a phone isn't set up from here");
});

test("every computer starts on the tailnet and says what the card will ask", () => {
  for (const { id } of REMOTE_OSES) {
    const steps = SETUP[id];
    assert.match(steps[0].title, /tailnet/);
    assert.ok(steps.some((s) => /sign-in|password/i.test(s.title + s.detail)), id);
    for (const s of steps) if (s.link) assert.match(s.link.url, /^https:\/\//, "the desktop app opens https only");
  }
  assert.match(SETUP.mac.map((s) => s.detail).join(" "), /short account name/);
});

test("which computers ask to be set up, and Not now waits a week", async () => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const { needsSetup, snooze, snoozed, SCREEN_LABEL, SCREEN_DOT } = await import("../src/settings/remoteScreens.ts");
  assert.equal(needsSetup({ state: "off", note: "" }), true);
  assert.equal(needsSetup({ state: "rdp", note: "" }), true, "a PC with only Remote Desktop on still needs VNC");
  for (const state of ["ready", "offline", "phone"] as const) assert.equal(needsSetup({ state, note: "" }), false, state);
  assert.equal(needsSetup(undefined), false, "no answer asks nothing");
  for (const state of ["ready", "off", "rdp", "offline", "phone"] as const) assert.ok(SCREEN_LABEL[state] && state in SCREEN_DOT, state);
  const now = 1_000_000;
  assert.equal(snoozed(now), false);
  snooze(7, now);
  assert.equal(snoozed(now + 6 * 86_400_000), true);
  assert.equal(snoozed(now + 8 * 86_400_000), false);
  delete (globalThis as { localStorage?: unknown }).localStorage;
});
