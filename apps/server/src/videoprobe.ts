/**
 * What a video says about itself, read from its own bytes: its size and how long it runs. Only a recorded loop needs
 * this (looptools.ts), so only the two kinds a loop is recorded as are read: WebM (Matroska) and MP4. The bytes are
 * untrusted: every length is checked against what is there, and a file that doesn't say is null, never a guess.
 */

export interface VideoFacts {
  kind: "webm" | "mp4";
  w: number;
  h: number;
  seconds: number;
}

export function probeVideo(b: Buffer): VideoFacts | null {
  try {
    const got = b.length > 4 && b.readUInt32BE(0) === 0x1a45dfa3 ? webm(b) : b.length > 12 && b.toString("latin1", 4, 8) === "ftyp" ? mp4(b) : null;
    return got && got.w > 0 && got.h > 0 && got.w <= 16_384 && got.h <= 16_384 && got.seconds > 0 && Number.isFinite(got.seconds) ? got : null;
  } catch {
    return null; // a length that runs past the end
  }
}

// ---------- WebM: elements of (id, size, body), sizes and ids of 1 to 8 bytes ----------

const SEGMENT = 0x18538067;
const INFO = 0x1549a966;
const TRACKS = 0x1654ae6b;
const TRACK = 0xae;
const VIDEO = 0xe0;
const CLUSTER = 0x1f43b675;

function vint(b: Buffer, at: number, keepMarker: boolean): { value: number; next: number; unknown: boolean } | null {
  const first = b[at];
  if (!first) return null;
  const n = Math.clz32(first) - 23;
  if (at + n > b.length) return null;
  let value = keepMarker ? first : first & (0xff >> n);
  let ones = (first & (0xff >> n)) === 0xff >> n;
  for (let i = 1; i < n; i++) {
    value = value * 256 + b[at + i];
    ones &&= b[at + i] === 0xff;
  }
  return { value, next: at + n, unknown: !keepMarker && ones };
}

function* elements(b: Buffer, from: number, to: number): Generator<{ id: number; from: number; to: number }> {
  for (let at = from; at < to; ) {
    const id = vint(b, at, true);
    const size = id && vint(b, id.next, false);
    if (!id || !size) return;
    const end = size.unknown ? to : Math.min(to, size.next + size.value);
    yield { id: id.value, from: size.next, to: end };
    at = end;
  }
}

const uint = (b: Buffer, from: number, to: number) => (to > from && to - from <= 6 ? b.readUIntBE(from, to - from) : 0);
const float = (b: Buffer, from: number, to: number) => (to - from === 8 ? b.readDoubleBE(from) : to - from === 4 ? b.readFloatBE(from) : 0);

function webm(b: Buffer): VideoFacts {
  const out: VideoFacts = { kind: "webm", w: 0, h: 0, seconds: 0 };
  for (const seg of elements(b, 0, b.length)) {
    if (seg.id !== SEGMENT) continue;
    for (const part of elements(b, seg.from, seg.to)) {
      if (part.id === CLUSTER) return out;
      if (part.id === INFO) {
        let scale = 1_000_000;
        let ticks = 0;
        for (const e of elements(b, part.from, part.to)) {
          if (e.id === 0x2ad7b1) scale = uint(b, e.from, e.to) || scale;
          if (e.id === 0x4489) ticks = float(b, e.from, e.to);
        }
        out.seconds = (ticks * scale) / 1e9;
      }
      if (part.id !== TRACKS) continue;
      for (const track of elements(b, part.from, part.to)) {
        if (track.id !== TRACK) continue;
        for (const v of elements(b, track.from, track.to)) {
          if (v.id !== VIDEO) continue;
          for (const e of elements(b, v.from, v.to)) {
            if (e.id === 0xb0) out.w = uint(b, e.from, e.to);
            if (e.id === 0xba) out.h = uint(b, e.from, e.to);
          }
        }
      }
    }
  }
  return out;
}

// ---------- MP4: boxes of (32-bit size, four letters, body) ----------

function* boxes(b: Buffer, from: number, to: number): Generator<{ name: string; from: number; to: number }> {
  for (let at = from; at + 8 <= to; ) {
    let size = b.readUInt32BE(at);
    let head = 8;
    if (size === 1) {
      size = Number(b.readBigUInt64BE(at + 8));
      head = 16;
    } else if (size === 0) size = to - at;
    if (size < head) return;
    yield { name: b.toString("latin1", at + 4, at + 8), from: at + head, to: Math.min(to, at + size) };
    at += size;
  }
}

function mp4(b: Buffer): VideoFacts {
  const out: VideoFacts = { kind: "mp4", w: 0, h: 0, seconds: 0 };
  for (const top of boxes(b, 0, b.length)) {
    if (top.name !== "moov") continue;
    for (const x of boxes(b, top.from, top.to)) {
      if (x.name === "mvhd") {
        const long = b[x.from] === 1;
        const scale = b.readUInt32BE(x.from + (long ? 20 : 12));
        out.seconds = scale ? (long ? Number(b.readBigUInt64BE(x.from + 24)) : b.readUInt32BE(x.from + 16)) / scale : 0;
      }
      if (x.name !== "trak") continue;
      for (const t of boxes(b, x.from, x.to)) {
        if (t.name !== "tkhd") continue;
        // the last eight bytes: width and height, 16.16 fixed point (0 on a sound track)
        const w = b.readUInt32BE(t.to - 8) / 65536;
        const h = b.readUInt32BE(t.to - 4) / 65536;
        if (w > 0 && h > 0) [out.w, out.h] = [Math.round(w), Math.round(h)];
      }
    }
  }
  return out;
}
