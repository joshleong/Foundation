#!/usr/bin/env node
// Control's lists out to Foundation: runs inside the machine, beside controld, and writes one CSV
// per list under /foundation/out (projects, services, tools, todos). It only reads: GET
// /api/snapshot and GET /api/todos?all=1 on Control's loopback API, signed with the token Control
// keeps in its own home. The token is read here and never written anywhere.
//
//   node export.mjs            CONTROL_URL (http://127.0.0.1:7716), CONTROL_HOME (/var/lib/control),
//                              FOUNDATION_OUT (/foundation/out)
//
// Node 18 or later (fetch). No packages.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const base = process.env.CONTROL_URL || "http://127.0.0.1:7716";
const home = process.env.CONTROL_HOME || "/var/lib/control";
const out = process.env.FOUNDATION_OUT || "/foundation/out";

const token = readFileSync(join(home, "token"), "utf8").trim();

async function get(path) {
  const res = await fetch(base + path, { headers: { authorization: `Bearer ${token}` }, redirect: "error" });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

// One cell: text, with quotes when it holds a comma, a quote or a line break. A leading = + - @
// is kept as written: these are data, and Foundation's table reads a cell as text.
const cell = (v) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

// Each list: its columns, then how one row is read from Control's own shape.
const lists = {
  projects: {
    columns: ["id", "name", "kind", "present", "repo", "branch", "head", "dirty", "ahead", "behind", "commits_7d", "open_issues", "open_prs", "ci", "summary"],
    rows: (snap) =>
      snap.projects.map((p) => ({
        id: p.id, name: p.name, kind: p.kind, present: p.present, repo: p.repo,
        branch: p.git?.branch, head: p.git?.head, dirty: p.git?.dirty, ahead: p.git?.ahead, behind: p.git?.behind,
        commits_7d: p.git?.commits_7d, open_issues: p.github?.open_issues, open_prs: p.github?.open_prs, ci: p.github?.ci,
        summary: p.summary,
      })),
  },
  services: {
    columns: ["id", "name", "url", "up", "project", "detail"],
    rows: (snap) => snap.services.map((s) => ({ id: s.id, name: s.name, url: s.url, up: s.up, project: s.project, detail: s.detail })),
  },
  tools: {
    columns: ["id", "name", "role", "found", "version", "auth", "next_step"],
    rows: (snap) => snap.tools.map((t) => ({ id: t.id, name: t.name, role: t.role, found: t.found, version: t.version, auth: t.auth, next_step: t.next_step })),
  },
  todos: {
    columns: ["key", "title", "detail", "area", "status", "created_by", "created_at", "completed_at", "id"],
    rows: (_snap, todos) => todos.map((t) => ({ ...t })),
  },
};

const snap = await get("/api/snapshot");
const todos = await get("/api/todos?all=1");
mkdirSync(out, { recursive: true });
for (const [name, list] of Object.entries(lists)) {
  const rows = list.rows(snap, todos);
  const text = [list.columns.join(","), ...rows.map((r) => list.columns.map((c) => cell(r[c])).join(","))].join("\n") + "\n";
  // Written whole, then renamed: a reader never sees half a file.
  const file = join(out, `${name}.csv`);
  writeFileSync(file + ".part", text);
  renameSync(file + ".part", file);
  console.log(`${name}.csv  ${rows.length} rows`);
}
