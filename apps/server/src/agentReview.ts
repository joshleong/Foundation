/** A person supplies the discussion. Only local speech synthesis runs here. */
import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import { boardMaps, findSection } from "@foundation/protocol";
import { requirePerson } from "./auth.ts";
import { getBoard } from "./boards.ts";
import { openAgentReview, recoverAgentReviews, stopAgentReview } from "./huddles.ts";
import { HttpError, readJson, type Req, type Router } from "./http.ts";
import { mayEnterMeeting } from "./meetingAccess.ts";
import { generateVoice } from "./meetingVoice.ts";
import { requireBoard } from "./members.ts";
import { requireWriter } from "./roles.ts";

const turn = z.object({
  speaker: z.enum(["Piper", "Sage"]),
  text: z.string().trim().min(1).max(500).transform((text) => text.replace(/\s+/g, " ")),
}).strict();
const start = z.object({
  request_id: z.string().trim().min(1).max(100),
  confirm: z.literal(true),
  turns: z.array(turn).min(1).max(12),
}).strict();
type Live = NonNullable<ReturnType<typeof openAgentReview>["live"]>;

// The WAV header gives the actual length of Kokoro's samples. A word count
// would cut off numbers, pauses and the last speaker when the session closes.
function milliseconds(bytes: Uint8Array) {
  const wav = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE")
    throw new Error("Expected a WAV clip.");
  let rate = 0;
  for (let i = 12; i + 8 <= wav.length;) {
    const size = wav.readUInt32LE(i + 4);
    const name = wav.toString("ascii", i, i + 4);
    i += 8;
    if (i + size > wav.length) break;
    if (name === "fmt " && size >= 16) rate = wav.readUInt32LE(i + 8);
    if (name === "data" && rate && size && size <= rate * 180) return Math.ceil(size * 1000 / rate);
    i += size + (size % 2);
  }
  throw new Error("Incomplete WAV clip.");
}

async function readAloud(live: Live, turns: z.infer<typeof turn>[]) {
  const { signal } = live;
  // Leave time for the starter's receive-only socket. Render one turn ahead
  // while the previous clip plays. Never publish a future turn before its time.
  const deadline = setTimeout(() => live.finish("The agent review reached its time limit."), 15 * 60_000);
  try {
    let delay = 2000;
    let previous: string | undefined;
    live.state(turns[0].speaker, "thinking");
    for (const { speaker, text } of turns) {
      const [result] = await Promise.all([
        generateVoice("kokoro", speaker, text, signal).catch(() => null),
        wait(delay, undefined, { signal }),
      ]);
      signal.throwIfAborted();
      if (!result) throw new Error("Voice generation failed.");
      delay = milliseconds(result.bytes) + 400;
      if (previous) live.state(previous, "listening");
      live.play(speaker, text, result);
      previous = speaker;
    }
    await wait(delay, undefined, { signal });
    live.finish();
  } catch {
    if (!signal.aborted) live.finish("The agent review could not continue. Earlier turns are saved.");
  } finally {
    clearTimeout(deadline);
  }
}

function access(req: Req) {
  const user = requirePerson(req, "Running an agent review");
  const { id: board, portal } = req.params;
  requireBoard(user, board);
  requireWriter(user, board);
  if (!mayEnterMeeting(user, board, portal)) throw new HttpError(403, "Sign in with an invited account.");
  return { user, board, portal };
}

export function registerAgentReview(router: Router) {
  recoverAgentReviews();
  const path = "/api/boards/:id/meetings/:portal/review";
  router.post(path, async (req) => {
    const body = await readJson(req);
    const { user, board, portal } = access(req);
    const doc = getBoard(board).doc;
    const p = boardMaps(doc).objects.get(portal);
    if (p?.kind !== "panel" || p.panel !== "huddle" || p.home === "chat" || p.transcriptOf !== undefined || !findSection(doc, p.sectionId))
      throw new HttpError(404, "Choose a Grid meeting in an active section.");
    const parsed = start.safeParse(body);
    if (!parsed.success) throw new HttpError(400, "Confirm recording and provide 1–12 Piper or Sage turns of up to 500 characters each.");
    const { turns, request_id } = parsed.data;
    const digest = createHash("sha256").update(JSON.stringify(turns)).digest("hex");
    const { sessionId, live } = openAgentReview(board, portal, user, turns.map((t) => t.speaker), request_id, digest);
    if (live) void readAloud(live, turns);
    return { sessionId };
  });
  router.post(path + "/stop", async (req) => {
    const body = await readJson(req);
    const { user, board, portal } = access(req);
    const parsed = z.object({ sessionId: z.string().min(1).max(100) }).safeParse(body);
    if (!parsed.success) throw new HttpError(400, "Choose the review to stop.");
    return stopAgentReview(board, portal, user.id, parsed.data.sessionId);
  });
}
