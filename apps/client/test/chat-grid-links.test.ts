import { test } from "node:test";
import assert from "node:assert/strict";
import { gridLinksIn } from "../src/chat/gridLinks.ts";

const here = "https://app.example.test";
const server = "https://grid.example.test";

test("only links for the current Foundation are offered for preview, once per destination", () => {
  const card = "/?board=studio&focus=n_a1";
  assert.deepEqual(gridLinksIn(`[Spec](${here}${card}) and ${card}. <${server}/?board=shop#/board>\n?board=third\n/?board=fourth`, here, server), [
    { board: "studio", object: "n_a1", label: "n_a1" },
    { board: "shop", label: "shop" },
    { board: "third", label: "third" },
  ]);
  for (const path of ["/", "/index.html", "/lobby.html", "/chatform/index.html"]) {
    assert.equal(gridLinksIn(`${here}${path}?focus=s-1&board=studio`, here)[0]?.object, "s-1");
  }
});

test("credentials, unexpected routes, code, malformed ids and lookalike hosts stay plain text", () => {
  for (const text of [
    "https://evil.example.test/?board=studio", "https://app.example.test.evil/?board=studio",
    "https://user@app.example.test/?board=studio", "https://app.example.test@evil.example.test/?board=studio",
    "//app.example.test/?board=studio", "/other/?board=studio", here + "/auth?board=studio",
    "/?board=studio&board=other", "/?board=studio&focus=", "/?board=studio&focus=n&focus=b",
    "/?board=studio&code=2", "/?board=studio#/chat", "/?board=studio&focus=%2Fprivate",
    "/?board=studio&focus=../", "/?board=" + "a".repeat(201), "`/?board=example`", "```\n/?board=example\n```",
  ]) assert.deepEqual(gridLinksIn(text, here), [], text);
});
