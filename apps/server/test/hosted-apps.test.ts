/**
 * The company's apps hosted in a machine (hostedapps.ts, docs/hosted-apps.md), against a stand-in Engine API whose
 * "containers" are folders on this computer: the example recipe (hosted/example) is prepared, served, read out
 * into a table and written back for real, its scripts run by node, its page served on a real port.
 *
 * Invariants checked: a recipe is untrusted input (a malformed one is refused and the others are still listed; no
 * recipe names a path outside its folder or its sibling's); laying a hosted app starts nothing, and only a person
 * at the server's computer who can write the grid lays one or starts it (agents and bearer tokens are refused, a
 * viewer is refused, the route is this-computer-only); nothing in its lists' plumbing starts a machine.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer as createNetServer } from "node:net";
import { createServer, type IncomingMessage } from "node:http";
import type { Socket } from "node:net";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-hosted-"));
process.env.FOUNDATION_ADMIN_EMAILS = "";
process.env.FOUNDATION_MACHINE_IO_MS = "150";
process.env.FOUNDATION_HOSTED_HEALTH_MS = "20000";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

// ---------- recipes: a folder of good and bad ones ----------

const recipes = mkdtempSync(join(tmpdir(), "foundation-recipes-"));
cpSync(join(REPO, "hosted", "example"), join(recipes, "example"), { recursive: true });
const bad = (folder: string, json: unknown, files: Record<string, string> = {}) => {
  mkdirSync(join(recipes, folder));
  writeFileSync(join(recipes, folder, "hosted.json"), typeof json === "string" ? json : JSON.stringify(json));
  for (const [n, body] of Object.entries(files)) writeFileSync(join(recipes, folder, n), body);
};
const good = JSON.parse(readFileSync(join(REPO, "hosted", "example", "hosted.json"), "utf8")) as Record<string, unknown>;
bad("broken", "{ not json");
bad("misnamed", { ...good, name: "someone-else" });
bad("climbs", { ...good, name: "climbs", exporter: "../example/export.mjs" });
bad("missing", { ...good, name: "missing", importer: "nowhere.mjs" }, { "export.mjs": "" });
bad("sibling", { ...good, name: "sibling", sibling: "../Foundation" }, { "export.mjs": "", "import.mjs": "" });
bad("outside", { ...good, name: "outside", sibling: "Creation", exclude: ["../../etc"] }, { "export.mjs": "", "import.mjs": "" });
bad("pathfile", { ...good, name: "pathfile", out: [{ name: "x", file: "../x.csv" }] }, { "export.mjs": "", "import.mjs": "" });
bad("noport", { ...good, name: "noport", port: "8080" }, { "export.mjs": "", "import.mjs": "" });
process.env.FOUNDATION_HOSTED_DIR = recipes;

// ---------- a stand-in Engine API: a container is a folder, a command runs in it through sh ----------

/** a POSIX sh on this computer: Git's on Windows */
const SH = process.platform === "win32" ? ["C:\\Program Files\\Git\\bin\\sh.exe", "C:\\Program Files (x86)\\Git\\bin\\sh.exe"].find((p) => existsSync(p)) : "/bin/sh";
const root = mkdtempSync(join(tmpdir(), "foundation-standin-engine-"));
const fwd = (p: string) => p.replace(/\\/g, "/");

interface Box {
  Id: string;
  Name: string;
  Image: string;
  State: string;
  Labels: Record<string, string>;
  body: Record<string, any>;
  dir: string;
  /** the host port its app port is published on */
  host?: number;
}
const engine = { images: new Map<string, string | null>([["node:22-bookworm", null]]), boxes: new Map<string, Box>(), calls: [] as string[], execs: new Map<string, { box: Box; body: any; exitCode: number | null }>(), apps: [] as ChildProcess[] };
const findBox = (ref: string) => engine.boxes.get(ref) ?? [...engine.boxes.values()].find((b) => b.Name === ref);
/** "/foundation/…" inside a container is its folder's foundation/… here */
const mapIn = (box: Box, s: string) => s.replace(/(^|[\s"'=:])\/foundation(?=\/|$|[\s"'])/g, (_m, lead) => `${lead}${fwd(box.dir)}/foundation`);
const freePort = () =>
  new Promise<number>((ok) => {
    const s = createNetServer();
    s.listen(0, "127.0.0.1", () => {
      const p = (s.address() as { port: number }).port;
      s.close(() => ok(p));
    });
  });

function run(box: Box, x: { body: any }): Promise<{ out: Buffer; err: Buffer; code: number }> {
  const cmd = (x.body.Cmd as string[]).map((a) => mapIn(box, a));
  const env: Record<string, string> = { ...(process.env as Record<string, string>) };
  for (const e of (x.body.Env ?? []) as string[]) {
    const i = e.indexOf("=");
    env[e.slice(0, i)] = mapIn(box, e.slice(i + 1));
  }
  if (box.host) env.PORT = String(box.host);
  // the start line goes in the background: here it is a child this test keeps, and ends
  const script = cmd[4] === "/bin/sh" && cmd[5] === "-c" ? cmd[6] : "";
  if (/nohup/.test(script)) {
    const child = spawn(SH!, ["-c", cmd[8]], { cwd: join(box.dir, "foundation", "app"), env, stdio: "ignore", windowsHide: true });
    engine.apps.push(child);
    return Promise.resolve({ out: Buffer.alloc(0), err: Buffer.alloc(0), code: 0 });
  }
  return new Promise((ok) => {
    const p = spawn(SH!, cmd.slice(1), { cwd: box.dir, env, windowsHide: true });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    p.stdout.on("data", (d: Buffer) => out.push(d));
    p.stderr.on("data", (d: Buffer) => err.push(d));
    p.on("close", (code) => ok({ out: Buffer.concat(out), err: Buffer.concat(err), code: code ?? 1 }));
  });
}

const fake = createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", "http://docker");
  const path = u.pathname;
  engine.calls.push(`${req.method} ${path}`);
  const body = await new Promise<Buffer>((ok) => {
    const c: Buffer[] = [];
    req.on("data", (d) => c.push(d));
    req.on("end", () => ok(Buffer.concat(c)));
  });
  const json = (v: unknown, status = 200) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(v));
  };
  const err = (status: number, message: string) => json({ message }, status);
  let m: RegExpExecArray | null;
  if (req.method === "GET" && path === "/version") return json({ Version: "0.9.0", ApiVersion: "1.47", Os: "linux", Platform: { Name: "Kiri" } });
  if (req.method === "GET" && (m = /^\/images\/(.+)\/json$/.exec(path))) return engine.images.has(decodeURIComponent(m[1])) ? json({ Id: "sha256:x" }) : err(404, "No such image");
  if (req.method === "GET" && path === "/containers/json") {
    const f = JSON.parse(u.searchParams.get("filters") ?? "{}") as { label?: string[] };
    const rows = [...engine.boxes.values()].filter((b) => (f.label ?? []).every((l) => b.Labels[l.split("=")[0]] === l.split("=")[1]));
    return json(rows.map((b) => ({ Id: b.Id, Names: [`/${b.Name}`], Image: b.Image, State: b.State, Status: b.State, Labels: b.Labels, Ports: b.State === "running" && b.host ? Object.keys(b.body.ExposedPorts ?? {}).map((p) => ({ PrivatePort: Number(p.split("/")[0]), PublicPort: b.host, IP: "127.0.0.1", Type: "tcp" })) : [] })));
  }
  if (req.method === "POST" && path === "/containers/create") {
    const b = JSON.parse(body.toString()) as Record<string, any>;
    if (!engine.images.has(b.Image)) return err(404, `No such image: ${b.Image}`);
    const Id = randomBytes(32).toString("hex");
    const dir = join(root, Id.slice(0, 12));
    const from = engine.images.get(b.Image);
    if (from) cpSync(from, dir, { recursive: true });
    else mkdirSync(dir, { recursive: true });
    const box: Box = { Id, Name: u.searchParams.get("name")!, Image: b.Image, State: "created", Labels: b.Labels ?? {}, body: b, dir };
    if (Object.keys(b.ExposedPorts ?? {}).length) box.host = await freePort();
    engine.boxes.set(Id, box);
    return json({ Id, Warnings: [] }, 201);
  }
  if ((m = /^\/containers\/([^/]+)\/(start|stop|restart)$/.exec(path))) {
    const b = findBox(decodeURIComponent(m[1]));
    if (!b) return err(404, "No such container");
    b.State = m[2] === "stop" ? "exited" : "running";
    return res.writeHead(204).end();
  }
  if (req.method === "PUT" && (m = /^\/containers\/([^/]+)\/archive$/.exec(path))) {
    const b = findBox(m[1]);
    if (!b) return err(404, "No such container");
    const { readTar } = await import("../src/tarlite.ts");
    for (const f of readTar(body)) {
      const to = join(b.dir, f.name);
      mkdirSync(dirname(to), { recursive: true });
      writeFileSync(to, f.body);
    }
    for (const d of ["app", "hosted", "out", "in"]) mkdirSync(join(b.dir, "foundation", d), { recursive: true });
    return res.writeHead(200).end();
  }
  if (req.method === "POST" && path === "/commit") {
    const b = findBox(u.searchParams.get("container")!);
    if (!b) return err(404, "No such container");
    const keep = join(root, `image-${randomBytes(4).toString("hex")}`);
    cpSync(b.dir, keep, { recursive: true });
    engine.images.set(`${u.searchParams.get("repo")}:${u.searchParams.get("tag")}`, keep);
    return json({ Id: "sha256:kept" }, 201);
  }
  if (req.method === "DELETE" && (m = /^\/containers\/([^/]+)$/.exec(path))) {
    const b = findBox(m[1]);
    if (!b) return err(404, "No such container");
    engine.boxes.delete(b.Id);
    return res.writeHead(204).end();
  }
  if (req.method === "POST" && (m = /^\/containers\/([^/]+)\/exec$/.exec(path))) {
    const b = findBox(m[1]);
    if (!b || b.State !== "running") return err(409, "container is not running");
    const Id = `exec-${randomBytes(6).toString("hex")}`;
    engine.execs.set(Id, { box: b, body: JSON.parse(body.toString()), exitCode: null });
    return json({ Id }, 201);
  }
  if (req.method === "GET" && (m = /^\/exec\/([^/]+)\/json$/.exec(path))) {
    const x = engine.execs.get(m[1]);
    if (!x) return err(404, "No such exec instance");
    return json({ ID: m[1], Running: x.exitCode === null, ExitCode: x.exitCode ?? 0 });
  }
  return err(404, `stand-in engine has no ${req.method} ${path}`);
});
const upgraded = new Set<Socket>();
fake.on("upgrade", async (req: IncomingMessage, sock: Socket) => {
  upgraded.add(sock);
  sock.on("close", () => upgraded.delete(sock));
  const x = engine.execs.get(/^\/exec\/([^/]+)\/start/.exec(req.url ?? "")?.[1] ?? "");
  sock.write("HTTP/1.1 101 UPGRADED\r\nContent-Type: application/vnd.docker.multiplexed-stream\r\nConnection: Upgrade\r\nUpgrade: tcp\r\n\r\n");
  if (!x) return sock.end();
  const r = await run(x.box, x);
  for (const [stream, data] of [[1, r.out], [2, r.err]] as const) {
    if (!data.length) continue;
    const h = Buffer.alloc(8);
    h[0] = stream;
    h.writeUInt32BE(data.length, 4);
    sock.write(Buffer.concat([h, data]));
  }
  x.exitCode = r.code;
  sock.end();
});

const pipe = process.platform === "win32" ? `\\\\.\\pipe\\foundation-hosted-${randomBytes(4).toString("hex")}` : join(mkdtempSync(join(tmpdir(), "fh-")), "docker.sock");
await new Promise<void>((ok) => fake.listen(pipe, ok));
process.env.FOUNDATION_ENGINES = `kiri=${pipe}`;

const { upsertUser, createSession, requirePerson } = await import("../src/auth.ts");
const { setBoardRole, requireWriter } = await import("../src/roles.ts");
const { runTool } = await import("../src/tools.ts");
const { editBoard, getBoard, closeBoards } = await import("../src/boards.ts");
const { boardMaps, appendSection, parseHostedApp, tableCellMap, TABLE_PORT, uid } = await import("@foundation/protocol");
const machines = await import("../src/machines.ts");
const hosted = await import("../src/hostedapps.ts");
const { pullOutlet } = await import("../src/outlets.ts");
const { localOnlyRefusal } = await import("../src/network.ts");

after(async () => {
  hosted.stopHosted();
  for (const c of engine.apps) {
    if (c.pid && process.platform === "win32") spawnSync("taskkill", ["/pid", String(c.pid), "/T", "/F"], { windowsHide: true });
    else c.kill("SIGKILL");
  }
  machines.closeTerminals();
  closeBoards();
  fake.closeAllConnections();
  for (const s of upgraded) s.destroy();
  await Promise.race([new Promise((ok) => fake.close(ok)), new Promise((ok) => setTimeout(ok, 3000).unref())]);
  rmSync(root, { recursive: true, force: true });
});

const ada = upsertUser("ada@formindustries.com", "Ada");
const vic = upsertUser("vic@formindustries.com", "Vic");
const BOARD = "hb";
const SECTION = editBoard(BOARD, "test", (doc) => appendSection(doc, "Stock").id);
setBoardRole({ ...ada, role: "admin" }, BOARD, vic.id, "viewer");
const fakeReq = (headers: Record<string, string>) => ({ headers, query: new URLSearchParams() }) as never;
const panelOf = (id: string) => {
  const o = boardMaps(getBoard(BOARD).doc).objects.get(id);
  assert.ok(o && o.kind === "panel");
  return o;
};
const until = async (what: string, ok: () => boolean | Promise<boolean>, ms = 20_000) => {
  const t0 = Date.now();
  while (!(await ok())) {
    if (Date.now() - t0 > ms) throw new Error(`waited ${ms} ms for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

test("recipes are untrusted: a malformed or climbing one is refused by itself, the good one still listed", () => {
  const { apps, refused } = hosted.hostedApps();
  assert.deepEqual(apps.map((a) => a.app.name), ["example"]);
  const why = Object.fromEntries(refused.map((r) => [r.folder, r.why]));
  assert.match(why.broken, /isn't JSON/);
  assert.match(why.misnamed, /isn't its folder's name/);
  assert.match(why.climbs, /exporter must be a bare file name/);
  assert.match(why.missing, /nowhere\.mjs isn't a plain file/);
  assert.match(why.sibling, /sibling must be a folder's name/);
  assert.match(why.outside, /isn't a path inside the sibling/);
  assert.match(why.pathfile, /bare \.csv name/);
  assert.match(why.noport, /port must be a whole number/);
  // the menu shows the good one and says why the others aren't there
  const menu = hosted.hostedMenu();
  assert.deepEqual(menu.apps.map((a) => a.name), ["example"]);
  assert.equal(menu.refused.length, 8);
  assert.throws(() => hosted.hostedApp("climbs"), /refused: exporter must be a bare file name/);
  // the shape alone: an exclude that leaves the sibling, a pathspec's magic, a sibling path are all refused
  for (const exclude of [["/etc"], [":(top)x"], ["a/../../b"], [".."]]) assert.equal(parseHostedApp({ ...good, exclude }, "example").ok, false, JSON.stringify(exclude));
  assert.equal(parseHostedApp({ ...good, sibling: "C:\\Dev\\Creation" }, "example").ok, false);
  assert.equal(parseHostedApp({ ...good, sibling: "Creation" }, "example").ok, true);
  // what its page gives back must be one of its in lists, by name
  for (const page of [{ gives: ["nope"] }, { gives: "items" }, [], { gives: [1] }]) assert.equal(parseHostedApp({ ...good, page }, "example").ok, false, JSON.stringify(page));
  const gives = parseHostedApp({ ...good, page: { gives: ["items", "items"] } }, "example");
  assert.ok(gives.ok && gives.app.page?.gives.length === 1 && gives.app.page.gives[0] === "items");
});

test("the recipes in this repo all parse", () => {
  const prev = process.env.FOUNDATION_HOSTED_DIR;
  process.env.FOUNDATION_HOSTED_DIR = join(REPO, "hosted");
  try {
    const { apps, refused } = hosted.hostedApps();
    assert.deepEqual(refused, []);
    for (const name of ["example", "creation"]) assert.ok(apps.some((a) => a.app.name === name), name);
  } finally {
    process.env.FOUNDATION_HOSTED_DIR = prev;
  }
});

test("laying one: only a person at this computer who can write the grid; it starts nothing", async () => {
  // a bearer token (an agent, MCP, the service token) is not a person; the route is this computer's only
  const token = createSession(ada.id);
  assert.throws(() => requirePerson(fakeReq({ authorization: `Bearer ${token}` }), "Hosting an app in a machine"), /needs a person/);
  const lan = { method: "POST", headers: { host: "192.168.1.20:4317" }, socket: { remoteAddress: "192.168.1.30" } } as never;
  assert.match(localOnlyRefusal(lan, `/api/boards/${BOARD}/machines/hosted`) ?? "", /works only at the computer this server runs on/);
  assert.match(localOnlyRefusal(lan, `/api/boards/${BOARD}/machines/m1/start`) ?? "", /works only at the computer/);
  // a viewer can't lay one (the route's requireWriter)
  assert.throws(() => requireWriter(vic, BOARD), /View only/);
  const before = engine.calls.length;
  const laid = hosted.prepareHosted(BOARD, SECTION, "example", "Ada");
  const card = panelOf(laid.machine);
  assert.equal(card.machine?.state, "absent");
  assert.equal(card.machine?.hosted?.app, "example");
  assert.equal(card.machine?.hosted?.state, "ready");
  assert.deepEqual(card.machine?.wantPorts, [8080]);
  // an in port per in list, and the page port that carries its page's address into the page card (2026-12-13)
  assert.deepEqual(card.ports.map((p) => [p.name, p.dir, p.inlet]), [["items", "in", "items"], ["page", "out", undefined]]);
  const page = panelOf(laid.page);
  assert.deepEqual(page.fromMachine, { panel: laid.machine, port: 8080, name: card.machine!.name });
  assert.deepEqual(page.ports.map((p) => [p.name, p.dir]), [["page", "in"]]);
  const wires = [...boardMaps(getBoard(BOARD).doc).links.values()].filter((l) => l.from.panel === laid.machine || l.to.panel === laid.machine);
  assert.deepEqual(
    wires.map((l) => [l.from.panel, l.label, l.to.panel]),
    [[laid.machine, "page", laid.page]],
    "the machine and its page are joined on the grid; the example's page gives nothing back",
  );
  assert.equal(card.outputs?.[card.ports[1].id], undefined, "no address before it serves");
  assert.equal(page.sectionId, SECTION);
  assert.equal(engine.calls.length, before, "laying it touched nothing on the engine");
  assert.throws(() => hosted.prepareHosted(BOARD, SECTION, "climbs", "Ada"), /refused/);
  // an agent reads it and may propose, never start: its lists are not there until a person's Start
  const seen = (await runTool({ boardId: BOARD, actor: "Agent", userId: ada.id }, "card_outlets", { card: laid.machine })) as { outlets: unknown[]; why?: string };
  assert.deepEqual(seen.outlets, []);
  assert.match(seen.why ?? "", /isn't running: press Start/);
  assert.equal(engine.calls.length, before, "an agent's read started nothing");
});

test("a recipe whose page gives a list back: the page card's port is wired into the machine's in port of that name", () => {
  const prev = process.env.FOUNDATION_HOSTED_DIR;
  process.env.FOUNDATION_HOSTED_DIR = join(REPO, "hosted");
  try {
    const sec = editBoard(BOARD, "test", (doc) => appendSection(doc, "WoodForm").id);
    const laid = hosted.prepareHosted(BOARD, sec, "vision", "Ada");
    const m = panelOf(laid.machine);
    const p = panelOf(laid.page);
    const inlet = m.ports.find((x) => x.inlet === "parameters")!;
    const gives = p.ports.find((x) => x.dir === "out" && x.name === "parameters")!;
    assert.ok(inlet && gives);
    assert.equal(gives.type, "rows");
    const links = [...boardMaps(getBoard(BOARD).doc).links.values()];
    assert.ok(links.some((l) => l.from.panel === p.id && l.from.port === gives.id && l.to.panel === m.id && l.to.port === inlet.id), "the page's parameters go into the machine's parameters");
    assert.ok(links.some((l) => l.from.panel === m.id && l.to.panel === p.id && l.label === "page"), "and the machine's page comes out to the page card");
  } finally {
    process.env.FOUNDATION_HOSTED_DIR = prev;
  }
});

test("a person's Start prepares it once, serves it, and its list goes out to a table and comes back in", { skip: SH ? false : "no POSIX sh on this computer for the stand-in engine" }, async () => {
  const laid = [...boardMaps(getBoard(BOARD).doc).objects.values()].find((o) => o.kind === "panel" && o.machine?.hosted)!;
  const m = await machines.startMachine(BOARD, laid.id, "Ada");
  assert.equal(m.state, "running");
  // prepared in a builder on the host network, kept as an image, then run confined from it
  const builder = engine.calls.filter((c) => c === "POST /commit").length;
  assert.equal(builder, 1);
  const box = [...engine.boxes.values()].find((b) => b.Labels["dev.foundation.panel"] === laid.id)!;
  assert.match(box.Image, /^foundation-hosted-example:[0-9a-f]{12}$/);
  assert.equal(box.body.HostConfig.NetworkMode, undefined, "the machine itself is on its own network");
  assert.deepEqual(box.body.HostConfig.PortBindings, { "8080/tcp": [{ HostIp: "127.0.0.1", HostPort: "" }] });
  assert.equal(box.body.HostConfig.Binds, undefined);
  assert.equal([...engine.boxes.values()].filter((b) => b.Labels["dev.foundation.build"]).length, 0, "the builder is gone");
  await until("it serves", () => panelOf(laid.id).machine?.hosted?.state === "serving");
  // its page port carries the page's address to the page card while it serves
  const pagePort = panelOf(laid.id).ports.find((p) => p.dir === "out" && p.name === "page")!;
  await until("its page port carries the address", () => panelOf(laid.id).outputs?.[pagePort.id] === `http://127.0.0.1:${box.host}`);
  // its page, asked until it answers (a busy computer can take a moment to hand the port over)
  const pageText = async () => {
    try {
      return await (await fetch(`http://127.0.0.1:${box.host}/`)).text();
    } catch {
      return "";
    }
  };
  await until("its page shows the list", async () => /M6 bolt/.test(await pageText()));

  // out: an agent pulls the list into a table
  const pulled = await pullOutlet(BOARD, laid.id, "hosted:items", { userId: ada.id, person: false }, { origin: "agent", createdBy: "Agent" });
  assert.equal(pulled.rows, 3);
  const doc = getBoard(BOARD).doc;
  await until("the table fills", () => tableCellMap(doc, pulled.table).get("1,1") === "M6 bolt");
  assert.equal(tableCellMap(doc, pulled.table).get("0,0"), "id");

  // in: the table wired into its in port, a name changed in it, written as items.csv and applied
  const inPort = panelOf(laid.id).ports.find((p) => p.inlet === "items")!;
  editBoard(BOARD, "test", (d) => {
    boardMaps(d).links.set(uid("lnk"), { id: uid("lnk"), from: { panel: pulled.table, port: TABLE_PORT }, to: { panel: laid.id, port: inPort.id } });
    tableCellMap(d, pulled.table).set("1,1", "M6 hex bolt");
  });
  hosted.watch(BOARD, laid.id);
  await until("the app shows it", async () => /M6 hex bolt/.test(await pageText()));
  assert.match(readFileSync(join(box.dir, "foundation", "in", "items.csv"), "utf8"), /bolt-m6,M6 hex bolt,140/);
  await until("it says it was sent", () => panelOf(laid.id).machine?.hosted?.sent?.ok === true);
  assert.equal(panelOf(laid.id).machine?.hosted?.sent?.rows, 3);
  // and back out: the list read again holds the new name, so the table keeps it
  const out = () => panelOf(laid.id).outputs?.[pulled.port] as { rows: Array<Record<string, string>> };
  await until("the list is read again", () => out().rows[0].name === "M6 hex bolt");
  assert.equal(tableCellMap(doc, pulled.table).get("1,1"), "M6 hex bolt");

  // stopped, it says so; removed and started again, the same recipe prepares nothing: its image is found by its tag
  await machines.stopMachine(BOARD, laid.id, "Ada");
  assert.equal(panelOf(laid.id).machine?.hosted?.state, "ready");
  await machines.removeMachine(BOARD, laid.id, "Ada", true);
  await machines.startMachine(BOARD, laid.id, "Ada");
  assert.equal(engine.calls.filter((c) => c === "POST /commit").length, 1);
  await until("it serves again", () => panelOf(laid.id).machine?.hosted?.state === "serving");
  await machines.removeMachine(BOARD, laid.id, "Ada", true);
});
