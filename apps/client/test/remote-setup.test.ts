/** Settings → Remote (2026-12-11): the steps that put a JetKVM on the tailnet. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { KVM_SETUP } from "../src/settings/remoteSetup.ts";

test("a JetKVM gets its password before it joins the tailnet, and no step asks for a VNC server", () => {
  const at = (re: RegExp) => KVM_SETUP.findIndex((s) => re.test(s.detail));
  assert.ok(at(/Enable Password/) >= 0 && at(/Enable Password/) < at(/Enable Tailscale/));
  assert.doesNotMatch(JSON.stringify(KVM_SETUP), /vnc/i);
  for (const s of KVM_SETUP) if (s.link) assert.match(s.link.url, /^https:\/\//);
});
