// Optional server-side Kokoro (Apache-2.0). Only the installer has network access to the model.
import { env, pipeline, RawAudio } from "@huggingface/transformers";
import { KokoroTTS } from "kokoro-js";
import { resolve } from "node:path";

env.allowRemoteModels = false;
env.useFSCache = false;
env.localModelPath = resolve(import.meta.dirname, "../../.tools");
let engine;
let listener;

export async function transcribe(audio) {
  listener ??= pipeline("automatic-speech-recognition", "meeting-speech", { dtype: "q8", device: "cpu" });
  const recognize = await listener;
  const result = await recognize(audio, { max_new_tokens: 128, return_timestamps: false });
  return result.text.trim();
}

export async function speak(text, voice) {
  engine ??= KokoroTTS.from_pretrained("meeting-voice", { dtype: "fp32", device: "cpu" });
  const tts = await engine;
  const parts = [];
  let length = 0;
  for (const part of text.match(/.{1,220}(?:[.!?]\s|\s|$)|.{1,220}/gu) ?? []) {
    const { audio } = await tts.generate(part.trim(), { voice, speed: 1.04 });
    parts.push(audio);
    length += audio.length;
  }
  const samples = new Float32Array(length);
  let offset = 0;
  for (const part of parts) {
    samples.set(part, offset);
    offset += part.length;
  }
  return Buffer.from(new RawAudio(samples, 24000).toWav());
}
