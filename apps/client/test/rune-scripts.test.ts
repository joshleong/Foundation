/**
 * Rune's look, live from the dev server (rune/scripts.ts): what the wasm is handed, how its
 * answers are read, and that a wasm built without `hot` is left alone. The files reaching it
 * through Vite are checked in a browser, not here.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { errorLine, getScripts, isHot, liveScripts, parseResult, parseStatus, scriptPayload } from "../src/rune/scripts";

test("the payload is every file by its name, in name order whatever order they came in", () => {
  const a = { "../../../rune/ui/kit.rhai": "fn kit() {}", "../../../rune/ui/board.rhai": "fn card(c, ui) {}" };
  const b = Object.fromEntries(Object.entries(a).reverse());
  assert.equal(scriptPayload(a), '{"board.rhai":"fn card(c, ui) {}","kit.rhai":"fn kit() {}"}');
  assert.equal(scriptPayload(b), scriptPayload(a));
});

test("with no files there is nothing to hand over: the wasm keeps the ones it carries", () => {
  assert.equal(scriptPayload({}), null);
});

test("an empty answer took; anything else is an error, with as much of the place as it gives", () => {
  assert.equal(parseResult(""), null);
  assert.deepEqual(parseResult('{"file":"board.rhai","line":12,"message":"Unknown token"}'), { file: "board.rhai", line: 12, message: "Unknown token" });
  assert.deepEqual(parseResult('{"file":null,"line":null,"message":"Too many operations"}'), { message: "Too many operations" });
  assert.deepEqual(parseResult("not json"), { message: "not json" });
  assert.equal(parseResult("{}")?.message, "The scripts were refused, without a reason");
});

test("an error reads as one line", () => {
  assert.equal(errorLine({ file: "board.rhai", line: 12, message: "Unknown token" }), "board.rhai:12 Unknown token");
  assert.equal(errorLine({ file: "board.rhai", message: "Unknown token" }), "board.rhai Unknown token");
  assert.equal(errorLine({ message: "Unknown token" }), "Unknown token");
});

test("the status gives the generation, the parts and the error; one that can't be read is null", () => {
  assert.deepEqual(parseStatus('{"generation":3,"components":["card"],"error":null}'), { generation: 3, components: ["card"], error: null });
  assert.deepEqual(parseStatus('{"generation":3,"components":[],"error":{"file":"a.rhai","line":1,"message":"no"}}')?.error, { file: "a.rhai", line: 1, message: "no" });
  assert.equal(parseStatus("{}"), null);
  assert.equal(parseStatus(""), null);
});

test("a wasm built without `hot` is left alone, and says nothing", () => {
  const plain = { mount() {}, setScene() {} };
  assert.equal(isHot(plain), false);
  liveScripts(plain)();
  assert.equal(getScripts(), null);
});

test("only the dev server's client starts it, and the desktop build never asks for a hot wasm", () => {
  const host = readFileSync(new URL("../src/rune/host.ts", import.meta.url), "utf8");
  assert.match(host, /if \(import\.meta\.env\.DEV\) offs\.push\(liveScripts\(m\)\)/);
  const { scripts } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { scripts: Record<string, string> };
  for (const name of ["build", "build:beta", "build:desktop"]) assert.doesNotMatch(scripts[name], /--(hot|dev)\b/);
});
