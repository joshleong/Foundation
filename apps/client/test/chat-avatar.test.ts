import { test } from "node:test";
import assert from "node:assert/strict";
import { DETAILS, portraitSource, profileKey, readLook, startingLook } from "../src/chat/gatherLook";
import { colours, swatchOrder } from "../src/panels/figureColours";
import { HAIRS, togetherLooks } from "../src/panels/togetherLooks";

test("the proposed avatar starts with the same hair and color as a solo huddle", () => {
  const [{ hue, hair }] = togetherLooks(["Kai Moreno"]);
  assert.deepEqual(startingLook("Kai Moreno"), { hue, hair, detail: "plain" });
});

test("all avatar combinations round-trip without trusting extra fields or out-of-range choices", () => {
  assert.deepEqual([...swatchOrder].sort(), colours.map((_, n) => n));
  for (const hue of swatchOrder) {
    for (let hair = 0; hair < HAIRS; hair++) {
      for (const detail of DETAILS) {
        const look = { hue, hair, detail };
        assert.deepEqual(readLook(JSON.stringify({ ...look, name: "not kept", id: "other" })), look);
      }
    }
  }
  for (const raw of [null, "skipped", "null", "{", "{}", "[]"]) assert.equal(readLook(raw), undefined);
  for (const bad of [{ hue: colours.length }, { hair: HAIRS }, { hue: -1 }, { hair: 1.5 }, { hue: "0" }, { detail: "other" }]) {
    assert.equal(readLook(JSON.stringify({ ...startingLook("Kai"), ...bad })), undefined);
  }
});

test("a separate chat identity only draws its own device choice, never a Foundation namesake", () => {
  const server = "https://chat.example";
  const me = { id: "member" };
  const local = { loaded: true, remote: false, me };
  const separate = { ...local, remote: true };
  assert.notEqual(profileKey(server, me.id), profileKey("https://another.example", me.id));
  assert.notEqual(profileKey(server, me.id), profileKey(server, "different"));
  assert.notEqual(profileKey(server + ":8080", me.id), profileKey(server, "8080:" + me.id));
  assert.equal(portraitSource({ ...local, loaded: false }, me.id), undefined);
  assert.equal(portraitSource(local, "other"), "foundation");
  assert.equal(portraitSource(separate, "other"), undefined);
  assert.equal(portraitSource(separate, me.id), "device");
  assert.equal(portraitSource({ ...separate, me: null }, me.id), undefined);
});
