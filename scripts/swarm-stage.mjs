#!/usr/bin/env node
/**
 * A stage for a swarm (docs/grids/README.md; docs/agent-harness.md "Kept grids and swarms"): a Foundation server and
 * client of its own, on chosen ports, on a data folder OUTSIDE the repository that is kept between runs, with one grid
 * named for the stage and a bearer for each agent, so a swarm can build that grid through the HTTP tools while it is
 * filmed (scripts/swarm-film.mjs) and then kept (scripts/grid.mjs keep).
 *
 *   node scripts/swarm-stage.mjs <name> [--agents N] [--server-port P] [--client-port P] [--title "<the grid's name>"] [--for "<who the agents work for>"]
 *   node scripts/swarm-stage.mjs <name> --stop
 *
 * - It spends nothing: no model key, Claude Code or T3 is reachable from it (the e2e's no-spend settings), and it
 *   starts no machine. Dev sign-in is on and it listens on loopback only.
 * - The data folder is FOUNDATION_SWARM_DATA/<name> (default C:\Dev\foundation-swarm-data\<name> on Windows,
 *   ~/foundation-swarm-data/<name> elsewhere); a folder inside this repository is refused.
 * - The stage's person (stage@normal.dev, an admin of this server only) makes the grid and mints one 7-day agent token
 *   per agent; each agent goes by its own name (`?as=<name>` on the tool address), so its cards say that agent and
 *   are never stamped as a person. A watcher (watcher@normal.dev) is made a viewer of the grid for the film.
 * - `<data>/stage.json` holds the addresses, the grid's id and the tokens; it is never written into the repository and
 *   never printed (a token's last four characters at most).
 * - It stops on Ctrl+C, on `--stop` from another shell, or when `<data>/stop-stage` appears, and takes the server
 *   and the client down with everything they started (Windows keeps orphans, and they lock the folder).
 */
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { dirname, join, relative, resolve, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(join(dirname(fileURLToPath(import.meta.url)), ".."));
const win = process.platform === "win32";
const AGENT_NAMES = ["Ada", "Babbage", "Curie", "Darwin", "Euler", "Faraday", "Gauss", "Hopper", "Ibn Sina", "Joule", "Kepler", "Lovelace"];

function arg(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const name = process.argv[2];
if (!name || name.startsWith("--") || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(name)) {
  console.error("usage: node scripts/swarm-stage.mjs <name> [--agents N] [--server-port P] [--client-port P] | --stop\n(name: lower case letters, digits and dashes)");
  process.exit(2);
}
const agents = Math.max(1, Math.min(AGENT_NAMES.length, Number(arg("--agents", "3")) || 3));
const serverPort = Number(arg("--server-port", "5630"));
const clientPort = Number(arg("--client-port", "5650"));
const dataRoot = resolve(process.env.FOUNDATION_SWARM_DATA || (win ? "C:\\Dev\\foundation-swarm-data" : join(homedir(), "foundation-swarm-data")));
const data = join(dataRoot, name);
const inside = (dir) => {
  const r = relative(root, dir);
  return !r || (!r.startsWith("..") && !isAbsolute(r));
};
if (inside(data)) {
  console.error(`The stage's data folder must be outside the repository: ${data}`);
  process.exit(2);
}
const stageFile = join(data, "stage.json");
const readStage = () => (existsSync(stageFile) ? JSON.parse(readFileSync(stageFile, "utf8")) : null);
const last4 = (t) => `…${String(t).slice(-4)}`;

/** stop a child and everything it started (npx → node → tsx/vite) */
function killTree(pid) {
  if (!pid) return;
  try {
    if (win) spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(-pid, "SIGTERM");
  } catch {
    /* already gone */
  }
}

if (process.argv.includes("--stop")) {
  const s = readStage();
  if (!s?.pids) {
    console.log(`No stage running for ${name}.`);
    process.exit(0);
  }
  // the running stage sees this and stops itself; its children are taken down here too, in case it can't
  writeFileSync(join(data, "stop-stage"), new Date().toISOString());
  for (const pid of [s.pids.server, s.pids.client]) killTree(pid);
  setTimeout(() => {
    if (s.pids.stage) killTree(s.pids.stage);
    const now = readStage();
    if (now) writeFileSync(stageFile, JSON.stringify({ ...now, pids: null }, null, 2), { mode: 0o600 });
    console.log(`Stopped the stage ${name}.`);
    process.exit(0);
  }, 2500);
} else {
  await stage();
}

function portBusy(port) {
  return new Promise((done) => {
    const s = createConnection({ host: "127.0.0.1", port });
    s.once("connect", () => (s.destroy(), done(true)));
    s.once("error", () => done(false));
  });
}

async function waitFor(url, what, ms = 120_000) {
  const until = Date.now() + ms;
  for (;;) {
    try {
      await fetch(url);
      return;
    } catch {
      if (Date.now() > until) throw new Error(`${what} didn't answer at ${url} in ${ms / 1000} s`);
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

async function stage() {
  for (const p of [serverPort, clientPort]) if (await portBusy(p)) throw new Error(`port ${p} is already in use: pick another (--server-port, --client-port)`);
  mkdirSync(data, { recursive: true });
  rmSync(join(data, "stop-stage"), { force: true });
  // the plan the server shows is a copy: a stage never writes docs/plan.json
  if (!existsSync(join(data, "plan.json"))) copyFileSync(join(root, "docs", "plan.json"), join(data, "plan.json"));
  const server = `http://127.0.0.1:${serverPort}`;
  const client = `http://localhost:${clientPort}`;
  const nothing = win ? "C:\\nonexistent\\nothing" : "/nonexistent/nothing";
  const env = { ...process.env };
  // no key, account or harness that spends is reachable from the stage
  for (const k of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "MOONSHOT_API_KEY", "MESHY_API_KEY", "SLACK_BOT_TOKEN", "SLACK_USER_TOKEN", "FOUNDATION_SERVICE_TOKEN", "TAURI_DEV_HOST", "FOUNDATION_NETWORK"]) delete env[k];
  Object.assign(env, {
    FOUNDATION_PORT: String(serverPort),
    FOUNDATION_HOST: "127.0.0.1",
    FOUNDATION_DATA_DIR: data,
    FOUNDATION_DEV_LOGIN: "1",
    FOUNDATION_ADMIN_EMAILS: "stage@normal.dev",
    // a build is watched again long after it was made: its pointers are kept ten years, not the usual fourteen days
    FOUNDATION_TIMELINE_CURSOR_DAYS: "3650",
    FOUNDATION_CLIENT_URL: client,
    FOUNDATION_SERVER_URL: server,
    FOUNDATION_CLIENT_PORT: String(clientPort),
    FOUNDATION_PLAN_FILE: join(data, "plan.json"),
    FOUNDATION_GH: join(data, "no-gh"),
    FOUNDATION_BROWSER_HOME: "about:blank",
    FOUNDATION_STARTER_DIR: "",
    FOUNDATION_AVATARS_REPO: "",
    FOUNDATION_CLAUDE_CLI: nothing,
    FOUNDATION_T3_CLI: nothing,
    FOUNDATION_T3_PORT: String(serverPort + 10_000),
    FOUNDATION_AGENT_SCRIPT: "1",
    ANTHROPIC_API_KEY: "",
    ANTHROPIC_BASE_URL: "http://127.0.0.1:9",
    T3_CLI: nothing,
    T3_URL: "http://127.0.0.1:9",
    T3CODE_HOME: nothing,
  });
  const log = (file) => createWriteStream(join(data, file), { flags: "a" });
  const start = (cmd, args, cwd, file) => {
    const p = spawn(cmd, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"], shell: win, detached: !win });
    const out = log(file);
    p.stdout.pipe(out);
    p.stderr.pipe(out);
    return p;
  };
  const kids = [start("npx", ["tsx", "src/index.ts"], join(root, "apps", "server"), "server.log"), start("npx", ["vite", "--port", String(clientPort), "--strictPort"], join(root, "apps", "client"), "client.log")];
  let stopping = false;
  const stop = (code = 0) => {
    if (stopping) return;
    stopping = true;
    for (const k of kids) killTree(k.pid);
    const s = readStage();
    if (s) writeFileSync(stageFile, JSON.stringify({ ...s, pids: null }, null, 2), { mode: 0o600 });
    rmSync(join(data, "stop-stage"), { force: true });
    console.log(`\nThe stage ${name} stopped. Its data stays in ${data}`);
    process.exit(code);
  };
  process.on("SIGINT", () => stop());
  process.on("SIGTERM", () => stop());
  for (const k of kids) k.on("exit", () => (stopping ? null : (console.error(`a part of the stage stopped on its own: see ${data}\\server.log and client.log`), stop(1))));

  try {
    await waitFor(`${server}/api/me`, "the server");
    await waitFor(client, "the client");
    // the stage's person, signed in as a browser is (the server refuses a cookie change from any page but its client)
    const signIn = async (email, who) => {
      const res = await fetch(`${server}/auth/dev`, { method: "POST", headers: { "content-type": "application/json", origin: client }, body: JSON.stringify({ email, name: who }) });
      if (!res.ok) throw new Error(`dev sign-in for ${email}: ${res.status} ${await res.text()}`);
      const cookie = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).find((c) => c.startsWith("foundation_session="));
      return { user: (await res.json()).user, cookie };
    };
    const stager = await signIn("stage@normal.dev", arg("--for", "Stage"));
    const asStage = async (path, body) => {
      const res = await fetch(`${server}${path}`, { method: body === undefined ? "GET" : "POST", headers: { "content-type": "application/json", origin: client, cookie: stager.cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
      if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
      return res.json();
    };
    const was = readStage();
    const { boards } = await asStage("/api/boards");
    let board = was?.board && boards.some((b) => b.id === was.board) ? was.board : null;
    if (!board) board = (await asStage("/api/boards", { name: arg("--title", name) })).id;
    const watcher = await signIn("watcher@normal.dev", "Watcher");
    await asStage(`/api/boards/${encodeURIComponent(board)}/people`, { userId: watcher.user.id, role: "viewer" });
    const crew = [];
    for (const who of AGENT_NAMES.slice(0, agents)) crew.push({ name: who, token: (await asStage("/api/agent/token", {})).token });
    const tools = `${server}/api/boards/${encodeURIComponent(board)}/tools/<tool>?as=<agent>`;
    writeFileSync(stageFile, JSON.stringify({ name, board, server, client, tools, grid: `${client}/?board=${encodeURIComponent(board)}`, watcher: { email: "watcher@normal.dev", name: "Watcher" }, agents: crew, pids: { stage: process.pid, server: kids[0].pid, client: kids[1].pid }, startedAt: new Date().toISOString() }, null, 2), { mode: 0o600 });
    console.log(`The stage ${name} is up (spends nothing; loopback only).
  grid     ${client}/?board=${encodeURIComponent(board)}
  tools    POST ${tools}
           Authorization: Bearer <the agent's token from ${stageFile}>
  agents   ${crew.map((a) => `${a.name} (${last4(a.token)})`).join(", ")}
  data     ${data}
  stop     Ctrl+C here, or: node scripts/swarm-stage.mjs ${name} --stop`);
  } catch (e) {
    console.error(String(e?.message ?? e));
    stop(1);
  }
  setInterval(() => existsSync(join(data, "stop-stage")) && stop(), 1000);
}
