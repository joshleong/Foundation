/**
 * Foundation's T3 on this computer, for the desktop app (src-tauri/src/t3_here.rs) while its window is signed in to a
 * server on another computer (2026-12-31, Josh: "it should start progressively by default for me, or at least when I
 * open up the panels, I want to always keep track of all my sessions from foundation"). The server's own host
 * (t3host.ts) with no server round it: the same program, the same home in the app's data folder, so the same threads.
 *
 * A line in asks for one thing, a line out answers it. Nothing listens here but T3, on loopback, and the door its page
 * is framed through. A T3 a person left on comes back with the first line; otherwise it starts when they open it.
 * It starts no thread. It ends, and T3 with it, when the app lets go of its input.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { config } from "./config.ts";
import { runtimeOrigin } from "./t3paths.ts";
import { archiveT3Thread, resumeT3IfLeftOn, startT3, stopT3, t3Host, t3OpenLink, withoutBoardTools } from "./t3host.ts";

// standard output carries the answers alone
console.log = console.error;
withoutBoardTools();

/** the home is in use: a server on this computer runs its T3 from it. Two on one database would fight over it */
let taken: string | null = null;
async function inUse(): Promise<boolean> {
  const home = join(config.dataDir, "t3");
  const at = runtimeOrigin(home);
  if (!at || t3Host().state === "running") return false;
  try {
    const mine = readFileSync(join(home, "userdata", "environment-id"), "utf8").trim();
    const r = await fetch(`${at}/.well-known/t3/environment`, { signal: AbortSignal.timeout(1500), redirect: "manual" });
    return ((await r.json()) as { environmentId?: string }).environmentId === mine;
  } catch {
    return false; // nothing answers there: the last one is gone
  }
}
const begin = async (how: () => Promise<unknown>) => {
  taken = (await inUse()) ? "T3 is already running for Foundation’s own server on this computer. Stop that server under the server switch, or switch to it." : null;
  // it answers while it comes up; how it went is in its state
  if (!taken) void how().catch((e: Error) => console.error(e.message));
};
const now = () => (taken ? { ...t3Host(), state: "error", detail: taken } : t3Host());

type Ask = { does?: string; thread?: string };
const does: Record<string, (a: Ask) => unknown> = {
  look: now,
  start: async () => (await begin(() => startT3("the desktop app")), now()),
  stop: () => ((taken = null), stopT3("the desktop app"), now()),
  open: async (a) => ({ url: await t3OpenLink(a.thread) }),
  archive: async (a) => (await archiveT3Thread(a.thread ?? ""), now()),
};

await begin(resumeT3IfLeftOn);
for await (const line of createInterface({ input: process.stdin })) {
  let out: unknown;
  try {
    const a = JSON.parse(line) as Ask;
    const fn = Object.hasOwn(does, a.does ?? "") ? does[a.does!] : null;
    if (!fn) throw new Error("T3 here has no such thing to do.");
    out = await fn(a);
  } catch (e) {
    out = { error: (e as Error).message };
  }
  process.stdout.write(`${JSON.stringify(out)}\n`);
}
process.exit(0);
