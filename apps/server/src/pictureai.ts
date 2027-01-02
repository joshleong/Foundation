/**
 * Pictures asked of Google's image model, Nano Banana (2027-01-01, Josh: "editing via ai which I think we should pipe
 * through nano banana and it's segmentation analysis features"): a picture changed, all of it or only where a mask says,
 * a thing taken out of it, the whole split into layers, made larger, or made from words; and what is in it, found.
 *
 * - It costs money, so it starts only from a person's own press, at the computer the server runs on (network.ts
 *   LOCAL_ONLY), by someone who can write the grid. There is no tool for it: an agent can't ask.
 * - It runs on the Gemini key an admin stored (vendors.ts): sealed, sent as a header, never in an address, an answer or
 *   the log. Google is asked not to keep the ask (`store: false`).
 * - The same `request_id` is one ask, however often it is sent: it is paid for once and answered the same.
 * - What comes back is read as untrusted: only PNG and JPEG bytes are kept, as files of the grid it was asked from.
 * - The audit names who asked for what; never the words or the picture.
 *
 * Google's Interactions API (v1beta), as its documents said on 2027-01-01. The checks use a stand-in on loopback
 * (FOUNDATION_VENDOR_BASE_GEMINI) and spend nothing.
 */
import { PICTURE_AREA_MAX, PICTURE_ASK_CHARS, PICTURE_BYTES_MAX, PICTURE_DOES, PICTURE_LAYERS_MAX, PICTURE_RATIOS, PICTURE_SIDE_MIN, PICTURE_SIZES, PICTURE_THINGS_MAX, pictureThingsFrom, type PictureAnswer, type PictureDo, type PictureRatio, type PictureReady, type PictureSize, type UserInfo } from "@foundation/protocol";
import { auditPress } from "./audit.ts";
import { requirePerson } from "./auth.ts";
import { db, one, run } from "./db.ts";
import { storeFile } from "./files.ts";
import { HttpError, readBody, type Req, type Router } from "./http.ts";
import { probeImage } from "./imagelod.ts";
import { requireBoard } from "./members.ts";
import { isLocalRequest } from "./network.ts";
import { canWrite, requireWriter } from "./roles.ts";
import { scrub } from "./secretwords.ts";
import { keyRefusal, vendorKey, vendorNative } from "./vendors.ts";

db.exec(`
create table if not exists picture_asks (
  request_id text not null,
  board_id text not null,
  user_id text not null,
  answer text not null,
  at integer not null,
  primary key (request_id, board_id, user_id)
);
`);

/** the model that draws, and the one that looks; the environment may name a later one */
export const pictureModel = () => process.env.FOUNDATION_PICTURE_MODEL?.trim() || "gemini-nano-banana-3";
const lookModel = () => process.env.FOUNDATION_PICTURE_LOOK_MODEL?.trim() || "gemini-helium";
/** Google says 300 s or more for a picture in layers */
const PATIENCE = 330_000;
/** asks at once, of everybody's: one more waits for a press of its own */
const AT_ONCE = 4;

interface Ask {
  what: PictureDo;
  ask: string;
  size: PictureSize;
  ratio?: PictureRatio;
  things: string[];
  image?: string;
  mask?: string;
}

const line = (v: unknown, most: number) => (typeof v === "string" ? v.trim().slice(0, most) : "");
/** a PNG a person's page drew, as it is sent on; its bytes are looked at, whatever they were called */
function png(v: unknown, name: string): { data: string; w: number; h: number } {
  if (typeof v !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(v)) throw new HttpError(400, `The ${name} didn't come through`);
  const bytes = Buffer.from(v, "base64");
  if (bytes.length > PICTURE_BYTES_MAX) throw new HttpError(413, `The ${name} is too large to send`);
  const p = probeImage(bytes);
  if (p?.format !== "png") throw new HttpError(400, `The ${name} isn't a PNG`);
  return { data: v, w: p.width, h: p.height };
}
/** an ask from a request: what is missing or doesn't belong is refused before anything is spent */
export function readAsk(b: Record<string, unknown>): Ask {
  const what = PICTURE_DOES.find((d) => d === b.do);
  if (!what) throw new HttpError(400, "Say what to do with the picture");
  const size = b.size === undefined ? "2K" : PICTURE_SIZES.find((s) => s === b.size);
  if (!size) throw new HttpError(400, `A picture comes as ${PICTURE_SIZES.join(", ")}`);
  const ratio = b.ratio === undefined ? undefined : (Object.keys(PICTURE_RATIOS) as PictureRatio[]).find((r) => r === b.ratio);
  if (b.ratio !== undefined && !ratio) throw new HttpError(400, "The model doesn't make a picture of that shape");
  const ask = line(b.ask, PICTURE_ASK_CHARS);
  const things = (Array.isArray(b.things) ? b.things : []).map((t) => line(t, 200)).filter(Boolean);
  if ((what === "make" || what === "edit") && !ask) throw new HttpError(400, "Say what you want to see");
  if (what === "cut" && (!things.length || things.length > PICTURE_THINGS_MAX)) throw new HttpError(400, `Name what to take out, up to ${PICTURE_THINGS_MAX} things`);
  const image = what === "make" ? undefined : png(b.image, "picture");
  if (image && (Math.min(image.w, image.h) < PICTURE_SIDE_MIN || image.w * image.h > PICTURE_AREA_MAX)) throw new HttpError(400, "The picture was sent at a size the model doesn't take");
  const mask = b.mask === undefined ? undefined : png(b.mask, "area");
  if (mask && (what !== "edit" || mask.w !== image!.w || mask.h !== image!.h)) throw new HttpError(400, "The area isn't this picture's");
  return { what, ask, size, ratio, things, image: image?.data, mask: mask?.data };
}

const picture = (data: string, as?: "base_image" | "mask") => ({ type: "image", mime_type: "image/png", data, ...(as ? { annotations: [{ type: "image_metadata", reference_type: as }] } : {}) });
const words = (text: string) => ({ type: "text", text });

/** the ask as Google takes it */
export function bodyOf(a: Ask): Record<string, unknown> {
  const out = (more: object = {}) => ({ type: "image", mime_type: "image/png", image_size: a.size, ...more });
  const say = { model: pictureModel(), store: false };
  switch (a.what) {
    case "make":
      return { ...say, input: [words(a.ask)], response_format: out(a.ratio ? { aspect_ratio: a.ratio } : {}) };
    case "edit":
      return a.mask
        ? { ...say, input: [picture(a.image!, "base_image"), picture(a.mask, "mask"), words(a.ask)], response_modalities: ["text", "image"], generation_config: { thinking_level: "medium" }, response_format: out() }
        : { ...say, input: [words(`${a.ask}\n\nChange only that. Keep everything else, the framing and the margins exactly as they are.`), picture(a.image!)], response_format: out() };
    case "cut":
      return {
        ...say,
        input: [picture(a.image!), words(a.things.length === 1 ? `Segment and extract only ${a.things[0]}, whole and with clean edges, at its original position and scale on the canvas. Everything else is transparent.` : `Return ${a.things.length} separate full-canvas transparent cutouts, one image per object, in this order: ${a.things.map((t, i) => `${i + 1}. ${t}`).join("; ")}. Each is whole, with clean edges, at its original position and scale. Everything else is transparent.`)],
        generation_config: { thinking_level: "high" },
        response_format: out({ background: "transparent" }),
      };
    case "layers":
      return {
        ...say,
        input: [picture(a.image!), words(`Decompose this picture into 3 to ${PICTURE_LAYERS_MAX} full-canvas raster PNG layers. Layer 0 is the background, whole, with what stood in front of it painted in. Each layer after it is one foreground element or group of elements, from back to front, on a transparent canvas at its original position and scale. Stacked in order they give the original picture.${a.ask ? ` ${a.ask}` : ""}`)],
        generation_config: { thinking_level: "high" },
        response_format: out(a.ratio ? { aspect_ratio: a.ratio } : {}),
      };
    case "enlarge":
      return { ...say, input: [picture(a.image!)], generation_config: { image_config: { task: "upscale" } }, response_format: out() };
    case "find":
      return {
        model: lookModel(),
        store: false,
        input: [words(`Give the segmentation masks for ${a.ask || "the prominent things in this picture, each thing once, people, objects, words and the background"}. Output a JSON list where each entry has the 2D bounding box in "box_2d" as [ymin, xmin, ymax, xmax] normalized to 0-1000, the outline in "mask" as a polygon of [x, y] points normalized to 0-1000, and a short name of two to five words in "label", in the language of the request.`), picture(a.image!)],
        generation_config: { thinking_level: "low" },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: { type: "object", properties: { boxes: { type: "array", items: { type: "object", properties: { box_2d: { type: "array", items: { type: "integer" } }, mask: { type: "array", items: { type: "array", items: { type: "integer" } } }, label: { type: "string" } }, required: ["box_2d", "mask", "label"] } } }, required: ["boxes"] },
        },
      };
  }
}

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** the pictures and the words in an answer: what the model gave, never what it drew while it thought */
export function outputsOf(json: unknown): { pictures: string[]; said: string } {
  const pictures: string[] = [];
  let said = "";
  for (const s of isRec(json) && Array.isArray(json.steps) ? json.steps : []) {
    if (!isRec(s) || s.type !== "model_output" || !Array.isArray(s.content)) continue;
    for (const c of s.content) {
      if (!isRec(c)) continue;
      if (c.type === "image" && typeof c.data === "string") pictures.push(c.data);
      else if (c.type === "text" && typeof c.text === "string") said += c.text;
    }
  }
  return { pictures, said: said.trim() };
}

function refused(status: number, text: string): HttpError {
  const why = keyRefusal(status, text);
  if (why === "key-no-billing" || status === 402) return new HttpError(402, "Google can't charge this key: the image model has no free use. An admin turns billing on for it in Google AI Studio.");
  if (why) return new HttpError(409, "Google didn't take the key that is stored here. An admin can put in a new one in Settings → Agents.");
  if (status === 404) return new HttpError(502, `Google doesn't have ${pictureModel()} for this key.`);
  if (status === 429) return new HttpError(429, "Google is taking no more from this key right now. Try again in a minute.");
  let said = "";
  try {
    const j = JSON.parse(text) as { error?: { message?: unknown } };
    said = typeof j.error?.message === "string" ? j.error.message : "";
  } catch {
    /* not in words */
  }
  return new HttpError(502, `Google answered ${status}${said ? `: ${scrub(said).slice(0, 300)}` : ""}`);
}

async function askGoogle(a: Ask): Promise<unknown> {
  const key = vendorKey("gemini");
  if (!key) throw new HttpError(409, "This needs a Google key: an admin adds one in Settings → Agents.", "no-key");
  let res: Response;
  try {
    res = await fetch(`${vendorNative()}/interactions`, { method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json", "api-revision": "2026-05-20" }, body: JSON.stringify(bodyOf(a)), redirect: "error", signal: AbortSignal.timeout(PATIENCE) });
  } catch (e) {
    throw new HttpError(504, (e as Error).name === "TimeoutError" ? "Google took longer than five minutes, so this stopped waiting. It may still be charged." : "Google couldn't be reached from this computer.");
  }
  const text = await res.text();
  if (!res.ok) throw refused(res.status, text);
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(502, "Google's answer couldn't be read.");
  }
}

const NAME: Record<PictureDo, string> = { make: "Made", edit: "Changed", cut: "Taken out", layers: "Layer", enlarge: "Enlarged", find: "" };

async function answer(a: Ask, boardId: string, userId: string): Promise<PictureAnswer> {
  const json = await askGoogle(a);
  const { pictures, said } = outputsOf(json);
  if (a.what === "find") {
    try {
      return { files: [], things: pictureThingsFrom(JSON.parse(said)) };
    } catch {
      throw new HttpError(502, "What it found couldn't be read. Try again.");
    }
  }
  const files: PictureAnswer["files"] = [];
  for (const data of pictures.slice(0, Math.max(PICTURE_LAYERS_MAX, PICTURE_THINGS_MAX) + 2)) {
    const bytes = Buffer.from(data, "base64");
    const p = probeImage(bytes);
    if (p?.format !== "png" && p?.format !== "jpeg") continue;
    const f = await storeFile(bytes, { name: `${NAME[a.what]}${a.what === "layers" ? ` ${files.length + 1}` : ""}.${p.format === "png" ? "png" : "jpg"}`, mime: `image/${p.format}`, boardId, userId });
    files.push({ id: f.id, url: `/files/${f.id}`, w: p.width, h: p.height });
  }
  const spoke = scrub(said).slice(0, 400);
  if (!files.length) throw new HttpError(422, spoke ? `No picture came back. It said: ${spoke}` : "No picture came back. It may have turned the request down: say it another way.", "no-picture");
  return { files, things: [], ...(spoke ? { said: spoke } : {}) };
}

/** asks on their way, by who sent them: the same one sent again waits for the same answer */
const going = new Map<string, Promise<PictureAnswer>>();

export async function askPicture(user: UserInfo, boardId: string, body: Record<string, unknown>): Promise<PictureAnswer> {
  const id = typeof body.request_id === "string" && /^[\w-]{8,80}$/.test(body.request_id) ? body.request_id : null;
  if (!id) throw new HttpError(400, "An ask that costs money needs a request_id, so it is never paid for twice");
  const key = `${id}\n${boardId}\n${user.id}`;
  const had = one<{ answer: string }>("select answer from picture_asks where request_id = ? and board_id = ? and user_id = ?", id, boardId, user.id);
  if (had) return JSON.parse(had.answer) as PictureAnswer;
  const now = going.get(key);
  if (now) return now;
  const a = readAsk(body);
  if (going.size >= AT_ONCE) throw new HttpError(429, "Several pictures are being made already. Try again when one is done.");
  const job = auditPress(user, { board_id: boardId, action: `picture.${a.what}`, target: a.what === "find" ? lookModel() : pictureModel(), provenance: "external", service: "Google", args: { do: a.what, size: a.size, masked: !!a.mask } }, () => answer(a, boardId, user.id))
    .then((r) => {
      run("insert or replace into picture_asks (request_id, board_id, user_id, answer, at) values (?, ?, ?, ?, ?)", id, boardId, user.id, JSON.stringify(r), Date.now());
      return r;
    })
    .finally(() => going.delete(key));
  going.set(key, job);
  return job;
}

export function pictureReady(req: Req, user: UserInfo, boardId: string): PictureReady {
  const why = !canWrite(user.id, boardId) ? "viewer" : !isLocalRequest(req) ? "elsewhere" : !vendorKey("gemini") ? "key" : undefined;
  return { ready: !why, ...(why ? { why } : {}), model: pictureModel() };
}

export function pictureAiRoutes(r: Router) {
  r.get("/api/boards/:id/pictures/ai", (req) => {
    const u = requirePerson(req, "Asking for a picture");
    requireBoard(u, req.params.id);
    return pictureReady(req, u, req.params.id);
  });
  // a person's own press, and only at this computer (network.ts LOCAL_ONLY): it is paid for
  r.post("/api/boards/:id/pictures/ai", async (req) => {
    const u = requirePerson(req, "Asking for a picture");
    requireBoard(u, req.params.id);
    requireWriter(u, req.params.id);
    // larger than other asks: a picture and its mask are in it. Google takes 20 MB in all
    const body = await readBody(req, 20 * 1024 * 1024);
    let ask: unknown;
    try {
      ask = JSON.parse(body.toString("utf8"));
    } catch {
      throw new HttpError(400, "invalid JSON");
    }
    return askPicture(u, req.params.id, isRec(ask) ? ask : {});
  });
}
