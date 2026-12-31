/**
 * Regenerate the huddle light map with node --experimental-strip-types scripts/huddle-clay.mjs.
 * Rounded solids in 3D, photographed once so a crowded huddle has no WebGL
 * contexts or render loops. Grey is neutral under hard light. All colour comes
 * from the person's existing theme tokens, including the quiet invitation state.
 */
import { crc32, deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { frames, sheet, elbow } from "../apps/client/src/panels/figureRig.ts";

const scale = 4;
const samples = 2;
const [width, height] = sheet.map(n => n * scale);
const stride = 1 + width * 2;
const pixels = Buffer.alloc(stride * height);
const clamp = v => Math.min(1, Math.max(0, v));
const oval = (x, y, z, a, b = a, c = a) => {
  const r = Math.min(a, b, c);
  return (u, v, w) => r * (Math.sqrt(((u-x)/a)**2 + ((v-y)/b)**2 + ((w-z)/c)**2) - 1);
};
function limb([a,b,c], [x,y,z], r, s = r) {
  const i = x-a, j = y-b, k = z-c, d = i*i+j*j+k*k;
  return (u,v,w) => {
    const l = ((u-a)*i + (v-b)*j + (w-c)*k) / d;
    const off = (u-a-l*i)**2 + (v-b-l*j)**2 + (w-c-l*k)**2;
    const t = clamp(l + (s-r)*Math.sqrt(off/(d*(d-(s-r)**2))));
    return Math.sqrt((u-a-t*i)**2 + (v-b-t*j)**2 + (w-c-t*k)**2) - r - (s-r)*t;
  };
}
function join(radius, ...parts) {
  return (x,y,z) => {
    let d = Infinity;
    for (const part of parts) {
      const a = part(x,y,z);
      const overlap = Math.max(0, radius - Math.abs(d-a));
      d = Math.min(a,d) - overlap * overlap / (4*radius);
    }
    return d;
  };
}

// The chest sits behind the shoulder caps. Both upper arms, including the
// one at rest, grow out of the front half of the same surface.
function bust(pose) {
  const side = (s, end, down) => {
    const shoulder = [50+s*25, 80, 4];
    const arm = limb(shoulder, end, 11.6, 8.2);
    // The bottom corners of the ring reveal more of a leaning body than the row.
    return down ? join(3, arm, limb(end, [50+s*35,141,14], 8, 5.6),
      oval(50+s*35, 149, 15, 7.2, 11, 5.5), oval(50+s*30, 147, 17, 3.4, 5, 3.4)) : arm;
  };
  const left = pose === "pair" ? elbow.offer : [100-elbow.rest[0], ...elbow.rest.slice(1)];
  const right = pose === "pair" ? elbow.open : elbow[pose];
  return join(9,
    join(7, limb([50,54,0], [50,72,0], 9, 10), oval(50,91,0,32,28,21),
      limb([50,92,-7], [50,202,-7], 28, 29.5)),
    side(-1, left, pose !== "pair"), side(1, right, pose === "rest"));
}
const crown = oval(0,22,0,22,14,19);
const cap = (x,y,z) => Math.max(crown(x,y,z), y-23-x*x/42);
const fringe = (x,y,r) => oval(x,y,8,r,r,r*0.9);
const models = {
  rest: bust("rest"), close: bust("close"), open: bust("open"), pair: bust("pair"),
  face: join(1.8, oval(0,35,0,21,24,21), oval(0,41,1,20,18.5,20), oval(-20,39,-2,4.3), oval(20,39,-2,4.3)),
  crop: join(2, cap, limb([-18,27,2], [-18,33,1], 4.3, 2.5), limb([18,27,2], [18,33,1], 4.3, 2.5)),
  curls: join(2.6, cap, fringe(-18,26,6.7), fringe(-13,17,8.4), fringe(-3,14,9.3), fringe(9,14,8.8), fringe(17,22,7.6), fringe(19,29,4.6)),
  bun: join(2, cap, oval(0,7,0,8,7,8), oval(0,15,0,12,5,12)),
  tuft: join(2, limb([-10,16,1], [0,9,0], 5, 2), limb([-2,15,1], [9,11,1], 5, 2.2), limb([5,16,0], [13,16,0], 3, 1)),
  sweep: join(3, cap, limb([-15,26,8], [1,16,9], 7.5, 10), limb([-18,26,0], [-19,34,1], 5, 2)),
  sleeve: limb([0,0,0],[0,-29,2],8.2,5.4),
  tucked: limb([0,0,0],[0,-17,9],8.2,5.4),
};
for (const peace of [false,true]) {
  models[peace ? "peace" : "palm"] = join(1.6, oval(0,-6,0,8.3,8.7,5.6),
    limb([-5,-5,2], peace ? [-6,-9,5] : [-10,-10,3], 3.8, 3),
    limb([-4,-10,0], [-6,peace ? -21 : -17,0], 3.6, 2.7),
    limb([0,-11,0], [peace ? 4 : 0,peace ? -22 : -19,0], 3.4, 2.8),
    limb([5,-10,0], peace ? [5,-10,4] : [6,-16,0], 3.2, 2.7));
}

// Orthographic distance-field render. Sample the normal for a broad softbox,
// bounced light underneath and contact shadows in the shoulder folds.
for (const [name, [sx,sy,w,h,px,py]] of Object.entries(frames)) {
  const field = models[name];
  const torso = ["rest","close","open","pair"].includes(name);
  const hair = h === 64 && name !== "face";
  const e = 0.12;
  const step = scale * samples;
  function shade(x,y) {
    let z = 38;
    for (let n=0; n<75 && z>-18; ++n) {
      const d = field(x,y,z);
      if (d < .015) break;
      z -= d;
    }
    if (z <= -18 || field(x,y,z) > .02) return 0;
    const a = field(x+e,y,z)-field(x-e,y,z);
    const b = field(x,y+e,z)-field(x,y-e,z);
    const c = field(x,y,z+e)-field(x,y,z-e);
    const len = Math.hypot(a,b,c) || 1;
    const nx=a/len, ny=b/len, nz=c/len;
    const light = clamp(.72*nz-.61*ny-.33*nx);
    const ao = clamp(1-field(x+nx*6,y+ny*6,z+nz*6)/6);
    const shadow = torso ? clamp(1-((x-53)/19)**2-((y-58)/16)**2) : 0;
    const exposure = hair ? .34 + .16*light + .10*light**12 :
      .31 + .23*light + .10*light**7 + .045*Math.max(0,ny);
    return clamp(exposure - .16*ao - .18*shadow);
  }
  for (let j=0; j<h*scale; ++j) for (let i=0; i<w*scale; ++i) {
    const x = i/scale-px+(torso ? 50 : 0);
    const y = j/scale-py+(torso ? 48 : 0);
    let total = 0, count = 0;
    for (let a=0; a<samples; ++a) for (let b=0; b<samples; ++b) {
      const light = shade(x+(a+.5)/step, y+(b+.5)/step);
      if (light) { count++; total += light; }
    }
    if (!count) continue;
    const p = (sy*scale+j)*stride + 1 + (sx*scale+i)*2;
    pixels[p] = Math.round(255*total/count);
    pixels[p+1] = Math.round(255*count/(samples*samples));
  }
}

// Grayscale + alpha PNG. A horizontal difference filter keeps the map small.
function int(n) { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; }
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([int(data.length), body, int(crc32(body))]);
}
for (let y=0; y<height; ++y) {
  const row = y*stride;
  pixels[row] = 1;
  for (let i=stride-1; i>=3; --i) pixels[row+i] -= pixels[row+i-2];
}
writeFileSync(new URL("../apps/client/src/panels/huddle-clay.png", import.meta.url), Buffer.concat([
  Buffer.from("89504e470d0a1a0a","hex"),
  chunk("IHDR",Buffer.concat([int(width),int(height),Buffer.from([8,4,0,0,0])])),
  chunk("IDAT",deflateSync(pixels,{level:9})), chunk("IEND",Buffer.alloc(0)),
]));
