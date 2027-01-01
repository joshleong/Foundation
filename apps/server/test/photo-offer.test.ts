/**
 * The first sign-in's offer of a photo (profile.ts): made once, by the server, to the person whose session asks; never
 * to an account with a photo or an old one, never to an agent. A photo is a picture by its bytes, and the same
 * request_id sent twice keeps one file.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-photo-offer-"));
const { upsertUser, createSession } = await import("../src/auth.ts");
const { setPhoto, clearPhoto, photoOffer } = await import("../src/profile.ts");
const { setPref, prefsOf } = await import("../src/prefs.ts");
const { one, run } = await import("../src/db.ts");
type Req = import("../src/http.ts").Req;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

function req(headers: Record<string, string>, body = Buffer.alloc(0), request_id?: string): Req {
  const r = Readable.from([body]) as unknown as Req;
  Object.assign(r, { headers, params: {}, query: new URLSearchParams(request_id ? { request_id } : {}), url: "/api/me/photo", method: "POST" });
  return r;
}
const cookie = (id: string) => ({ cookie: `foundation_session=${createSession(id)}` });

test("offered once to a new person, again only to the same request; each person their own", () => {
  const ada = upsertUser("ada@formindustries.com", "Ada Lovelace");
  const kai = upsertUser("kai@formindustries.com", "Kai Moreno");
  assert.deepEqual(photoOffer(req(cookie(ada.id), undefined, "offer_1")), { offer: true });
  assert.deepEqual(photoOffer(req(cookie(ada.id), undefined, "offer_1")), { offer: true }, "a lost answer, asked again");
  assert.deepEqual(photoOffer(req(cookie(ada.id), undefined, "offer_2")), { offer: false });
  assert.deepEqual(photoOffer(req(cookie(ada.id))), { offer: false });
  assert.deepEqual(photoOffer(req(cookie(kai.id))), { offer: true });
});

test("not to someone with a photo, an account from before, an agent's bearer, or nobody", async () => {
  const mei = upsertUser("mei@formindustries.com", "Mei Tanaka");
  await setPhoto(req({ ...cookie(mei.id), "content-type": "image/png" }, PNG));
  assert.deepEqual(photoOffer(req(cookie(mei.id))), { offer: false });
  const old = upsertUser("old@formindustries.com", "Here Already");
  run("update users set created_at = ? where id = ?", Date.now() - 30 * 86_400_000, old.id);
  assert.deepEqual(photoOffer(req(cookie(old.id))), { offer: false });
  const wren = upsertUser("wren@formindustries.com", "Wren Ito");
  assert.throws(() => photoOffer(req({ authorization: `Bearer ${createSession(wren.id, 3_600_000, "agent")}` })), /person/);
  assert.throws(() => photoOffer(req({})), /sign in/);
  assert.deepEqual(photoOffer(req(cookie(wren.id))), { offer: true }, "an agent asking didn't use it up");
});

test("a photo is a picture by its own bytes; the same request twice is one file, and taking it off later stands", async () => {
  const ivo = upsertUser("ivo@formindustries.com", "Ivo Marsh");
  const as = { ...cookie(ivo.id), "content-type": "image/png" };
  const files = () => one<{ n: number }>("select count(*) as n from files where uploaded_by = ?", ivo.id)!.n;
  // the archive keeps one file for the same bytes, whoever sent them: these are pictures of their own
  const one_ = Buffer.concat([PNG, Buffer.from("ivo-1")]);
  const two = Buffer.concat([PNG, Buffer.from("ivo-2")]);
  await assert.rejects(setPhoto(req(as, Buffer.from("<svg onload=x>"))), /isn't what its name says/);
  await assert.rejects(setPhoto(req({ ...as, "content-type": "image/jpeg" }, PNG)), /PNG, JPEG, WebP or GIF/);
  assert.equal(files(), 0);
  const first = await setPhoto(req(as, one_, "photo_1"));
  const again = await setPhoto(req(as, two, "photo_1"));
  assert.equal(again.user.photo, first.user.photo);
  assert.equal(files(), 1);
  await setPhoto(req(as, two, "photo_2"));
  assert.equal(files(), 2);
  clearPhoto(req(as));
  assert.equal((await setPhoto(req(as, two, "photo_2"))).user.photo, undefined);
  await assert.rejects(setPhoto(req(as, PNG, "no spaces here")), /short id/);
});

test("the timeline's size is each person's own, and only one of two words; the profile's marks can't be set as preferences", () => {
  const una = upsertUser("una@formindustries.com", "Una Reyes");
  assert.equal(prefsOf(una.id)["timeline.size"], "lanes");
  assert.equal(setPref(una.id, "timeline.size", "tall")["timeline.size"], "tall");
  assert.throws(() => setPref(una.id, "timeline.size", "huge"));
  assert.equal(prefsOf(una.id)["timeline.size"], "tall");
  assert.throws(() => setPref(una.id, "profile.photo-offered" as never, "x"));
});
