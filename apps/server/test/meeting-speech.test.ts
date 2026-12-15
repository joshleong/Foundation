import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

const root = mkdtempSync(join(tmpdir(), "foundation-meeting-speech-"));
process.env.FOUNDATION_ROOT = root;
process.env.FOUNDATION_DATA_DIR = join(root, "data");
process.env.FOUNDATION_WHISPER = "1";
// Stub only the offline recognizer. No microphone or model download.
for (const [path, text] of [
  ["scripts/meeting-voice/node_modules/kokoro-js/package.json", "{}"],
  [".tools/meeting-speech/onnx/encoder_model_quantized.onnx", ""],
  [".tools/meeting-speech/onnx/decoder_model_merged_quantized.onnx", ""],
  ["scripts/meeting-voice/kokoro.mjs", "export function transcribe(samples) { return samples[0] ? 'I saw [BLANK_AUDIO] in the transcript.' : ' [BLANK_AUDIO] '; }"],
]) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

const { recognizeSpeech } = await import("../src/meetingVoice.ts");
test("Whisper silence yields no transcript line, while a spoken reference to its marker survives", async () => {
  const pcm = Buffer.alloc(6400);
  assert.deepEqual(await recognizeSpeech("speaker", pcm), { text: "" });
  pcm.writeInt16LE(1800);
  assert.deepEqual(await recognizeSpeech("speaker", pcm), { text: "I saw [BLANK_AUDIO] in the transcript." });
});
