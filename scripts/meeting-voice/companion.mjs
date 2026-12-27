// Opt in for this computer with node scripts/meeting-voice/companion.mjs.
// Only installed Kokoro and Whisper models. No downloads, saved text or audio.
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import os from "node:os";
import { resolve } from "node:path";
import { speak, transcribe } from "./kokoro.mjs";

const port = 31441;
const origins = new Set(["http://localhost:31440", "http://localhost:26741"]);
const model = resolve(import.meta.dirname, "../../.tools/meeting-voice/onnx/model.onnx");
if (!existsSync(model)) throw new Error("Install Foundation’s meeting voices with npm run voice:install first.");
const whisper = ["encoder_model_quantized.onnx", "decoder_model_merged_quantized.onnx"]
  .every(file => existsSync(resolve(import.meta.dirname, "../../.tools/meeting-speech/onnx", file)));

let queue = Promise.resolve();
let count = 0;
// an invitation reads both models in, so neither the first question nor the first answer waits for one
let warmed;
const warm = () => warmed ??= (queue = queue.then(async () => {
  try {
    if (whisper) await transcribe(new Float32Array(16000));
    await speak("Hello.", "af_bella");
  } catch { warmed = undefined; }
}));
const server = createServer({ requestTimeout: 5_000, headersTimeout: 5_000 }, async (req, res) => {
  const reply = (status) => { res.writeHead(status); res.end(); };
  const origin = req.headers.origin;
  const speech = req.url === "/speech";
  if (req.headers.host !== "127.0.0.1:" + port || !origins.has(origin) || (!speech && req.url !== "/voice")) return reply(403);
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Origin");
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "POST");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return reply(204);
  }
  if (req.method !== "POST") return reply(405);
  if (req.headers["content-type"] !== (speech ? "audio/pcm" : "application/json")) return reply(415);
  const max = speech ? 384000 : 4096;
  if (Number(req.headers["content-length"]) > max) return reply(413);
  let body;
  try {
    const parts = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > max) return reply(413);
      parts.push(chunk);
    }
    const data = Buffer.concat(parts);
    body = speech ? data : JSON.parse(data.toString("utf8"));
  } catch { return reply(400); }
  if (body?.probe === true) {
    if (body.warm === true) void warm();
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ kokoro: true, whisper }));
  }
  if (speech) {
    if (!whisper) return reply(503);
    if (body.length < 6400 || body.length % 2) return reply(400);
  } else if (typeof body?.text !== "string" || !body.text.trim() || body.text.length > 600) return reply(400);
  if (count >= 3) return reply(429);
  const voice = body.name === "Sage" ? "bm_george" : body.name === "Piper" ? "af_heart" : "af_bella";
  count++;
  queue = queue.then(async () => {
    try {
      if (res.destroyed) return;
      if (speech) {
        const pcm = new Float32Array(body.length / 2);
        for (let i = 0; i < pcm.length; i++) pcm[i] = body.readInt16LE(i * 2) / 32768;
        const text = await transcribe(pcm);
        if (res.destroyed) return;
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ text: text === "[BLANK_AUDIO]" ? "" : text.slice(0, 2000) }));
      }
      const wav = await speak(body.text.replace(/\s+/gu, " ").trim(), voice);
      if (res.destroyed) return;
      res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": wav.length });
      res.end(wav);
    } catch { if (!res.destroyed) reply(503); }
    finally { count--; }
  });
});
server.maxConnections = 12;
// someone is waiting on the line: a busy computer's other work gives way to a spoken reply
try { os.setPriority(os.constants.priority.PRIORITY_ABOVE_NORMAL); } catch { /* as it was */ }
if (process.argv.includes("--desktop")) process.stdin.once("end", () => process.exit(0)).resume();
server.listen(port, "127.0.0.1", () => console.log("Foundation Kokoro is ready on this computer."));
