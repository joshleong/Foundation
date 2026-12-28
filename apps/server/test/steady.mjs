/**
 * Loaded before every server test file (package.json's test script).
 *
 * A Node web server drops a connection that has been idle for 5 seconds. A test's server and its fetch
 * share one thread, so after a slow stretch (a busy build computer) the drop and the next request race,
 * and the request fails with "fetch failed" (ECONNRESET). A test's own server keeps idle connections
 * until the test closes it.
 *
 * And no test starts the real Claude Code: on a computer where someone is signed in, a message that names Claude
 * would run on their plan (it did, 2026-12-24). A test that wants one names its own stand-in, which replaces this.
 *
 * And each file has a data folder of its own: files that named none shared the default one, and two opening its
 * database together failed with "database is locked" (2026-12-27). A test that names its own replaces this.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

if (!process.env.FOUNDATION_DATA_DIR) {
  const own = mkdtempSync(join(tmpdir(), "foundation-own-"));
  // one down, as the server keeps its work folder beside its data (config.ts)
  process.env.FOUNDATION_DATA_DIR = join(own, "data");
  process.on("exit", () => {
    // Windows holds an open database's file: what can't go now is left to the temporary folder
    try { rmSync(own, { recursive: true, force: true }); } catch {}
  });
}

process.env.FOUNDATION_CLAUDE_CLI ??= "no-claude-code-in-tests";

const listen = Server.prototype.listen;
Server.prototype.listen = function (...args) {
  this.keepAliveTimeout = 0;
  return listen.apply(this, args);
};
