import { boardMaps, VISION_CAD_EXT, type UserInfo, type VisionLive } from "@foundation/protocol";
import { z } from "zod";
import { getBoard, listBoards } from "./boards.ts";
import { db, one, run } from "./db.ts";
import { storeFile } from "./files.ts";
import { requireLocalFeature } from "./localfeatures.ts";
import { HttpError } from "./http.ts";
import { requireBoard } from "./members.ts";
import { mimeOfPath } from "./projectpack.ts";
import { requireWriter } from "./roles.ts";
import { addPanel, httpToolCtx } from "./tools.ts";
import { readLibrary, revisionBytes } from "./visionlib.ts";

const id = z.string().trim().min(1).max(128);
const count = z.number().int().nonnegative().safe();
const project = z.object({ id, title: z.string().trim().min(1).max(240), updatedMs: count.optional() });
const snapshot: z.ZodType<VisionLive> = z.object({
  format: z.literal("vision-foundation/1"),
  projects: project.array().max(500),
  systems: project.extend({ components: count.optional(), connections: count.optional() }).array().max(500),
});
const credentials = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
const selection = z.object({ design: id, revision: id, section: id, request_id: id }).strict();

export function checkVisionAccess(user: UserInfo, board: string) {
  requireLocalFeature("vision", "Vision desktop");
  requireBoard(user, board);
  requireWriter(user, board);
  if (!listBoards().some((b) => b.id === board)) throw new HttpError(404, "No such grid");
}

/** The person supplies only a bearer. Only the local server operator can move the port. */
export async function liveVision(input: unknown): Promise<VisionLive> {
  const parsed = credentials.safeParse(input);
  if (!parsed.success) throw new HttpError(400, "Paste the AG-UI token from Vision settings.");
  const port = Number(process.env.VISION_AGUI_PORT ?? 4420);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new HttpError(503, "Check VISION_AGUI_PORT on this server.");
  try {
    const response = await fetch(`http://127.0.0.1:${port}/foundation`, {
      headers: { Authorization: `Bearer ${parsed.data.token}` }, redirect: "error", signal: AbortSignal.timeout(4000),
    });
    if (response.status === 401) throw new HttpError(403, "Vision refused this token. Check the AG-UI token in Vision settings.");
    if (response.status === 403 || response.status === 404) throw new HttpError(403, "Turn on Foundation sharing in Vision settings.");
    if (!response.ok || !response.body) throw new Error();
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      if ((bytes += chunk.length) > 2 * 1024 * 1024) throw new Error();
      chunks.push(Buffer.from(chunk));
    }
    const data = snapshot.safeParse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    if (!data.success) throw new HttpError(502, "Vision returned an unsupported project list.");
    return data.data;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, "Open Vision on this computer and enable Foundation sharing.");
  }
}

db.exec("create table if not exists vision_cad_requests (board text, person text, request_id text, card text, name text, primary key(board,person,request_id))");

export async function addVisionCad(user: UserInfo, board: string, input: unknown) {
  const picked = selection.safeParse(input);
  if (!picked.success) throw new HttpError(400, "Choose a design, revision and section and supply a request_id.");
  const { section, design, revision, request_id } = picked.data;
  const key = [board, user.id, request_id];
  const prior = () => one<{ id: string; name: string }>("select card as id,name from vision_cad_requests where board=? and person=? and request_id=?", ...key);
  const first = prior();
  if (first) return first;
  const checkSection = () => {
    checkVisionAccess(user, board);
    const sec = boardMaps(getBoard(board).doc).sections.get(section);
    if (!sec || sec.archived) throw new HttpError(409, "Choose an active section on this grid.");
  };
  checkSection();
  const lib = readLibrary();
  const part = lib.designs.find((d) => d.id === design);
  const rev = part?.revisions.find((r) => r.id === revision);
  if (!part || !rev) throw new HttpError(404, "Read the Model Library again. That revision is unavailable.");
  if (!VISION_CAD_EXT.includes(rev.ext)) throw new HttpError(400, "This revision has no supported 3D model.");
  const bytes = await revisionBytes(lib.dir, rev.sha256 + rev.ext);
  if (!bytes?.length) throw new HttpError(409, "The model is missing, too large or no longer matches its revision.");
  checkSection();
  const name = part.title.replace(/[\\/:*?"<>|\p{Cc}]/gu, "_").trim().slice(0, 90) || "Vision";
  const filename = `${name} r${rev.n}${rev.ext}`;
  const file = await storeFile(bytes, { name: filename, mime: mimeOfPath(filename), boardId: board, userId: user.id, about: "Vision Model Library" });
  checkSection();
  // Claim the request and place the card in the same synchronous board transaction, including concurrent retries.
  db.exec("begin immediate");
  try {
    const replay = prior();
    const card = replay ?? addPanel(httpToolCtx(board, user, true), { section, panel: "file", name: filename, mime: file.mime, fileId: file.id, w: 420, h: 360 });
    if (!replay) run("insert into vision_cad_requests values (?,?,?,?,?)", ...key, card.id, card.name);
    db.exec("commit");
    return { id: card.id, name: card.name };
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}
