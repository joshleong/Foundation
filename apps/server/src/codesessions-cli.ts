/**
 * The coding sessions on this computer, for the desktop app (src-tauri/src/code_sessions.rs), which starts this with
 * the Node it carries once a person asks for the list. A line in is a look: an empty one at the list, one naming a
 * session at a page of what was said in it. A line out is what it found. It opens no port and ends when the app lets
 * go of its input.
 */
import { createInterface } from "node:readline";
import { readCodeSessions } from "./codesessions.ts";
import { codeTranscriptOf } from "./codetranscript.ts";

for await (const line of createInterface({ input: process.stdin })) {
  const look = async () => (line.trim() ? codeTranscriptOf(JSON.parse(line) as { tool: string; id: string; before?: number }, (await readCodeSessions()).sessions) : readCodeSessions());
  const out = await look().catch((e: Error) => ({ error: e.message }));
  process.stdout.write(`${JSON.stringify(out)}\n`);
}
