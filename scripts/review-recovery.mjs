// A typed prompt gets an ID from Rust. Only the Council answer, history save and
// ChatForm post have idempotency keys, so an unconfirmed prompt is never resent.
import { createHash } from "node:crypto";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

export class ReviewError extends Error {}

export function httpError(status) {
  return Object.assign(new Error("HTTP " + status), { status });
}

export async function retryTransient(task, active) {
  for (const delay of [1000, 3000, 7500, 0]) {
    if (!active()) throw new ReviewError("Review stopped.");
    try {
      return await task();
    } catch (err) {
      const retry = [408, 429].includes(err.status) || err.status >= 500 ||
        err.name === "TimeoutError" || (err instanceof TypeError && err.cause);
      if (!retry || !delay || !active()) throw err;
      await wait(delay);
    }
  }
}

// Never log a manifest path, transcript, question, channel, user, or response body.
export function issue(err) {
  if (err instanceof ReviewError) return err.message;
  if (err.status) return "HTTP " + err.status;
  if (err.code === "EEXIST") return "round already claimed";
  return err.name === "TimeoutError" ? "timeout" : "no verified receipt";
}

// Reserve a round exclusively before authorizing a Grid write. Keep only opaque line
// IDs beside the private manifest. A crash can leave a partial receipt, never a license
// to ask again. The server strips replyTo from history, so keep both IDs.
export function receipt(file, base, room, index) {
  const key = createHash("sha256").update(JSON.stringify([base, room.board, room.channel, index])).digest("hex");
  const path = file + ".round-" + key.slice(0, 24);
  return {
    claim: source => writeFile(path, source, { flag: "wx", mode: 0o600 }),
    answered: answer => appendFile(path, "\n" + answer),
    async prior(ask, seat, history, live) {
      const prompt = l => l.source === "typed" && l.speaker === "Review prompt" && l.text === ask;
      let record;
      try {
        record = await readFile(path, "utf8");
      } catch (err) {
        if (err.code !== "ENOENT") throw err;
        // Older hosts had no receipt. Their saved prompts cannot be mapped to replies
        // unambiguously, so do not authorize a second write for the same prompt.
        if (history.some(s => s.lines.some(prompt)) || live.some(prompt)) throw new ReviewError("Prior round is ambiguous.");
        return;
      }
      if (!/^[a-zA-Z0-9_-]+(?:\n[a-zA-Z0-9_-]+)?$/.test(record)) throw new ReviewError("Incomplete receipt.");
      const [source, answer] = record.split("\n");
      const matches = l => l.source === "agent" && l.speaker === seat.name && (!answer || l.id === answer);
      if (answer) {
        for (const s of history) {
          if (!s.lines.some(l => l.id === source && prompt(l))) continue;
          const line = s.lines.find(matches);
          if (line) return { line, saved: true };
        }
      }
      if (live.some(l => l.id === source && prompt(l))) {
        const line = live.find(l => l.replyTo === source && matches(l));
        if (line) return { line, saved: false };
      }
      throw new ReviewError("No verified prior answer.");
    },
  };
}
