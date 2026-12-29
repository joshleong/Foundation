/**
 * A person's own profile (2026-12-04, Josh: "I can't click on my sign in account at the bottom and go to my
 * profile to see if I have the right account, or upload a photo"). The side menu's foot opens it: who this
 * session is (name, email, role) and their photo.
 *
 * - Only the person themself sets their photo, from their own session (`requirePerson`): never an agent's
 *   bearer, and no request names whose photo it is.
 * - The photo is an archived upload on no board (`storeFile`), so everyone signed in on this server can see
 *   it, as they see the person's name. Changing or removing it never deletes the file: the archive keeps it.
 */
import type { UserInfo } from "@foundation/protocol";
import "./prefs.ts"; // keeps the table a person's small facts are in
import { requirePerson, requireUser } from "./auth.ts";
import { all, one, run } from "./db.ts";
import { storeFile } from "./files.ts";
import { hasImageBytes } from "./profileimage.ts";
import { HttpError, readBody, type Req, type Router } from "./http.ts";

const PHOTO_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
export const PHOTO_MAX = 8 * 1024 * 1024;

const withPhoto = (u: UserInfo): UserInfo => {
  const photo = one<{ photo: string | null }>("select photo from users where id = ?", u.id)?.photo;
  const { photo: _p, ...rest } = u;
  return photo ? { ...rest, photo: `/files/${photo}` } : rest;
};

export async function setPhoto(req: Req): Promise<{ user: UserInfo }> {
  const u = requirePerson(req, "Changing a photo");
  // the same press sent twice (a lost answer) is one photo: the archive keeps one file for it
  const request = requestId(req);
  if (request && markOf(u.id, "photo-request") === request) return { user: withPhoto(u) };
  const mime = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (!PHOTO_TYPES.has(mime)) throw new HttpError(415, "A photo is a PNG, JPEG, WebP or GIF picture.");
  if (Number(req.headers["content-length"]) > PHOTO_MAX) throw new HttpError(413, "A photo is at most 8 MB.");
  const body = await readBody(req);
  if (!body.length) throw new HttpError(400, "empty file");
  if (body.length > PHOTO_MAX) throw new HttpError(413, "A photo is at most 8 MB.");
  // what it is, by its own first bytes: a page or a drawing renamed to .png isn't a picture
  if (!hasImageBytes(body, mime)) throw new HttpError(415, "That file isn't what its name says. A photo is a PNG, JPEG, WebP or GIF picture.");
  const ext = mime.split("/")[1].replace("jpeg", "jpg");
  const file = await storeFile(body, { name: `${u.name} photo.${ext}`, mime, boardId: null, userId: u.id, about: "profile photo" });
  run("update users set photo = ? where id = ?", file.id, u.id);
  if (request) mark(u.id, "photo-request", request);
  return { user: withPhoto(u) };
}

/** a short word the server keeps about a person's profile, beside their preferences but never one of them (no request can set it) */
const markOf = (userId: string, key: string) => one<{ value: string }>("select value from person_prefs where user_id = ? and key = ?", userId, `profile.${key}`)?.value;
const mark = (userId: string, key: string, value: string) =>
  run("insert into person_prefs (user_id, key, value, updated_at) values (?, ?, ?, ?) on conflict(user_id, key) do update set value = excluded.value, updated_at = excluded.updated_at", userId, `profile.${key}`, value, Date.now());

function requestId(req: Req): string | null {
  const v = req.query?.get("request_id");
  if (!v) return null;
  if (v.length > 80 || !/^[\w:-]+$/.test(v)) throw new HttpError(400, "request_id is a short id");
  return v;
}

/** how long an account is new: after that, a photo is Profile's to offer */
const NEW_FOR_MS = 7 * 24 * 3600_000;

/**
 * The first sign-in's offer of a photo (2026-12-28, Josh: "when people first login to foundation I think we should offer
 * them some images or the ability to choose a profile photo from their desktop"). Made once: the first window to ask
 * is told yes, and every one after it no. Only a person's own session asks, only about themself, only while their
 * account is new and has no photo. The same request asked again hears the same answer.
 */
export function photoOffer(req: Req): { offer: boolean } {
  const u = requirePerson(req, "Choosing a photo");
  const request = requestId(req);
  const made = markOf(u.id, "photo-offered");
  if (made) return { offer: !!request && made === request };
  const row = one<{ photo: string | null; created_at: number }>("select photo, created_at from users where id = ?", u.id);
  if (!row || row.photo || Date.now() - row.created_at > NEW_FOR_MS) return { offer: false };
  mark(u.id, "photo-offered", request ?? "made");
  return { offer: true };
}

export function clearPhoto(req: Req): { user: UserInfo } {
  const u = requirePerson(req, "Changing a photo");
  run("update users set photo = null where id = ?", u.id);
  return { user: withPhoto(u) };
}

/** a face, as everyone signed in may see it: the name and colour they already see, and the photo (never an email) */
export interface Face {
  id: string;
  name: string;
  color: string;
  photo?: string;
}

/**
 * Everyone's face on this server (2026-12-12, Josh: "people notes that are associated with their identity and profile
 * picture"): for a note's byline, the people on a grid and the timeline. Anyone signed in may ask (a photo is on no
 * board, so it is already theirs to see); it writes nothing, and says no email or role.
 */
export function faces(req: Req): { faces: Face[] } {
  requireUser(req);
  return {
    faces: all<{ id: string; name: string; color: string; photo: string | null }>("select id, name, color, photo from users order by name").map(({ photo, ...f }) => (photo ? { ...f, photo: `/files/${photo}` } : f)),
  };
}

export function profileRoutes(r: Router) {
  r.get("/api/faces", (req) => faces(req));
  r.post("/api/me/photo", (req) => setPhoto(req));
  r.post("/api/me/photo-offer", (req) => photoOffer(req));
  r.delete("/api/me/photo", (req) => clearPhoto(req));
}
