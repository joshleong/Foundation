#!/usr/bin/env node
// Appends one row to a show-me-your-work decision log (TSV).
// Usage: node log.mjs <logfile> <phase> <decision> <why> <evidence> <result>
// Runs the same in Git Bash, PowerShell, cmd, macOS and Linux: it needs only node.
import { appendFileSync, mkdirSync, statSync } from "node:fs";
import { dirname } from "node:path";

const HEADER = ["ts", "phase", "decision", "why", "evidence", "result"];

const args = process.argv.slice(2);
if (args.length !== 6) {
  process.stderr.write("usage: node log.mjs <logfile> <phase> <decision> <why> <evidence> <result>\n");
  process.exit(1);
}

const [logfile, ...cells] = args;

mkdirSync(dirname(logfile), { recursive: true });

// The header is appended, never written over: if the size check is wrong (a network mount, a race
// with another writer), the cost is one stray header line, not the rows already there.
let size = 0;
try {
  size = statSync(logfile).size;
} catch {
  size = 0;
}
if (size === 0) appendFileSync(logfile, HEADER.join("\t") + "\n");

// Cells stay on one line, and a cell a spreadsheet would read as a formula (=, +, -, @) gets a
// leading single quote: evidence can be generated or attacker-controlled text (a PR title, a file
// name), and a reviewer opens this log in a spreadsheet.
const clean = (value) => {
  const flat = value.replace(/[\t\r\n]/g, " ");
  return /^[=+\-@]/.test(flat) ? `'${flat}` : flat;
};

const ts = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
appendFileSync(logfile, [ts, ...cells.map(clean)].join("\t") + "\n");
