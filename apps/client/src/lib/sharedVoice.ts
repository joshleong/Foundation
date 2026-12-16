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

function probe() {
  if (probing) return probing;
  if (kokoro && Date.now() - lastProbe < 30_000) return;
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

export async function localWhisperAvailable() {
  await probe();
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

/** Cancel pending synthesis or current playback synchronously when the listener stops or leaves. */
export function playSharedVoice(name: string, text: string, ended: () => void, rate = 1) {
  text = spokenRows(text);
  const controller = new AbortController();
  const { signal } = controller;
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

  const play = async () => {
    if (signal.aborted) return;
    if (!kokoro && (!preference || preference === "kokoro")) await probe();
    if (signal.aborted || choice() === "text") return done();
    if (choice() === "kokoro") {
      try {
        const response = await companion({ name, text: text.slice(0, 600) }, AbortSignal.any([signal, AbortSignal.timeout(45_000)]));
        if (!response.ok || response.headers.get("Content-Type") !== "audio/wav") throw new Error("Voice unavailable");
        const wav = await response.blob();
        if (signal.aborted) return;
        const audio = new Audio();
        const url = URL.createObjectURL(wav);
        const off = onSpeaker(() => applySpeaker(audio));
        release = () => {
          off();
          audio.onended = audio.onerror = null;
          audio.pause();
          audio.removeAttribute("src");
          URL.revokeObjectURL(url);
        };
        audio.onended = audio.onerror = done;
        applySpeaker(audio);
        audio.src = url;
        audio.playbackRate = rate;
        await audio.play();
        return;
      } catch {
        if (signal.aborted) return;
        release?.();
        release = undefined;
        kokoro = false;
        changed();
        return done();
      }
    }
    const voices = localVoices();
    if (!voices.length || preference !== "system") return done();
    const line = new SpeechSynthesisUtterance(text);
    line.rate = rate;
    line.voice = voices[(name === "Sage" ? 0 : name === "Piper" ? 1 : 2) % voices.length];
    line.onend = line.onerror = () => { release = undefined; done(); };
    release = () => window.speechSynthesis.cancel();
    window.speechSynthesis.speak(line);
  };
  void Promise.resolve().then(play).catch(done);
  return stop;
}
