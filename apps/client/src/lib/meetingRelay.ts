/** Live, opt-in camera and mic transport for peers that cannot establish WebRTC.
 * One encoder per source, never one per listener. No file or replay buffer. */
export type RelayPacket = { kind: "video" | "audio"; key: boolean; time: number; data: string };

type Frame = VideoFrame | AudioData;
declare const MediaStreamTrackProcessor: new <T extends Frame>(init: { track: MediaStreamTrack; maxBufferSize: number }) => { readable: ReadableStream<T> };
declare const MediaStreamTrackGenerator: new <T extends Frame>(init: { kind: RelayPacket["kind"] }) => MediaStreamTrack & { writable: WritableStream<T> };

export function canRelay(): boolean {
  return typeof MediaStreamTrackProcessor === "function" && typeof MediaStreamTrackGenerator === "function" &&
    typeof VideoEncoder === "function" && typeof VideoDecoder === "function" &&
    typeof AudioEncoder === "function" && typeof AudioDecoder === "function" && typeof AudioContext === "function";
}

const audio = { codec: "opus", sampleRate: 48000, numberOfChannels: 2 };
const maxBytes = 135000; // 180000 base64 characters
const live = (t: MediaStreamTrack) => t.readyState === "live" && t.enabled && !t.muted;

function encodeData(chunk: EncodedVideoChunk | EncodedAudioChunk) {
  const bytes = new Uint8Array(chunk.byteLength);
  chunk.copyTo(bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

export function sendRelay(stream: MediaStream, send: (packet: RelayPacket) => void, fail: (message: string) => void): () => void {
  const cleanup: Array<() => void> = [];
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    for (const dispose of cleanup.reverse()) dispose();
  };
  const error = () => {
    if (stopped) return;
    stop();
    fail("Could not send media through Foundation. Try reconnecting.");
  };

  function pump<T extends Frame>(track: MediaStreamTrack, consume: (frame: T) => void) {
    const reader = new MediaStreamTrackProcessor<T>({ track, maxBufferSize: 2 }).readable.getReader();
    cleanup.push(() => { void reader.cancel().catch(() => {}); });
    void (async () => {
      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        try { if (!stopped) consume(value); } finally { value.close(); }
      }
    })().catch(error);
  }

  try {
    const [camera] = stream.getVideoTracks();
    if (camera) {
      let last = -Infinity;
      let nextKey = -Infinity;
      let waitKey = true;
      const encoder = new VideoEncoder({
        error,
        output: (chunk) => {
          if (stopped) return;
          if (!live(camera) || chunk.byteLength > maxBytes) {
            nextKey = -Infinity;
            waitKey = true;
            return;
          }
          if (waitKey && chunk.type !== "key") return;
          waitKey = false;
          send({ kind: "video", key: chunk.type === "key", time: chunk.timestamp, data: encodeData(chunk) });
        },
      });
      cleanup.push(() => { if (encoder.state !== "closed") encoder.close(); });
      pump<VideoFrame>(camera, (frame) => {
        if (!live(camera)) { nextKey = -Infinity; return; }
        if (encoder.encodeQueueSize >= 2 || frame.timestamp - last < 60000) return;
        if (encoder.state === "unconfigured") {
          const scale = Math.min(1, 640 / frame.displayWidth, 480 / frame.displayHeight);
          const even = (n: number) => Math.max(2, 2 * Math.floor(n * scale / 2));
          encoder.configure({
            codec: "vp8", width: even(frame.displayWidth), height: even(frame.displayHeight),
            bitrate: 380000, framerate: 15, latencyMode: "realtime",
          });
        }
        last = frame.timestamp;
        const keyFrame = last >= nextKey;
        if (keyFrame) nextKey = last + 1000000;
        encoder.encode(frame, { keyFrame });
      });
    }
    const [mic] = stream.getAudioTracks();
    if (mic) {
      // Normalize the device's native channel count and clock to the wire format.
      const context = new AudioContext({ sampleRate: audio.sampleRate, latencyHint: "interactive" });
      cleanup.push(() => { void context.close().catch(() => {}); });
      const source = context.createMediaStreamSource(new MediaStream([mic]));
      const dest = context.createMediaStreamDestination();
      source.connect(dest);
      const [normalized] = dest.stream.getAudioTracks();
      cleanup.push(() => { source.disconnect(); normalized.stop(); });
      void context.resume().catch(error);
      const encoder = new AudioEncoder({
        error,
        output: (chunk) => {
          if (!stopped && live(mic) && chunk.byteLength <= maxBytes)
            send({ kind: "audio", key: true, time: chunk.timestamp, data: encodeData(chunk) });
        },
      });
      cleanup.push(() => { if (encoder.state !== "closed") encoder.close(); });
      encoder.configure({ ...audio, bitrate: 32000 });
      pump<AudioData>(normalized, (sample) => {
        if (live(mic) && encoder.encodeQueueSize < 5) encoder.encode(sample);
      });
    }
  } catch { error(); }
  return stop;
}

export function receiveRelay(onStream: (stream: MediaStream) => void, fail: (message: string) => void) {
  const cleanup: Array<() => void> = [];
  let stopped = false;
  let waitKey = true;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    for (const dispose of cleanup.reverse()) dispose();
  };
  const error = () => {
    if (stopped) return;
    stop();
    fail("Could not play the relayed media. Reconnect to try again.");
  };
  const tracks: MediaStreamTrack[] = [];
  // Publish only tracks that have actually decoded media. A fresh wrapper also
  // notifies audio and video consumers when a second track begins later.
  function output<T extends Frame>(kind: RelayPacket["kind"]) {
    let writer: WritableStreamDefaultWriter<T> | undefined;
    return (frame: T) => {
      if (stopped) return frame.close();
      if (!writer) {
        const track = new MediaStreamTrackGenerator<T>({ kind });
        writer = track.writable.getWriter();
        cleanup.push(() => { void writer?.abort().catch(() => {}); track.stop(); });
        tracks.push(track);
        onStream(new MediaStream(tracks));
      }
      if ((writer.desiredSize ?? 0) <= 0) return frame.close();
      void writer.write(frame).catch(error).finally(() => frame.close());
    };
  }
  let video: VideoDecoder | undefined;
  let sound: AudioDecoder | undefined;
  function push(packet: RelayPacket) {
    if (stopped || !packet.data || packet.data.length > 180000 || !Number.isSafeInteger(packet.time)) return;
    try {
      const data = Uint8Array.from(atob(packet.data), (c) => c.charCodeAt(0));
      if (packet.kind === "video") {
        if (packet.key) {
          if (data.length < 10 || (data[0] & 1) || (data[6] | ((data[7] & 63) << 8)) > 640 || (data[8] | ((data[9] & 63) << 8)) > 480) return;
          waitKey = false;
        } else if (waitKey || !(data[0] & 1)) return;
        if (!video) {
          video = new VideoDecoder({ error, output: output<VideoFrame>("video") });
          cleanup.push(() => { if (video?.state !== "closed") video?.close(); });
          video.configure({ codec: "vp8", optimizeForLatency: true });
        }
        if (video.decodeQueueSize >= 3) { waitKey = true; return; }
        video.decode(new EncodedVideoChunk({ type: packet.key ? "key" : "delta", timestamp: packet.time, data }));
      } else if (packet.kind === "audio") {
        if (!sound) {
          sound = new AudioDecoder({ error, output: output<AudioData>("audio") });
          cleanup.push(() => { if (sound?.state !== "closed") sound?.close(); });
          sound.configure(audio);
        }
        if (sound.decodeQueueSize < 6) sound.decode(new EncodedAudioChunk({ type: "key", timestamp: packet.time, data }));
      }
    } catch { error(); }
  }
  return { push, stop };
}
