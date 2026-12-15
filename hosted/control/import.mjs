#!/usr/bin/env node
// Foundation's values into Control: runs inside the machine, beside controld, and applies
// /foundation/in/todos.csv to Control's to-dos through Control's own API (POST /api/todos,
// POST /api/todos/<id>/done and /reopen), signed with the token in Control's home.
//
//   todos.csv   key,title,detail,area,status
//
// - `key` names the to-do (Control upserts by it: 1..64 of a-z 0-9 - _ : .). A row with no key is
//   refused, so running the same file twice changes nothing the second time.
// - `status` is `open` or `done`. A row whose words and status already match is left alone.
// - Only words are written. A to-do's runnable action (a terminal line, a URL, a setup step) is
//   never set from a file: any other column is ignored. Nothing is deleted: a row missing from the
//   file leaves its to-do as it is.
// - Every to-do written here says `created_by: foundation`.
//
//   node import.mjs            CONTROL_URL (http://127.0.0.1:7716), CONTROL_HOME (/var/lib/control),
//                              FOUNDATION_IN (/foundation/in)
//
// Node 18 or later (fetch). No packages. Exits 1 if any row was refused.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const base = process.env.CONTROL_URL || "http://127.0.0.1:7716";
const home = process.env.CONTROL_HOME || "/var/lib/control";
const dir = process.env.FOUNDATION_IN || "/foundation/in";
const token = readFileSync(join(home, "token"), "utf8").trim();

async function call(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

// RFC 4180: quoted cells, doubled quotes, line breaks inside quotes; \r\n or \n between rows.
function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  const [head = [], ...body] = rows.filter((r) => r.some((v) => v.trim() !== ""));
  const names = head.map((h) => h.trim().replace(/^﻿/, "").toLowerCase());
  return body.map((r) => Object.fromEntries(names.map((n, i) => [n, (r[i] ?? "").trim()])));
}

const file = join(dir, "todos.csv");
if (!existsSync(file)) {
  console.log(`no ${file}: nothing to apply`);
  process.exit(0);
}
const rows = parseCsv(readFileSync(file, "utf8"));
const have = new Map((await call("GET", "/api/todos?all=1")).filter((t) => t.key).map((t) => [t.key, t]));
let refused = 0;
for (const [n, r] of rows.entries()) {
  const line = n + 2;
  const status = (r.status || "open").toLowerCase();
  try {
    if (!r.key) throw new Error("no key");
    if (status !== "open" && status !== "done") throw new Error(`status must be open or done, not ${status}`);
    let todo = have.get(r.key);
    const words = { title: r.title || todo?.title || "", detail: r.detail ?? "", area: r.area ?? "" };
    const same = todo && todo.title === words.title && (todo.detail ?? "") === words.detail && (todo.area ?? "") === words.area.toLowerCase();
    const changed = !same || todo.status !== status;
    if (!same) {
      // Control's upsert reopens a to-do it rewrites; the status is set again just below.
      todo = await call("POST", "/api/todos", { key: r.key, ...words, created_by: "foundation" });
    }
    // These answer {ok:true}; the to-do is read back by the exporter.
    if (todo.status !== status) await call("POST", `/api/todos/${todo.id}/${status === "done" ? "done" : "reopen"}`);
    console.log(`line ${line}  ${r.key}  ${changed ? "applied" : "unchanged"}  ${status}`);
  } catch (e) {
    refused++;
    console.log(`line ${line}  ${r.key || "-"}  refused: ${e.message}`);
  }
}
console.log(`${rows.length} rows, ${refused} refused`);
process.exit(refused ? 1 : 0);
