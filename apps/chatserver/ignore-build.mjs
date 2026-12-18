// Vercel runs this from apps/chatserver. Exit 0 skips deployment, 1 builds.
import { execFileSync } from "node:child_process";

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function desktopOnly(env) {
  if (env.VERCEL !== "1" || env.VERCEL_ENV !== "production" ||
      (env.VERCEL_TARGET_ENV ?? "production") !== "production" || env.VERCEL_GIT_PROVIDER !== "github" ||
      env.VERCEL_GIT_REPO_OWNER !== "joshleong" || env.VERCEL_GIT_REPO_SLUG?.toLowerCase() !== "foundation" ||
      env.VERCEL_GIT_COMMIT_REF !== "main") return false;

  // Compare to the last deployment. A failed server build may be more than one commit back.
  const base = env.VERCEL_GIT_PREVIOUS_SHA, head = env.VERCEL_GIT_COMMIT_SHA;
  if (base === head || !/^[0-9a-f]{40}$/.test(base) || !/^[0-9a-f]{40}$/.test(head)) return false;
  if (git("rev-parse", "--show-prefix").trimEnd() !== "apps/chatserver/" ||
      git("rev-parse", "HEAD").trimEnd() !== head) return false;
  git("merge-base", "--is-ancestor", base, head);

  // See the repository root and both sides of renames. New and unknown inputs must build.
  const paths = git("diff", "--name-only", "-z", "--no-renames", "--no-relative", "--no-ext-diff",
    "--ignore-submodules=none", base, head, "--", ":/").split("\0");
  if (paths.pop() !== "" || !paths.length) return false;
  return paths.every(path => path.startsWith("apps/client/") || path.startsWith("apps/chatserver/tests/") ||
    path.startsWith("docs/") || path === "DESIGN.md" || path === "SPEC.md" ||
    path.startsWith("scripts/meeting-voice/") || path === "scripts/review-host.mjs" || path === "scripts/review-host.test.mjs");
}

process.exitCode = 1;
try {
  if (desktopOnly(process.env)) process.exitCode = 0;
} catch {
  // Missing history or Git errors leave the normal build in place.
}
console.log(process.exitCode ? "Building ChatForm." : "Desktop and documentation only. Keeping the live ChatForm deployment.");
