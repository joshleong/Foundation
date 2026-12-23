import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Worker } from "node:worker_threads";
import { controlWriter } from "./t3-standin.ts";

// Windows refuses to rename over a file someone has open: a release failed on it (2026-12-23), the stand-in mid-read.
test("a command reaches the stand-in even when it is written while the last one is being read", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "foundation-t3-standin-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "control.json");
  const write = controlWriter(path);
  write({ do: "approve", id: "first" });

  const reader = new Worker(
    `const { openSync, closeSync } = require("node:fs");
     const { parentPort, workerData } = require("node:worker_threads");
     const fd = openSync(workerData, "r");
     parentPort.postMessage("open");
     setTimeout(() => closeSync(fd), 100);`,
    { eval: true, workerData: path },
  );
  const closed = new Promise((done) => reader.once("exit", done));
  await new Promise((open, fail) => reader.once("message", open).once("error", fail));
  try {
    write({ do: "finish", id: "second" });
  } finally {
    await closed;
  }
  assert.equal(JSON.parse(readFileSync(path, "utf8")).id, "second");
});
