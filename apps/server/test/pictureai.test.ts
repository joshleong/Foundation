/**
 * Pictures asked of Google's image model (pictureai.ts), against a stand-in on loopback: nothing leaves the test and
 * nothing is paid.
 *
 * - It is a person's own press: an agent's bearer, the service token, a viewer and a grid they can't see are refused,
 *   and nothing reaches Google. Only this computer may ask (network.test.ts holds the door).
 * - One request_id is paid for once, sent twice at the same moment or again later.
 * - The key goes as a header and nowhere else; Google is asked to keep nothing.
 * - A mask goes only with its own picture; what comes back is kept as a file of the grid, only if it is a picture.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { Readable } from "node:stream";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import type { PictureAnswer } from "@foundation/protocol";
// @ts-expect-error a script, plain JavaScript
import { googleStandin, pngOf } from "./google-standin.mjs";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-pictures-"));
process.env.FOUNDATION_SERVICE_TOKEN = "s".repeat(40);
const KEY = `AIza${"k".repeat(35)}`;
const google = googleStandin() as { server: import("node:http").Server; seen: Array<{ url: string; key: string; revision: string; body: Record<string, any> }> };

const { Router } = await import("../src/http.ts");
const { pictureAiRoutes, readAsk, bodyOf, outputsOf } = await import("../src/pictureai.ts");
const { upsertUser, createSession } = await import("../src/auth.ts");
const { setBoardRole } = await import("../src/roles.ts");
const { setBoardAudience } = await import("../src/members.ts");
const { store } = await import("../src/agentkinds.ts");
const { all, db, one } = await import("../src/db.ts");
const { closeBoards, createBoardRow } = await import("../src/boards.ts");
const P = await import("@foundation/protocol");

const ada = upsertUser("ada@example.test", "Ada");
const vic = upsertUser("vic@example.test", "Vic");
const boss = { ...upsertUser("boss@example.test", "Boss"), role: "admin" as const };
db.prepare("update users set role = 'admin' where id = ?").run(boss.id);
setBoardRole(boss, "company", vic.id, "viewer");
const routes = new Router();
pictureAiRoutes(routes);

before(async () => {
  await new Promise<void>((ok) => google.server.listen(0, "127.0.0.1", ok));
  process.env.FOUNDATION_VENDOR_BASE_GEMINI = `http://127.0.0.1:${(google.server.address() as AddressInfo).port}/v1beta`;
});
after(() => {
  google.server.close();
  closeBoards();
});

const cookie = (id: string) => ({ cookie: `foundation_session=${createSession(id)}` });
const call = (method: "GET" | "POST", headers: Record<string, string>, body?: object, board = "company") => {
  const url = `/api/boards/${board}/pictures/ai`;
  const { handler, params } = routes.match(method, url)!;
  const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), { headers: { host: "127.0.0.1:4410", ...headers }, method, url, params, query: new URLSearchParams(), socket: { remoteAddress: "127.0.0.1" } });
  return Promise.resolve().then(() => handler(req as never, {} as never)) as Promise<any>;
};
const made = new Map<string, string>();
const png = (w: number, h: number) => {
  const key = `${w}x${h}`;
  if (!made.has(key)) made.set(key, (pngOf(w, h, () => INK) as Buffer).toString("base64"));
  return made.get(key)!;
};
const INK = [80, 120, 200, 255];
const PICTURE = png(1024, 1024);

let n = 0;
const fresh = () => `ask-test-${n++}`;

test("without a key nothing is asked, and the panel is told why", async () => {
  assert.deepEqual(await call("GET", cookie(ada.id)), { ready: false, why: "key", model: "gemini-nano-banana-3" });
  await assert.rejects(() => call("POST", cookie(ada.id), { do: "edit", ask: "evening", image: PICTURE, request_id: fresh() }), /needs a Google key/);
  assert.equal(google.seen.length, 0);
  store(boss, "gemini_key", KEY, { secret: true });
  assert.equal((await call("GET", cookie(ada.id))).ready, true);
  assert.equal((await call("GET", cookie(vic.id))).why, "viewer");
});

test("only a person who can write the grid asks: an agent, the service token, a viewer and an outsider are refused, and nothing is sent", async () => {
  const ask = () => ({ do: "edit", ask: "evening", image: PICTURE, request_id: fresh() });
  await assert.rejects(() => call("POST", { authorization: `Bearer ${createSession(ada.id, 3600_000, "agent")}` }, ask()), /needs a person/);
  await assert.rejects(() => call("POST", { authorization: `Bearer ${"s".repeat(40)}` }, ask()), /needs a person/);
  await assert.rejects(() => call("POST", cookie(vic.id), ask()), /View only/);
  await assert.rejects(() => call("POST", {}, ask()), /sign in/);
  const hidden = createBoardRow("Private grid");
  setBoardAudience(hidden, boss.id, false);
  await assert.rejects(() => call("POST", cookie(ada.id), ask(), hidden), /no such board/);
  assert.equal(google.seen.length, 0);
});

test("one request is paid for once: sent twice at once, and again later", async () => {
  const id = fresh();
  const ask = { do: "edit", ask: "make it evening", size: "1K", image: PICTURE, request_id: id };
  const who = cookie(ada.id);
  const [a, b] = (await Promise.all([call("POST", who, ask), call("POST", who, ask)])) as [PictureAnswer, PictureAnswer];
  const c = (await call("POST", who, ask)) as PictureAnswer;
  assert.equal(google.seen.length, 1);
  assert.deepEqual(a, b);
  assert.deepEqual(a, c);
  assert.equal(a.files.length, 1, "the picture given, not the one drawn while thinking");
  const row = one<{ board_id: string; mime: string; uploaded_by: string }>("select board_id, mime, uploaded_by from files where id = ?", a.files[0]!.id)!;
  assert.deepEqual({ ...row }, { board_id: "company", mime: "image/png", uploaded_by: ada.id });
  await assert.rejects(() => call("POST", who, { ...ask, request_id: undefined }), /request_id/);
});

test("the key is a header and nowhere else, Google is asked to keep nothing, and the audit has neither the words nor the picture", async () => {
  const s = google.seen[0]!;
  assert.equal(s.url, "/v1beta/interactions");
  assert.equal(s.key, KEY);
  assert.equal(s.body.store, false);
  assert.ok(!JSON.stringify([s.url, s.body]).includes(KEY));
  const rows = all<Record<string, unknown>>("select * from audit_log where action = 'picture.edit'");
  assert.equal(rows.filter((r) => r.result === "ok").length, 1);
  assert.equal(rows.find((r) => r.result === "ok")!.approved_by, ada.id);
  assert.ok(!JSON.stringify(rows).includes("evening") && !JSON.stringify(rows).includes(KEY));
});

test("a mask goes with its own picture, as the model reads one; another size, a JPEG's name or a stray mask is refused before it costs", async () => {
  const ok = readAsk({ do: "edit", ask: "a cup", image: PICTURE, mask: png(1024, 1024) });
  const body = bodyOf(ok) as { input: Array<Record<string, any>>; response_format: object };
  assert.deepEqual(body.input.map((p) => p.annotations?.[0]?.reference_type ?? p.type), ["base_image", "mask", "text"]);
  const before = google.seen.length;
  for (const bad of [
    { do: "edit", ask: "a cup", image: PICTURE, mask: png(512, 1024) },
    { do: "cut", things: ["a cup"], image: PICTURE, mask: PICTURE },
    { do: "edit", ask: "", image: PICTURE },
    { do: "edit", ask: "x", image: png(100, 100) },
    { do: "edit", ask: "x", image: Buffer.from("<svg/>").toString("base64") },
    { do: "edit", ask: "x", image: "not base64!" },
    { do: "edit", ask: "x", size: "8K", image: PICTURE },
    { do: "cut", things: [], image: PICTURE },
    { do: "burn", ask: "x", image: PICTURE },
  ]) await assert.rejects(() => call("POST", cookie(ada.id), { ...bad, request_id: fresh() }), (e: { status?: number }) => e.status === 400, JSON.stringify({ ...bad, image: "…", mask: "…" }));
  assert.equal(google.seen.length, before);
});

test("things are taken out in the order they were named, a split comes as its layers, and what is found is read as untrusted", async () => {
  const who = cookie(ada.id);
  const cut = (await call("POST", who, { do: "cut", things: ["the mark", "the name"], image: PICTURE, request_id: fresh() })) as PictureAnswer;
  assert.equal(cut.files.length, 2);
  const sent = google.seen.at(-1)!.body;
  assert.equal(sent.response_format.background, "transparent");
  assert.match(sent.input[1].text, /1\. the mark; 2\. the name/);
  const layers = (await call("POST", who, { do: "layers", ratio: "1:1", image: PICTURE, request_id: fresh() })) as PictureAnswer;
  assert.equal(layers.files.length, 3);
  assert.equal(google.seen.at(-1)!.body.response_format.background, undefined, "the background layer is not asked to be see-through");
  const found = (await call("POST", who, { do: "find", image: PICTURE, request_id: fresh() })) as PictureAnswer;
  assert.deepEqual(found.things.map((t) => [t.name, !!t.outline]), [["blue mark", true], ["company name", false]], "an outline that isn't where its box is isn't believed, and a broken one is not there");
  await call("POST", who, { do: "enlarge", size: "4K", image: PICTURE, request_id: fresh() });
  const up = google.seen.at(-1)!.body;
  assert.deepEqual([up.generation_config, up.input.length, up.response_format.aspect_ratio], [{ image_config: { task: "upscale" } }, 1, undefined], "only the picture: the model takes no words with it");
});

test("a refusal is said in words, is not kept as an answer, and can be asked again", async () => {
  const who = cookie(ada.id);
  const id = fresh();
  await assert.rejects(() => call("POST", who, { do: "make", ask: "refuse this", request_id: id }), /I can't make that picture/);
  await assert.rejects(() => call("POST", who, { do: "make", ask: "too many", request_id: fresh() }), (e: { status?: number }) => e.status === 429);
  assert.equal(one("select 1 from picture_asks where request_id = ?", id), undefined);
  assert.equal(outputsOf({ steps: "x" }).pictures.length, 0);
  assert.equal(outputsOf(null).said, "");
});

test("a picture of any shape is set in one the model takes, inside its limits, and lies where it was", () => {
  for (const [w, h] of [[1, 1], [640, 400], [4000, 3000], [3000, 4000], [200, 1400], [1400, 200], [9000, 900], [16, 9]] as const) {
    const f = P.pictureFrame(w, h);
    assert.ok(f.w * f.h <= P.PICTURE_AREA_MAX && Math.min(f.w, f.h) >= P.PICTURE_SIDE_MIN, `${w}x${h}: ${f.w}x${f.h}`);
    assert.ok(f.at.x >= 0 && f.at.y >= 0 && f.at.x + f.at.w <= f.w && f.at.y + f.at.h <= f.h);
    assert.ok(Math.abs(f.at.w / f.at.h / (w / h) - 1) < 0.02, `${w}x${h} keeps its shape`);
    assert.ok(Math.abs(f.w / f.h / P.PICTURE_RATIOS[f.ratio] - 1) < 0.01);
  }
  assert.equal(P.pictureCost("find", "2K"), null);
  assert.equal(P.pictureCost("layers", "1K"), P.PICTURE_PRICE["1K"] * 6);
});
