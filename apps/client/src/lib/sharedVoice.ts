import { useEffect, useState } from "react";
import { spokenRows } from "./spokenRows";
import { applySpeaker, onSpeaker } from "./media";

/** Voice selection lasts only in this client. Never send a room's text to a cloud voice. */
export type SharedVoice = "kokoro" | "system" | "text";
let preference: SharedVoice | undefined;
let kokoro = false;
let whisper = false;
let probing: Promise<void> | undefined;
let lastProbe = 0;
const listeners = new Set<() => void>();
const changed = () => { for (const notify of listeners) notify(); };

function localVoices() {
  if (typeof window === "undefined") return [];
  return (window.speechSynthesis?.getVoices() ?? []).filter((v) =>
    v.localService && /^en\b/i.test(v.lang) && !/online|cloud|network/i.test(v.name)
    && /natural|enhanced|premium|neural/i.test(v.name));
}

function choice(): SharedVoice {
  if (preference === "system" && localVoices().length) return "system";
  return preference !== "text" && kokoro ? "kokoro" : "text";
}

export function selectSharedVoice(voice: SharedVoice | undefined) {
  preference = voice;
  changed();
}

function companion(body: object, signal: AbortSignal) {
  const pcm = body instanceof ArrayBuffer;
  return fetch("http://127.0.0.1:31441" + (pcm ? "/speech" : "/voice"), {
    method: "POST", headers: { "Content-Type": pcm ? "audio/pcm" : "application/json" }, body: pcm ? body : JSON.stringify(body),
    signal, credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
  });
}

function probe(force = false) {
  if (probing) return probing;
  if (!force && kokoro && Date.now() - lastProbe < 30_000) return;
  if (typeof location === "undefined" || !["http://localhost:31440", "http://localhost:26741"].includes(location.origin)) return;
  probing = companion({ probe: true }, AbortSignal.timeout(8_000))
    .then(async (r) => {
      const response = r.ok ? await r.json() : {};
      kokoro = response.kokoro === true;
      whisper = response.whisper === true;
      lastProbe = Date.now();
    })
    .catch(() => { kokoro = whisper = false; })
    .finally(() => { probing = undefined; changed(); });
  changed();
  return probing;
}

export function watchWhisper(update: (available: boolean) => void) {
  const refresh = () => update(whisper);
  listeners.add(refresh);
  return () => { listeners.delete(refresh); };
}

export async function localWhisperAvailable(force = false) {
  await probe(force);
  return whisper;
}

export function transcribeLocal(pcm: ArrayBuffer, signal: AbortSignal) {
  if (!whisper) throw new Error("Local Whisper unavailable");
  return companion(pcm, AbortSignal.any([signal, AbortSignal.timeout(30_000)]));
}

export function useSharedVoice(active: boolean) {
  const [, update] = useState(0);
  // Autoplay mounts before this effect. Chromium can also publish its first voice list asynchronously.
  const [waitingForList, setWaitingForList] = useState(active);
  useEffect(() => {
    if (!active) return;
    const synth = window.speechSynthesis;
    const refresh = () => {
      if (synth?.getVoices().length) setWaitingForList(false);
      update((i) => i + 1);
    };
    listeners.add(refresh);
    synth?.addEventListener("voiceschanged", refresh);
    void probe();
    const empty = !!synth && !synth.getVoices().length;
    setWaitingForList(empty);
    // A device with no installed voices may never fire voiceschanged.
    const timer = empty ? setTimeout(() => setWaitingForList(false), 350) : undefined;
    return () => {
      clearTimeout(timer);
      listeners.delete(refresh);
      synth?.removeEventListener("voiceschanged", refresh);
    };
  }, [active]);
  return { current: active ? choice() : "text" as SharedVoice, checking: Boolean(probing), select: selectSharedVoice,
    pending: active && preference !== "text" && (waitingForList || Boolean(probing)),
    kokoro, system: active && localVoices().length > 0 };
}

/** The local companion exports 24 kHz mono float WAV. Keep only a small loudness envelope,
 * read on the audio clock so the avatar follows pauses without opening a second audio graph. */
function kokoroLevel(wav: ArrayBuffer, audio: HTMLAudioElement) {
  const header = new DataView(wav);
  if (wav.byteLength <= 44 || wav.byteLength % 4 || header.getUint16(20, true) !== 3 ||
      header.getUint16(22, true) !== 1 || header.getUint32(24, true) !== 24000 ||
      header.getUint16(34, true) !== 32 || header.getUint32(36) !== 0x64617461) return;
  const samples = new Float32Array(wav, 44);
  const hz = 25, window = 24000 / hz;
  const levels = new Float32Array(Math.ceil(samples.length / window));
  for (let i = 0; i < levels.length; ++i) {
    let energy = 0;
    const end = Math.min((i + 1) * window, samples.length);
    for (let j = i * window; j < end; ++j) energy += samples[j] * samples[j];
    levels[i] = Math.min(1, Math.sqrt(energy / window) * 8);
  }
  return () => levels[Math.floor(audio.currentTime * hz)] ?? 0;
}

/** A reply in the pieces it is spoken in: its sentences. */
export function sentences(text: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (const m of text.matchAll(/[.!?]["”')]*(?=\s|$)/g)) {
    if (/\b(?:e\.g|i\.e|etc|vs|mr|ms|dr|no|\d)$/i.test(text.slice(from, m.index))) continue;
    out.push(text.slice(from, m.index + m[0].length).trim());
    from = m.index + m[0].length;
  }
  const rest = text.slice(from).trim();
  if (rest) out.push(rest);
  return out;
}

export interface Speaking {
  /** say this after what is being said */
  say(text: string): void;
  /** nothing more is coming: `ended` is called once all of it has been said */
  finish(): void;
  /** cancel pending synthesis and current playback, at once */
  stop(): void;
}

/** One agent's turn, spoken a sentence at a time (2026-12-26, Josh: "the response from the agent inside the huddle is
 * pretty slow"): the first is heard while the next is made, and more can be added while it talks. */
export function openSharedVoice(name: string, ended: () => void, rate = 1, started?: (level?: () => number) => void): Speaking {
  const controller = new AbortController();
  const { signal } = controller;
  const queue: Array<{ text: string; wav?: Promise<ArrayBuffer> }> = [];
  let last = false;
  let busy = false;
  let release: (() => void) | undefined;
  const stop = () => {
    controller.abort();
    release?.();
    release = undefined;
  };
  const done = () => {
    if (signal.aborted) return;
    stop();
    ended();
  };
  const said = () => {
    release?.();
    release = undefined;
    busy = false;
    next();
  };

  const make = async (text: string) => {
    const response = await companion({ name, text: text.slice(0, 600) }, AbortSignal.any([signal, AbortSignal.timeout(45_000)]));
    if (!response.ok || response.headers.get("Content-Type") !== "audio/wav") throw new Error("Voice unavailable");
    return response.arrayBuffer();
  };
  /** the sentence after this one is made while this one is heard */
  const ahead = () => {
    const after = queue[0];
    if (!after || after.wav || signal.aborted || choice() !== "kokoro") return;
    after.wav = make(after.text);
    after.wav.catch(() => {}); // met when its turn comes
  };

  const play = async (line: (typeof queue)[number]) => {
    if (signal.aborted) return;
    if (!kokoro && (!preference || preference === "kokoro")) await probe();
    if (signal.aborted || choice() === "text") return done();
    if (choice() === "kokoro") {
      try {
        const wav = await (line.wav ?? make(line.text));
        if (signal.aborted) return;
        const audio = new Audio();
        const level = started && kokoroLevel(wav, audio);
        const url = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
        const off = onSpeaker(() => applySpeaker(audio));
        release = () => {
          off();
          audio.onended = audio.onerror = null;
          audio.pause();
          audio.removeAttribute("src");
          URL.revokeObjectURL(url);
        };
        audio.onended = audio.onerror = said;
        applySpeaker(audio);
        audio.src = url;
        audio.playbackRate = rate;
        await audio.play();
        if (signal.aborted) return;
        started?.(level);
        ahead();
        return;
      } catch {
        if (signal.aborted) return;
        kokoro = false;
        changed();
        return done();
      }
    }
    const voices = localVoices();
    if (!voices.length || preference !== "system") return done();
    const words = new SpeechSynthesisUtterance(line.text);
    words.rate = rate;
    words.onstart = () => { if (!signal.aborted) started?.(); };
    words.voice = voices[(name === "Sage" ? 0 : name === "Piper" ? 1 : 2) % voices.length];
    words.onend = words.onerror = () => { release = undefined; if (!signal.aborted) said(); };
    release = () => window.speechSynthesis.cancel();
    window.speechSynthesis.speak(words);
  };
  const next = () => {
    if (busy || signal.aborted) return;
    const line = queue.shift();
    if (!line) return void (last && done());
    busy = true;
    void Promise.resolve().then(() => play(line)).catch(done);
  };
  return {
    say(text) {
      if (last || signal.aborted) return;
      for (const line of sentences(spokenRows(text))) queue.push({ text: line });
      if (release) ahead();
      next();
    },
    finish() {
      last = true;
      next();
    },
    stop,
  };
}

/** Cancel pending synthesis or current playback synchronously when the listener stops or leaves. */
export function playSharedVoice(name: string, text: string, ended: () => void, rate = 1, started?: (level?: () => number) => void) {
  const voice = openSharedVoice(name, ended, rate, started);
  voice.say(text);
  // (an empty line has nothing to wait for, and still ends after this returns)
  void Promise.resolve().then(voice.finish);
  return voice.stop;
}
