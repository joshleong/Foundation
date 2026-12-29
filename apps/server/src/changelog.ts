/**
 * What changed in Foundation's own code: the commits of the checkout this server runs from, for the change log
 * among the top bar's tools (shell/Tools.tsx). Read with `git log`, newest first; nothing is written. A server that
 * isn't in a git checkout (an installed copy) says so instead.
 */

import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { childOptions, execFileChild, type ExecFileOptions } from "./child.ts";

export interface Commit {
  hash: string;
  /** ISO time it was committed */
  at: string;
  author: string;
  subject: string;
  body: string;
  /** the version cut from it, by the checkout's own v* tag ("0.3.216") */
  release?: string;
}

const SEP = "\x1f";
const END = "\x1e";

/** parse `git log --format=%H%x1f%cI%x1f%an%x1f%s%x1f%b%x1f%D%x1e` */
export function parseLog(out: string): Commit[] {
  return out
    .split(END)
    .map((r) => r.replace(/^\s+/, ""))
    .filter(Boolean)
    .map((r) => {
      const [hash, at, author, subject, body = "", refs = ""] = r.split(SEP);
      const release = /\btag: v(\d+\.\d+\.\d+)(?:,|\s*$)/.exec(refs)?.[1];
      return { hash, at, author, subject, body: body.trim(), ...(release && { release }) };
    })
    .filter((c) => /^[0-9a-f]{7,40}$/.test(c.hash ?? ""));
}

export type Changelog = { available: boolean; branch?: string; commits: Commit[]; why?: string };

/**
 * Where the checkout's HEAD stands, without starting git: the size and time of HEAD's own log, which git
 * appends to on every commit, checkout, merge, reset, pull and branch rename. `.git` is looked for from
 * `cwd` upward; in a worktree it is a file naming the real folder. Null when it can't be told (no checkout,
 * a log that is switched off): then nothing is kept and git is asked every time. The tags are in it too: a
 * release's tag arrives with a later fetch, HEAD where it was.
 */
export function headMark(cwd: string): string | null {
  try {
    for (let dir = resolve(cwd); ; dir = dirname(dir)) {
      const dot = join(dir, ".git");
      const st = statSync(dot, { throwIfNoEntry: false });
      if (st) {
        const gitDir = st.isDirectory() ? dot : resolve(dir, /^gitdir:\s*(.+)$/m.exec(readFileSync(dot, "utf8"))?.[1].trim() ?? "");
        const log = statSync(join(gitDir, "logs", "HEAD"));
        return `${gitDir}|${log.size}|${log.mtimeMs}|${tagMark(gitDir)}`;
      }
      if (dirname(dir) === dir) return null;
    }
  } catch {
    return null;
  }
}

/** when a tag last came or went: the folder of loose ones and the packed file (a worktree's are in the main checkout) */
function tagMark(gitDir: string): string {
  const pointer = join(gitDir, "commondir");
  const common = statSync(pointer, { throwIfNoEntry: false }) ? resolve(gitDir, readFileSync(pointer, "utf8").trim()) : gitDir;
  return ["refs/tags", "packed-refs"].map((f) => statSync(join(common, f), { throwIfNoEntry: false })?.mtimeMs ?? 0).join("|");
}

/** the last answer for each folder and length, kept while HEAD and the tags stay where they were (git took 50 ms a request; profiled 2026-11-20) */
const kept = new Map<string, { mark: string; log: Changelog }>();

export async function changelog(limit = 60, cwd = process.cwd()): Promise<Changelog> {
  const n = Math.max(1, Math.min(200, Math.floor(limit) || 60));
  const key = `${resolve(cwd)}|${n}`;
  const mark = headMark(cwd);
  const had = kept.get(key);
  if (mark && had?.mark === mark) return had.log;
  const log = await readLog(n, cwd);
  // kept only if HEAD didn't move while git was reading it, and only an answer git gave
  if (mark && log.available && headMark(cwd) === mark) kept.set(key, { mark, log });
  else kept.delete(key);
  return log;
}

function readLog(n: number, cwd: string): Promise<Changelog> {
  const git = (args: string[]) =>
    // git reads the checkout and needs nothing beyond the allowlist (it finds its settings in the home folder)
    new Promise<string>((ok, no) => execFileChild("git", args, childOptions<ExecFileOptions>({ extras: [] }, { cwd, windowsHide: true, maxBuffer: 8 * 1024 * 1024, timeout: 8000 }), (e, out) => (e ? no(e) : ok(out))));
  return Promise.all([git(["log", `-n${n}`, "--decorate-refs=refs/tags/v*", `--format=%H${SEP}%cI${SEP}%an${SEP}%s${SEP}%b${SEP}%D${END}`]), git(["rev-parse", "--abbrev-ref", "HEAD"]).catch(() => "")])
    .then(([log, branch]) => ({ available: true, branch: branch.trim() || undefined, commits: parseLog(log) }))
    .catch((e: Error) => ({ available: false, commits: [], why: /not a git repository/i.test(e.message) ? "This server isn't running from a git checkout." : "git couldn't be read here." }));
}
