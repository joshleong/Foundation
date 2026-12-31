#!/usr/bin/env node
// Build the drawing engine (crates/foundation-vector: the plugins' host and the outline work) to wasm and put it where
// the client takes it from: apps/client/src/vector/engine/engine.wasm. That file is checked in, so a build of the client
// needs no Rust; engine.json says which source it was built from, and apps/client/test/vector-engine.test.ts holds the two
// together.
//
//   npm run vector:build            build it
//   npm run vector:build -- --check  say whether the one that is there is this source's
//
// Needs rustup (crates/foundation-vector/rust-toolchain.toml pins the toolchain and the wasm target); nothing else.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const crate = join(root, "crates", "foundation-vector");
const out = join(root, "apps", "client", "src", "vector", "engine");

/** what the engine is built from, as one number; line endings don't count, a checkout on Windows changes them */
export function engineSource() {
  const h = createHash("sha256");
  for (const f of ["Cargo.toml", "Cargo.lock", "rust-toolchain.toml", ...readdirSync(join(crate, "src")).sort().map((f) => `src/${f}`)]) h.update(f).update(readFileSync(join(crate, f), "utf8").replace(/\r\n/g, "\n"));
  return h.digest("hex").slice(0, 16);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = engineSource();
  if (process.argv.includes("--check")) {
    const built = JSON.parse(readFileSync(join(out, "engine.json"), "utf8")).source;
    console.log(built === source ? "The drawing engine is this source's." : "The drawing engine was built from other source: npm run vector:build");
    process.exit(built === source ? 0 : 1);
  }
  const r = spawnSync("cargo", ["build", "--release", "--locked", "--target", "wasm32-unknown-unknown"], { cwd: crate, stdio: "inherit" });
  if (r.error || r.status !== 0) process.exit(r.status || 1);
  copyFileSync(join(crate, "target", "wasm32-unknown-unknown", "release", "foundation_vector.wasm"), join(out, "engine.wasm"));
  const bytes = statSync(join(out, "engine.wasm")).size;
  writeFileSync(join(out, "engine.json"), `${JSON.stringify({ source, bytes }, null, 2)}\n`);
  console.log(`The drawing engine: ${(bytes / 1048576).toFixed(2)} MB -> apps/client/src/vector/engine/engine.wasm`);
}
