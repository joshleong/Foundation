import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { shellDoor } from "../src/door.ts";
import { LOOKS, lookOf } from "../src/looks.tsx";
import { CARDS, pretendVault } from "../src/pretend.ts";

const src = new URL("../src/", import.meta.url);
const read = (f: string) => readFileSync(new URL(f, src), "utf8");
const root = new URL("../../../", import.meta.url);

test("everything the page asks, the shell answers, and nothing more is let through", () => {
  const asked = new Set<string>();
  const door = shellDoor(async (cmd) => (asked.add(cmd.replace("plugin:vault|", "")), new ArrayBuffer(0)), () => () => {});
  for (const [name, fn] of Object.entries(door)) if (name !== "on") void (fn as (...a: unknown[]) => unknown)([], []);
  const built = readFileSync(new URL("crates/foundation-vault-tauri/build.rs", root), "utf8");
  const commands = [...built.slice(0, built.indexOf("];")).matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...asked].sort(), commands.sort());
  const allowed = readFileSync(new URL("crates/foundation-vault-tauri/permissions/default.toml", root), "utf8");
  for (const c of commands) assert.ok(allowed.includes(`"allow-${c.replaceAll("_", "-")}"`), c);
});

test("the sheet is on tokens only", () => {
  const css = read("vault.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
  assert.doesNotMatch(css, /z-index:\s*\d/);
  assert.doesNotMatch(css, /transition:[^;]*(background|color)/);
  const tokens = readFileSync(new URL("packages/ui/src/tokens.css", root), "utf8");
  const own = new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  // set by the page, where the size or the pointer is known
  for (const name of ["--card-h", "--i", "--mx"]) own.add(name);
  for (const [, name] of css.matchAll(/var\((--[a-z0-9-]+)/g)) assert.ok(own.has(name) || tokens.includes(`${name}:`), `${name} isn't a token`);
});

test("no source writes a colour of its own, a secret to the console, or anything to the page's own storage", () => {
  for (const f of readdirSync(src)) {
    const s = read(f);
    if (f !== "vault.css") assert.doesNotMatch(s, /#[0-9a-f]{6}\b/i, f);
    assert.doesNotMatch(s, /console\.|localStorage|sessionStorage|indexedDB/, f);
  }
});

test("white words are readable on every dye", () => {
  const tokens = readFileSync(new URL("packages/ui/src/tokens.css", root), "utf8");
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const { tint, name } of Object.values(LOOKS)) {
    const hex = tokens.match(new RegExp(`--vault-${tint}: (#[0-9a-f]{6})`))?.[1];
    assert.ok(hex, tint);
    const ratio = 1.05 / (light(hex) + 0.05);
    assert.ok(ratio >= 4.5, `${name}: ${ratio.toFixed(2)}`);
  }
});

test("a look nobody here knows falls back to its kind", () => {
  assert.equal(lookOf("something-new", "computer"), LOOKS.computer);
  assert.equal(lookOf("constructor", "secret"), LOOKS.secret);
});

test("the pretend vault tells the page no more than the real one does", async () => {
  const door = pretendVault({ is: "open", cards: CARDS });
  const cards = await door.cards();
  assert.ok(cards.every((c) => c.fields.every((f) => (f.value === null) === f.secret)));
  assert.doesNotMatch(JSON.stringify(cards), /example-not-a-key|example-password|example-passcode/);
  // an untouched secret line survives an edit the page never saw it in
  const c = cards.find((x) => x.id === "c6")!;
  const id = await door.save({ id: c.id, at: c.at, kind: c.kind, look: c.look, title: "Renamed", fields: c.fields.map((f, i) => ({ label: f.label, secret: f.secret, value: f.value, keep: f.value === null ? i : null })) });
  assert.equal(await door.reveal(id, 0), "example-password-2");
});
