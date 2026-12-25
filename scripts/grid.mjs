#!/usr/bin/env node
/**
 * Keep a grid as a file in the repository, and open one again (docs/grids/README.md; protocol kept.ts).
 *
 *   FOUNDATION_TOKEN=… node scripts/grid.mjs keep <server-url> <board-id> <name>
 *       → docs/grids/<name>.grid.json (GET /api/boards/<board-id>/kept)
 *       --out <folder>  keeps it there instead: a company's own grid never belongs in this public repository
 *       --files         keeps the bytes of its pictures and files beside it, in <name>.files/
 *   FOUNDATION_TOKEN=… node scripts/grid.mjs open <server-url> <file> [--name "<grid name>"]
 *       → a NEW grid on that server (POST /api/grids); prints its id. Files kept beside it are uploaded first, and
 *         become the new grid's own
 *
 * The token is a bearer a person minted (Settings, or POST /api/agent/token): it is read from the environment only,
 * never an argument or a URL. `open` names its request by the file's contents, so running it twice for the same file
 * gives back the same grid while that server runs.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const [cmd, server, a, b, ...rest] = process.argv.slice(2);

function usage(why) {
  if (why) console.error(why);
  console.error("usage: node scripts/grid.mjs keep <server-url> <board-id> <name> [--out <folder>] [--files]\n       node scripts/grid.mjs open <server-url> <file> [--name <grid name>]\n(the token is FOUNDATION_TOKEN in the environment)");
  process.exit(2);
}

const token = process.env.FOUNDATION_TOKEN;
if (!cmd || !server) usage();
if (!token) usage("FOUNDATION_TOKEN is not set: mint one (POST /api/agent/token) and put it in the environment.");
let base;
try {
  base = new URL(server);
} catch {
  usage(`not a server address: ${server}`);
}
if (base.username || base.password || base.search) usage("the server address carries no credentials or query: the token goes in FOUNDATION_TOKEN");

async function call(path, init = {}) {
  const res = await fetch(new URL(path, base), { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers ?? {}) } });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { error: text.slice(0, 300) };
  }
  if (!res.ok) throw new Error(`${res.status}: ${body.error ?? text.slice(0, 300)}`);
  return body;
}

if (cmd === "keep") {
  const [board, name] = [a, b];
  if (!board || !name) usage();
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) usage(`a kept grid's name is lower case letters, digits and dashes: ${name}`);
  const { grid } = await call(`/api/boards/${encodeURIComponent(board)}/kept`);
  const outAt = rest.indexOf("--out");
  const folder = outAt >= 0 ? resolve(rest[outAt + 1] ?? usage("--out needs a folder")) : join(root, "docs", "grids");
  const file = join(folder, `${name}.grid.json`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(grid, null, 2)}\n`);
  if (rest.includes("--files") && grid.files.length) {
    const dir = join(folder, `${name}.files`);
    mkdirSync(dir, { recursive: true });
    const index = {};
    for (const id of grid.files) {
      const res = await fetch(new URL(`/files/${id}`, base), { headers: { authorization: `Bearer ${token}` } });
      if (!res.ok) {
        console.error(`not kept: file ${id} (${res.status})`);
        continue;
      }
      const card = grid.cards.find((c) => c.fileId === id || [c.src, c.still, c.loop?.file, c.loop?.still].includes(`/files/${id}`));
      index[id] = { name: card?.name ?? id, mime: res.headers.get("content-type") ?? "application/octet-stream" };
      writeFileSync(join(dir, id), Buffer.from(await res.arrayBuffer()));
    }
    writeFileSync(join(dir, "index.json"), `${JSON.stringify(index, null, 2)}\n`);
    console.log(`${Object.keys(index).length} of its ${grid.files.length} files in ${dir}`);
  }
  const left = Object.entries(grid.left ?? {}).map(([k, n]) => `${n} ${k}`).join(", ");
  console.log(`kept "${grid.name}": ${grid.sections.length} sections, ${grid.cards.length} cards, ${grid.wires.length} wires, built by ${grid.builtBy.join(", ") || "nobody named"}${left ? `; not kept: ${left}` : ""}`);
  console.log(file);
} else if (cmd === "open") {
  const file = a;
  if (!file) usage();
  const text = readFileSync(resolve(file), "utf8");
  const nameAt = [b, ...rest].indexOf("--name");
  const name = nameAt >= 0 ? [b, ...rest][nameAt + 1] : undefined;
  const request_id = `open-${createHash("sha256").update(text).digest("hex").slice(0, 24)}${name ? `-${createHash("sha256").update(name).digest("hex").slice(0, 8)}` : ""}`;
  // the files kept beside it go up first; the grid then names them by the ids they have on this server
  const dir = resolve(file).replace(/\.grid\.json$/, ".files");
  let grid = text;
  if (dir !== resolve(file) && existsSync(join(dir, "index.json"))) {
    for (const [id, f] of Object.entries(JSON.parse(readFileSync(join(dir, "index.json"), "utf8")))) {
      if (basename(id) !== id || !text.includes(id)) continue;
      const { file: up } = await call(`/api/files?name=${encodeURIComponent(f.name)}`, { method: "POST", headers: { "content-type": f.mime }, body: readFileSync(join(dir, id)) });
      grid = grid.replaceAll(id, up.id);
    }
  }
  const out = await call("/api/grids", { method: "POST", body: JSON.stringify({ grid: JSON.parse(grid), request_id, ...(name ? { name } : {}) }) });
  console.log(`opened "${out.name}" as ${out.board}: ${out.sections} sections, ${out.cards} cards, ${out.wires} wires${out.dropped ? `, ${out.dropped} malformed left out` : ""}${out.replayed ? " (already opened by this request)" : ""}`);
  console.log(out.board);
} else usage(`no command ${cmd}`);
