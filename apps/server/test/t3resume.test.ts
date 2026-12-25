/**
 * A T3 a person left on comes back by itself once Foundation's server is up (src/index.ts: one timer
 * after listen → t3host.ts resumeT3IfLeftOn), on the real server as a process of its own, with the
 * stand-in as T3 0.1.14 (t3-standin.mjs).
 *
 * The invariant: nothing that runs third-party code starts without a person. Checked here end to end:
 * a server that comes up with nobody's Start on record starts nothing; one whose record says a person
 * left T3 on brings it back, as that person's, a few seconds after it listens (and sign-in by email
 * alone is then refused, as for any T3 that runs); Foundation's server going away takes its T3 with it
 * and isn't a Stop; a test run that doesn't ask for it leaves T3 alone; a person's Stop (the route,
 * behind requirePerson) takes it off the record.
 * The function's own cases (a hand-written file, a T3 that can't come back) are in t3host.test.ts.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { standinLauncher } from "./t3-standin.ts";

const serverDir = resolve(import.meta.dirname, "..");
const home = mkdtempSync(join(tmpdir(), "foundation-t3resume-"));
const hostFile = join(home, "data", "t3", "foundation-host.json");
const standin = standinLauncher(home, { T3_STANDIN_DIR: home, T3_STANDIN_VERSION: "0.1.14" });
const t3Port = 28000 + Math.floor(Math.random() * 1500);
const t3Answers = () => fetch(`http://127.0.0.1:${t3Port}/.well-known/t3/environment`, { signal: AbortSignal.timeout(500) }).then((r) => r.ok, () => false);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function freePort(): Promise<number> {
  const free = (p: number) =>
    new Promise<boolean>((ok) => {
      const s = createServer();
      s.once("error", () => ok(false));
      s.listen(p, "127.0.0.1", () => s.close(() => ok(true)));
    });
  for (let p = 16900 + Math.floor(Math.random() * 60); p < 16999; p++) if (await free(p)) return p;
  throw new Error("no free port in 16900–16999");
}

interface Server {
  child: ChildProcess;
  base: string;
  said: () => string;
  /** the app closing its end: the server leaves by its own door (src/index.ts FOUNDATION_EXIT_WITH_PARENT) */
  leave: () => Promise<void>;
}
const running: Server[] = [];

/** Foundation's server, from source, in a home of its own; `more` is what this run adds to its environment */
async function serve(more: Record<string, string>): Promise<Server> {
  const port = await freePort();
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(FOUNDATION_|SLACK_|ANTHROPIC_|GOOGLE_|GITHUB_|MESHY_|T3|NODE_TEST_CONTEXT)/.test(k)) env[k] = v;
  Object.assign(env, {
    FOUNDATION_PORT: String(port),
    FOUNDATION_ROOT: home,
    FOUNDATION_STARTER_DIR: "",
    FOUNDATION_CLAUDE_CLI: join(home, "no-claude"),
    ANTHROPIC_API_KEY: "",
    FOUNDATION_T3_CLI: standin,
    FOUNDATION_T3_PORT: String(t3Port),
    FOUNDATION_T3_READY_MS: "10000",
    T3_URL: "http://127.0.0.1:9",
    FACTORYFORM_URL: "http://127.0.0.1:9",
    FOUNDATION_DEV_LOGIN: "1",
    FOUNDATION_ALLOWLIST: "@example.test",
    FOUNDATION_ADMIN_EMAILS: "ada@example.test",
    FOUNDATION_EXIT_WITH_PARENT: "1",
    ...more,
  });
  const child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], { cwd: serverDir, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  let said = "";
  child.stdout!.on("data", (d) => (said += d));
  child.stderr!.on("data", (d) => (said += d));
  const s: Server = {
    child,
    base: `http://127.0.0.1:${port}`,
    said: () => said,
    leave: async () => {
      if (child.exitCode !== null) return;
      const gone = new Promise((r) => child.once("exit", r));
      child.stdin?.end();
      await Promise.race([gone, sleep(8000)]);
      if (child.exitCode === null) child.kill();
    },
  };
  running.push(s);
  for (let i = 0; i < 1200 && child.exitCode === null; i++) {
    try {
      if ((await fetch(`${s.base}/api/health`)).ok) return s;
    } catch {
      /* not yet */
    }
    await sleep(100);
  }
  throw new Error(`the server didn't come up:\n${said}`);
}

after(async () => {
  for (const s of running) await s.leave();
});

const devIn = async (s: Server, email: string) => {
  const res = await fetch(`${s.base}/auth/dev`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, name: email.split("@")[0] }) });
  assert.equal(res.status, 200, await res.text());
  return res.headers.get("set-cookie")!.split(";")[0];
};
const t3Status = async (s: Server, cookie: string) => (await (await fetch(`${s.base}/api/t3host`, { headers: { cookie } })).json()) as Record<string, any>;
/** long enough for the timer (about 4 s after listen) to have fired and a start to have shown */
const PAST_THE_TIMER = 6500;

test("a server that comes up with nobody's Start on record starts no T3", async () => {
  const s = await serve({ FOUNDATION_T3_RESUME: "1" });
  await sleep(PAST_THE_TIMER);
  assert.equal(await t3Answers(), false);
  assert.doesNotMatch(s.said(), /T3 {2,}/, "and says nothing about one");
  const st = await t3Status(s, await devIn(s, "ada@example.test"));
  assert.deepEqual([st.state, st.leftOn], ["off", false]);
  await s.leave();
});

test("left on by a person: it comes back after the server listens, as theirs; the server leaving takes T3 with it, and isn't a Stop", async () => {
  // what a person's Start leaves behind (t3host.test.ts checks that Start writes exactly this)
  mkdirSync(join(home, "data", "t3"), { recursive: true });
  writeFileSync(hostFile, JSON.stringify({ leftOn: true, by: "Ada", at: new Date().toISOString() }));
  const s = await serve({ FOUNDATION_T3_RESUME: "1" });
  // not at once: the server listens first, and T3 follows by its timer. Ada signs in meanwhile
  assert.doesNotMatch(s.said(), /T3 +back on port/);
  const cookie = await devIn(s, "ada@example.test");
  for (let i = 0; i < 200 && !/T3 +back on port/.test(s.said()); i++) await sleep(100);
  assert.match(s.said(), new RegExp(`T3 +back on port ${t3Port} \\(0\\.1\\.14\\), left on by Ada`), s.said());
  assert.equal(await t3Answers(), true);
  const st = await t3Status(s, cookie);
  assert.deepEqual([st.state, st.version, st.startedBy, st.leftOn, st.port], ["running", "0.1.14", "Ada", true, t3Port]);
  // a T3 that came back is a shell on this computer like one a person just started: sign-in by email alone waits for it to stop
  const late = await fetch(`${s.base}/auth/dev`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "kai@example.test", name: "kai" }) });
  assert.equal(late.status, 403);
  assert.match(await late.text(), /refused while T3 is running here/);
  // without a person's session nothing stops or starts it (requirePerson), so nothing else changes what was left on
  const none = await fetch(`${s.base}/api/t3host/stop`, { method: "POST" });
  assert.ok(none.status === 401 || none.status === 403, `no session: ${none.status}`);
  assert.equal(JSON.parse(readFileSync(hostFile, "utf8")).leftOn, true);
  // the server going away isn't a Stop: T3 goes with it, and what the person chose stays on record
  await s.leave();
  for (let i = 0; i < 200 && (await t3Answers()); i++) await sleep(100);
  assert.equal(await t3Answers(), false, "T3 outlived Foundation's server");
  assert.equal(JSON.parse(readFileSync(hostFile, "utf8")).leftOn, true);
});

test("a test run that doesn't ask leaves a left-on T3 alone; a person's Stop, by the route, takes it off the record", async () => {
  // still left on, but this server runs under a test and wasn't asked to resume: the timer isn't set
  const quiet = await serve({ NODE_TEST_CONTEXT: "child-v8" });
  const cookie = await devIn(quiet, "ada@example.test");
  await sleep(PAST_THE_TIMER);
  assert.equal(await t3Answers(), false);
  const st = await t3Status(quiet, cookie);
  assert.deepEqual([st.state, st.leftOn], ["off", true], "it says it was left on, and waits for a person");
  // Ada's Stop, from Foundation's own page (the client's address when none is set)
  const stop = await fetch(`${quiet.base}/api/t3host/stop`, { method: "POST", headers: { cookie, origin: "http://localhost:1430" } });
  assert.equal(stop.status, 200, await stop.clone().text());
  assert.deepEqual([((await stop.json()) as Record<string, any>).leftOn, JSON.parse(readFileSync(hostFile, "utf8")).leftOn, JSON.parse(readFileSync(hostFile, "utf8")).by], [false, false, "ada"]);
  // (what the next server does with that record is the first test's case, and t3host.test.ts's)
  await quiet.leave();
});
