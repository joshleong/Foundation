/**
 * Runs node with a temp folder of its own, removed when the run ends: node scripts/in-temp.mjs <node's arguments>
 *
 * The tests make a folder or two each and start servers that make more. Left where they were, a day's runs came to
 * thousands. Everything a run starts inherits TMPDIR, so the whole of it goes in one folder, and that folder goes
 * whether the run passed, failed or was stopped. Only a run killed outright (SIGKILL) leaves its folder.
 *
 * The npm scripts `test` and `e2e` go through here. The exit code is the run's own.
 */

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { constants, tmpdir } from "node:os";
import { join } from "node:path";

const temp = mkdtempSync(join(tmpdir(), "foundation-run-"));
const child = spawn(process.execPath, process.argv.slice(2), { stdio: "inherit", env: { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp } });

// Ctrl+C reaches the run by itself (same terminal), and a second one would cut its own clean-up short: only wait for it
process.on("SIGINT", () => {});
for (const s of ["SIGTERM", "SIGHUP"]) process.on(s, () => child.kill(s));

function end(code) {
  try {
    // a server the run started may still be closing its files
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch (e) {
    console.error(`in-temp: ${temp} is still there (${e.code ?? e.message})`);
  }
  process.exit(code);
}
child.on("error", (e) => {
  console.error(`in-temp: ${e.message}`);
  end(1);
});
child.on("exit", (code, signal) => end(code ?? 128 + (constants.signals[signal] ?? 0)));
