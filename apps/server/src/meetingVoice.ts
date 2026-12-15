import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { MeetingVoice } from "@foundation/protocol";
import { config } from "./config.ts";
import { db, one, run } from "./db.ts";
import { HttpError } from "./http.ts";

const moduleFile = resolve(config.root, "scripts/meeting-voice/kokoro.mjs");
const modelFile = resolve(config.root, ".tools/meeting-voice/onnx/model.onnx");
const installed = () => existsSync(moduleFile) && existsSync(resolve(config.root, "scripts/meeting-voice/node_modules/kokoro-js/package.json"));
export function voiceOptions() {
  return {
    kokoro: installed() && existsSync(modelFile) && process.env.FOUNDATION_KOKORO !== "0",
    whisper: installed() && process.env.FOUNDATION_WHISPER !== "0" && ["encoder_model", "decoder_model_merged"].every((name) =>
      existsSync(resolve(config.root, ".tools/meeting-speech/onnx", name + "_quantized.onnx"))),
    elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY && /^[a-zA-Z0-9_-]{1,80}$/.test(process.env.ELEVENLABS_VOICE_ID ?? "")),
  };
}

// The user selects the host's English model in the lobby. Never retain mic chunks.
const listening = new Set<string>();
export async function recognizeSpeech(person: string, pcm: Buffer) {
  if (!voiceOptions().whisper) throw new HttpError(503, "Whisper is unavailable.");
  if (pcm.length % 2 || pcm.length < 6400 || pcm.length > 384000) throw new HttpError(400, "Expected 16 kHz mono PCM.");
  if (listening.has(person) || listening.size >= 4) throw new HttpError(429, "Transcription is busy.");
  listening.add(person);
  try {
    const samples = new Float32Array(pcm.length / 2);
    for (let i = 0; i < samples.length; i++) samples[i] = pcm.readInt16LE(i * 2) / 32768;
    const url = pathToFileURL(moduleFile).href;
    const model = await import(url) as { transcribe: (audio: Float32Array) => Promise<string> };
    // Whisper sometimes emits this marker for silence. The client skips an empty phrase.
    const text = (await model.transcribe(samples)).trim();
    return { text: text === "[BLANK_AUDIO]" ? "" : text.slice(0, 2000) };
  } catch {
    throw new HttpError(503, "Could not transcribe this phrase.");
  } finally {
    listening.delete(person);
  }
}

export function voiceForInvite(voice: unknown, confirm: unknown): MeetingVoice | undefined {
  if (voice === undefined || voice === "text") return voice;
  if (voice === "kokoro" && voiceOptions().kokoro) return voice;
  if (voice === "elevenlabs" && voiceOptions().elevenlabs && confirm === true) return voice;
  throw new HttpError(400, "Choose an available voice and confirm any paid use.");
}

type Sound = { mime: string; bytes: Uint8Array };
db.exec("create table if not exists meeting_audio (line text primary key references huddle_lines(id), mime text not null, bytes blob not null)");
const transient = new Map<string, Sound>();
export function keepVoice(id: string, clip: Sound, recorded: boolean) {
  if (recorded) run("insert into meeting_audio (line, mime, bytes) values (?,?,?)", id, clip.mime, clip.bytes);
  else {
    if (transient.size >= 16) transient.delete(transient.keys().next().value!);
    transient.set(id, clip);
    setTimeout(() => transient.delete(id), 60_000).unref();
  }
}

export function readVoice(id: string) {
  return transient.get(id) ?? one<Sound>("select mime,bytes from meeting_audio where line=?", id);
}

let working = 0;
export async function generateVoice(provider: "kokoro" | "elevenlabs", speaker: string, text: string, signal: AbortSignal): Promise<Sound> {
  if (!voiceOptions()[provider] || working >= 3 || signal.aborted) throw new Error("Voice unavailable");
  working++;
  try {
    if (provider === "kokoro") {
      const url = pathToFileURL(moduleFile).href;
      const model = await import(url) as { speak: (text: string, voice: string) => Promise<Buffer> };
      const voice = speaker === "Sage" ? "bm_george" : speaker === "Piper" ? "af_heart" : "af_bella";
      const bytes = await model.speak(text, voice);
      return { mime: "audio/wav", bytes };
    }
    const res = await fetch("https://api.elevenlabs.io/v1/text-to-speech/" + process.env.ELEVENLABS_VOICE_ID + "?output_format=mp3_44100_128", {
      method: "POST", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY!, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({ text, model_id: "eleven_multilingual_v2" }),
    });
    if (!res.ok || !res.headers.get("content-type")?.startsWith("audio/mpeg")) throw new Error("Synthesis unavailable");
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.length || bytes.length > 5_000_000) throw new Error("Invalid speech audio");
    return { mime: "audio/mpeg", bytes };
  } finally {
    working--;
  }
}
