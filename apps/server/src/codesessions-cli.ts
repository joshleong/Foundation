/**
 * The coding sessions on this computer, for the desktop app (src-tauri/src/code_sessions.rs), which starts this with
 * the Node it carries once a person asks for the list. A line in is a look; a line out is what it found. It opens no
 * port and ends when the app lets go of its input.
 */
import { createInterface } from "node:readline";
import { readCodeSessions } from "./codesessions.ts";

for await (const _ of createInterface({ input: process.stdin })) {
  const out = await readCodeSessions().catch((e: Error) => ({ error: e.message }));
  process.stdout.write(`${JSON.stringify(out)}\n`);
}
