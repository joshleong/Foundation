/**
 * The company's own emoji in words (src/chat/companyEmojiText.ts): drawn only where a name stands by itself and is one,
 * never inside code, a link's address or a time; an archived one is still drawn; and what a chat server must say to have them.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import type { CompanyEmoji } from "@foundation/protocol";
import { drawCompanyEmoji, searchCompanyEmoji } from "../src/chat/companyEmojiText.ts";
import { chatCan } from "../src/chat/serverLogic.ts";

const e = (name: string, more: Partial<CompanyEmoji> = {}): CompanyEmoji => ({ id: `ce_${name}`, name, by: { id: "u", name: "Ada" }, createdAt: 0, animated: false, archivedAt: null, ...more });
const known = new Map([e("shipit"), e("rev_c"), e("old", { archivedAt: 1 }), e("dance", { animated: true }), e("30")].map((x) => [x.name, x]));
const names = (html: string) => [...drawCompanyEmoji(html, known).matchAll(/<img [^>]*alt="(:[^"]+:)"/g)].map((m) => m[1]);

test("a name by itself is its picture, side by side and beside a mark too; an archived one as well", () => {
  assert.deepEqual(names("<p>:shipit: now (:rev_c:), :shipit::dance: and :old:!</p>"), [":shipit:", ":rev_c:", ":shipit:", ":dance:", ":old:"]);
});

test("a name nobody added, a time, an address, code and a tag's own words stay as typed", () => {
  for (const html of ["<p>:nope: and :shipit</p>", "<p>10:30:15</p>", "<p>http://x:30:</p>", "<p>a:shipit:b</p>", "<pre><code>:shipit:</code></pre>", '<a href="https://a.b/:shipit:">x</a>']) assert.equal(drawCompanyEmoji(html, known), html, html);
  assert.equal(drawCompanyEmoji("<p>:shipit:</p>", new Map()), "<p>:shipit:</p>", "a server without them keeps the text");
});

test("one that moves holds still for a reader who asks for less motion", () => {
  assert.match(drawCompanyEmoji(":dance:", known), /<source media="\(prefers-reduced-motion: reduce\)" srcset="[^"]*still=1">/);
  assert.doesNotMatch(drawCompanyEmoji(":shipit:", known), /source/);
});

test("found by the start of a name, a word in it, then any part of it", () => {
  const list = [e("big_ship"), e("shipit"), e("ship"), e("friendship"), e("dance")];
  assert.deepEqual(searchCompanyEmoji("ship", list).map((x) => x.name), ["ship", "shipit", "big_ship", "friendship"]);
  assert.deepEqual(searchCompanyEmoji("", list), []);
});

test("a chat server has them only when it says so", () => {
  assert.equal(chatCan(false, null, "company-emoji"), true);
  assert.equal(chatCan(true, null, "company-emoji"), false);
  assert.equal(chatCan(true, ["files"], "company-emoji"), false);
  assert.equal(chatCan(true, ["company-emoji"], "company-emoji"), true);
  // the GIF shelf is asked the same way
  assert.deepEqual([chatCan(false, null, "gifs"), chatCan(true, ["files"], "gifs"), chatCan(true, ["gifs"], "gifs")], [true, false, true]);
});
