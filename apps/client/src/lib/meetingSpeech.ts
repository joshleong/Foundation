import { fetchFile } from "./api";
import { transcribeLocal } from "./sharedVoice";
import worklet from "./meeting-pcm.js?url";

/** Shared Grid audio stays on this computer. Never retry a phrase on another host. */
export function startWhisper(stream: MediaStream, board: string, portal: string, say: (text: string) => void, fail: () => void, local = false) {
  const controller = new AbortController();
  const { signal } = controller;
  let ctx: AudioContext | undefined;
  const stop = () => {
    if (signal.aborted) return;
    controller.abort();
    void ctx?.close();
  };
  const error = () => {
    if (signal.aborted) return;
    stop();
    fail();
  };
  async function start() {
    ctx = new AudioContext({ sampleRate: 16000 });
    await ctx.audioWorklet.addModule(worklet);
    if (signal.aborted) return;
    await ctx.resume();
    if (signal.aborted) return;
    const source = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, "meeting-phrase", { channelCount: 1, channelCountMode: "explicit", numberOfOutputs: 0 });
    let queue = Promise.resolve();
    let pending = 0;
    node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
      if (signal.aborted) return;
      if (pending >= 5) return error();
      pending++;
      queue = queue.then(async () => {
        if (signal.aborted) return;
        const res = local ? await transcribeLocal(e.data, signal) : await fetchFile("/api/meeting-speech/" + encodeURIComponent(board) + "/" + encodeURIComponent(portal), {
          method: "POST", headers: { "Content-Type": "audio/pcm" }, body: e.data, signal,
        });
        if (!res.ok) throw new Error("Transcription unavailable");
        const { text } = await res.json();
        if (text && !signal.aborted) say(text);
        pending--;
      }).catch(error);
    };
    source.connect(node);
  }
  void start().catch(error);
  return stop;
}
