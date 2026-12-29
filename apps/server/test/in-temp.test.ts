/** A test run's temp folder goes when the run ends: passed, failed or stopped (scripts/in-temp.mjs). */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const runner = fileURLToPath(new URL("../../../scripts/in-temp.mjs", import.meta.url));
let temp = "";
before(() => (temp = mkdtempSync(join(tmpdir(), "foundation-in-temp-"))));
after(() => rmSync(temp, { recursive: true, force: true }));

/** runs `body` through the runner, once it has made a folder with a file in it; `stop` sends the runner that signal then */
async function run(body: string, stop?: NodeJS.Signals): Promise<{ code: number | null; made: string }> {
  const src = `const fs = require("fs"), d = fs.mkdtempSync(require("path").join(require("os").tmpdir(), "made-")); fs.writeFileSync(d + "/file", "x"); console.log(d); ${body}`;
  const child = spawn(process.execPath, [runner, "-e", src], { env: { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp }, stdio: ["ignore", "pipe", "ignore"] });
  let made = "";
  child.stdout.on("data", (d) => {
    made += d;
    if (stop && made.includes("\n")) child.kill(stop);
  });
  const code = await new Promise<number | null>((done) => child.on("close", done));
  return { code, made: made.trim() };
}

test("what a run made in the temp folder is gone after it, and its exit code is kept", async () => {
  for (const [body, code] of [["", 0], ["process.exit(3)", 3], ["throw new Error('failed on purpose')", 1]] as const) {
    const r = await run(body);
    assert.equal(r.code, code, body);
    assert.ok(r.made.startsWith(join(temp, "foundation-run-")), r.made);
    assert.equal(existsSync(r.made), false, body);
    assert.deepEqual(readdirSync(temp), [], body);
  }
});

test("a run that is stopped cleans up as well", { skip: process.platform === "win32" && "Windows ends a process without a signal" }, async () => {
  const r = await run("setInterval(() => {}, 1000)", "SIGTERM");
  assert.equal(r.code, 143);
  assert.deepEqual(readdirSync(temp), []);
});
