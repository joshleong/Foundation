/**
 * The browser's half of a sign-in (signinpage.ts): the page wears Foundation's tokens written out by hand, because
 * it loads nothing, so they are held here to the real ones; the figure it draws is the one the app draws and the
 * chat server draws (apps/chatserver/tests/signin-figure.json); and it runs no script and shows names as text.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SIGN_IN_ALPHABET, figurePath, signInFigure } from "@foundation/protocol";
import { SIGN_IN_CSS } from "../src/signinpagecss.ts";
import { askPage, endPage } from "../src/signinpage.ts";

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");

test("the page's colours are the tokens', by day and by night", () => {
  const tokens = read("packages/ui/src/tokens.css");
  const [day, night] = [...SIGN_IN_CSS.matchAll(/:root \{([^}]*)\}/g)].map((m) => Object.fromEntries([...m[1].matchAll(/--([\w-]+): (#\w+);/g)].map((x) => [x[1], x[2]])));
  assert.ok(Object.keys(day).length >= 10);
  assert.deepEqual(Object.keys(night), Object.keys(day));
  for (const name of Object.keys(day)) {
    const token = tokens.match(new RegExp(`--color-${name}: color-mix\\(in srgb, (#\\w+) [^,]*, (#\\w+)\\)`));
    assert.ok(token, `--color-${name} is a token`);
    assert.deepEqual([night[name], day[name]], [token[1], token[2]], name);
  }
});

test("both servers carry the same styles", () => {
  assert.equal(SIGN_IN_CSS, read("apps/chatserver/src/signinPage.css"), "run node apps/chatserver/signin-page.mjs");
});

test("a code draws one figure, the same here as on the chat server", () => {
  const fixture = JSON.parse(read("apps/chatserver/tests/signin-figure.json")) as Record<string, [number, number][]>;
  for (const [code, stars] of Object.entries(fixture)) assert.deepEqual(signInFigure(code).map((s) => [s.x, s.y]), stars, code);
  assert.match(read("apps/chatserver/src/app_signin.rs"), new RegExp(`"${SIGN_IN_ALPHABET}"`));
  // every character has a place of its own, wherever it falls in the code
  for (let at = 0; at < 8; at++) {
    const places = new Set([...SIGN_IN_ALPHABET].map((c) => JSON.stringify(signInFigure("A".repeat(at) + c)[at])));
    assert.equal(places.size, SIGN_IN_ALPHABET.length, `character ${at + 1}`);
  }
});

test("the ask names the person as text, shows the code and its figure, and has both presses", () => {
  const page = askPage({ name: `<img src=x onerror="1">`, email: "ada@example.co" }, "HM7Q-4KXT", "/auth/x");
  assert.ok(!page.includes("<img"));
  assert.ok(!/<script/i.test(page));
  assert.ok(page.includes("HM7Q-4KXT"));
  assert.ok(page.includes(figurePath(signInFigure("HM7Q-4KXT"))));
  assert.match(page, /This is me, sign that app in/);
  assert.match(page, /Not me/);
  // an app from before the figure shows none: the page asks a person to match the code alone
  assert.ok(!/figure|stars/i.test(page.replace(/<style>[\s\S]*?<\/style>/, "").replace(/<[^>]*>/g, "")));
});

test("each ending has its own mark, so its colour is never the only sign", () => {
  const marks = (["ok", "quiet", "bad"] as const).map((tone) => endPage("Title", "Words", tone).match(/<(?:path|g)[^>]*class="mark"[^>]*>/)?.[0]);
  assert.ok(marks.every(Boolean));
  assert.equal(new Set(marks).size, 3);
});
