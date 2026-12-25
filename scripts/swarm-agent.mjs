#!/usr/bin/env node
/**
 * One agent's hands on a stage (scripts/swarm-stage.mjs; docs/grids/README.md "A swarm, filmed"): calls the grid's
 * tools as one of the stage's agents, by name, so a model's prompt never holds a token.
 *
 *   node scripts/swarm-agent.mjs <stage> <Agent> <tool> [@args.json | '{"json":"args"}']
 *   node scripts/swarm-agent.mjs <stage> <Agent> batch @calls.json       [{ "tool": "add_note", "args": {…}, "as": "n1" }, …]
 *   node scripts/swarm-agent.mjs <stage> <Agent> upload <file> --section <name> [--name "<caption>"]
 *
 * - batch runs calls in order, `--pace` ms apart (700), so a build can be watched. A later call names an earlier one's
 *   result by its `as`: "$n1" is its id. It stops at the first refusal, says which, and prints every id it made;
 *   `--from N` goes on from call N.
 * - Every write carries a request_id made from the call itself, so running the same batch again repeats nothing while the
 *   stage runs. The token is read from the stage's own file and never printed.
 * - upload archives a file with the grid and puts it there as a card (a picture as a picture, CAD in 3D, a video with
 *   `loop` and its `still` as a silent loop). In a batch, set_page_loop's `file` and `still` are paths too.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, extname, join, resolve } from "node:path";

const win = process.platform === "win32";
const [stageName, who, tool, ...rest] = process.argv.slice(2);
const flag = (f, d) => (rest.includes(f) ? rest[rest.indexOf(f) + 1] : d);
if (!stageName || !who || !tool) {
  console.error("usage: node scripts/swarm-agent.mjs <stage> <Agent> <tool|batch|upload> [@file.json | json | path] [--pace ms] [--from N] [--take word]");
  process.exit(2);
}
const file = join(resolve(process.env.FOUNDATION_SWARM_DATA || (win ? "C:\\Dev\\foundation-swarm-data" : join(homedir(), "foundation-swarm-data"))), stageName, "stage.json");
if (!existsSync(file)) {
  console.error(`No stage ${stageName} (set FOUNDATION_SWARM_DATA if it is kept elsewhere)`);
  process.exit(2);
}
const stage = JSON.parse(readFileSync(file, "utf8"));
const me = stage.agents.find((a) => a.name.toLowerCase() === who.toLowerCase());
if (!me) {
  console.error(`No agent ${who} on ${stageName}: it has ${stage.agents.map((a) => a.name).join(", ")}`);
  process.exit(2);
}
const auth = { authorization: `Bearer ${me.token}` };
const json = (v) => JSON.parse(v?.startsWith("@") ? readFileSync(v.slice(1), "utf8").replace(/^\uFEFF/, "") : (v ?? "{}"));
// the same step twice is one step (a retry is safe); a section cleared and laid again needs another --take
const take = flag("--take", "");
async function call(name, args) {
  const request_id = args.request_id ?? createHash("sha256").update(`${me.name}\n${name}\n${JSON.stringify(args)}${take ? `\n${take}` : ""}`).digest("hex").slice(0, 24);
  const reads = /^(read_|describe_|search|concurrent_work|keep_grid|crew_work)/.test(name);
  const res = await fetch(`${stage.server}/api/boards/${encodeURIComponent(stage.board)}/tools/${name}?as=${encodeURIComponent(me.name)}`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(reads ? args : { ...args, request_id }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${body.error ?? res.statusText}`);
  return body.result;
}
/** a file kept with the grid, by its path; a batch puts it there as a card: { tool: "upload", args: { file, section, name } } */
async function keep(file, given) {
  const path = resolve(file);
  if (statSync(path).size > 64 * 1024 * 1024) throw new Error("over 64 MB: too large for a stage");
  const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".webm": "video/webm", ".mp4": "video/mp4", ".pdf": "application/pdf", ".csv": "text/csv", ".json": "application/json", ".md": "text/markdown", ".stl": "model/stl", ".glb": "model/gltf-binary", ".step": "model/step", ".stp": "model/step" };
  const name = given ?? basename(path);
  // a caption stays a caption: the type goes with the bytes, and only CAD is known by its ending
  const kept = extname(name) || (given && /^(image|video)\//.test(MIME[extname(path).toLowerCase()] ?? "")) ? name : name + extname(path);
  const res = await fetch(`${stage.server}/api/files?board=${encodeURIComponent(stage.board)}&name=${encodeURIComponent(kept)}`, { method: "POST", headers: { ...auth, "content-type": MIME[extname(path).toLowerCase()] ?? "application/octet-stream" }, body: readFileSync(path) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`upload: ${res.status} ${body.error ?? ""}`);
  return body.file.id;
}
/** … and put there: a video with `loop` as a silent loop, showing `still` (its first frame, a picture's path) until it plays */
async function upload(file, { section, name, loop, still }) {
  const id = await keep(file, name);
  return call("place_file", { file: id, section, ...(loop ? { loop, ...(still ? { still: await keep(still) } : {}) } : {}) });
}
/** a page's recording, by its path on this computer */
const pageLoop = async (args) => call("set_page_loop", { ...args, file: args.file && (await keep(args.file)), ...(args.still ? { still: await keep(args.still) } : {}) });
const show = (v) => console.log(typeof v === "string" ? v : JSON.stringify(v, null, 1));

try {
  if (tool === "batch") {
    const calls = json(rest[0]);
    const pace = Number(flag("--pace", "700"));
    const from = Number(flag("--from", "0"));
    const ids = json(flag("--ids", "{}"));
    // "$n1" anywhere in the arguments is that call's id
    const fill = (v) => (typeof v === "string" ? v.replace(/^\$([\w.-]+)$/, (all, k) => ids[k] ?? all) : Array.isArray(v) ? v.map(fill) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v);
    for (let i = from; i < calls.length; i++) {
      const c = calls[i];
      try {
        const args = fill(c.args ?? {});
        const out = c.tool === "upload" ? await upload(args.file, args) : c.tool === "set_page_loop" ? await pageLoop(args) : await call(c.tool, args);
        if (c.as && out?.id) ids[c.as] = out.id;
        console.log(`${i} ${c.tool} ${c.as ? `${c.as}=` : ""}${out?.id ?? (typeof out === "string" ? out.slice(0, 160) : "ok")}`);
      } catch (e) {
        console.error(`${i} ${c.tool}: ${e.message}\nstopped there; go on with --from ${i} --ids '${JSON.stringify(ids)}'`);
        process.exit(1);
      }
      await new Promise((r) => setTimeout(r, pace));
    }
    console.log(JSON.stringify(ids));
  } else if (tool === "upload") {
    show(await upload(rest[0], { section: flag("--section"), name: flag("--name") }));
  } else show(await call(tool, json(rest[0])));
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
