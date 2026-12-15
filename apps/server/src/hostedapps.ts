/**
 * The company's own apps hosted in a machine in a section (2026-12-09; the shape is packages/protocol/src/hosted.ts,
 * the architecture docs/hosted-apps.md).
 *
 *   - Recipes are `hosted/<name>/hosted.json` in Foundation's folder (FOUNDATION_HOSTED_DIR for tests), read as
 *     untrusted input: a recipe that doesn't parse, or names a file that isn't a plain file in its own folder, is
 *     refused by itself and the others are still listed.
 *   - A person (at the server's computer, who can write the grid) picks one on a section's foot bar: the section
 *     gets a machine card that names the recipe, with an in port for each `in` list, and a page card beside it that
 *     follows the machine's port. Nothing starts.
 *   - The person's Start (machines.ts, unchanged and still a person's) prepares the image once: the sibling's
 *     committed tree (`git archive HEAD`) and the recipe's files copied into a builder container, the setup lines
 *     run there, the result kept as `foundation-hosted-<name>:<key>`. Setup runs on the engine's host network,
 *     since it fetches dependencies (Kiri's bridge reaches nothing outside here, SPEC §7); the machine itself then
 *     runs that image confined like any other: its own network, its port on 127.0.0.1 only, the same caps.
 *   - Each time it starts, the start line runs in the background and the card says serving once the health path
 *     answers on the published port.
 *   - Out: each `out` list is an outlet (outlets.ts): reading it runs the exporter, which writes CSVs under
 *     /foundation/out, and reads them back. Pulling one makes the port, the table and the wire.
 *   - In: a wire into an `in` port carries a table's rows; when they change they're written as that list's CSV
 *     under /foundation/in, the importer applies them, and the out lists are read again so what was sent comes back.
 *
 * Nothing here starts a machine or an app: an agent can read the lists and pull them, and wire a table in, but only
 * a person's Start makes anything run.
 */

import { createHash, randomBytes } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import {
  boardMaps,
  columnsOf,
  HOSTED_APP_DIR,
  HOSTED_IN_DIR,
  HOSTED_OUT_DIR,
  HOSTED_PAGE_PORT,
  HOSTED_RECIPE_DIR,
  logActivity,
  machineName,
  parseHostedApp,
  rowsToCsv,
  uid,
  type HostedApp,
  type LinkDoc,
  type MachineHosted,
  type PanelDoc,
  type Port,
} from "@foundation/protocol";
import { FOUNDATION_ROOT, siblingDir, siblingsBase } from "../../../scripts/siblings.mjs";
import { editBoard, getBoard, onBoardOpen } from "./boards.ts";
import { childOptions, spawnChild } from "./child.ts";
import { HttpError } from "./http.ts";
import { engineCall, engineJson, execInContainer, execRaw, findContainer, KEEP_ALIVE, LABEL_BOARD, LABEL_PANEL, LIMITS, machineHooks, machinePanel, type Engine } from "./machines.ts";
import { sourceValue } from "./machineio.ts";
import { packTar } from "./tarlite.ts";
import { parseCsv } from "./csvdata.ts";

const MAX_RECIPE = 64 * 1024;
const MAX_SCRIPT = 512 * 1024;
const MAX_LIST = 4 * 1024 * 1024;
const HEALTH_MS = Number(process.env.FOUNDATION_HOSTED_HEALTH_MS ?? 300_000);
const POLL_MS = Number(process.env.FOUNDATION_MACHINE_IO_MS ?? 2000);
const WATCH_MS = 20_000;

// ---------- the recipes ----------

/** where recipes are: Foundation's own `hosted/` folder */
export function hostedDir(): string {
  return resolve(process.env.FOUNDATION_HOSTED_DIR ?? join(FOUNDATION_ROOT, "hosted"));
}

export interface HostedEntry {
  app: HostedApp;
  /** the recipe's folder */
  dir: string;
}

/** a plain file directly inside `dir` (not a link, not reached through one), or null */
function fileIn(dir: string, name: string, max: number): string | null {
  const p = join(dir, name);
  if (dirname(p) !== dir) return null;
  try {
    const st = lstatSync(p);
    if (!st.isFile() || st.size > max) return null;
    if (dirname(realpathSync(p)) !== realpathSync(dir)) return null;
    return p;
  } catch {
    return null;
  }
}

/** every recipe that parses, and the folders refused with why: one bad recipe never takes the list down */
export function hostedApps(): { apps: HostedEntry[]; refused: Array<{ folder: string; why: string }> } {
  const root = hostedDir();
  const apps: HostedEntry[] = [];
  const refused: Array<{ folder: string; why: string }> = [];
  let names: string[] = [];
  try {
    names = readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith("."))
      .map((d) => d.name)
      .sort();
  } catch {
    return { apps, refused };
  }
  for (const folder of names) {
    const dir = join(root, folder);
    try {
      const file = fileIn(dir, "hosted.json", MAX_RECIPE);
      if (!file) throw new Error("no hosted.json (a plain file of at most 64 KB) in it");
      let raw: unknown;
      try {
        raw = JSON.parse(readFileSync(file, "utf8"));
      } catch (e) {
        throw new Error(`hosted.json isn't JSON: ${(e as Error).message.slice(0, 120)}`);
      }
      const r = parseHostedApp(raw, folder);
      if (!r.ok) throw new Error(r.why);
      for (const s of [r.app.exporter, r.app.importer]) if (s && !fileIn(dir, s, MAX_SCRIPT)) throw new Error(`${s} isn't a plain file in hosted/${folder}`);
      apps.push({ app: r.app, dir });
    } catch (e) {
      refused.push({ folder, why: (e as Error).message });
    }
  }
  return { apps, refused };
}

/** one recipe by name (404 when it isn't there, or was refused) */
export function hostedApp(name: string): HostedEntry {
  const { apps, refused } = hostedApps();
  const hit = apps.find((a) => a.app.name === name);
  if (hit) return hit;
  const why = refused.find((r) => r.folder === name)?.why;
  throw new HttpError(404, why ? `The recipe hosted/${name} is refused: ${why}` : `There's no recipe hosted/${name} on this server.`);
}

/** what the menu shows of each recipe (and why the refused ones are) */
export function hostedMenu() {
  const { apps, refused } = hostedApps();
  return {
    apps: apps.map(({ app }) => ({ name: app.name, title: app.title, about: app.about ?? null, sibling: app.sibling ?? null, image: app.image, port: app.port, out: app.out, in: app.in })),
    refused,
  };
}

/** a sibling checkout's folder: a direct child of the siblings' folder, never anywhere else */
export function siblingPath(app: HostedApp): string {
  if (!app.sibling) throw new HttpError(400, `${app.title} has no sibling to copy in`);
  const base = resolve(siblingsBase());
  const dir = resolve(siblingDir(app.sibling));
  if (dirname(dir) !== base) throw new HttpError(400, `The sibling “${app.sibling}” isn't a folder beside Foundation`);
  let real: string;
  try {
    real = realpathSync(dir);
  } catch {
    throw new HttpError(409, `${app.title} isn't checked out at ${dir}`);
  }
  if (dirname(real) !== realpathSync(base)) throw new HttpError(400, `The sibling “${app.sibling}” leads outside the siblings' folder`);
  return real;
}

// ---------- a section gets one ----------

/** a hosted app's card ports: one in port for each of its `in` lists (outs get theirs when pulled, outlets.ts) */
function inlets(app: HostedApp): Port[] {
  return app.in.map((l) => ({ id: uid("port"), name: l.name, dir: "in" as const, type: "rows", inlet: l.name }));
}

/**
 * A person picked a recipe on a section's foot bar: a machine card that names it, and a page card beside it that
 * follows its port. Nothing starts: Start is the person's press on the machine card.
 */
export function prepareHosted(boardId: string, sectionId: string, name: string, person: string): { machine: string; page: string } {
  const { app } = hostedApp(name);
  return editBoard(boardId, "machines", (doc) => {
    const m = boardMaps(doc);
    const sec = m.sections.get(sectionId);
    if (!sec) throw new HttpError(404, "There's no such section on this grid.");
    if (sec.archived) throw new HttpError(409, `${sec.name} is archived: restore it to add to it.`);
    const machineId = uid("pnl");
    const pageId = uid("pnl");
    const box = machineName(`${app.name}-${randomBytes(2).toString("hex")}`);
    const hosted: MachineHosted = { app: app.name, title: app.title, port: app.port, state: "ready", page: pageId, at: Date.now() };
    const machine: PanelDoc = {
      id: machineId,
      kind: "panel",
      panel: "machine",
      sectionId,
      name: `${app.title} · machine`,
      x: 0,
      y: 0,
      float: false,
      bornAt: Date.now(),
      w: 680,
      h: 520,
      ports: inlets(app),
      text: `Hosts ${app.title} from hosted/${app.name}`,
      createdBy: person,
      machine: { name: box, image: app.image, state: "absent", wantPorts: [app.port], hosted, detail: `Start prepares ${app.title} in it and serves it on port ${app.port}.` },
    };
    const page: PanelDoc = {
      id: pageId,
      kind: "panel",
      panel: "link",
      sectionId,
      name: app.title,
      x: 0,
      y: 0,
      float: false,
      bornAt: Date.now(),
      w: 1100,
      h: 720,
      ports: [],
      text: `${app.title}, served by ${box}`,
      createdBy: person,
      fromMachine: { panel: machineId, port: app.port, name: box },
    };
    m.objects.set(machineId, machine);
    m.objects.set(pageId, page);
    wirePage(doc, machineId, app, person);
    logActivity(doc, { who: person, role: "human", text: `laid ${app.title} in a machine here (hosted/${app.name}); it starts when someone presses Start`, objectId: machineId });
    return { machine: machineId, page: pageId };
  });
}

/**
 * The machine and its page, joined on the grid both ways (2026-12-13, Josh: the page beside the machine "doesn't seem
 * to work, or be visually connected to the VM"): the machine's `page` port into the page card (it carries the page's
 * address while the app serves), and each list the page gives (`page.gives`) from the page card into the machine's in
 * port of that name (its rows, said by the page through the frame's bridge, are what sendIn writes in). Made when the
 * pair is laid, and again on each Start for a pair laid before (or a wire someone took off). A list someone wired a
 * table into keeps its table: the page's wire is added only to an in port with nothing wired in. Call inside a
 * transaction; changes nothing when all of it is there.
 */
function wirePage(doc: Parameters<typeof boardMaps>[0], machineId: string, app: HostedApp, person: string) {
  const m = boardMaps(doc);
  const machine = m.objects.get(machineId) as PanelDoc | undefined;
  const pageId = machine?.machine?.hosted?.page;
  const page = pageId ? (m.objects.get(pageId) as PanelDoc | undefined) : undefined;
  if (!machine || machine.kind !== "panel" || !page || page.kind !== "panel" || page.fromMachine?.panel !== machineId) return;
  const links = [...m.links.values()];
  const has = (from: LinkDoc["from"], to: LinkDoc["to"]) => links.some((l) => l.from.panel === from.panel && l.from.port === from.port && l.to.panel === to.panel && l.to.port === to.port);
  const port = (card: PanelDoc, dir: "in" | "out", name: string, type: string, extra: Partial<Port> = {}) => {
    const had = card.ports.find((p) => p.dir === dir && p.name === name);
    if (had) return { card, port: had };
    const made: Port = { id: uid("port"), name, dir, type, ...extra };
    return { card: { ...card, ports: [...card.ports, made] }, port: made };
  };
  let mc = machine;
  let pc = page;
  const out = port(mc, "out", HOSTED_PAGE_PORT, "page");
  mc = out.card;
  const into = port(pc, "in", HOSTED_PAGE_PORT, "page");
  pc = into.card;
  const wires: LinkDoc[] = [];
  if (!has({ panel: mc.id, port: out.port.id }, { panel: pc.id, port: into.port.id }))
    wires.push({ id: uid("lnk"), from: { panel: mc.id, port: out.port.id }, to: { panel: pc.id, port: into.port.id }, label: HOSTED_PAGE_PORT, createdBy: person });
  for (const name of app.page?.gives ?? []) {
    const inlet = mc.ports.find((p) => p.dir === "in" && p.inlet === name);
    if (!inlet) continue;
    const gives = port(pc, "out", name, "rows");
    pc = gives.card;
    if (links.some((l) => l.to.panel === mc.id && l.to.port === inlet.id)) continue;
    wires.push({ id: uid("lnk"), from: { panel: pc.id, port: gives.port.id }, to: { panel: mc.id, port: inlet.id }, label: name, createdBy: person });
  }
  if (mc !== machine) m.objects.set(mc.id, mc);
  if (pc !== page) m.objects.set(pc.id, pc);
  for (const w of wires) m.links.set(w.id, w);
}

/** what the machine's `page` port carries: the page's address on this computer while the app serves, else nothing */
function setPageAddress(boardId: string, panelId: string, serving: boolean) {
  editBoard(boardId, "machines", (doc) => {
    const m = boardMaps(doc);
    const o = m.objects.get(panelId);
    if (!o || o.kind !== "panel" || !o.machine?.hosted) return;
    const port = o.ports.find((p) => p.dir === "out" && p.name === HOSTED_PAGE_PORT);
    if (!port) return;
    const host = o.machine.ports?.find((p) => p.port === o.machine!.hosted!.port)?.host;
    const value = serving && host ? `http://127.0.0.1:${host}` : undefined;
    if (o.outputs?.[port.id] === value) return;
    const outputs = { ...(o.outputs ?? {}) };
    if (value === undefined) delete outputs[port.id];
    else outputs[port.id] = value;
    m.objects.set(panelId, { ...o, outputs });
  });
}

// ---------- the card's state ----------

function hostedOf(boardId: string, panelId: string): { panel: PanelDoc; hosted: MachineHosted } | null {
  try {
    const panel = machinePanel(boardId, panelId);
    return panel.machine?.hosted ? { panel, hosted: panel.machine.hosted } : null;
  } catch {
    return null;
  }
}

/** write the card's hosted state (the server's alone; the card's other machine fields are machines.ts's) */
export function writeHosted(boardId: string, panelId: string, patch: Partial<MachineHosted>, activity?: { who: string; text: string }) {
  editBoard(boardId, "machines", (doc) => {
    const m = boardMaps(doc);
    const o = m.objects.get(panelId);
    if (!o || o.kind !== "panel" || !o.machine?.hosted) return;
    const next: MachineHosted = { ...o.machine.hosted, ...patch, at: Date.now() };
    for (const k of Object.keys(next) as Array<keyof MachineHosted>) if (next[k] === undefined) delete next[k];
    m.objects.set(panelId, { ...o, machine: { ...o.machine, hosted: next } });
    if (activity) logActivity(doc, { who: activity.who, role: "human", text: activity.text, objectId: panelId });
  });
}

/** what the scripts see: where things are, and where to serve */
function envOf(app: HostedApp): string[] {
  return [`FOUNDATION_APP=${HOSTED_APP_DIR}`, `FOUNDATION_HOSTED=${HOSTED_RECIPE_DIR}`, `FOUNDATION_OUT=${HOSTED_OUT_DIR}`, `FOUNDATION_IN=${HOSTED_IN_DIR}`, "HOST=0.0.0.0", `PORT=${app.port}`];
}

const tail = (s: string, n = 300) => s.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "").trim().split("\n").slice(-3).join(" ").slice(-n);

// ---------- preparing its image (a person's Start: machines.ts calls this while it makes the container) ----------

/** the recipe's own files, as a tar that lands in /foundation/hosted, with the pipes' folders made */
function recipeTar(entry: HostedEntry): Buffer {
  const files = readdirSync(entry.dir)
    .map((n) => ({ n, p: fileIn(entry.dir, n, MAX_SCRIPT) }))
    .filter((f): f is { n: string; p: string } => f.p !== null);
  return packTar([
    { name: "foundation/", dir: true },
    { name: "foundation/app/", dir: true },
    { name: "foundation/hosted/", dir: true },
    { name: "foundation/out/", dir: true },
    { name: "foundation/in/", dir: true },
    ...files.map((f) => ({ name: `foundation/hosted/${f.n}`, body: readFileSync(f.p), mode: /\.sh$/.test(f.n) ? 0o755 : 0o644 })),
  ]);
}

/** git in the sibling, through the server's one door for programs (child.ts: the allowlisted environment, no shell) */
const gitRun = (dir: string, args: string[]) => spawnChild("git", ["-C", dir, ...args], childOptions({ extras: [] }, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }));

function git(dir: string, args: string[]): Promise<string> {
  return new Promise((ok, fail) => {
    const p = gitRun(dir, args);
    let out = "";
    let err = "";
    p.stdout!.on("data", (d: Buffer) => (out += d.toString("utf8")));
    p.stderr!.on("data", (d: Buffer) => (err += d.toString("utf8")));
    p.on("error", fail);
    p.on("close", (code) => (code === 0 ? ok(out.trim()) : fail(new Error(err.trim() || `git ${args[0]} exited ${code}`))));
  });
}

/** the sibling's committed tree as a tar under foundation/app/ (what's committed, never the working files) */
function siblingTar(dir: string, app: HostedApp): Readable {
  return gitRun(dir, ["archive", "--format=tar", `--prefix=${HOSTED_APP_DIR.slice(1)}/`, "HEAD", "--", ".", ...(app.exclude ?? []).map((x) => `:(exclude)${x}`)]).stdout!;
}

async function put(engine: Engine, id: string, tar: Readable) {
  const r = await engineCall(engine, "PUT", `/containers/${id}/archive?path=/`, { upload: tar, timeoutMs: 600_000 });
  if (r.status >= 400) throw new HttpError(502, `${engine.name} wouldn't take the files: ${r.body.toString("utf8").slice(0, 200)}`);
}

/** the prepared image's tag: the recipe, its files and the sibling's commit decide it, so a change prepares it again */
async function imageTag(entry: HostedEntry): Promise<string> {
  const h = createHash("sha256");
  // only what goes into the image: how it's set up and from what (the start line, the port and the lists don't)
  const { image, setup, sibling, exclude } = entry.app;
  h.update(JSON.stringify({ image, setup, sibling, exclude }));
  for (const n of readdirSync(entry.dir).sort()) {
    if (n === "hosted.json") continue;
    const p = fileIn(entry.dir, n, MAX_SCRIPT);
    if (p) h.update(`${n}\0`).update(readFileSync(p));
  }
  if (entry.app.sibling) h.update(await git(siblingPath(entry.app), ["rev-parse", "HEAD"]));
  return `foundation-hosted-${entry.app.name}:${h.digest("hex").slice(0, 12)}`;
}

/** the image a hosted machine runs: made once (copy in, set up, keep), then found by its tag */
export async function prepareImage(entry: HostedEntry, engine: Engine, say: (detail: string) => void): Promise<string> {
  const { app } = entry;
  const tag = await imageTag(entry);
  const have = await engineCall(engine, "GET", `/images/${tag}/json`).catch(() => null);
  if (have && have.status === 200) return tag;
  say(`Preparing ${app.title}: copying it in…`);
  const name = `foundation-build-${app.name}-${randomBytes(3).toString("hex")}`;
  const made = await engineJson<{ Id: string }>(engine, "POST", `/containers/create?name=${encodeURIComponent(name)}`, {
    Image: app.image,
    Cmd: KEEP_ALIVE,
    Labels: { "dev.foundation.hosted": app.name, "dev.foundation.build": "1" },
    HostConfig: { NetworkMode: "host", Memory: LIMITS.memoryMb * 1048576, NanoCpus: Math.round(LIMITS.cpus * 1e9), PidsLimit: LIMITS.pids },
  });
  try {
    await engineJson(engine, "POST", `/containers/${made.Id}/start`);
    await put(engine, made.Id, Readable.from(recipeTar(entry)));
    if (app.sibling) await put(engine, made.Id, siblingTar(siblingPath(app), app));
    for (const [i, line] of app.setup.entries()) {
      say(`Preparing ${app.title}: setup ${i + 1} of ${app.setup.length} (${line.slice(0, 60)})…`);
      let seen = "";
      const r = await execInContainer(engine, made.Id, ["/bin/sh", "-c", `cd ${HOSTED_APP_DIR} && ${line}`], {
        env: envOf(app),
        timeoutS: 1800,
        maxBytes: 64 * 1024,
        user: "0",
        onStdout: (b) => (seen = (seen + b.toString("utf8")).slice(-400)),
      });
      if (r.exitCode !== 0) throw new HttpError(502, `${app.title}'s setup line ${i + 1} failed (${r.timedOut ? "it ran out of time" : `exit ${r.exitCode ?? "unknown"}`}): ${tail(r.stderr || seen)}`);
    }
    say(`Preparing ${app.title}: keeping the prepared image…`);
    const [repo, version] = tag.split(":");
    const c = await engineCall(engine, "POST", `/commit?container=${made.Id}&repo=${encodeURIComponent(repo)}&tag=${encodeURIComponent(version)}`, { timeoutMs: 900_000 });
    if (c.status >= 400) throw new HttpError(502, `${engine.name} wouldn't keep the prepared image: ${c.body.toString("utf8").slice(0, 200)}`);
    return tag;
  } finally {
    await engineCall(engine, "DELETE", `/containers/${made.Id}?force=1&v=1`, { timeoutMs: 60_000 }).catch(() => {});
  }
}

// a hosted machine is made from its prepared image (machines.ts calls the creating hooks inside a person's Start)
machineHooks.creating.push(async (m, body, engine) => {
  if (!m.hosted) return;
  const labels = body.Labels as Record<string, string>;
  const boardId = labels[LABEL_BOARD];
  const panelId = labels[LABEL_PANEL];
  const entry = hostedApp(m.hosted.app);
  if (body.Image !== entry.app.image) throw new HttpError(409, `This card's image isn't ${entry.app.title}'s (${entry.app.image}). Remove the card and host it again.`);
  writeHosted(boardId, panelId, { state: "building", detail: `Preparing ${entry.app.title}…` });
  try {
    body.Image = await prepareImage(entry, engine, (detail) => writeHosted(boardId, panelId, { state: "building", detail }));
  } catch (e) {
    writeHosted(boardId, panelId, { state: "error", detail: (e as Error).message.slice(0, 400) });
    throw e;
  }
  body.Cmd = KEEP_ALIVE;
  // its port is the recipe's, whatever the card says
  const p = `${entry.app.port}/tcp`;
  body.ExposedPorts = { [p]: {} };
  (body.HostConfig as Record<string, unknown>).PortBindings = { [p]: [{ HostIp: "127.0.0.1", HostPort: "" }] };
  writeHosted(boardId, panelId, { state: "starting", image: body.Image as string, detail: `Starting ${entry.app.title}…` });
});

// ---------- serving it (each time a person's Start makes it run) ----------

const serving = new Set<string>();
const k = (b: string, p: string) => `${b}/${p}`;

/** the app answers its health path on the machine's published port */
async function answers(boardId: string, panelId: string, app: HostedApp): Promise<boolean> {
  const port = machinePanel(boardId, panelId).machine?.ports?.find((x) => x.port === app.port);
  if (!port) return false;
  try {
    const r = await fetch(`http://127.0.0.1:${port.host}${app.health}`, { signal: AbortSignal.timeout(4000), redirect: "manual" });
    return r.status < 400;
  } catch {
    return false;
  }
}

/** run the start line in the background, then wait for it to answer */
export async function serveHosted(boardId: string, panelId: string): Promise<void> {
  const h = hostedOf(boardId, panelId);
  if (!h || serving.has(k(boardId, panelId))) return;
  serving.add(k(boardId, panelId));
  try {
    const entry = hostedApp(h.hosted.app);
    const { app } = entry;
    // the recipe's files again (an edited exporter needs no new image), then the app in the background
    const found = await findContainer(boardId, panelId, h.panel.machine?.engine);
    if (!found) throw new Error("its machine isn't on the engine");
    await put(found.engine, found.c.Id, Readable.from(recipeTar(entry)));
    if (!(await answers(boardId, panelId, app))) {
      writeHosted(boardId, panelId, { state: "starting", detail: `Starting ${app.title}…` });
      const r = await execRaw(
        boardId,
        panelId,
        ["/bin/sh", "-c", `cd ${HOSTED_APP_DIR} && if command -v setsid >/dev/null 2>&1; then setsid nohup /bin/sh -c "$1" >${HOSTED_RECIPE_DIR}/app.log 2>&1 </dev/null & else nohup /bin/sh -c "$1" >${HOSTED_RECIPE_DIR}/app.log 2>&1 </dev/null & fi`, "foundation", app.start],
        { env: envOf(app), timeoutS: 30 },
      );
      if (r.exitCode !== 0) throw new Error(`its start line didn't start: ${tail(r.stderr)}`);
    }
    const until = Date.now() + HEALTH_MS;
    for (;;) {
      if (await answers(boardId, panelId, app)) {
        writeHosted(boardId, panelId, { state: "serving", detail: undefined });
        setPageAddress(boardId, panelId, true);
        return;
      }
      const m = machinePanel(boardId, panelId).machine;
      if (m?.state !== "running") return; // stopped meanwhile: the ended hook says so
      if (Date.now() > until) {
        const log = await execRaw(boardId, panelId, ["tail", "-n", "5", `${HOSTED_RECIPE_DIR}/app.log`], { timeoutS: 10 }).catch(() => null);
        throw new Error(`it didn't answer ${app.health} on port ${app.port} in ${Math.round(HEALTH_MS / 1000)} s${log ? `: ${tail(log.stdout.toString("utf8"))}` : ""}`);
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
  } catch (e) {
    writeHosted(boardId, panelId, { state: "error", detail: (e as Error).message.slice(0, 400) });
  } finally {
    serving.delete(k(boardId, panelId));
  }
}

machineHooks.started.push((b, p) => {
  const h = hostedOf(b, p);
  if (!h) return;
  // a pair laid before its page was wired to it (or a wire taken off) is joined again on the person's Start
  const app = hostedApps().apps.find((a) => a.app.name === h.hosted.app)?.app;
  if (app) editBoard(b, "machines", (doc) => wirePage(doc, p, app, h.panel.machine?.startedBy ?? "Foundation"));
  void serveHosted(b, p);
});
machineHooks.ended.push((b, p, why) => {
  if (!hostedOf(b, p)) return;
  stopWatch(b, p);
  setPageAddress(b, p, false);
  writeHosted(b, p, { state: "ready", detail: why === "removed" ? undefined : `${why === "stopped" ? "Stopped" : "Restarting"}: Start serves it again.`, ...(why === "removed" ? { image: undefined } : {}) });
});
// a card on screen: its in ports are watched, and a machine that serves without the card knowing (a restart of this server) is found
machineHooks.seen.push((b, p) => {
  const h = hostedOf(b, p);
  if (!h) return;
  watch(b, p);
  if (h.hosted.state !== "serving" && h.hosted.state !== "building" && !serving.has(k(b, p))) {
    const app = hostedApps().apps.find((a) => a.app.name === h.hosted.app)?.app;
    if (app)
      void answers(b, p, app).then((ok) => {
        if (!ok) return;
        writeHosted(b, p, { state: "serving", detail: undefined });
        setPageAddress(b, p, true);
      });
  }
});

// ---------- its lists out ----------

/** one thing at a time per machine: an export, an import */
const queues = new Map<string, Promise<unknown>>();
function inTurn<T>(boardId: string, panelId: string, fn: () => Promise<T>): Promise<T> {
  const key = k(boardId, panelId);
  const next = (queues.get(key) ?? Promise.resolve()).catch(() => {}).then(fn);
  // the queue's own copy never rejects (the caller has the real promise and its error)
  const kept: Promise<unknown> = next.catch(() => {}).finally(() => queues.get(key) === kept && queues.delete(key));
  queues.set(key, kept);
  return next;
}

async function runScript(boardId: string, panelId: string, app: HostedApp, script: string): Promise<string> {
  const run = /\.sh$/.test(script) ? ["/bin/sh"] : ["node"];
  const r = await execRaw(boardId, panelId, ["/bin/sh", "-c", `cd ${HOSTED_APP_DIR} && exec "$@"`, "foundation", ...run, `${HOSTED_RECIPE_DIR}/${script}`], { env: envOf(app), timeoutS: 300, maxBytes: 64 * 1024, user: "0" });
  if (r.exitCode !== 0) throw new HttpError(502, `${script} failed (${r.timedOut ? "it ran out of time" : `exit ${r.exitCode ?? "unknown"}`}): ${tail(r.stderr || r.stdout.toString("utf8"))}`);
  return tail(r.stdout.toString("utf8"), 200);
}

export interface HostedList {
  name: string;
  about?: string;
  file: string;
  columns: string[];
  rows: string[][];
  cut: boolean;
}

/** run the exporter and read each out list back (a hosted machine's outlets, outlets.ts) */
export function hostedLists(boardId: string, panelId: string): Promise<{ lists: HostedList[]; why?: string }> {
  const h = hostedOf(boardId, panelId);
  if (!h) return Promise.resolve({ lists: [], why: "This machine hosts no app." });
  const name = h.panel.machine?.name ?? h.panel.name;
  if (h.panel.machine?.state !== "running") return Promise.resolve({ lists: [], why: `${name} isn't running: press Start on it, then its lists can be pulled.` });
  return inTurn(boardId, panelId, async () => {
    const { app } = hostedApp(h.hosted.app);
    if (!app.out.length || !app.exporter) return { lists: [], why: `${app.title}'s recipe gives no lists.` };
    await runScript(boardId, panelId, app, app.exporter);
    const lists: HostedList[] = [];
    for (const l of app.out) {
      const r = await execRaw(boardId, panelId, ["cat", `${HOSTED_OUT_DIR}/${l.file}`], { timeoutS: 30, maxBytes: MAX_LIST });
      if (r.exitCode !== 0) continue;
      const t = parseCsv(r.stdout.toString("utf8"), { name: l.file });
      lists.push({ name: l.name, ...(l.about ? { about: l.about } : {}), file: l.file, columns: t.columns, rows: t.rows, cut: r.cut || Boolean(t.cut) });
    }
    return lists.length ? { lists } : { lists, why: `${app.exporter} wrote none of ${app.out.map((l) => l.file).join(", ")} under ${HOSTED_OUT_DIR}.` };
  });
}

// ---------- its lists in ----------

/** a wire's value as rows with a header: a table's rows as they are, a list of records with its keys on top */
export function asRows(value: unknown): string[][] | null {
  const records = (value as { rows?: unknown } | null)?.rows ?? value;
  if (!Array.isArray(records) || !records.length) return null;
  if (records.every((r) => Array.isArray(r))) return (records as unknown[][]).map((r) => r.map((c) => (c === null || c === undefined ? "" : String(c))));
  if (records.every((r) => r && typeof r === "object")) {
    const recs = records as Array<Record<string, unknown>>;
    const cols = columnsOf(recs);
    return [cols, ...recs.map((r) => cols.map((c) => (r[c] === null || r[c] === undefined ? "" : String(r[c]))))];
  }
  return null;
}

interface Watch {
  until: number;
  timer: ReturnType<typeof setInterval>;
  busy: boolean;
  /** by in list: the CSV last sent */
  sent: Map<string, string>;
}
const watches = new Map<string, Watch>();

function stopWatch(b: string, p: string) {
  const w = watches.get(k(b, p));
  if (!w) return;
  clearInterval(w.timer);
  watches.delete(k(b, p));
}

/** watch a hosted machine's in ports for a while (its card on screen is the heartbeat) */
export function watch(boardId: string, panelId: string, forMs = WATCH_MS) {
  const key = k(boardId, panelId);
  const w = watches.get(key);
  if (w) {
    w.until = Math.max(w.until, Date.now() + forMs);
    return;
  }
  const n: Watch = { until: Date.now() + forMs, busy: false, sent: new Map(), timer: setInterval(() => void sendIn(boardId, panelId), POLL_MS) };
  n.timer.unref?.();
  watches.set(key, n);
  void sendIn(boardId, panelId);
}

/**
 * One look at a hosted machine's in ports: a list whose wired rows changed is written as its CSV under
 * /foundation/in, the importer applies it, and the pulled out lists are read again. Returns what was sent.
 */
export async function sendIn(boardId: string, panelId: string): Promise<string[]> {
  const w = watches.get(k(boardId, panelId));
  if (!w || w.busy) return [];
  w.busy = true;
  try {
    const h = hostedOf(boardId, panelId);
    const board = getBoard(boardId);
    if (!h || h.panel.machine?.state !== "running") return (stopWatch(boardId, panelId), []);
    const m = boardMaps(board.doc);
    const links = [...m.links.values()];
    const ports = h.panel.ports.filter((p) => p.dir === "in" && p.inlet);
    const wired = ports.filter((p) => links.some((l) => l.to.panel === panelId && l.to.port === p.id));
    if (Date.now() > w.until && !(wired.length && board.conns.size > 0)) return (stopWatch(boardId, panelId), []);
    if (h.hosted.state !== "serving" || !wired.length) return [];
    const { app } = hostedApp(h.hosted.app);
    const sent: string[] = [];
    for (const port of wired) {
      const list = app.in.find((l) => l.name === port.inlet);
      const link = links.filter((l) => l.to.panel === panelId && l.to.port === port.id).sort((a, b) => a.id.localeCompare(b.id))[0];
      const rows = list && link ? asRows(sourceValue(board.doc, link.from)) : null;
      if (!list || !rows || rows.length < 2) continue;
      const csv = rowsToCsv(rows);
      if (w.sent.get(list.name) === csv) continue;
      await inTurn(boardId, panelId, async () => {
        const found = await findContainer(boardId, panelId, h.panel.machine?.engine);
        if (!found) throw new Error("its machine isn't on the engine");
        await put(found.engine, found.c.Id, Readable.from(packTar([{ name: `${HOSTED_IN_DIR.slice(1)}/${list.file}`, body: Buffer.from(csv, "utf8") }])));
        try {
          const said = await runScript(boardId, panelId, app, app.importer!);
          writeHosted(boardId, panelId, { sent: { list: list.name, rows: rows.length - 1, at: Date.now(), ok: true, ...(said ? { said } : {}) } });
        } catch (e) {
          writeHosted(boardId, panelId, { sent: { list: list.name, rows: rows.length - 1, at: Date.now(), ok: false, said: (e as Error).message.slice(0, 200) } });
        }
      });
      w.sent.set(list.name, csv);
      sent.push(list.name);
    }
    // what was sent comes back out: the pulled lists are read again
    if (sent.length && h.panel.ports.some((p) => p.dir === "out" && p.outlet)) {
      const { refreshOutlets } = await import("./outlets.ts");
      await refreshOutlets(boardId, panelId, { userId: "server", person: false });
    }
    return sent;
  } catch (e) {
    console.error(`  hosted             ${boardId}/${panelId}: ${(e as Error).message}`);
    return [];
  } finally {
    w.busy = false;
  }
}

/** a board that opens with a running hosted app whose in ports are wired: watch them (they stop when nobody has it open) */
export function startHostedIo() {
  onBoardOpen((b) =>
    queueMicrotask(() => {
      const m = boardMaps(b.doc);
      const wired = new Set([...m.links.values()].map((l) => l.to.panel));
      for (const o of m.objects.values()) if (o.kind === "panel" && o.machine?.hosted && o.machine.state === "running" && wired.has(o.id)) watch(b.id, o.id);
    }),
  );
}

/** stop watching everything (tests, shutdown) */
export function stopHosted() {
  for (const key of [...watches.keys()]) {
    const [b, p] = key.split("/");
    stopWatch(b, p);
  }
}
