import { fetchFile } from "./api";
import { applySpeaker, onSpeaker } from "./media";

/** A single authenticated clip. Keep the session out of the media URL, including on desktop. */
export function meetingAudio(el: HTMLAudioElement, line: string, ready: () => void, failed: () => void, preview?: string) {
  const controller = new AbortController();
  let url: string | undefined;
  const off = onSpeaker(() => applySpeaker(el));
  applySpeaker(el);
  el.onerror = failed;
  void fetchFile("/api/meeting-voice/" + encodeURIComponent(line), {
    signal: controller.signal,
    ...(preview ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: preview }) } : {}),
  }).then(async (r) => {
    if (!r.ok) throw new Error("Voice unavailable");
    const audio = await r.blob();
    if (controller.signal.aborted) return;
    url = URL.createObjectURL(audio);
    el.src = url;
    ready();
  }).catch(() => { if (!controller.signal.aborted) failed(); });
  return () => {
    controller.abort();
    off();
    el.onended = el.onerror = null;
    el.pause();
    el.removeAttribute("src");
    if (url) URL.revokeObjectURL(url);
  };
}

export function playVoice(line: string, ended: (failed: boolean) => void, preview?: string, startedAt?: number) {
  const el = new Audio();
  let closed = false;
  const stop = () => {
    closed = true;
    el.onloadedmetadata = null;
    release();
  };
  const done = (failed: boolean) => {
    if (closed) return;
    stop();
    ended(failed);
  };
  el.onended = () => done(false);
  const play = () => {
    if (startedAt) {
      const seconds = Math.max(0, Date.now() - startedAt) / 1000;
      if (seconds >= el.duration) return done(false);
      el.currentTime = seconds;
    }
    void el.play().catch(() => done(true));
  };
  const release = meetingAudio(el, line, () => {
    if (startedAt && !el.readyState) el.onloadedmetadata = play;
    else play();
  }, () => done(true), preview);
  return stop;
}
