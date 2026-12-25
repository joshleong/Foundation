/** A small GIF that moves, made here: a bar walking across a ground. For the design page and the browser checks, which need one and no one's picture. */
export function movingGif(w: number, h: number, frames: number, bar: readonly [number, number, number] = [250, 160, 90], ground: readonly [number, number, number] = [40, 60, 90]): Uint8Array {
  const word = (n: number) => [n & 255, n >> 8];
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
  const out: number[] = [...ascii("GIF89a"), ...word(w), ...word(h), 0xf6, 0, 0];
  for (let i = 0; i < 128; i++) out.push(...(i === 1 ? bar : ground));
  out.push(0x21, 0xff, 11, ...ascii("NETSCAPE2.0"), 3, 1, 0, 0, 0);
  for (let f = 0; f < frames; f++) {
    out.push(0x21, 0xf9, 4, 0, 12, 0, 0, 0, 0x2c, 0, 0, 0, 0, ...word(w), ...word(h), 0, 7);
    // its codes left unpacked: every dot is one code of 8 bits, and the table is cleared before it would grow to 9
    const data: number[] = [];
    for (let i = 0; i < w * h; i++) {
      if (i % 120 === 0) data.push(128);
      data.push(Math.floor(((i % w) * frames) / w) === f ? 1 : 0);
    }
    data.push(129);
    for (let i = 0; i < data.length; i += 255) out.push(Math.min(255, data.length - i), ...data.slice(i, i + 255));
    out.push(0);
  }
  return Uint8Array.from([...out, 0x3b]);
}
