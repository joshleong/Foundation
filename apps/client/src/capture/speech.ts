/**
 * What was said, written down: a meeting's or a recording's sound to lines of text.
 *
 * Whisper does it, on this computer (the companion) or on Foundation's own server: nothing is
 * paid and no other company hears it. Where neither has it, a person may choose the browser's own
 * recogniser, which sends the microphone to the browser's maker; it is never chosen for them, and
 * it cannot hear the computer's sound. With none of them the sound is still kept, and can be
 * written down later.
 *
 * The voices go through one queue, a phrase at a time: the server takes one phrase from a person at
 * once. A phrase that fails is tried again, then counted as missed, and never stops a recording.
 */
import { api, fetchFile } from "../lib/api";
import { localWhisperAvailable, transcribeLocal } from "../lib/sharedVoice";
import worklet from "../lib/meeting-pcm.js?url";
import { FLOWFORM } from "../backend/line";
import { phraseQueue, type Heard } from "./phrases";

export type Engine = "companion" | "server" | "browser";

export const ENGINE_NAME: Record<Engine, string> = {
  companion: "on this computer",
  server: "by Foundation's own server",
  browser: "by this browser",
};
export const ENGINE_NOTE: Record<Engine, string> = {
  companion: "Whisper runs here. The sound stays on this computer.",
  server: "Whisper runs on your Foundation server. It keeps no sound.",
  browser: "Sends your microphone to the browser's maker. It can't hear the others on a call.",
};

type Recogniser = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  abort(): void;
};
function recogniser(): (new () => Recogniser) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recogniser; webkitSpeechRecognition?: new () => Recogniser };
  // the desktop shell's webview has the name and no service behind it
  if ("__TAURI_INTERNALS__" in window) return null;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** what can write speech down here, best first */
export async function findEngines(): Promise<Engine[]> {
  if (FLOWFORM) return [];
  const [here, there] = await Promise.all([
    localWhisperAvailable().catch(() => false),
    api<{ whisper?: boolean }>("/api/meeting-voice").then((v) => v.whisper === true, () => false),
  ]);
  return [...(here ? ["companion" as const] : []), ...(there ? ["server" as const] : []), ...(recogniser() ? ["browser" as const] : [])];
}

/** one phrase, 16 kHz mono PCM, to words; "" for a phrase with nothing in it */
async function hear(engine: "companion" | "server", pcm: ArrayBuffer, signal: AbortSignal): Promise<string> {
  const res = engine === "companion" ? await transcribeLocal(pcm, signal) : await fetchFile("/api/speech", { method: "POST", headers: { "Content-Type": "audio/pcm" }, body: pcm, signal });
  if (!res.ok) throw Object.assign(new Error("not transcribed"), { status: res.status });
  const { text } = (await res.json()) as { text?: unknown };
  return typeof text === "string" ? text.trim() : "";
}

export interface Listener {
  pause(on: boolean): void;
  /** the last words are taken in; resolves once every phrase is written down */
  finish(): Promise<void>;
  /** nothing more is wanted */
  drop(): void;
  waiting(): number;
}

type Timed = { at: number; pcm: ArrayBuffer };

/** follow the voices of a recording as they speak */
export function listenTo(engine: Engine, voices: { me: MediaStream | null; others: MediaStream | null }, on: Heard & { onFailed: (text: string) => void }): Listener {
  if (engine === "browser") return listenWithBrowser(on);
  const queue = phraseQueue((pcm, signal) => hear(engine, pcm, signal), on);
  const ctx = new AudioContext({ sampleRate: 16000 });
  const nodes: AudioWorkletNode[] = [];
  let over = false;
  const ready = (async () => {
    await ctx.audioWorklet.addModule(worklet);
    if (over) return;
    for (const who of ["me", "others"] as const) {
      const stream = voices[who];
      if (!stream) continue;
      const node = new AudioWorkletNode(ctx, "meeting-phrase", { channelCount: 1, channelCountMode: "explicit", numberOfOutputs: 0, processorOptions: { timed: true } });
      node.port.onmessage = (e: MessageEvent<Timed | "done">) => {
        if (e.data !== "done") queue.push(Math.round(e.data.at * 1000), who, e.data.pcm);
      };
      ctx.createMediaStreamSource(stream).connect(node);
      nodes.push(node);
    }
    await ctx.resume();
  })().catch(() => on.onFailed("The transcript couldn't start. The recording goes on."));
  return {
    // the context's clock stops with it, so a line keeps its place in the recording
    pause: (hold) => void ready.then(() => (over ? undefined : hold ? ctx.suspend() : ctx.resume())).catch(() => {}),
    async finish() {
      await ready;
      if (!over && ctx.state !== "closed") {
        await ctx.resume().catch(() => {});
        await Promise.all(nodes.map((n) => Promise.race([
          new Promise<void>((resolve) => {
            n.port.addEventListener("message", (e) => (e as MessageEvent).data === "done" && resolve());
            n.port.postMessage("flush");
          }),
          new Promise((r) => setTimeout(r, 1000)),
        ])));
      }
      over = true;
      void ctx.close().catch(() => {});
      await queue.drained();
    },
    drop() {
      over = true;
      queue.drop();
      void ctx.close().catch(() => {});
    },
    waiting: queue.waiting,
  };
}

/** the browser's own recogniser: the microphone only, and it ends itself every so often */
function listenWithBrowser(on: Heard & { onFailed: (text: string) => void }): Listener {
  const Ctor = recogniser();
  const began = performance.now();
  let away = 0;
  let heldAt: number | null = null;
  let over = false;
  let rec: Recogniser | null = null;
  let phraseAt: number | null = null;
  const now = () => Math.max(0, Math.round((heldAt ?? performance.now()) - began - away));
  const start = () => {
    if (!Ctor || over || heldAt !== null) return;
    const r = (rec = new Ctor());
    r.lang = navigator.language || "en-US";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        phraseAt ??= now();
        if (!e.results[i].isFinal) continue;
        const text = e.results[i][0].transcript.trim();
        if (text) on.onLine({ at: phraseAt, who: "me", text });
        phraseAt = null;
      }
    };
    r.onerror = (e) => {
      if (over || e.error === "no-speech" || e.error === "aborted") return;
      over = true;
      on.onFailed("The browser's transcript stopped. The recording goes on.");
    };
    r.onend = () => window.setTimeout(() => rec === r && start(), 250);
    try {
      r.start();
    } catch {
      over = true;
      on.onFailed("The browser's transcript couldn't start. The recording goes on.");
    }
  };
  if (Ctor) start();
  else on.onFailed("This browser has no transcript of its own.");
  const end = () => {
    over = true;
    const r = rec;
    rec = null;
    r?.abort();
  };
  return {
    pause(hold) {
      if (hold && heldAt === null) {
        heldAt = performance.now();
        const r = rec;
        rec = null;
        r?.abort();
      } else if (!hold && heldAt !== null) {
        away += performance.now() - heldAt;
        heldAt = null;
        start();
      }
    },
    finish: async () => end(),
    drop: end,
    waiting: () => 0,
  };
}

/** write down a sound that was kept, from its file. Only what Whisper can hear: the voices are not told apart. */
export async function transcribeKept(engine: "companion" | "server", sound: Blob, on: Heard, signal: AbortSignal): Promise<void> {
  const reader = new AudioContext({ sampleRate: 16000 });
  let audio: AudioBuffer;
  try {
    audio = await reader.decodeAudioData(await sound.arrayBuffer());
  } finally {
    void reader.close().catch(() => {});
  }
  // a second of quiet after the end closes the last phrase, as a pause in speech would
  const ctx = new OfflineAudioContext(1, audio.length + 16000, 16000);
  await ctx.audioWorklet.addModule(worklet);
  const node = new AudioWorkletNode(ctx, "meeting-phrase", { channelCount: 1, channelCountMode: "explicit", processorOptions: { timed: true } });
  const phrases: Timed[] = [];
  let last = performance.now();
  node.port.onmessage = (e: MessageEvent<Timed>) => {
    phrases.push(e.data);
    last = performance.now();
  };
  const source = ctx.createBufferSource();
  source.buffer = audio;
  source.connect(node).connect(ctx.destination);
  source.start();
  await ctx.startRendering();
  // the phrases come over a port, a moment behind the rendering
  last = performance.now();
  while (performance.now() - last < 250) await new Promise((r) => setTimeout(r, 50));
  // all of it is in hand already, so nothing is let go for being far down the line
  for (const p of phrases) {
    signal.throwIfAborted();
    const queue = phraseQueue((pcm, s) => hear(engine, pcm, AbortSignal.any([s, signal])), on);
    queue.push(Math.round(p.at * 1000), "all", p.pcm);
    await queue.drained();
  }
}
