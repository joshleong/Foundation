/**
 * Recorded loops on the one tool surface (protocol loops.ts; tools.ts spreads these into TOOLS, so runTool's
 * request_id replay, viewer refusal and audit row apply as to any tool). A page card's loop is what the card plays at
 * rest; the page itself loads only when a person uses the card, so nothing here runs a page.
 */

import { z } from "zod";
import { boardMaps, LOOP_MAX_BYTES, LOOP_MAX_SECONDS, type PageLoop } from "@foundation/protocol";
import { editBoard, getBoard } from "./boards.ts";
import { isPictureMime } from "./filecards.ts";
import { fileBytesSync, requireFileVisible, shareFileWith, type FileRow } from "./files.ts";
import { HttpError } from "./http.ts";
import type { BoardTool, ToolCtx } from "./tools.ts";
import { probeVideo } from "./videoprobe.ts";
import { one } from "./db.ts";

/** a file named by its id or its address */
const idOf = (ref: string) => ref.trim().replace(/^\/files\//, "");

function visibleFile(userId: string, ref: string): FileRow {
  const id = idOf(ref);
  requireFileVisible(userId, id);
  const row = one<FileRow>("select * from files where id = ? and archived_at is null", id);
  if (!row) throw new HttpError(404, `no file ${ref}`);
  return row;
}

/**
 * An uploaded video as a loop, and its still, both checked and both the grid's own record. Its size and length are read
 * from its bytes. `at` is when it was recorded: when it was uploaded, unless the caller knows better.
 */
export function readLoop(boardId: string, userId: string, i: { file: string; still?: string; at?: number }): PageLoop {
  const video = visibleFile(userId, i.file);
  if (video.mime !== "video/webm" && video.mime !== "video/mp4") throw new HttpError(400, `“${video.name}” is ${video.mime}: a loop is a webm or mp4 video`);
  if (video.size > LOOP_MAX_BYTES) throw new HttpError(400, `“${video.name}” is ${Math.ceil(video.size / 1024 / 1024)} MB: a loop is at most ${LOOP_MAX_BYTES / 1024 / 1024} MB (scripts/record-loop.mjs keeps under 4)`);
  const still = i.still ? visibleFile(userId, i.still) : undefined;
  // a picture that moves or scripts is no still
  if (still && (!isPictureMime(still.mime) || /gif|svg/.test(still.mime))) throw new HttpError(400, `“${still.name}” is ${still.mime}: a still is a webp, png, jpeg or avif picture`);
  const body = fileBytesSync(video.id)?.body;
  const facts = body && probeVideo(body);
  if (!facts) throw new HttpError(400, `“${video.name}” doesn't say its size and length. Record it with scripts/record-loop.mjs`);
  if (facts.seconds > LOOP_MAX_SECONDS) throw new HttpError(400, `“${video.name}” runs ${Math.round(facts.seconds)} s: a loop is at most ${LOOP_MAX_SECONDS} s`);
  const own = (f: FileRow) => `/files/${shareFileWith(f.id, boardId, userId)}`;
  return {
    file: own(video),
    ...(still ? { still: own(still) } : {}),
    w: facts.w,
    h: facts.h,
    seconds: Math.round(facts.seconds * 100) / 100,
    at: Math.min(i.at ?? video.created_at, Date.now()),
  };
}

export function loopTools({ touch }: { touch(ctx: ToolCtx, objectId: string | undefined, text: string): void }): BoardTool[] {
  const schema = z.object({
    card: z.string().describe("the page card's id (an app or a link)"),
    file: z.string().nullable().describe("the recording: the id of an uploaded webm or mp4, or null to take the card's loop away"),
    still: z.string().optional().describe("the id of an uploaded picture of its first frame"),
    recorded: z.string().optional().describe("when it was recorded, as an ISO date; when it was uploaded, if omitted"),
    request_id: z.string().optional(),
  });
  return [
    {
      name: "set_page_loop",
      description:
        "Give a page card (an app or a link) a short silent recording of itself. At rest the card plays it, marked as a recording with its date, and the real page loads only when a person presses to use the card: nothing you do loads it. Make the files with `node scripts/record-loop.mjs <url> <out>` (a webm, an mp4 and a webp still, 8 to 12 s, under 4 MB), upload each with POST /api/files?board=<board>&name=<name> (the bytes as the body, its type as content-type), then pass their ids here. Always give the still: it shows before the loop plays, far away, when many loops are on screen (at most a few play at once), and to people who ask for less motion. file: null takes the loop away and the card shows its live page again. For a video that is only a loop, with no page behind it, use place_file with loop: true.",
      schema,
      write: true,
      run: (ctx, input) => {
        const { card, file, still, recorded } = input as z.infer<typeof schema>;
        const page = () => {
          const o = boardMaps(getBoard(ctx.boardId).doc).objects.get(card);
          if (!o) throw new HttpError(404, `no card ${card}`);
          if (o.kind !== "panel" || (o.panel !== "app" && o.panel !== "link") || !o.url) throw new HttpError(400, `“${o.name}” isn't a page: only an app or a link card with an address keeps a loop of itself`);
          return o;
        };
        const name = page().name;
        const at = recorded === undefined ? undefined : Date.parse(recorded);
        if (at !== undefined && !(at >= 0)) throw new HttpError(400, `“${recorded}” isn't a date: give it as 2026-01-31 or 2026-01-31T14:00:00Z`);
        const loop = file === null ? undefined : readLoop(ctx.boardId, ctx.userId, { file, still, at });
        editBoard(ctx.boardId, "agent", (doc) => {
          const { loop: _was, ...rest } = page();
          boardMaps(doc).objects.set(card, { ...rest, ...(loop ? { loop } : {}) });
        });
        touch(ctx, card, loop ? `gave “${name}” a recording to play at rest` : `took the recording off “${name}”`);
        return { id: card, loop: loop ?? null };
      },
    },
  ];
}
