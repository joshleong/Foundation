/**
 * The `.env` beside the server is a person's own settings for their computer. The browser checks run a server that
 * must not read it (FOUNDATION_DOTENV=0): an allowlist kept there would refuse the checks' people, and the addresses
 * and keys kept there are real. Without the switch the file is read as it always was, and never over the environment.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const serverDir = resolve(import.meta.dirname, "..");

function allowlist(extra: Record<string, string>): string[] {
  const home = mkdtempSync(join(tmpdir(), "foundation-dotenv-"));
  writeFileSync(join(home, ".env"), "FOUNDATION_ALLOWLIST=@from-the-file.example\n");
  const env: NodeJS.ProcessEnv = { ...process.env, FOUNDATION_ROOT: home, ...extra };
  for (const k of ["FOUNDATION_ALLOWLIST", "FOUNDATION_DOTENV"]) if (!(k in extra)) delete env[k];
  const out = execFileSync(process.execPath, ["--import", "tsx", "-e", 'const { config } = await import("./src/config.ts"); console.log(JSON.stringify(config.allowlist));'], { cwd: serverDir, env, encoding: "utf8" });
  return JSON.parse(out.trim().split("\n").pop()!) as string[];
}

test("the .env beside the server is read, and the environment wins over it", () => {
  assert.deepEqual(allowlist({}), ["@from-the-file.example"]);
  assert.deepEqual(allowlist({ FOUNDATION_ALLOWLIST: "@from-the-environment.example" }), ["@from-the-environment.example"]);
});

test("FOUNDATION_DOTENV=0: the file is not read, so the built-in allowlist stands", () => {
  const got = allowlist({ FOUNDATION_DOTENV: "0" });
  assert.ok(!got.includes("@from-the-file.example"), "nothing from the file");
  assert.ok(got.includes("@normal.dev"), "the built-in default");
});
