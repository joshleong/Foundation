/** Orthographic artboard units. +z comes towards the camera. Keep the elbow
 * shared by the clay sculpt (scripts/huddle-clay.mjs) and the live joint. */
export const elbow = {
  rest: [86, 106, 6],
  close: [82, 96, 22],
  open: [98, 90, 14],
  offer: [8, 100, 13],
} as const;

// x, y, width and height in the light map, then the pivot in that rectangle.
export const sheet = [280, 452] as const;
export const frames = {
  rest: [0, 0, 136, 148, 68, 0],
  close: [144, 0, 136, 148, 68, 0],
  open: [0, 156, 136, 148, 68, 0],
  pair: [144, 156, 136, 148, 68, 0],
  face: [0, 312, 56, 64, 28, 0],
  crop: [64, 312, 56, 64, 28, 0],
  curls: [128, 312, 56, 64, 28, 0],
  bun: [192, 312, 56, 64, 28, 0],
  tuft: [0, 384, 56, 64, 28, 0],
  sweep: [64, 384, 56, 64, 28, 0],
  sleeve: [128, 384, 24, 48, 12, 37],
  tucked: [232, 384, 24, 36, 12, 25],
  palm: [160, 384, 30, 32, 15, 26],
  peace: [198, 384, 30, 32, 15, 26],
} as const;
export const styles = ["crop", "curls", "bun", "tuft", "sweep"] as const;
