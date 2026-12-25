/**
 * A product's picture without its plain background (protocol picturecut.ts), on pictures drawn here: what is cut, what
 * is kept, what is refused, and how clean the edge is on a dark grid.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cutOutOf, cutPicture, pilePictures, putBackOf, readCutFrom, type CutDone, type CutOptions, type MediaDoc } from "@foundation/protocol";
import { pictures, takeOut } from "../src/lib/mediaStack.ts";

type Rgb = [number, number, number];
const W = 320;
const H = 240;
/** drawn at 3 × 3 to a pixel, so its edges are soft as a photo's are, with a little grain */
function draw(at: (x: number, y: number) => Rgb, w = W, h = H): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  let seed = 7;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const s = [0, 0, 0];
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) at(x + (i + 0.5) / 3, y + (j + 0.5) / 3).forEach((v, c) => (s[c] += v / 9));
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const grain = ((seed >> 16) % 3) - 1;
      for (let c = 0; c < 3; c++) out[(y * w + x) * 4 + c] = s[c] + grain * 0.6;
      out[(y * w + x) * 4 + 3] = 255;
    }
  return out;
}
const disc = (x: number, y: number, r: number, cx = 160, cy = 120) => Math.hypot(x - cx, y - cy) < r;
const cut = (px: Uint8ClampedArray, o?: CutOptions): CutDone => {
  const r = cutPicture(px, W, H, o);
  assert.ok(r.ok, `left alone: ${r.ok ? "" : `${r.why} ${r.sure}`}`);
  return r;
};
/** the cut picture at a place of the original: r, g, b, alpha */
const at = (r: CutDone, x: number, y: number) => {
  const [i, j] = [x - r.box.x, y - r.box.y];
  if (i < 0 || j < 0 || i >= r.width || j >= r.height) return [0, 0, 0, 0];
  return Array.from(r.data.subarray((j * r.width + i) * 4, (j * r.width + i) * 4 + 4));
};
const left = (px: Uint8ClampedArray, w = W, h = H) => {
  const r = cutPicture(px, w, h);
  return r.ok ? "cut" : r.why;
};

test("a dark product on white: the white is gone, it is trimmed with a little margin, and no pale rim shows on black", () => {
  const r = cut(draw((x, y) => (disc(x, y, 60) ? [40, 60, 90] : [255, 255, 255])));
  assert.equal(at(r, 101, 61)[3], 0);
  assert.deepEqual(at(r, 160, 120).slice(3), [255]);
  assert.ok(Math.abs(r.width - 125) <= 6, `${r.width}`);
  assert.ok(r.sure > 0.9);
  // over black, nothing round the edge is lighter than the product itself
  let worst = 0;
  for (let p = 0; p < r.data.length; p += 4) worst = Math.max(worst, (r.data[p + 1] * r.data[p + 3]) / 255);
  assert.ok(worst <= 72, `a halo of ${worst}`);
});

test("off-white, light grey, a studio gradient and black are plain backgrounds too", () => {
  const grounds: Array<[string, (x: number, y: number) => Rgb]> = [
    ["off-white", () => [250, 248, 243]],
    ["grey", () => [214, 216, 219]],
    ["gradient", (x, y) => [238 - y * 0.12, 239 - y * 0.12 - x * 0.02, 241 - y * 0.12]],
    ["black", () => [0, 0, 0]],
  ];
  for (const [name, g] of grounds) {
    const r = cut(draw((x, y) => (disc(x, y, 60) ? [190, 90, 40] : g(x, y))));
    assert.equal(at(r, 101, 61)[3], 0, name);
    assert.equal(at(r, 160, 120)[3], 255, name);
  }
});

test("a white product on white keeps its white: a faint outline isn't walked through, and enclosed white stays", () => {
  // white panel, a thin grey line round it, a dark band across
  const px = draw((x, y) => {
    const inside = x > 80 && x < 240 && y > 60 && y < 180;
    const line = inside && (x < 83 || x > 237 || y < 63 || y > 177);
    return line ? [196, 198, 200] : inside ? (y > 110 && y < 125 ? [50, 50, 55] : [254, 254, 254]) : [255, 255, 255];
  });
  const r = cut(px);
  assert.equal(at(r, 160, 80)[3], 255);
  assert.equal(at(r, 160, 160)[3], 255);
  assert.equal(at(r, 77, 120)[3], 0);
});

test("a gap is cleared when it is asked for on white, and by itself on a grey ground", () => {
  const ring = (g: Rgb) => draw((x, y) => (disc(x, y, 70) && !disc(x, y, 18) ? [60, 60, 66] : g));
  assert.equal(at(cut(ring([255, 255, 255])), 160, 120)[3], 255);
  assert.equal(at(cut(ring([255, 255, 255]), { gaps: true }), 160, 120)[3], 0);
  assert.equal(at(cut(ring([225, 226, 228])), 160, 120)[3], 0);
});

test("a soft shadow is kept as black that fades, and goes when it isn't wanted", () => {
  const px = draw((x, y) => {
    if (x > 110 && x < 210 && y > 60 && y < 160) return [150, 70, 50];
    const s = 0.3 * Math.exp(-(((x - 160) / 60) ** 2) - ((y - 162) / 14) ** 2);
    return [255 * (1 - s), 255 * (1 - s), 255 * (1 - s)];
  });
  const [r, g, b, a] = at(cut(px), 160, 167);
  assert.ok(a > 20 && a < 110, `alpha ${a}`);
  assert.ok(Math.max(r, g, b) < 12, "it is black, so a dark grid doesn't show it");
  assert.ok(at(cut(px, { shadow: false }), 160, 167)[3] < 6);
});

test("a hard shadow is left until a person presses it", () => {
  const px = draw((x, y) => (disc(x, y, 40, 120, 110) ? [30, 70, 120] : x > 130 && x < 250 && y > 130 && y < 165 ? [176, 177, 180] : [236, 237, 240]));
  assert.equal(at(cut(px), 220, 148)[3], 255);
  assert.ok(at(cut(px, { also: [[220, 148]] }), 220, 148)[3] < 110);
  // one that lies against a face nearly its own shade: the shadow goes with its outline, the face stays
  const pale = draw((x, y) => (x > 60 && x < 150 && y > 40 && y < 170 ? [186 + (150 - x) * 0.4, 188 + (150 - x) * 0.4, 192 + (150 - x) * 0.4] : x >= 150 && x < 250 && y > 130 && y < 165 ? [196, 197, 201] : [255, 255, 255]));
  const r = cut(pale, { also: [[220, 148]] });
  for (const [x, y] of [[70, 60], [120, 100], [145, 148]]) assert.equal(at(r, x, y)[3], 255, `${x},${y}`);
  for (const [x, y] of [[220, 148], [200, 130], [200, 164], [249, 148]]) {
    const [c, , , a] = at(r, x, y);
    assert.ok((c * a) / 255 < 40, `${x},${y} shows ${c} at ${a}`);
  }
});

test("a scene, a clear picture, an empty one and a tiny one are left alone, with why", () => {
  assert.equal(left(draw((x, y) => (((x >> 4) + (y >> 4)) % 2 ? [200, 40, 60] : [20, 90, 200]))), "busy");
  const clear = draw((x, y) => (disc(x, y, 60) ? [40, 60, 90] : [255, 255, 255]));
  for (let p = 0; p < W * H; p++) if (!disc(p % W, (p / W) | 0, 60)) clear[p * 4 + 3] = 0;
  assert.equal(left(clear), "clear");
  assert.equal(left(draw(() => [255, 255, 255])), "everything");
  assert.equal(left(new Uint8ClampedArray(10 * 10 * 4), 10, 10), "small");
});

test("a pale product whose own shading meets its shadow's is never eaten from inside: cut whole, or left alone", () => {
  const px = draw((x, y) => {
    if (x > 90 && x < 230 && y > 35 && y < 200) {
      const t = (x - 90) / 140;
      const v = t < 0.35 ? 196 + (t / 0.35) * 52 : t < 0.65 ? 249 : 249 - ((t - 0.65) / 0.35) * 45;
      return disc(x, y, 30, 160, 90) ? [40, 40, 44] : [v, v, v];
    }
    const s = 0.32 * Math.exp(-(((x - 160) / 75) ** 2) - ((y - 200) / 12) ** 2);
    return [255 * (1 - s), 255 * (1 - s), 255 * (1 - s)];
  });
  const r = cutPicture(px, W, H);
  if (r.ok) for (const [x, y] of [[100, 120], [160, 150], [222, 120]]) assert.equal(at(r, x, y)[3], 255, `${x},${y}`);
  else assert.equal(r.why, "faint");
});

test("the pixels handed in are not changed", () => {
  const px = draw((x, y) => (disc(x, y, 60) ? [40, 60, 90] : [255, 255, 255]));
  const was = px.slice();
  cut(px);
  assert.deepEqual(px, was);
});

// ---------- what the card remembers ----------

const card = (more: Partial<MediaDoc> = {}): MediaDoc => ({ id: "m", kind: "media", sectionId: "s", name: "a", x: 0, y: 0, float: false, bornAt: 1, w: 300, h: 200, src: "/files/f_a", media: "image", autoplay: false, muted: true, ...more });

test("cut out and put back: the card's own picture and a stacked one, each with its fit and crop", () => {
  const crop = { x: 0.1, y: 0, w: 0.5, h: 1 };
  const c = card({ crop, stack: [{ src: "/files/f_b", name: "b", w: 10, h: 10, fit: "cover" }] });
  const one = cutOutOf(c, 0, "/files/f_cut")!;
  assert.deepEqual([one.src, one.fit, one.crop, one.cutFrom], ["/files/f_cut", "contain", undefined, { src: "/files/f_a", crop }]);
  assert.deepEqual(putBackOf(one, 0), c);
  const two = cutOutOf(c, 1, "/files/f_cut")!;
  assert.equal(two.src, c.src);
  assert.deepEqual(two.stack![0].cutFrom, { src: "/files/f_b", fit: "cover" });
  assert.deepEqual(putBackOf(two, 1), c);
  // cut again: still the first original
  assert.equal(cutOutOf(one, 0, "/files/f_again")!.cutFrom!.src, "/files/f_a");
  assert.equal(putBackOf(c, 0), null);
  assert.equal(cutOutOf(card({ src: "https://example.com/a.png" }), 0, "/files/f_cut"), null);
});

test("a pile and a picture taken out of it carry what they were cut from; a made-up address doesn't count", () => {
  const cutFrom = { src: "/files/f_a" };
  const c = card({ src: "/files/f_cut", cutFrom, stack: [{ src: "/files/f_b", name: "b", w: 10, h: 10 }] });
  assert.deepEqual(pictures(c)[0].cutFrom, cutFrom);
  assert.deepEqual(pilePictures(c)[0].cutFrom, cutFrom);
  const took = takeOut(c, 0)!;
  assert.deepEqual(took.out.cutFrom, cutFrom);
  assert.ok("cutFrom" in took.patch && took.patch.cutFrom === undefined);
  for (const src of ["https://example.com/x.png", "/files/../secret", "/api/me", 4]) assert.equal(readCutFrom({ src }), undefined);
  assert.deepEqual(readCutFrom({ src: "/files/f_a", fit: "fill", crop: { x: 0.9, y: 0, w: 0.9, h: 1 } }), cutFrom);
});
