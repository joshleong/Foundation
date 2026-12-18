// node --test apps/chatserver/tests/ignore-build.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

const SKIP = 0, BUILD = 1;
function repo(t) {
  const root = mkdtempSync(join(tmpdir(), "chatform-build-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const project = join(root, "apps/chatserver");
  mkdirSync(project, { recursive: true });
  const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.equal(config.ignoreCommand, "node ignore-build.mjs");
  const script = join(project, "ignore-build.mjs");
  copyFileSync(new URL("../ignore-build.mjs", import.meta.url), script);
  // Keep the fixture independent of any enclosing git hook, index and Vercel account.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|VERCEL)/i.test(k)));
  env.GIT_CONFIG_GLOBAL = join(root, "empty-config");
  env.GIT_CONFIG_NOSYSTEM = "1";
  const git = (...args) => execFileSync("git", args, { cwd: root, env, encoding: "utf8" }).trim();
  git("init", "-q", "--template=", "-b", "main");
  function commit(...files) {
    for (const file of files) {
      const path = join(root, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, "fixture\n");
    }
    git("add", ".");
    git("-c", "user.name=Fixture", "-c", "user.email=test@example.invalid", "commit", "-qm", "fixture", "--allow-empty");
    return git("rev-parse", "HEAD");
  }
  const base = commit("apps/chatserver/src/lib.rs");
  function run(head, overrides = {}, cwd = project) {
    const result = spawnSync(process.execPath, [script], { cwd, encoding: "utf8", env: {
      ...env, VERCEL: "1", VERCEL_ENV: "production", VERCEL_GIT_PROVIDER: "github",
      VERCEL_GIT_REPO_OWNER: "joshleong", VERCEL_GIT_REPO_SLUG: "Foundation", VERCEL_GIT_COMMIT_REF: "main",
      VERCEL_GIT_COMMIT_SHA: head, VERCEL_GIT_PREVIOUS_SHA: base, ...overrides,
    } });
    assert.ifError(result.error);
    assert.equal(result.stderr, "");
    return result.status;
  }
  return { base, commit, git, root, run };
}

test("a desktop release with browser checks and documentation leaves the live server running", t => {
  const { commit, run } = repo(t);
  const head = commit("apps/client/src/page.ts", "apps/chatserver/tests/grid-huddle-browser.mjs",
    "docs/evidence/large panel.png", "DESIGN.md", "SPEC.md", "scripts/review-host.mjs", "scripts/meeting-voice/council.mjs");
  assert.equal(run(head), SKIP);
});

test("a missed server change still deploys, including a rename out of the server", t => {
  const { commit, git, run } = repo(t);
  const server = commit("apps/chatserver/src/new.rs");
  const desktop = commit("apps/client/src/component.ts");
  assert.equal(run(desktop), BUILD);
  assert.equal(run(desktop, { VERCEL_GIT_PREVIOUS_SHA: server }), SKIP);
  git("mv", "apps/chatserver/src/new.rs", "apps/client/new.rs");
  const moved = commit();
  assert.equal(run(moved, { VERCEL_GIT_PREVIOUS_SHA: desktop }), BUILD);
  const config = commit(".cargo/config.toml", "apps/client/src/config.ts");
  assert.equal(run(config, { VERCEL_GIT_PREVIOUS_SHA: moved }), BUILD);
  assert.equal(run(commit("apps/chatserver/vercel.json"), { VERCEL_GIT_PREVIOUS_SHA: config }), BUILD);
});

test("unknown builds, redeploys and missing Git history always build", t => {
  const { base, commit, root, run } = repo(t);
  assert.equal(run(commit()), BUILD);
  const head = commit("docs/review.md");
  assert.equal(run(head, {}, root), BUILD);
  for (const [key, value] of [
    ["VERCEL", ""], ["VERCEL_ENV", "preview"], ["VERCEL_TARGET_ENV", "staging"], ["VERCEL_GIT_PROVIDER", "gitlab"],
    ["VERCEL_GIT_COMMIT_REF", "experiment"], ["VERCEL_GIT_REPO_OWNER", "someone"], ["VERCEL_GIT_REPO_SLUG", "other"],
    ["VERCEL_GIT_COMMIT_SHA", base], ["VERCEL_GIT_COMMIT_SHA", ""], ["VERCEL_GIT_PREVIOUS_SHA", ""],
    ["VERCEL_GIT_PREVIOUS_SHA", head], ["VERCEL_GIT_PREVIOUS_SHA", "a".repeat(40)], ["VERCEL_GIT_PREVIOUS_SHA", "HEAD~1"],
  ]) assert.equal(run(head, { [key]: value }), BUILD, key + "=" + value);
});
