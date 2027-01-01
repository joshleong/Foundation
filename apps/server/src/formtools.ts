/**
 * Vision's design tools as cards a person runs (2026-12-05; the shape is packages/protocol/src/formtools.ts, the
 * architecture docs/form-tools.md).
 *
 * - The catalogue is Vision's own: its runner (`tools/foundation-tool.ts --list`, in Vision's checkout beside
 *   Foundation, scripts/siblings.mjs) lists each tool's params and outputs. Starting it is a person's act: only a
 *   person's own read at the server's computer (or their Run) lists them, and what it found is kept (SQLite, with the
 *   runner file's mtime and size). Everyone else (agents, council turns, following a board, a menu elsewhere) gets the
 *   kept catalogue, or none and why; a changed runner is read again only at a person's next read. No Vision here: no
 *   tools, and the cards say why.
 * - A run is a person's press (the route asks requirePerson and an editor of the grid; network.ts keeps it to the
 *   server's own computer): Vision's code runs here, through the one door (child.ts) with the allow-listed
 *   environment only, in Vision's folder, its params in a temp file, its outputs in a temp folder that is removed
 *   after. One run per card, two across the server, and a deadline that kills it.
 * - What comes back is read as untrusted: result.json parsed and bounded, each file's path inside the folder and its
 *   sha256 checked. A bad result is an `error` and writes nothing; the outputs the card had stay. A good one is
 *   ordinary port values (a table's rows, a model's file, a list of files, a small JSON) and archived files (never
 *   deleted), so a wire into a table fills it through its lens, into a logic node feeds it, and into a CAD card's
 *   `model` port shows the model in 3D.
 * - The card's state is the board's `toolRuns` map (SERVER_MAPS): a socket can't forge it. It also holds the values
 *   on the card's `params` wire, read here, so the card can say which fields the wire sets and whether its outputs
 *   are for other values (stale: derived on the card, never stored).
 */

import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, isAbsolute, join, relative, resolve } from "node:path";
import type * as Y from "yjs";
import { z } from "zod";
import {
  askedParams,
  boardMaps,
  CAD_IN_PORT,
  TOOL_LIMITS,
  TOOL_PARAMS_PORT,
  toolParamsHash,
  wiredParams,
  type LinkDoc,
  type PanelDoc,
  type ToolCatalog,
  type ToolRunFile,
  type ToolRunState,
  type ToolSpec,
} from "@foundation/protocol";
import { siblingDir } from "../../../scripts/siblings.mjs";
import { audit } from "./audit.ts";
import { editBoard, getBoard, onBoardOpen, type Board } from "./boards.ts";
import { childOptions, spawnChild } from "./child.ts";
import { workFolder } from "./childenv.ts";
import { one, run } from "./db.ts";
import { storeFile } from "./files.ts";
import { requireLocalFeature } from "./localfeatures.ts";
import { fileInFolder } from "./infolder.ts";
import { HttpError } from "./http.ts";
import { sourceValue } from "./machineio.ts";

const ORIGIN = "formtools";
const RUNNER = join("tools", "foundation-tool.ts");

/** where the runner is, and the folder it runs in: Vision's checkout, or a stand-in a test names */
export function runnerOf(env = process.env): { path: string; cwd: string; vision: string } {
  const vision = siblingDir("Vision", env);
  if (env.FOUNDATION_FORM_TOOL_RUNNER) {
    const path = resolve(env.FOUNDATION_FORM_TOOL_RUNNER);
    return { path, cwd: resolve(path, ".."), vision };
  }
  return { path: join(vision, RUNNER), cwd: vision, vision };
}

/** a run's deadline (a test shortens it) */
const deadlineMs = () => Number(process.env.FOUNDATION_FORM_TOOL_DEADLINE_MS) || TOOL_LIMITS.deadlineMs;

// ---------- running the runner ----------

interface Ran {
  code: number | null;
  out: string;
  err: string;
  killed: boolean;
}

/** the runner, through the one door: the allow-listed environment and nothing of the server's own */
function runRunner(args: string[], timeoutMs: number): Promise<Ran> {
  const r = runnerOf();
  return new Promise((done) => {
    let out = "";
    let err = "";
    let killed = false;
    let p: ReturnType<typeof spawnChild>;
    try {
      p = spawnChild(process.execPath, ["--experimental-strip-types", "--disable-warning=ExperimentalWarning", r.path, ...args], childOptions({ extras: [] }, { cwd: r.cwd, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] as ["ignore", "pipe", "pipe"] }));
    } catch (e) {
      done({ code: -1, out, err: (e as Error).message, killed });
      return;
    }
    p.stdout?.on("data", (b: Buffer) => (out = (out + b.toString("utf8")).slice(-512 * 1024)));
    p.stderr?.on("data", (b: Buffer) => (err = (err + b.toString("utf8")).slice(-16 * 1024)));
    const t = setTimeout(() => {
      killed = true;
      p.kill();
    }, timeoutMs);
    p.on("error", (e) => {
      clearTimeout(t);
      done({ code: -1, out, err: `${err}\n${e.message}`, killed });
    });
    p.on("close", (code) => {
      clearTimeout(t);
      done({ code, out, err, killed });
    });
  });
}

/** the runner's `{ "error": … }` line, or its last words */
function saidError(r: Ran): string {
  for (const line of r.out.split(/\r?\n/).reverse()) {
    if (!line.trim().startsWith("{")) continue;
    try {
      const e = (JSON.parse(line) as { error?: unknown }).error;
      if (typeof e === "string" && e.trim()) return e.trim().slice(0, 400);
    } catch {
      /* not the line */
    }
  }
  const last = r.err.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(-1)[0];
  return last ? last.slice(0, 400) : `it ended with code ${r.code}`;
}

// ---------- the catalogue ----------

const Str = (n: number) => z.string().max(n);
const Catalog = z.object({
  format: z.literal("vision.foundation-tools/1"),
  tools: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/),
        name: Str(120),
        about: Str(1000),
        params: z
          .array(
            z.object({
              name: z.string().regex(/^[A-Za-z_][\w]{0,63}$/),
              label: Str(120),
              kind: z.enum(["number", "text", "choice"]),
              unit: Str(20).optional(),
              default: z.union([z.string().max(200), z.number()]),
              min: z.number().optional(),
              max: z.number().optional(),
              choices: z.array(z.object({ value: Str(80), label: Str(120) })).max(200).optional(),
            }),
          )
          .max(40),
        outputs: z.array(z.object({ port: z.string().regex(/^[A-Za-z_][\w]{0,63}$/), label: Str(120), type: z.enum(["table", "model", "files", "json"]) })).max(20),
        open: z.string().url().max(400).refine((u) => /^https?:\/\//i.test(u), "an http address"),
      }),
    )
    .max(40),
});

/**
 * The kept catalogue: what a person's read last found, with the runner file it was read from (its mtime and size)
 * and when and by whom. One row, in SQLite, so a restart starts nobody's program to know Vision's tools.
 */
run(`create table if not exists form_tool_catalog (
  id integer primary key check (id = 1), catalog_json text not null, runner_mtime real not null, runner_size integer not null,
  read_at integer not null, read_by_id text, read_by_name text)`);

interface KeptCatalog {
  mtime: number;
  size: number;
  at: number;
  catalog: ToolCatalog;
}
let cached: KeptCatalog | null | undefined;
let listing: Promise<ToolCatalog> | null = null;
/** a person's read of a catalogue that failed starts the runner again after this */
const RETRY_MS = 30_000;
/** what anyone but a person's own read gets before a person has read the catalogue */
export const NOT_READ_YET = "Nobody has read Vision's tools on this server yet: open a tool card at the server's computer.";

function kept(): KeptCatalog | null {
  if (cached !== undefined) return cached;
  const row = one<{ catalog_json: string; runner_mtime: number; runner_size: number; read_at: number }>("select catalog_json, runner_mtime, runner_size, read_at from form_tool_catalog where id = 1");
  cached = row ? { mtime: row.runner_mtime, size: row.runner_size, at: row.read_at, catalog: JSON.parse(row.catalog_json) as ToolCatalog } : null;
  return cached;
}

function keep(next: KeptCatalog, by: Reader | undefined): ToolCatalog {
  const was = kept();
  cached = next;
  run(
    "insert into form_tool_catalog (id, catalog_json, runner_mtime, runner_size, read_at, read_by_id, read_by_name) values (1, ?, ?, ?, ?, ?, ?) on conflict(id) do update set catalog_json = excluded.catalog_json, runner_mtime = excluded.runner_mtime, runner_size = excluded.runner_size, read_at = excluded.read_at, read_by_id = excluded.read_by_id, read_by_name = excluded.read_by_name",
    JSON.stringify(next.catalog), next.mtime, next.size, next.at, by?.id ?? null, by?.name ?? null,
  );
  // the open boards' tool cards take the new catalogue (their params wires are read against it)
  if (JSON.stringify(was?.catalog) !== JSON.stringify(next.catalog)) for (const b of followed.values()) soon(b);
  return next.catalog;
}

/**
 * The catalogue for anyone but a person's own read (an agent's tools, a council turn, following a board, the menu of
 * someone not at the server's computer): the kept one, or none and why. It starts nothing, and it is not read again
 * when the runner's file changes: only a person's next read notices that.
 */
export function keptCatalog(): ToolCatalog {
  return kept()?.catalog ?? { tools: [], reason: NOT_READ_YET };
}

export interface Reader {
  id: string;
  name: string;
}

/**
 * Vision's tools, for a person's own request only (`GET /api/tools/catalog` at the server's computer, and their
 * Run): starts the runner to list them when nothing is kept, when the runner's file changed since (its mtime or
 * size), or when the kept read failed over 30 s ago; else the kept one. None, with why, when the runner isn't here.
 */
export async function loadCatalog(by?: Reader): Promise<ToolCatalog> {
  const r = runnerOf();
  let st: { mtimeMs: number; size: number };
  try {
    st = statSync(r.path);
  } catch {
    return keep({ mtime: 0, size: 0, at: Date.now(), catalog: { tools: [], reason: `Vision isn't on this server's computer: there is no ${RUNNER.replace(/\\/g, "/")} in ${r.vision}. Check Vision out beside Foundation (or set FOUNDATION_SIBLINGS), and its tools appear here.` } }, by);
  }
  const k = kept();
  if (k && k.mtime === st.mtimeMs && k.size === st.size && (k.catalog.tools.length || Date.now() - k.at < RETRY_MS)) return k.catalog;
  listing ??= (async () => {
    const ran = await runRunner(["--list"], 60_000);
    let catalog: ToolCatalog;
    if (ran.code !== 0) catalog = { tools: [], reason: `Vision's runner didn't list its tools: ${ran.killed ? "it took over a minute" : saidError(ran)}` };
    else {
      try {
        const parsed = Catalog.parse(JSON.parse(ran.out));
        catalog = { tools: parsed.tools as ToolSpec[] };
      } catch (e) {
        catalog = { tools: [], reason: `Vision's runner listed something that isn't a catalogue: ${(e as Error).message.slice(0, 200)}` };
      }
    }
    return keep({ mtime: st.mtimeMs, size: st.size, at: Date.now(), catalog }, by);
  })().finally(() => (listing = null));
  return listing;
}

/** forget the kept catalogue (tests) */
export function forgetCatalog() {
  cached = null;
  run("delete from form_tool_catalog");
}

function specIn(c: ToolCatalog, id: string): ToolSpec {
  const spec = c.tools.find((t) => t.id === id);
  if (spec) return spec;
  throw new HttpError(409, c.tools.length ? `Vision's runner has no tool “${id}”: it lists ${c.tools.map((t) => t.id).join(", ")}.` : (c.reason ?? "Vision lists no tools here."));
}

/** a tool by its id, from the kept catalogue (an agent's tools: nothing is started for it) */
export const toolSpec = (id: string): ToolSpec => specIn(keptCatalog(), id);

// ---------- reading a result as untrusted ----------

const Cell = z.union([z.string().max(4000), z.number(), z.boolean(), z.null()]);
const Result = z.object({
  format: z.literal("vision.foundation-tool-result/1"),
  tool: z.string().max(80),
  summary: z.string().max(2000),
  metrics: z.array(z.object({ label: Str(200), value: z.union([z.number(), z.string().max(200)]), unit: Str(40).optional() })).max(60),
  tables: z.array(z.object({ port: Str(80), name: Str(200), rows: z.array(z.array(Cell)) })).max(40),
  files: z.array(z.object({ port: Str(80), path: Str(400), kind: Str(20), sha256: z.string().regex(/^[0-9a-f]{64}$/), bytes: z.number().int().nonnegative() })),
});
type Result = z.infer<typeof Result>;

/** the most result.json may be */
const RESULT_MAX = 8 * 1024 * 1024;

/** a file the run made: its path inside the folder, as bytes that are what result.json says they are */
interface Checked {
  port: string;
  name: string;
  kind: string;
  sha256: string;
  body: Buffer;
}

/** the result in `dir` checked against the tool's spec: what it says and the files it names, or why not (a person's sentence) */
export function readResult(dir: string, spec: ToolSpec): { result: Result; files: Checked[] } | { error: string } {
  const file = join(dir, "result.json");
  let text: string;
  try {
    if (!lstatSync(dir).isDirectory()) return { error: "its out folder isn't a folder" };
    const st = lstatSync(file);
    if (!st.isFile()) return { error: "its result.json isn't a file" };
    if (st.size > RESULT_MAX) return { error: `its result.json is ${Math.round(st.size / 1024 / 1024)} MB, over ${RESULT_MAX / 1024 / 1024} MB` };
    text = readFileSync(file, "utf8");
  } catch {
    return { error: "it wrote no result.json" };
  }
  let result: Result;
  try {
    result = Result.parse(JSON.parse(text));
  } catch (e) {
    return { error: `its result.json isn't a result: ${(e as Error).message.slice(0, 200)}` };
  }
  if (result.tool !== spec.id) return { error: `its result is for “${result.tool}”, not ${spec.id}` };
  const ports = new Set(spec.outputs.map((o) => o.port));
  for (const t of result.tables) {
    if (!ports.has(t.port)) return { error: `its table “${t.name}” is on a port the tool doesn't list (${t.port})` };
    if (t.rows.length > TOOL_LIMITS.rows + 1) return { error: `its table “${t.name}” has ${t.rows.length - 1} rows, over the ${TOOL_LIMITS.rows} a table takes` };
    if (t.rows.some((r) => r.length > TOOL_LIMITS.cols)) return { error: `its table “${t.name}” is wider than the ${TOOL_LIMITS.cols} columns a table takes` };
  }
  if (result.files.length > TOOL_LIMITS.files) return { error: `it made ${result.files.length} files, over ${TOOL_LIMITS.files}` };
  const total = result.files.reduce((n, f) => n + f.bytes, 0);
  if (total > TOOL_LIMITS.bytes) return { error: `its files come to ${Math.round(total / 1024 / 1024)} MB, over ${TOOL_LIMITS.bytes / 1024 / 1024} MB` };
  const root = resolve(dir);
  const files: Checked[] = [];
  for (const f of result.files) {
    if (!ports.has(f.port)) return { error: `its file ${f.path} is on a port the tool doesn't list (${f.port})` };
    // a relative path of plain names, inside the folder: no drive, no backslash, no "..", no empty part
    const abs = resolve(root, f.path);
    const rel = relative(root, abs);
    if (!rel || rel.startsWith("..") || isAbsolute(rel) || isAbsolute(f.path) || f.path.includes("\\") || f.path.includes(":") || f.path.split("/").some((s) => s === ".." || s === "." || s === "")) return { error: `its file ${f.path} is outside its folder` };
    let st;
    try {
      st = lstatSync(abs);
    } catch {
      return { error: `its file ${f.path} isn't there` };
    }
    if (!st.isFile()) return { error: `its file ${f.path} isn't a plain file` };
    // and by its real path: no folder on the way is a link (a symlink or a junction) out of the folder
    if (!fileInFolder(root, rel)) return { error: `its file ${f.path} is outside its folder` };
    if (st.size !== f.bytes) return { error: `its file ${f.path} is ${st.size} bytes, not the ${f.bytes} it says` };
    const body = readFileSync(abs);
    const sha = createHash("sha256").update(body).digest("hex");
    if (sha !== f.sha256) return { error: `its file ${f.path} isn't the file it says (its sha256 differs)` };
    files.push({ port: f.port, name: f.path, kind: (extname(f.path).slice(1) || "file").toLowerCase().slice(0, 12), sha256: sha, body });
  }
  return { result, files };
}

/** how a file is kept: a model as a model, the words of G-code, DXF and the like as text, the rest as what they are */
const KEEP_AS: Record<string, string> = {
  stl: "model/stl",
  obj: "model/obj",
  glb: "model/gltf-binary",
  step: "model/step",
  stp: "model/step",
  "3mf": "model/3mf",
  nc: "text/plain",
  ngc: "text/plain",
  gcode: "text/plain",
  tap: "text/plain",
  txt: "text/plain",
  md: "text/plain",
  csv: "text/csv",
  tsv: "text/plain",
  dxf: "text/plain",
  json: "application/json",
  svg: "image/svg+xml",
  png: "image/png",
  pdf: "application/pdf",
};
export const mimeOfKind = (kind: string) => KEEP_AS[kind] ?? "application/octet-stream";
const MODEL_KINDS = new Set(["stl", "obj", "glb", "step", "stp", "3mf"]);

/** what a model output puts on its port: the file a CAD card shows */
export interface ToolModelValue {
  fileId: string;
  name: string;
  mime: string;
  bytes: number;
  sha256: string;
}

/** each output's value: a table's rows, a model's file, a list of files, a small JSON (or, past the limit, its file) */
export function outputsOf(spec: ToolSpec, result: Result, kept: Array<ToolRunFile & { sha256: string; body: Buffer }>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const o of spec.outputs) {
    const mine = kept.filter((f) => f.port === o.port);
    const list = () => mine.map((f) => ({ name: f.name, kind: f.kind, bytes: f.bytes, fileId: f.fileId }));
    if (o.type === "table") {
      const t = result.tables.find((x) => x.port === o.port);
      if (t) out[o.port] = t.rows;
      else if (mine.length) out[o.port] = list();
    } else if (o.type === "model") {
      const m = mine.find((f) => MODEL_KINDS.has(f.kind));
      if (m) out[o.port] = { fileId: m.fileId, name: basename(m.name), mime: mimeOfKind(m.kind), bytes: m.bytes, sha256: m.sha256 } satisfies ToolModelValue;
    } else if (o.type === "files") {
      if (mine.length) out[o.port] = list();
    } else {
      const j = mine.find((f) => f.kind === "json") ?? mine[0];
      if (!j) continue;
      let value: unknown = { name: j.name, fileId: j.fileId, bytes: j.bytes };
      if (j.kind === "json" && j.bytes <= TOOL_LIMITS.jsonBytes) {
        try {
          value = JSON.parse(j.body.toString("utf8"));
        } catch {
          /* its file, as above */
        }
      }
      out[o.port] = value;
    }
  }
  return out;
}

// ---------- the card, the wire into it, and CAD cards wired from it ----------

const isTool = (o: unknown): o is PanelDoc & { tool: NonNullable<PanelDoc["tool"]> } => {
  const p = o as PanelDoc | undefined;
  return p?.kind === "panel" && p.panel === "tool" && typeof p.tool?.id === "string";
};

/** the newest wire into a tool card's params port */
const paramsWire = (links: Iterable<LinkDoc>, cardId: string) => [...links].filter((l) => l.to.panel === cardId && l.to.port === TOOL_PARAMS_PORT).pop();

/** what the card's params wire brings now, as the tool's own params (none: nothing wired) */
function wiredNow(doc: Y.Doc, cardId: string, spec: ToolSpec): Record<string, string | number> | undefined {
  const l = paramsWire(boardMaps(doc).links.values(), cardId);
  return l ? wiredParams(spec, sourceValue(doc, l.from)) : undefined;
}

/** is this wire's far end a CAD card's model port? */
function toCadCard(doc: Y.Doc, l: LinkDoc): PanelDoc | null {
  const o = boardMaps(doc).objects.get(l.to.panel) as PanelDoc | undefined;
  if (o?.kind !== "panel" || o.panel !== "file") return null;
  const port = o.ports.find((p) => p.id === l.to.port);
  return l.to.port === CAD_IN_PORT || port?.name === CAD_IN_PORT ? o : null;
}

/** each CAD card wired from a tool's model port shows that model (inside a transaction); how many changed */
function showModels(doc: Y.Doc, card: PanelDoc, spec: ToolSpec, only?: LinkDoc): number {
  const m = boardMaps(doc);
  const models = new Set(spec.outputs.filter((o) => o.type === "model").map((o) => o.port));
  let n = 0;
  for (const l of only ? [only] : [...m.links.values()]) {
    if (l.from.panel !== card.id || !models.has(l.from.port)) continue;
    const v = card.outputs?.[l.from.port] as ToolModelValue | undefined;
    const cad = toCadCard(doc, l);
    if (!v?.fileId || !cad || cad.fileId === v.fileId) continue;
    m.objects.set(cad.id, { ...cad, fileId: v.fileId, mime: v.mime });
    n++;
  }
  return n;
}

// ---------- a run ----------

const running = new Set<string>();
const replays = new Map<string, Promise<ToolRunState>>();

/**
 * Run a tool card's tool, for a person who pressed Run (the route checked them: a person, an editor, at this
 * computer). Resolves when the run has ended, with the card's state; a failed run is an `error` state, not a throw.
 */
export function runFormTool(boardId: string, cardId: string, by: { id: string; name: string }, requestId?: string): Promise<ToolRunState> {
  const key = requestId ? `${boardId}:${by.id}:${cardId}:${requestId}` : null;
  const seen = key ? replays.get(key) : undefined;
  if (seen) return seen;
  const run = runOnce(boardId, cardId, by);
  if (key) {
    replays.set(key, run);
    if (replays.size > 500) replays.delete(replays.keys().next().value!);
    // a refusal isn't kept: the same request may be pressed again once it can run
    run.catch(() => replays.delete(key));
  }
  return run;
}

async function runOnce(boardId: string, cardId: string, by: { id: string; name: string }): Promise<ToolRunState> {
  requireLocalFeature("vision", "Running Vision's tools on this computer");
  const doc = getBoard(boardId).doc;
  const card = boardMaps(doc).objects.get(cardId);
  if (!isTool(card)) throw new HttpError(404, "There's no Vision tool card by that id on this grid.");
  // a person's Run may read the catalogue (it starts their program anyway)
  const spec = specIn(await loadCatalog(by), card.tool.id);
  const k = `${boardId}|${cardId}`;
  if (running.has(k)) throw new HttpError(409, `${card.name} is already running: one run of a card at a time.`);
  if (running.size >= TOOL_LIMITS.concurrent) throw new HttpError(429, `${TOOL_LIMITS.concurrent} of Vision's tools are running on this computer already: press Run again in a moment.`);
  running.add(k);
  const started = Date.now();
  try {
    const asked = askedParams(spec, card.tool.params, wiredNow(doc, cardId, spec));
    setState(boardId, cardId, (was) => ({ ...was, status: "running", ranAt: started, ranBy: by.name, error: undefined }));
    audit({ actor_kind: "person", actor_id: by.id, actor_name: by.name, board_id: boardId, door: "route", action: "form_tool.run", target: `${cardId}:${spec.id}`, decision: "allowed", result: "ok", args: asked });
    const work = mkdtempSync(join(workFolder("formtools"), "run-"));
    try {
      const paramsFile = join(work, "params.json");
      const outDir = join(work, "out");
      writeFileSync(paramsFile, JSON.stringify(asked));
      const ran = await runRunner([spec.id, "--params", paramsFile, "--out", outDir], deadlineMs());
      const ms = Date.now() - started;
      const fail = (error: string) => setState(boardId, cardId, (was) => ({ ...was, status: "error", error, ms }));
      if (ran.killed) return fail(`${spec.name} took over ${Math.round(deadlineMs() / 1000)} s and was stopped; nothing was kept.`);
      if (ran.code !== 0) return fail(ran.code === 2 ? saidError(ran) : `${spec.name} failed: ${saidError(ran)}`);
      const read = readResult(outDir, spec);
      if ("error" in read) return fail(`${spec.name}'s answer was refused, ${read.error}; nothing was kept.`);
      // every file is archived before anything is written (the archive keeps them; a re-run never deletes one)
      const kept: Array<ToolRunFile & { sha256: string; body: Buffer }> = [];
      for (const f of read.files) {
        const row = await storeFile(f.body, { name: basename(f.name), mime: mimeOfKind(f.kind), boardId, userId: by.id, about: `made by Vision's ${spec.name} (${f.name})` });
        kept.push({ port: f.port, name: f.name, fileId: row.id, kind: f.kind, bytes: f.body.length, sha256: f.sha256, body: f.body });
      }
      const outputs = outputsOf(spec, read.result, kept);
      return editBoard(boardId, ORIGIN, (d) => {
        const m = boardMaps(d);
        const now = m.objects.get(cardId);
        const state: ToolRunState = {
          status: "ok",
          summary: read.result.summary,
          metrics: read.result.metrics,
          ranAt: started,
          ranBy: by.name,
          ms,
          paramsHash: toolParamsHash(asked),
          ...(m.toolRuns.get(cardId)?.wired ? { wired: m.toolRuns.get(cardId)!.wired } : {}),
          files: kept.map(({ port, name, fileId, kind, bytes }) => ({ port, name, fileId, kind, bytes })),
        };
        // the card was taken off while it ran: its files are kept, nothing is put back on the grid
        if (!isTool(now)) return state;
        const next = { ...now, outputs };
        m.objects.set(cardId, next);
        m.toolRuns.set(cardId, state);
        showModels(d, next, spec);
        return state;
      });
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  } finally {
    running.delete(k);
  }
}

/** write a card's state from what it was (the server's own write: the map is in SERVER_MAPS) */
function setState(boardId: string, cardId: string, next: (was: ToolRunState) => ToolRunState): ToolRunState {
  return editBoard(boardId, ORIGIN, (doc) => {
    const m = boardMaps(doc).toolRuns;
    const s = next(m.get(cardId) ?? { status: "idle", files: [] });
    for (const k of Object.keys(s) as Array<keyof ToolRunState>) if (s[k] === undefined) delete s[k];
    m.set(cardId, s);
    return s;
  });
}

// ---------- following open boards: the params wire, and CAD cards wired later ----------

const pending = new Map<string, ReturnType<typeof setTimeout>>();

/** bring each tool card's `wired` up to date with its params wire (only when it changed) */
export function noteWired(boardId: string): number {
  // the kept catalogue only: following a board starts nothing (a person's read brings this round again)
  const catalog = keptCatalog();
  if (!catalog.tools.length) return 0;
  let n = 0;
  editBoard(boardId, ORIGIN, (doc) => {
    const m = boardMaps(doc);
    for (const o of m.objects.values()) {
      if (!isTool(o)) continue;
      const spec = catalog.tools.find((t) => t.id === o.tool.id);
      if (!spec) continue;
      const wired = wiredNow(doc, o.id, spec);
      const was = m.toolRuns.get(o.id);
      if (JSON.stringify(was?.wired) === JSON.stringify(wired)) continue;
      const s: ToolRunState = { ...(was ?? { status: "idle", files: [] }) };
      if (wired) s.wired = wired;
      else delete s.wired;
      m.toolRuns.set(o.id, s);
      n++;
    }
  });
  return n;
}

function hasTools(board: Board): boolean {
  for (const o of boardMaps(board.doc).objects.values()) if (isTool(o)) return true;
  return false;
}

function soon(board: Board) {
  if (pending.has(board.id) || !hasTools(board)) return;
  pending.set(
    board.id,
    setTimeout(() => {
      pending.delete(board.id);
      try {
        noteWired(board.id);
      } catch (e) {
        console.error(`  form tools         on ${board.id}: ${(e as Error).message}`);
      }
    }, 60),
  );
}

/** the open boards, so a person's read of the catalogue reaches their tool cards */
const followed = new Map<string, Board>();

function follow(board: Board) {
  followed.set(board.id, board);
  board.doc.on("destroy", () => {
    clearTimeout(pending.get(board.id));
    pending.delete(board.id);
    if (followed.get(board.id) === board) followed.delete(board.id);
  });
  const m = boardMaps(board.doc);
  m.links.observe((e, tr) => {
    if (tr.origin === ORIGIN) return;
    soon(board);
    // a wire made from a tool's model port into a CAD card: the card shows the model at once
    const catalog = keptCatalog();
    if (!catalog.tools.length) return;
    for (const [key, ch] of e.changes.keys) {
      if (ch.action !== "add") continue;
      const l = m.links.get(key);
      const card = l ? m.objects.get(l.from.panel) : undefined;
      const spec = isTool(card) ? catalog.tools.find((t) => t.id === card.tool.id) : undefined;
      if (l && isTool(card) && spec) editBoard(board.id, ORIGIN, (d) => showModels(d, card, spec, l));
    }
  });
  const changed = (_e: unknown, tr: Y.Transaction) => tr.origin !== ORIGIN && soon(board);
  m.objects.observe(changed);
  m.cells.observeDeep(changed);
  m.noteText.observeDeep(changed);
  soon(board);
}
onBoardOpen(follow);

/** stop following (tests, shutdown) */
export function stopFormTools() {
  for (const t of pending.values()) clearTimeout(t);
  pending.clear();
}
