/**
 * Which guide card a refused key gets (lib/keyGuides.ts, 2026-12-09): the server's code picks the title, the steps,
 * the drawing and the action; the body is always the server's own sentence; a code nobody knows is a plain error.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { errorGuide, guideForKeyError } from "../src/lib/keyGuides";

const GEMINI = { label: "Gemini", company: "Google", keyPage: "https://aistudio.google.com/apikey" };
const CODES = ["key-shape", "key-refused", "key-no-api", "key-restricted", "key-no-billing", "vendor-answer", "vendor-unreachable"];

test("every code the server sends has its own card: an error, the server's words as the body, two or three steps", () => {
  const titles = new Set<string>();
  for (const code of CODES) {
    const g = guideForKeyError(GEMINI, { message: `the server said ${code}`, code, status: 400 }, { open: () => {}, retry: () => {} });
    assert.equal(g.tone, "error", code);
    assert.equal(g.code, code);
    assert.equal(g.body, `the server said ${code}`);
    assert.ok(g.steps && g.steps.length >= 2 && g.steps.length <= 3, `${code} has 2 or 3 steps`);
    assert.ok(g.action, `${code} has an action`);
    assert.ok(g.title.length > 0 && g.title.length <= 60, `${code}'s title is short`);
    titles.add(g.title);
  }
  assert.equal(titles.size, CODES.length);
});

test("a key the vendor doesn't know: copy it again from the vendor's page, which the action opens", () => {
  const opened: string[] = [];
  const g = guideForKeyError(GEMINI, { message: "Google doesn't know that key.", code: "key-refused" }, { open: (u) => opened.push(u) });
  assert.equal(g.title, "Google doesn't know that key");
  assert.deepEqual(g.steps, ["Press the copy button beside the key on aistudio.google.com", "Paste it here whole", "Check and store again"]);
  assert.equal(g.action?.label, "Open aistudio.google.com");
  assert.equal(g.art, "key-off");
  g.action?.onPress();
  assert.deepEqual(opened, [GEMINI.keyPage]);
});

test("each refusal has the drawing of what to do about it", () => {
  const art = (code: string) => guideForKeyError(GEMINI, { message: "m", code }).art;
  assert.equal(art("key-no-api"), "switch");
  assert.equal(art("key-restricted"), "lock");
  assert.equal(art("key-no-billing"), "coin");
  assert.equal(art("vendor-unreachable"), "plug");
});

test("the vendor can't be reached: the action is Try again, and it is the caller's", () => {
  let tried = 0;
  const g = guideForKeyError(GEMINI, { message: "Couldn't reach Google to check the key, so it wasn't saved.", code: "vendor-unreachable", status: 502 }, { retry: () => tried++ });
  assert.equal(g.title, "Can't reach Google");
  assert.equal(g.action?.label, "Try again");
  g.action?.onPress();
  assert.equal(tried, 1);
});

test("an action nobody can perform is left off the card", () => {
  assert.equal(guideForKeyError(GEMINI, { message: "m", code: "key-refused" }).action, undefined);
  assert.equal(guideForKeyError(GEMINI, { message: "m", code: "vendor-unreachable" }, { open: () => {} }).action, undefined);
});

test("a code nobody knows, or none: a plain error card with the message", () => {
  for (const err of [{ message: "Only an admin stores the key.", status: 403 }, { message: "Something else.", code: "brand-new" }]) {
    const g = guideForKeyError(GEMINI, err, { open: () => {}, retry: () => {} });
    assert.equal(g.tone, "error");
    assert.equal(g.body, err.message);
    assert.equal(g.steps, undefined);
    assert.equal(g.action, undefined);
  }
  assert.deepEqual(errorGuide("The key wasn't stored", "No."), { tone: "error", title: "The key wasn't stored", body: "No." });
});

test("the vendor's name and page are the card's, whoever the vendor is", () => {
  const g = guideForKeyError({ label: "ChatGPT", company: "OpenAI", keyPage: "https://platform.openai.com/api-keys" }, { message: "m", code: "key-no-billing" }, { open: () => {} });
  assert.equal(g.title, "OpenAI can't charge that key's account");
  assert.equal(g.action?.label, "Open platform.openai.com");
});
