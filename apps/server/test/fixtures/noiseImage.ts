import jpeg from "jpeg-js";

export function makeNoiseRgba(width: number, height: number, alphaFn?: (x: number, y: number) => number): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  let seed = 0x12345678;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const i = (y * width + x) * 4;
      data[i] = (x * 3 + (seed & 0x3f)) & 0xff;
      data[i + 1] = (y * 5 + ((seed >> 8) & 0x3f)) & 0xff;
      data[i + 2] = ((x + y) * 2 + ((seed >> 16) & 0x3f)) & 0xff;
      data[i + 3] = alphaFn ? alphaFn(x, y) : 255;
    }
  }
  return data;
}

export function makeJpeg(width: number, height: number, quality = 90): Buffer {
  const rgba = makeNoiseRgba(width, height);
  return jpeg.encode({ width, height, data: rgba }, quality).data;
}
