/**
 * The desktop app's own T3 (src/t3here-cli.ts), for a window signed in to a server elsewhere, against the stand-in t3:
 * asked nothing it starts nothing, unless a person left it on; it opens no database and starts no thread; its agents
 * are not pointed at a board's tool file, and a line Foundation left there is taken off; a home another T3 is running
 * from is left alone; one line is one answer; and T3 goes when the app lets go.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { standinLauncher } from "./t3-standin.ts";

const BOARD_TOOL_ARGS = "--mcp-config .foundation-mcp.json --allowedTools mcp__foundation --strict-mcp-config";
const open = new Set<ReturnType<typeof spawn>>();
after(() => open.forEach((c) => c.stdin?.end()));
let port = 25000 + Math.floor(Math.random() * 1500);

type Said = { state: string; detail?: string; leftOn: boolean; agents: { boardTools: boolean }[]; work: { id: string }[]; url?: string; error?: string; port?: number };
function app(o: { leftOn?: boolean; env?: Record<string, string>; before?(home: string): void } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "foundation-t3here-"));
  const home = join(dir, "data", "t3");
  mkdirSync(home, { recursive: true });
  if (o.leftOn !== undefined) writeFileSync(join(home, "foundation-host.json"), JSON.stringify({ leftOn: o.leftOn }));
  o.before?.(home);
  const cli = standinLauncher(dir, { T3_STANDIN_DIR: dir, ...o.env });
  const c = spawn(process.execPath, ["--no-warnings", "--import", "tsx", fileURLToPath(new URL("../src/t3here-cli.ts", import.meta.url))], {
    env: { ...process.env, FOUNDATION_ROOT: dir, FOUNDATION_DATA_DIR: join(dir, "data"), FOUNDATION_CLIENT_URL: "http://localhost:31440", FOUNDATION_PUBLIC_URL: "", FOUNDATION_EXIT_WITH_PARENT: "1", FOUNDATION_T3_CLI: cli, FOUNDATION_T3_PORT: String((port += 40)) },
    stdio: ["pipe", "pipe", "inherit"],
  });
  open.add(c);
  const lines = createInterface({ input: c.stdout! })[Symbol.asyncIterator]();
  const ask = async (a: object | string): Promise<Said> => {
    c.stdin!.write(`${typeof a === "string" ? a : JSON.stringify(a)}\n`);
    return JSON.parse((await lines.next()).value as string) as Said;
  };
  const until = async (ok: (s: Said) => boolean) => {
    for (const end = Date.now() + 20_000; ; ) {
      const s = await ask({ does: "look" });
      if (ok(s)) return s;
      assert.ok(Date.now() < end, `still ${s.state}: ${s.detail}`);
      await new Promise((r) => setTimeout(r, 80));
    }
  };
  return { dir, home, c, ask, until };
}

test("nothing starts until it is asked to, and then it is this computer's own T3", async () => {
  const a = app({ env: { T3_STANDIN_LAUNCH_ARGS: BOARD_TOOL_ARGS } });
  assert.equal((await a.ask({ does: "look" })).state, "off");
  assert.match((await a.ask({ does: "open" })).error!, /isn't running/);
  assert.equal((await a.ask({ does: "start" })).state, "starting");
  const on = await a.until((s) => s.state === "running");
  assert.equal(on.leftOn, true);
  assert.equal(on.work.length, 0);
  assert.ok(on.agents.length > 0 && on.agents.every((x) => !x.boardTools));
  // Foundation's own line for a board's tools is off again, so Claude starts in any folder
  for (let i = 0; i < 100 && !existsSync(join(a.dir, "builtin.json")); i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(JSON.parse(readFileSync(join(a.dir, "builtin.json"), "utf8")).launchArgs, "");
  assert.match((await a.ask({ does: "open", thread: "t1" })).url!, /^http:\/\/127\.0\.0\.1:\d+\/pair#token=.+&next=%2Fenv1%2Ft1$/);
  // what isn't on the list, and what isn't a line of JSON, are answered and nothing more
  for (const bad of [{ does: "agents" }, { does: "constructor" }, {}, "nonsense"]) assert.ok((await a.ask(bad)).error, JSON.stringify(bad));
  assert.ok((await a.ask({ does: "archive", thread: "nobody" })).error);
  // no thread was started, and no database was opened beside it
  assert.equal(existsSync(join(a.dir, "dispatch.json")), false);
  assert.equal(existsSync(join(a.dir, "data", "foundation.db")), false);
  // it goes when the app lets go, and T3 with it
  a.c.stdin!.end();
  await once(a.c, "exit");
  const at = `http://127.0.0.1:${on.port}/.well-known/t3/environment`;
  for (let i = 0; i < 50 && (await fetch(at).then(() => true, () => false)); i++) await new Promise((r) => setTimeout(r, 100));
  await assert.rejects(fetch(at));
});

test("one a person left on comes back by itself; one they stopped doesn't", async () => {
  const on = app({ leftOn: true });
  await on.until((s) => s.state === "running");
  assert.equal((await on.ask({ does: "stop" })).state, "off");
  assert.equal(JSON.parse(readFileSync(join(on.home, "foundation-host.json"), "utf8")).leftOn, false);
  const off = app({ leftOn: false });
  assert.equal((await off.ask({ does: "look" })).state, "off");
});

test("a home another T3 is running from is left alone", async () => {
  const other = createServer((_q, r) => r.setHeader("content-type", "application/json").end(JSON.stringify({ environmentId: "mine" })));
  await new Promise<void>((r) => other.listen(0, "127.0.0.1", r));
  const at = (other.address() as { port: number }).port;
  const a = app({
    leftOn: true,
    before(home) {
      mkdirSync(join(home, "userdata"), { recursive: true });
      writeFileSync(join(home, "userdata", "environment-id"), "mine\n");
      writeFileSync(join(home, "userdata", "server-runtime.json"), JSON.stringify({ version: 1, pid: 1, port: at, origin: `http://127.0.0.1:${at}` }));
    },
  });
  const s = await a.ask({ does: "look" });
  assert.equal(s.state, "error");
  assert.match(s.detail!, /already running/);
  // once that one is gone, a press starts it
  other.closeAllConnections();
  await new Promise((r) => other.close(r));
  await a.ask({ does: "start" });
  await a.until((x) => x.state === "running");
});
