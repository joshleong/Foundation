/**
 * ChatForm's full emoji set (src/chat/emojiSet.ts, emojiData.ts) and what a device keeps about it (emojiUse.ts): all of
 * Unicode's, each once, toned as Unicode spells it; found by name, by word and by what this person uses; a time, a port
 * or a year asks for nothing; the quick three keep their places.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { slackEmoji } from "@foundation/protocol";
import { ALL_EMOJI, shortcodeAt } from "../src/chat/emoji.ts";
import { byName, EMOJI_SET, EMOJI_TOTAL, emojiOf, nameOf, searchEmoji, withTone } from "../src/chat/emojiSet.ts";
import { byWorth, countUse, QUICK_FIRST, settleQuick, worth, type EmojiUse } from "../src/chat/emojiUse.ts";
import { findTrigger } from "../src/chat/logic.ts";

const DAY = 86_400_000;
const every = EMOJI_SET.flatMap((g) => g.emoji);
const first = (q: string, uses: EmojiUse[] = []) => searchEmoji(q, { uses, now: 0 })[0]?.char;

test("the whole set, each once, in the groups people know, every name one emoji's own", () => {
  assert.deepEqual(EMOJI_SET.map((g) => g.id), ["smileys", "people", "nature", "food", "activities", "travel", "objects", "symbols", "flags"]);
  assert.ok(every.length > 1900, `${every.length} emoji`);
  assert.equal(new Set(every.map((e) => e.char)).size, every.length);
  const names = every.flatMap((e) => e.names);
  assert.equal(new Set(names).size, names.length, "no name twice");
  for (const n of names) assert.match(n, /^[a-z0-9_+-]+$/);
  for (const e of ALL_EMOJI) assert.ok(emojiOf(e.char), `${e.char} is in it`);
});

test("with its tones it is every fully-qualified emoji Unicode lists", () => {
  const tones = (e: (typeof every)[number]) => (e.shape ? 5 + (e.shape.two ? 20 : 0) : 0);
  assert.equal(every.reduce((n, e) => n + 1 + tones(e), 0), EMOJI_TOTAL);
  assert.equal(withTone(byName("+1")!, 3), "👍🏽");
  assert.equal(withTone(byName("point_up")!, 1), "☝🏻", "the tone takes the place of its FE0F");
  assert.equal(withTone(byName("woman-lifting-weights")!, 5), "🏋🏿‍♀️");
  assert.equal(withTone(byName("tada")!, 5), "🎉", "one that takes none stays itself");
  assert.equal(withTone(byName("+1")!, 0), "👍");
  assert.equal(nameOf("👍🏽"), ":+1:", "a toned one is found by its own name");
  assert.equal(nameOf("🫱🏻‍🫲🏿"), ":handshake:", "and two people of two tones");
});

test("Slack's shortcodes, and the words people here already type, name the same ones", () => {
  for (const code of ["+1", "tada", "eyes", "fire", "rocket", "white_check_mark", "pray", "joy", "thinking_face", "100", "heart"]) assert.equal(byName(code)?.char, slackEmoji(code), code);
  for (const e of ALL_EMOJI) assert.ok(byName(e.names[0]), e.names[0]);
  assert.equal(byName("ship")?.char, "🚢", "an emoji's own name before a word for another");
  assert.equal(byName("thanks")?.char, "🙏");
});

test("found by name, by the start of one, by a word in one and by words for it", () => {
  assert.equal(first("tada"), "🎉");
  assert.equal(first(":heart:"), "❤️");
  assert.equal(first("thumb"), "👍");
  assert.equal(first("fox"), "🦊");
  assert.ok(searchEmoji("celebrate").some((e) => e.char === "🎉"), "a word for it");
  assert.equal(first("red heart"), "❤️", "several words must all fit");
  assert.equal(first("germany"), "🇩🇪");
  assert.deepEqual(searchEmoji("zzzz"), []);
});

test("what this person uses comes first among those that fit nearly as well, never over an exact name", () => {
  const uses: EmojiUse[] = [{ char: "🎢", n: 0, at: 0 }, { char: "😍", n: 12, at: 0 }, { char: "👎🏽", n: 9, at: 0 }];
  assert.equal(first("hea", uses), "😍");
  assert.notEqual(first("hea"), "😍");
  assert.equal(first("heart", uses), "❤️", "typed in full, it is that one");
  assert.equal(first("thumb", uses), "👎", "a toned use counts for its emoji");
});

test("a time, a port, a year and a URL ask for no emoji; a number that is one's whole name does", () => {
  for (const typed of ["at 10:30", "10:30", "see http://x", "https://example.com:80", "ratio 3:1", "a:b"]) assert.equal(findTrigger(typed, typed.length), null, typed);
  for (const q of ["30", "2030", "80"]) assert.deepEqual(searchEmoji(q), [], q);
  assert.equal(first("100"), "💯");
  const find = (n: string) => byName(n)?.char ?? null;
  assert.equal(shortcodeAt("at 10:100:", find), null);
  assert.deepEqual(shortcodeAt("look :fox_face:", find), { length: 10, char: "🦊" });
});

test("a use counts one and halves in 30 days, so the list follows what is used now", () => {
  let uses: EmojiUse[] = [];
  for (let i = 0; i < 4; i++) uses = countUse(uses, "🚀", 0);
  uses = countUse(uses, "🐛", 90 * DAY);
  assert.equal(worth(uses.find((u) => u.char === "🚀")!, 90 * DAY), 0.5);
  assert.deepEqual(byWorth(uses, 90 * DAY).map((u) => u.char), ["🐛", "🚀"]);
  for (const e of every.slice(0, 200)) uses = countUse(uses, e.char, 90 * DAY);
  assert.equal(uses.length, 80);
});

test("the quick three: the most used, each keeping its place while it stays", () => {
  assert.deepEqual(settleQuick([], []), QUICK_FIRST);
  const one = settleQuick(QUICK_FIRST, ["🎉"]);
  assert.deepEqual(one, ["👍", "✅", "🎉"], "the newcomer takes the place of the one that left");
  assert.deepEqual(settleQuick(one, ["🎉", "✅", "👍"]), one, "a new order moves nothing");
  assert.deepEqual(settleQuick(one, ["🎉", "🚀", "🐛"]), ["🚀", "🐛", "🎉"]);
});
