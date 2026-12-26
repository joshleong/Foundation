/**
 * Who may reach the vault (docs/vault.md): the clipboard's own window and nothing else. The main window
 * draws other people's grids, chat and pages; the Beta shell has no vault; on the phone a server's page
 * has no commands at all.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const root = new URL("../../../", import.meta.url);
type Capability = { windows?: string[]; webviews?: string[]; permissions: (string | { identifier: string })[]; remote?: { urls: string[] } };
const capabilities = (shell: string) => {
  const dir = new URL(`${shell}/src-tauri/capabilities/`, root);
  return readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => ({ f, c: JSON.parse(readFileSync(new URL(f, dir), "utf8")) as Capability }));
};
const grantsVault = (c: Capability) => c.permissions.some((p) => /^vault:/.test(typeof p === "string" ? p : p.identifier));

test("only the clipboard's own window is granted the vault", () => {
  const with_ = capabilities("apps/client").filter(({ c }) => grantsVault(c));
  assert.deepEqual(with_.map(({ f }) => f), ["vault.json"]);
  assert.deepEqual(with_[0].c.windows, ["clipboard"]);
  assert.equal(with_[0].c.webviews, undefined);
  // the app's own page, on the installed port and the drive's
  assert.deepEqual(with_[0].c.remote?.urls, ["http://localhost:31440/*", "http://localhost:31441/*"]);
});

test("Foundation Beta has no vault", () => {
  assert.ok(!capabilities("apps/beta").some(({ c }) => grantsVault(c)));
  assert.doesNotMatch(readFileSync(new URL("apps/beta/src-tauri/Cargo.toml", root), "utf8"), /foundation-vault/);
});

test("on the phone no remote page is granted a command", () => {
  const all = capabilities("apps/mobile");
  assert.ok(all.some(({ c }) => grantsVault(c)));
  assert.ok(all.every(({ c }) => c.remote === undefined));
});

test("the drive's port is the one the shell serves on", () => {
  assert.match(readFileSync(new URL("apps/client/src-tauri/src/carried.rs", root), "utf8"), /const PORT: u16 = 31441;/);
  assert.ok(existsSync(new URL("docs/vault.md", root)));
});
