/**
 * A picture without its background, for agents (2026-12-23): `cut_out_picture` does what "Remove background" on a
 * picture's menu does (protocol picturecut.ts: free, on this computer, no model). The cut is a new upload; the picture it
 * was cut from stays in the archive and the card remembers it, so `put_back` gives it back. A picture it can't cut
 * cleanly is left as it was, with why.
 */

import { tmpdir } from "node:os";
import { Worker } from "node:worker_threads";
import { z } from "zod";
import { boardMaps, CUT_WHY, cutOutOf, pilePictures, putBackOf, readCutFrom, type CutFrom, type MediaDoc } from "@foundation/protocol";
import { editBoard, getBoard } from "./boards.ts";
import type { CutAnswer, CutJob } from "./cut-worker.ts";
import { canSeeFile, filePathOf, requireFileVisible, shareFileWith, storeFile } from "./files.ts";
import { HttpError } from "./http.ts";
import type { BoardTool, ToolCtx } from "./tools.ts";

const CUT_MS = 90_000;
const fileIdOf = (src: string) => /^\/files\/([\w.-]{1,120})$/.exec(src)?.[1];

/** one at a time: each holds a whole picture's pixels */
let last: Promise<unknown> = Promise.resolve();
function cutInWorker(job: CutJob): Promise<CutAnswer> {
  const run = () =>
    new Promise<CutAnswer>((done, fail) => {
      // from source the .ts beside this file; bundled (the desktop app), the .mjs built beside the bundle (as filetext.ts)
      const w = new Worker(new URL(import.meta.url.endsWith(".ts") ? "./cut-worker.ts" : "./cut-worker.mjs", import.meta.url), { workerData: job, env: { TEMP: tmpdir(), TMP: tmpdir(), TMPDIR: tmpdir() }, resourceLimits: { maxOldGenerationSizeMb: 1024 } });
      const timer = setTimeout(() => {
        void w.terminate();
        fail(new HttpError(504, "The picture took too long to cut out. Try a smaller one."));
      }, CUT_MS);
      w.once("message", (m: CutAnswer) => {
        clearTimeout(timer);
        done(m);
        void w.terminate();
      });
      w.once("error", () => {
        clearTimeout(timer);
        fail(new HttpError(422, "The picture couldn't be read"));
      });
    });
  const next = last.then(run, run);
  last = next.catch(() => {});
  return next;
}

/** a cut-out going to another grid: the picture it was cut from goes with it, if whoever moves it can see that file */
export function moveCutFrom(card: { cutFrom?: CutFrom }, to: string, userId: string): CutFrom | undefined {
  const from = readCutFrom(card.cutFrom);
  const id = from && fileIdOf(from.src);
  return from && id && canSeeFile(userId, id) ? { ...from, src: `/files/${shareFileWith(id, to, userId)}` } : undefined;
}

export function cutTools({ touch }: { touch(ctx: ToolCtx, objectId: string | undefined, text: string): void }): BoardTool[] {
  return [
    {
      name: "cut_out_picture",
      description:
        "Take the plain background (white, grey, a soft gradient, black) out of a product's picture on a card, so the product stands on the grid. Free: done on this computer, no model. The original file is kept, and put_back: true gives it back. If the background isn't plain enough nothing changes and the answer says why. Look at the result (read_card) on what it stands on: a white product on a dark grid shows any flaw. gaps: true also clears enclosed places of the background's colour (between cables, under a handle), which can take white parts of the product with them; also: places left behind to clear (a hard shadow), 0..1 of the picture.",
      schema: z.object({
        id: z.string().describe("the picture's card"),
        picture: z.number().int().min(1).max(100).optional().describe("which picture of a pile, from 1 (default: the card's own)"),
        put_back: z.boolean().optional(),
        shadow: z.boolean().optional().describe("keep its soft shadow (default true)"),
        gaps: z.boolean().optional(),
        also: z.array(z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })).max(32).optional(),
        request_id: z.string().optional(),
      }),
      write: true,
      run: async (ctx, i: { id: string; picture?: number; put_back?: boolean; shadow?: boolean; gaps?: boolean; also?: Array<{ x: number; y: number }> }) => {
        const at = (i.picture ?? 1) - 1;
        const read = (doc: Parameters<Parameters<typeof editBoard>[2]>[0]) => {
          const m = boardMaps(doc);
          const card = m.objects.get(i.id);
          if (!card) throw new HttpError(404, `no card ${i.id} on this grid`);
          if (m.sections.get(card.sectionId)?.archived) throw new HttpError(409, "That card is in an archived section");
          if (card.kind !== "media" || card.media !== "image") throw new HttpError(400, `“${card.name}” isn't a picture`);
          const pic = pilePictures(card)[at];
          if (!pic) throw new HttpError(404, `“${card.name}” has no picture ${at + 1}`);
          return { m, card, pic };
        };
        const write = (was: string, change: (card: MediaDoc) => MediaDoc | null) =>
          editBoard(ctx.boardId, "agent", (doc) => {
            const { m, card, pic } = read(doc);
            const next = pic.src === was ? change(card) : null;
            if (!next) throw new HttpError(409, "That picture changed while this was working: read the card again");
            m.objects.set(card.id, next);
            return pic.name;
          });

        const { pic } = read(getBoard(ctx.boardId).doc);
        if (i.put_back) {
          if (!pic.cutFrom) throw new HttpError(400, `“${pic.name}” has its background`);
          const name = write(pic.src, (card) => putBackOf(card, at));
          touch(ctx, i.id, `put the background back on “${name}”`);
          return { put_back: true, file: fileIdOf(pic.cutFrom.src) };
        }
        // cut again (other options), it is cut from the original
        const from = pic.cutFrom ?? readCutFrom(pic);
        const id = from && fileIdOf(from.src);
        if (!from || !id) throw new HttpError(400, `“${pic.name}” isn't one of this server's files`);
        requireFileVisible(ctx.userId, id);
        const path = filePathOf(id);
        if (!path) throw new HttpError(404, "no such file");
        const cut = await cutInWorker({ path, crop: from.crop, shadow: i.shadow, gaps: i.gaps, also: i.also });
        if ("why" in cut)
          return { cut: false, why: cut.why === "unread" ? "Only a JPEG or a PNG can be cut out here. A person can do any picture their browser shows, with Remove background on its menu." : CUT_WHY[cut.why], sure: cut.sure };
        const row = await storeFile(Buffer.from(cut.png), { name: `${pic.name.replace(/\.[a-z0-9]{2,5}$/i, "")} cut out.png`, mime: "image/png", boardId: ctx.boardId, userId: ctx.userId });
        const name = write(pic.src, (card) => cutOutOf(card, at, `/files/${row.id}`));
        touch(ctx, i.id, `cut “${name}” out of its background`);
        return { cut: true, file: row.id, w: cut.width, h: cut.height, sure: cut.sure, original: id };
      },
    },
  ];
}
