#!/usr/bin/env node
/**
 * Foundation's own T3 Code server (apps/server/src/t3host.ts), installed at the pinned version.
 *
 *   npm run t3:fetch                 install the pin into <repo>/.tools/t3 (git-ignored)
 *   npm run t3:fetch -- --check      say what is installed; exit 1 when it isn't the pin
 *   npm run t3:fetch -- --dir <dir>  install somewhere else (the desktop app's server looks in <data>/tools/t3)
 *
 * The pin is apps/server/src/t3pin.json: a version and the SHA-256 of each platform's release archive.
 * Upstream's npm package `t3` is, since 0.1, a launcher that downloads this same archive the first time
 * it runs; Foundation's server never downloads anything when it starts, so the archive is fetched here,
 * once, by a person: from the GitHub release, checked against the pinned hash before anything is
 * unpacked, unpacked beside the destination, asked for its version, and only then moved into place.
 * Nothing in the archive is run except `t3 --version`.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pin = JSON.parse(readFileSync(join(ROOT, "apps/server/src/t3pin.json"), "utf8"));
const args = process.argv.slice(2);
const dirArg = args.indexOf("--dir");
const dir = resolve(dirArg >= 0 && args[dirArg + 1] ? args[dirArg + 1] : join(ROOT, ".tools", "t3"));
const win = process.platform === "win32";
const exe = join(dir, win ? "t3.exe" : "t3");
const key = `${process.platform}-${process.arch}`;
const MARK = ".foundation-t3.json";

const fail = (msg) => {
  console.error(`t3:fetch: ${msg}`);
  process.exit(1);
};

/** what `t3 --version` prints, or null when it won't run */
function versionOf(program) {
  const r = spawnSync(program, ["--version"], { encoding: "utf8", timeout: 30_000, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  if (r.status !== 0) return null;
  return (r.stdout.match(/\d+\.\d+\.\d+[^\s]*/) ?? [null])[0];
}

const installed = () => (existsSync(exe) ? versionOf(exe) : null);

if (args.includes("--check")) {
  const have = installed();
  console.log(have === pin.version ? `ok: T3 ${have} at ${exe}` : `missing or stale: have ${have ?? "none"}, want ${pin.version} (npm run t3:fetch)`);
  process.exit(have === pin.version ? 0 : 1);
}

if (installed() === pin.version) {
  console.log(`already installed: T3 ${pin.version}\n${exe}`);
  process.exit(0);
}

const want = pin.sha256[key];
if (!want) fail(`the pin has no T3 ${pin.version} build for ${key} (it has: ${Object.keys(pin.sha256).join(", ")}).`);
const archive = `t3-${pin.version}-${key}.${win ? "zip" : "tar.gz"}`;
const url = `${pin.release.replace(/\/+$/, "")}/v${pin.version}/${archive}`;

mkdirSync(dirname(dir), { recursive: true });
const staging = mkdtempSync(`${dir}.staging-`);
try {
  console.log(`downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) fail(`GET ${url} answered HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const got = createHash("sha256").update(bytes).digest("hex");
  // the pinned hash decides: a file that isn't the one pinned is never unpacked or run
  if (got !== want) fail(`${archive} is not the pinned file (sha256 ${got}, pinned ${want}). Nothing was installed.`);
  const file = join(staging, archive);
  writeFileSync(file, bytes);
  // Windows' own tar reads zip; a Git-for-Windows tar on PATH doesn't
  const tar = win ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
  const x = spawnSync(tar, ["-xf", file, "-C", staging, "--strip-components=1"], { stdio: "inherit", windowsHide: true });
  if (x.status !== 0) fail(`could not unpack ${archive}`);
  rmSync(file);
  const staged = join(staging, win ? "t3.exe" : "t3");
  const says = existsSync(staged) ? versionOf(staged) : null;
  if (says !== pin.version) fail(`what was unpacked says it is ${says ?? "nothing runnable"}, not ${pin.version}. Nothing was installed.`);
  writeFileSync(join(staging, MARK), `${JSON.stringify({ version: pin.version, sha256: want, from: url, at: new Date().toISOString() }, null, 2)}\n`);
  // an older install goes only once the new one is whole
  rmSync(dir, { recursive: true, force: true });
  renameSync(staging, dir);
} finally {
  rmSync(staging, { recursive: true, force: true });
}

const have = installed();
if (have !== pin.version) fail(`installed, but ${exe} says ${have ?? "nothing"}, not ${pin.version}`);
console.log(`installed T3 ${have} (sha256 ${want})\n${exe}`);
