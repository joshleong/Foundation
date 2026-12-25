/**
 * The clipboard's phrases, written down (`POST /api/speech`): only for a person signed in as themself, only as sound,
 * one phrase at a time each, and nothing of it is kept. Whisper is stood in for: no microphone, no model.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";

const root = mkdtempSync(join(tmpdir(), "foundation-clipboard-speech-"));
process.env.FOUNDATION_ROOT = root;
process.env.FOUNDATION_DATA_DIR = join(root, "data");
process.env.FOUNDATION_WHISPER = "1";
process.env.FOUNDATION_SERVICE_TOKEN = "s".repeat(40);
for (const [path, text] of [
  ["scripts/meeting-voice/node_modules/kokoro-js/package.json", "{}"],
  [".tools/meeting-speech/onnx/encoder_model_quantized.onnx", ""],
  [".tools/meeting-speech/onnx/decoder_model_merged_quantized.onnx", ""],
  ["scripts/meeting-voice/kokoro.mjs", "export async function transcribe(samples) { await new Promise((r) => setTimeout(r, 60)); return 'heard zebra ' + samples.length; }"],
]) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

const { Router } = await import("../src/http.ts");
const { huddleRoutes } = await import("../src/huddles.ts");
const { upsertUser, createSession } = await import("../src/auth.ts");
const { setBoardRole } = await import("../src/roles.ts");
const { db } = await import("../src/db.ts");
const { closeBoards } = await import("../src/boards.ts");
after(() => closeBoards());

const routes = new Router();
huddleRoutes(routes);
const say = async (headers: Record<string, string>, bytes = 6400, type = "audio/pcm") => {
  const req = Object.assign(Readable.from([Buffer.alloc(bytes, 7)]), { method: "POST", url: "/api/speech", headers: { "content-type": type, ...headers }, params: {}, query: new URLSearchParams() });
  return routes.match("POST", "/api/speech")!.handler(req as never, {} as never);
};
const cookie = (id: string) => ({ cookie: `foundation_session=${createSession(id)}` });
const ada = upsertUser("ada@example.test", "Ada");
const vic = upsertUser("vic@example.test", "Vic");

test("a phrase is written down for a person's own session: an agent, the service token and a stranger are refused", async () => {
  await assert.rejects(() => say({}), /sign in/i);
  await assert.rejects(() => say({ authorization: `Bearer ${createSession(ada.id, 3600_000, "agent")}` }), /person/);
  await assert.rejects(() => say({ authorization: `Bearer ${"s".repeat(40)}` }), /person/);
  assert.deepEqual(await say(cookie(ada.id)), { text: "heard zebra 3200" });
  // it is their own clipboard: being a viewer of some grid has nothing to do with it
  db.prepare("update users set role = 'admin' where id = ?").run(ada.id);
  setBoardRole({ ...ada, role: "admin" }, "company", vic.id, "viewer");
  assert.deepEqual(await say(cookie(vic.id)), { text: "heard zebra 3200" });
});

test("only a phrase of sound is taken, no longer than twelve seconds, one at a time from each person", async () => {
  await assert.rejects(() => say(cookie(ada.id), 6400, "application/json"), (e: { status?: number }) => e.status === 415);
  await assert.rejects(() => say(cookie(ada.id), 100), (e: { status?: number }) => e.status === 400);
  await assert.rejects(() => say(cookie(ada.id), 384_002), (e: { status?: number }) => e.status === 413);
  const [one, two, other] = await Promise.allSettled([say(cookie(ada.id)), say(cookie(ada.id)), say(cookie(vic.id))]);
  assert.equal(one.status, "fulfilled");
  assert.equal((two as PromiseRejectedResult).reason?.status, 429);
  assert.equal(other.status, "fulfilled");
});

test("nothing that was said is kept on the server", async () => {
  await say(cookie(ada.id));
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
  for (const f of files(join(root, "data"))) assert.ok(!readFileSync(f).includes("heard zebra"), f);
});
